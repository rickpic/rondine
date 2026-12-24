// Rondine — la vedetta dei prezzi.
// Come Vedetta guarda le borse ogni minuto, questa guarda i voli che le chiedi di sorvegliare: ogni volta che passa
// salva il prezzo con il giorno in cui l'ha visto, e studia l'andamento nel tempo. Per ogni volo risponde a una
// domanda sola, compro adesso o aspetto, e dice chi ha deciso (la rete, se il giudice l'ha promossa, o la regola
// semplice che ha pagato meno). Studia anche la curva di prenotazione della rotta: quanti giorni prima della
// partenza il prezzo è stato più basso. Quando qualcosa cambia lascia un avviso, e su macOS una notifica.
'use strict';
import { execFile } from 'node:child_process';
import * as P from './providers/index.mjs';
import * as brain from './brain.mjs';
import * as world from './world.mjs';
import { readJSON, writeJSON, log, settings } from './store.mjs';
import { resolvePlace, cityOf, METROS, AIRPORTS } from './airports.mjs';
import { dayNum, realSeries } from './dataset.mjs';
import { readObservations } from './store.mjs';

const FILE = 'vedetta.json';
const today = () => new Date().toISOString().slice(0, 10);
const load = () => readJSON(FILE, { watches: [], alerts: [] });
const save = (s) => writeJSON(FILE, s);
const rep = (c) => (METROS[c] ? AIRPORTS.find((a) => a.metro === c).iata : c);
const BUCKETS = [[0, 7], [8, 14], [15, 21], [22, 30], [31, 45], [46, 60], [61, 90], [91, 120], [121, 150], [151, 200]];

// Quanto costava questo volo, rispetto al suo minimo, a seconda di quanti giorni mancavano alla partenza.
function curveFrom(series) {
  const by = BUCKETS.map(() => []);
  for (const s of series) {
    if (s.hist.length < 10) continue; const mi = Math.min(...s.hist.map((h) => h.price));
    for (const h of s.hist) { const a = dayNum(s.dep) - dayNum(h.seen), b = BUCKETS.findIndex(([lo, hi]) => a >= lo && a <= hi); if (b >= 0) by[b].push(h.price / mi); }
  }
  const med = (a) => { if (a.length < 3) return null; const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  const pts = BUCKETS.map(([lo, hi], i) => ({ lo, hi, rel: med(by[i]), n: by[i].length })).filter((p) => p.rel != null);
  if (pts.length < 4) return null;
  const best = pts.slice().sort((a, b) => a.rel - b.rel)[0];
  return { points: pts, best, series: series.length };
}
export function bookingCurve(w) {
  if (P.isDemo()) {
    const series = []; for (let k = -3; k <= 3; k++) { const dep = world.dateOf(dayNum(w.dep) + k * 7); series.push({ dep, hist: world.history(rep(w.from), rep(w.to), dep, 200, world.dateOf(Math.min(dayNum(today()), dayNum(dep)) + 0)) }); }
    // le partenze passate hanno la storia intera; quelle future solo fino a oggi
    return curveFrom(series);
  }
  const from = new Set(P.expand(w.from)), to = new Set(P.expand(w.to));
  return curveFrom(realSeries(readObservations()).filter((s) => from.has(s.from) && to.has(s.to)));
}

export function report(w) {
  const { hist, source, demo } = P.historyOf({ from: w.from, to: w.to, date: w.dep, days: 150 });
  const v = hist.length ? brain.verdict({ from: rep(w.from), to: rep(w.to), dep: w.dep, hist }) : null;
  return { ...w, fromName: cityOf(w.from), toName: cityOf(w.to), hist, source, demo, verdict: v, curve: bookingCurve(w), departed: w.dep < today() };
}

export function list() { const s = load(); return { watches: s.watches.map((w) => { const r = report(w); return { ...r, hist: r.hist.slice(-60) }; }), alerts: s.alerts.slice(-30).reverse() }; }
export function get(id) { const w = load().watches.find((x) => x.id === id); return w ? report(w) : null; }

export function add({ from = 'ROM', to, dep, below = null, note = '' }) {
  const a = resolvePlace(from), b = resolvePlace(to);
  if (!a || !b) throw new Error('Meta o partenza sconosciuta');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dep || '') || dep <= today()) throw new Error('Serve una data di partenza futura (AAAA-MM-GG)');
  const s = load(), id = `w${Date.now().toString(36)}`;
  const w = { id, from: a.code, to: b.code, dep, below: below ? +below : null, note, created: today(), lastCheck: null, last: null };
  s.watches.push(w); save(s); log('vedetta: sorveglio', w.from, '→', w.to, 'il', w.dep);
  check(w).catch((e) => log('vedetta', e.message));
  return report(w);
}
export function remove(id) { const s = load(); s.watches = s.watches.filter((w) => w.id !== id); save(s); return true; }

function notify(text) {
  if (process.platform !== 'darwin' || settings().notify === false) return;
  execFile('osascript', ['-e', `display notification ${JSON.stringify(text)} with title "Rondine"`], () => {});
}
// Un giro di guardia su un volo: prezzo nuovo (se ci sono fonti vere), verdetto, avvisi se qualcosa è cambiato.
export async function check(w) {
  if (w.dep < today()) return null;
  if (P.source() === 'claude') { try { const { priceToday } = await import('./research.mjs'); await priceToday({ from: w.from, to: w.to, date: w.dep }); } catch (e) { log('vedetta claude', e.message); } }
  else if (!P.isDemo()) await P.search({ from: w.from, to: w.to, date: w.dep, mode: 'confirm' });
  const r = report(w), v = r.verdict; if (!v) return r;
  const s = load(), cur = s.watches.find((x) => x.id === w.id); if (!cur) return r;
  const prev = cur.last, alerts = [], route = `${cityOf(w.from)} → ${cityOf(w.to)} del ${w.dep}`;
  if (prev && v.stats.price < prev.price * .93) alerts.push({ kind: 'calo', text: `${route}: sceso a ${v.stats.price} € (era ${prev.price} €)` });
  if (prev && prev.decision !== v.decision && v.decision === 'compra') alerts.push({ kind: 'compra', text: `${route}: è il momento di comprare a ${v.stats.price} € (${v.by})` });
  if (cur.below && v.stats.price <= cur.below && (!prev || prev.price > cur.below)) alerts.push({ kind: 'soglia', text: `${route}: ${v.stats.price} €, sotto la tua soglia di ${cur.below} €` });
  if (v.stats.vsFair != null && v.stats.vsFair < -.3 && (!prev || prev.vsFair == null || prev.vsFair >= -.3)) alerts.push({ kind: 'affare', text: `${route}: ${v.stats.price} € è il ${Math.round(-v.stats.vsFair * 100)}% sotto il prezzo giusto stimato` });
  cur.last = { price: v.stats.price, decision: v.decision, vsFair: v.stats.vsFair, at: today() }; cur.lastCheck = Date.now();
  for (const a of alerts) { s.alerts.push({ ...a, at: Date.now(), watch: w.id }); notify(a.text); log('vedetta avviso:', a.text); }
  s.alerts = s.alerts.slice(-200); save(s);
  return r;
}

// Il giro di guardia: con fonti vere ogni N ore per volo (per non consumare le ricerche), nel mondo dimostrativo
// basta ricalcolare il verdetto una volta al giorno.
let timer = null;
export function start({ everyHours = 12 } = {}) {
  const tick = async () => {
    const s = load(), demo = P.isDemo();
    for (const w of s.watches) {
      const due = !w.lastCheck || Date.now() - w.lastCheck > (demo || P.source() === 'claude' ? 24 : everyHours) * 36e5;   // con il tuo Claude una volta al giorno, per non consumare il piano
      if (due) try { await check(w); } catch (e) { log('vedetta errore', w.id, e.message); }
    }
  };
  setTimeout(tick, 8000); timer = setInterval(tick, 15 * 6e4);
}
export const stop = () => clearInterval(timer);
