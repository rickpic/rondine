// Rondine — i dati per le reti.
// Dalle osservazioni (vere o del mondo dimostrativo) alle matrici delle due reti, sempre in ordine di tempo:
// si studia sul passato, ci si ferma sulla validazione, si viene giudicati sul periodo più recente.
// Tra un periodo e l'altro c'è un vuoto di 14 giorni: l'etichetta "scende?" guarda 14 giorni avanti e senza
// il vuoto l'ultimo esempio di studio vedrebbe già il periodo di prova (lo stesso embargo di Vedetta).
'use strict';
import { TICKET, WATCH, seriesFeatures, seriesLabels, toTarget, idealMinutes, CHG_SCALE, predictTicket, HORIZON, DROP } from '../public/neural.mjs';
import { BY_IATA, km, HOME } from './airports.mjs';
import { peakness } from './hacks.mjs';
import * as world from './world.mjs';

const DAY = 864e5;
export const dayNum = (s) => Math.floor(Date.parse(String(s).slice(0, 10) + 'T00:00:00Z') / DAY);
const clip = (x, a, b) => (x < a ? a : x > b ? b : x);

// il contesto di un biglietto per la rete 1
export function ticketContext(o) {
  const A = BY_IATA.get(o.from), B = BY_IATA.get(o.to); if (!A || !B) return null;
  const d = km(A, B), ahead = dayNum(o.dep) - dayNum(o.seen); if (!(d > 50) || ahead < 0) return null;
  return { km: d, ahead, date: o.dep, stops: o.stops ?? 1, durRatio: o.durationMin ? o.durationMin / idealMinutes(d) : 1.3, ctype: o.ctype || 'fs', self: !!o.self, alt: !HOME.includes(o.from) && A.country === 'Italia', peak: peakness(o.dep), oneWay: o.oneWay !== false, region: B.region };
}

// Le etichette "scende?" per le osservazioni vere: servono almeno 3 sguardi nei 14 giorni dopo.
export function labelDrops(rows) {
  const by = new Map();
  for (const r of rows) { const k = `${r.from}|${r.to}|${r.dep}|${r.oneWay !== false}`; (by.get(k) || by.set(k, []).get(k)).push(r); }
  const last = rows.reduce((m, r) => (r.seen > m ? r.seen : m), '');
  for (const g of by.values()) {
    g.sort((a, b) => (a.seen < b.seen ? -1 : 1));
    for (let i = 0; i < g.length; i++) {
      if (g[i].drop != null && g[i].drop >= 0) continue;
      const d0 = dayNum(g[i].seen); if (d0 + HORIZON > dayNum(last)) { g[i].drop = -1; continue; }
      let m = Infinity, n = 0; for (let j = i + 1; j < g.length && dayNum(g[j].seen) <= d0 + HORIZON; j++) if (dayNum(g[j].seen) > d0) { m = Math.min(m, g[j].price); n++; }
      g[i].drop = n >= 3 ? (m < g[i].price * DROP ? 1 : 0) : -1;
    }
  }
  return rows;
}

function splitDays(days) {
  const lo = Math.min(...days), hi = Math.max(...days), span = hi - lo;
  return { lo, hi, vcut: lo + Math.round(span * .65), tcut: lo + Math.round(span * .82) };
}

// ------------------------------------------------------------------ rete 1
export function ticketDataset(rows) {
  const items = [];
  for (const r of rows) { const c = ticketContext(r); if (c && r.price > 0) items.push({ r, c, day: dayNum(r.seen) }); }
  items.sort((a, b) => a.day - b.day);
  const { vcut, tcut, lo, hi } = splitDays(items.map((i) => i.day));
  const keep = items.filter((i) => !((i.day >= vcut - HORIZON && i.day < vcut) || (i.day >= tcut - HORIZON && i.day < tcut)));
  const trainLp = keep.filter((i) => i.day < vcut).map((i) => Math.log(i.r.price));
  const mu = trainLp.reduce((s, v) => s + v, 0) / trainLp.length, sd = Math.sqrt(trainLp.reduce((s, v) => s + (v - mu) ** 2, 0) / trainLp.length) || 1;
  const n = keep.length, NIN = TICKET.LAYERS[0], X = new Float32Array(n * NIN), Y = new Float32Array(n * 2), routes = [], weeks = [];
  let vsplit = n, split = n;
  keep.forEach((it, k) => {
    X.set(TICKET.encode(it.c), k * NIN); Y[k * 2] = it.r.drop ?? -1; Y[k * 2 + 1] = toTarget(it.r.price, mu, sd);
    routes.push(`${it.r.from}|${it.r.to}`); weeks.push(Math.floor(it.day / 7));
    if (vsplit === n && it.day >= vcut) vsplit = k; if (split === n && it.day >= tcut) split = k;
  });
  return { X, Y, n, vsplit, split, routes, weeks, meta: { mu, sd, from: world.dateOf(lo), to: world.dateOf(hi), cutV: world.dateOf(vcut), cutT: world.dateOf(tcut), nRows: n, nDrop: keep.filter((i) => i.r.drop >= 0).length } };
}

// ------------------------------------------------------------------ rete 2
// series: [{ from, to, dep, hist: [{seen, price}] }]
export function seriesContext(s, ticketModel) {
  const A = BY_IATA.get(s.from), B = BY_IATA.get(s.to), d = A && B ? km(A, B) : 2000;
  return { dep: s.dep, long: d >= 4200, peak: peakness(s.dep), lc: (s.hist.at(-1)?.carriers || []).some((c) => ['FR', 'W6', 'U2', 'VY', 'V7', 'PC', 'HV', 'DY', 'EW', 'FZ', 'G9', 'AK', 'FD', 'VJ', '6E', '5J', 'JQ', 'FA'].includes(c)), km: d, region: B?.region || 'EU' };
}
export function fairAt(ticketModel, s, ctx, seen, stops) {
  if (!ticketModel) return null;
  const c = ticketContext({ from: s.from, to: s.to, dep: s.dep, seen, stops: stops ?? 1, ctype: ctx.lc ? 'lc' : 'fs', oneWay: true });
  return c ? predictTicket(ticketModel, c).fair : null;
}
export function watchDataset(series, ticketModel) {
  const items = [];
  for (const s of series) {
    if (s.hist.length < 8) continue;
    const ctx = seriesContext(s, ticketModel), last = s.hist.at(-1).seen;
    for (let t = 3; t < s.hist.length; t++) {
      const lab = seriesLabels(s.hist, t, last); if (!lab) continue;
      const f = seriesFeatures(s.hist, t, { ...ctx, fair: fairAt(ticketModel, s, ctx, s.hist[t].seen, s.hist[t].stops) });
      if (f.ahead < 1) continue;
      items.push({ x: f.x, lab, day: dayNum(s.hist[t].seen), key: `${s.from}|${s.to}|${s.dep}` });
    }
  }
  items.sort((a, b) => a.day - b.day);
  if (!items.length) return null;
  const { vcut, tcut, lo, hi } = splitDays(items.map((i) => i.day));
  const keep = items.filter((i) => !((i.day >= vcut - HORIZON && i.day < vcut) || (i.day >= tcut - HORIZON && i.day < tcut)));
  const n = keep.length, NIN = WATCH.LAYERS[0], X = new Float32Array(n * NIN), Y = new Float32Array(n * 2), weeks = [];
  let vsplit = n, split = n;
  keep.forEach((it, k) => { X.set(it.x, k * NIN); Y[k * 2] = it.lab.drop; Y[k * 2 + 1] = clip(it.lab.chg / CHG_SCALE, -.98, .98); weeks.push(Math.floor(it.day / 7)); if (vsplit === n && it.day >= vcut) vsplit = k; if (split === n && it.day >= tcut) split = k; });
  return { X, Y, n, vsplit, split, weeks, meta: { from: world.dateOf(lo), to: world.dateOf(hi), cutV: world.dateOf(vcut), cutT: world.dateOf(tcut), nRows: n, nSeries: series.length } };
}

// Le serie del mondo dimostrativo: voli con partenze sparse negli ultimi e nei prossimi mesi, guardati ogni giorno.
export function syntheticSeries({ n = 260, obs = world.TODAY() } = {}) {
  const today = dayNum(obs), out = [];
  const pairs = [['FCO', 'LGW'], ['CIA', 'STN'], ['FCO', 'BCN'], ['FCO', 'CDG'], ['NAP', 'AMS'], ['FCO', 'ATH'], ['BGY', 'KRK'], ['FCO', 'LIS'], ['CIA', 'BUD'], ['FCO', 'IST'],
    ['FCO', 'JFK'], ['FCO', 'BKK'], ['FCO', 'DXB'], ['FCO', 'HND'], ['FCO', 'GRU'], ['FCO', 'CUN'], ['FCO', 'NBO'], ['FCO', 'SYD'], ['MXP', 'JFK'], ['FCO', 'DEL'],
    ['IST', 'BKK'], ['LGW', 'JFK'], ['BCN', 'EZE'], ['DXB', 'MLE'], ['BKK', 'HKT'], ['FCO', 'RAK'], ['FCO', 'KEF'], ['FCO', 'TFS'], ['NAP', 'MLA'], ['FCO', 'SIN']];
  for (let i = 0; i < n; i++) {
    const [from, to] = pairs[i % pairs.length], dep = world.dateOf(today - 70 + Math.floor(((i * 7919) % 1000) / 1000 * 330));
    const days = Math.min(200, dayNum(dep) - (today - 260));
    const hist = world.history(from, to, dep, days, obs);
    if (hist.length >= 10) out.push({ from, to, dep, hist });
  }
  return out;
}

// Le serie vere: ogni volo visto almeno 8 volte, con il prezzo più basso di ogni giorno.
export function realSeries(rows) {
  const by = new Map();
  for (const r of rows) { if (r.oneWay === false) continue; const k = `${r.from}|${r.to}|${r.dep}`; let g = by.get(k); if (!g) by.set(k, (g = new Map())); const c = g.get(r.seen); if (!c || r.price < c.price) g.set(r.seen, r); }
  const out = [];
  for (const [k, g] of by) { if (g.size < 8) continue; const [from, to, dep] = k.split('|'); out.push({ from, to, dep, hist: [...g.values()].sort((a, b) => (a.seen < b.seen ? -1 : 1)).map((r) => ({ seen: r.seen, price: r.price, stops: r.stops, carriers: r.carriers || [] })) }); }
  return out;
}
