// Rondine — il cervello: tiene le due reti, le allena in un thread separato, e risponde alle due domande
// "quanto dovrebbe costare questo volo?" e "compro adesso o aspetto?". Se il giudice non ha promosso la rete,
// risponde il modello semplice, e la risposta dice chi ha deciso.
'use strict';
import { Worker } from 'node:worker_threads';
import { readJSON, writeJSON, readObservations, log } from './store.mjs';
import { TICKET, WATCH, deserialize, predictTicket, attribution, seriesFeatures, out, CHG_SCALE } from '../public/neural.mjs';
import { ticketContext, seriesContext, fairAt, dayNum, realSeries } from './dataset.mjs';

const state = { ticket: null, watch: null, reports: null, source: null, at: null, seconds: null };
let worker = null; const listeners = new Set(); let progress = [];
const today = () => new Date().toISOString().slice(0, 10);

export function load() {
  const j = readJSON('reti.json', null); if (!j) return false;
  state.ticket = deserialize(j.ticket, TICKET); state.watch = j.watch ? deserialize(j.watch, WATCH) : null;
  Object.assign(state, { reports: j.reports, source: j.source, at: j.at, seconds: j.seconds });
  return !!state.ticket;
}
export const ready = () => !!state.ticket;
export const models = () => ({ ticket: state.ticket, watch: state.watch });
export function info({ weights = false } = {}) {
  const r = state.reports, strip = (x) => (x ? { ...x, linear: undefined } : x);
  return {
    trained: !!state.ticket, source: state.source, at: state.at, seconds: state.seconds, training: !!worker, progress: progress.slice(-60),
    reports: r ? { ticket: strip(r.ticket), watch: r.watch } : null,
    ticket: state.ticket ? { L: state.ticket.L, meta: state.ticket.meta, inputs: TICKET.INPUTS, outputs: TICKET.outputs, ...(weights ? { W: state.ticket.W.map((w) => Array.from(w)), b: state.ticket.b.map((w) => Array.from(w)) } : {}) } : null,
    watch: state.watch ? { L: state.watch.L, meta: state.watch.meta, inputs: WATCH.INPUTS, outputs: WATCH.outputs, ...(weights ? { W: state.watch.W.map((w) => Array.from(w)), b: state.watch.b.map((w) => Array.from(w)) } : {}) } : null,
  };
}
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
const emit = (m) => { progress.push(m); for (const fn of listeners) try { fn(m); } catch {} };

// Si allena sui dati veri solo quando ce ne sono abbastanza: almeno 3.000 prezzi su 30 giorni diversi.
export function dataSourceFor() {
  const obs = readObservations(); const days = new Set(obs.map((o) => o.seen));
  return { source: obs.length >= 3000 && days.size >= 30 ? 'reale' : 'demo', nObs: obs.length, nDays: days.size };
}
export function startTraining({ epochs = 20 } = {}) {
  if (worker) return false;
  const { source } = dataSourceFor(); progress = [];
  emit({ type: 'inizio', source, at: Date.now() });
  worker = new Worker(new URL('./train-worker.mjs', import.meta.url), { workerData: { source, epochs, observations: source === 'reale' ? readObservations() : [] } });
  worker.on('message', (m) => {
    if (m.type === 'fatto') {
      const save = { ticket: m.ticket, watch: m.watch, reports: m.reports, source: m.source, at: Date.now(), seconds: m.seconds };
      writeJSON('reti.json', save); load();
      log('reti allenate in', m.seconds, 's —', m.reports.ticket.verdict, '|', m.reports.watch.verdict);
      emit({ type: 'fatto', seconds: m.seconds, reports: info().reports });
    } else emit(m);
  });
  worker.on('error', (e) => { log('addestramento fallito:', e.stack || e.message); emit({ type: 'errore', msg: e.message }); });
  worker.on('exit', () => { worker = null; });
  return true;
}

// ------------------------------------------------------------------ domanda 1: quanto dovrebbe costare?
export function fair(o) {
  if (!state.ticket) return null;
  const c = ticketContext({ ...o, seen: o.seen || today() }); if (!c) return null;
  const p = predictTicket(state.ticket, c), rep = state.reports?.ticket, meta = state.ticket.meta;
  let fairLin = null, pLin = null; const x = p.x;
  if (rep?.linear?.price) { const w = rep.linear.price; let z = w[x.length]; for (let i = 0; i < x.length; i++) z += w[i] * x[i]; fairLin = Math.exp(meta.mu + meta.sd * z); }
  if (rep?.linear?.drop) { const w = rep.linear.drop; let z = w[x.length]; for (let i = 0; i < x.length; i++) z += w[i] * x[i]; pLin = 1 / (1 + Math.exp(-z)); }
  const net = !!rep?.price?.promoted || fairLin == null;
  const value = net ? p.fair : fairLin;
  return { fair: Math.round(value), by: net ? 'rete' : 'modello lineare', fairNet: Math.round(p.fair), fairLinear: fairLin && Math.round(fairLin), pDrop: net ? p.pDrop : pLin ?? p.pDrop, why: attribution(state.ticket, x, TICKET.INPUTS, 1).slice(0, 5).map((a) => ({ name: a.name, effect: a.g > 0 ? 'alza' : 'abbassa', g: +a.g.toFixed(3) })) };
}

// ------------------------------------------------------------------ domanda 2: compro adesso o aspetto?
// s: { from, to, dep, hist: [{seen, price, stops, carriers}] }
export function verdict(s) {
  const h = s.hist; if (!h?.length) return null;
  const k = h.length - 1, last = h[k], ahead = dayNum(s.dep) - dayNum(last.seen), ctx = seriesContext(s);
  const d = dayNum(last.seen); let min30 = Infinity, max30 = 0; for (let j = k; j >= 0 && dayNum(h[j].seen) > d - 30; j--) { min30 = Math.min(min30, h[j].price); max30 = Math.max(max30, h[j].price); }
  const first7 = h.find((x) => dayNum(x.seen) >= d - 7), trend7 = first7 ? last.price / first7.price - 1 : 0;
  const fairNow = fairAt(state.ticket, s, ctx, last.seen, last.stops);
  const stats = { price: last.price, ahead, min30, max30, trend7, fair: fairNow && Math.round(fairNow), vsFair: fairNow ? last.price / fairNow - 1 : null, nObs: h.length };
  const rep = state.reports?.watch;
  let pDrop = null, chg = null, why = [];
  if (state.watch && h.length >= 4) {
    const f = seriesFeatures(h, k, { ...ctx, fair: fairNow }), o = out(state.watch, f.x);
    pDrop = o[0]; chg = o[1] * CHG_SCALE;
    why = attribution(state.watch, f.x, WATCH.INPUTS, 0).slice(0, 4).map((a) => ({ name: a.name, effect: a.g > 0 ? 'fa sperare in un calo' : 'spinge a comprare', g: +a.g.toFixed(3) }));
  }
  let decision, by;
  if (ahead <= 7) { decision = 'compra'; by = 'regola: mancano 7 giorni o meno, aspettare non conviene quasi mai'; }
  else if (rep?.promoted && pDrop != null) { decision = pDrop < rep.threshold ? 'compra' : 'aspetta'; by = `rete vedetta (soglia ${Math.round(rep.threshold * 100)}%)`; }
  else if (rep?.enough && rep.best === 'fissa') { decision = ahead <= rep.fixedDays ? 'compra' : 'aspetta'; by = `regola semplice: compra a ${rep.fixedDays} giorni dalla partenza`; }
  else if (rep?.enough && rep.best === 'minimo30') { decision = last.price <= min30 ? 'compra' : 'aspetta'; by = 'regola semplice: compra quando tocca il minimo del mese'; }
  else if (rep?.enough && rep.best === 'subito') { decision = 'compra'; by = 'regola semplice: comprare subito ha pagato meno di ogni attesa'; }
  else { decision = ahead <= (ctx.long ? 60 : 40) ? 'compra' : 'aspetta'; by = 'regola prudente: finestra tipica di prenotazione'; }
  return { decision, by, pDrop, expectedChange: chg, why, stats, netPromoted: !!rep?.promoted };
}

// le serie vere che la vedetta conosce: per la pagina della vedetta e per l'agente
export const knownSeries = () => realSeries(readObservations());
