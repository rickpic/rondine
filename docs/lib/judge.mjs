// Rondine — il giudice.
// Come in Vedetta, la rete non decide niente finché non batte chi è più semplice su un periodo che non ha mai visto.
//   Rete 1 contro: una regressione lineare sugli stessi sensi, e la mediana della rotta.
//   Rete 2 contro: le regole che usa chiunque ("compra subito", "compra a N giorni dalla partenza",
//   "compra quando tocca il minimo del mese"), in una simulazione d'acquisto su voli già partiti.
// Il verdetto si regge su un bootstrap a blocchi di settimane: serve almeno il 90% di probabilità di essere
// davvero migliore, altrimenti decide il modello semplice e il sito lo dice.
'use strict';
import { forward, SCALE, CHG_SCALE, HORIZON, seriesFeatures, out } from '../public/neural.mjs';
import { seriesContext, fairAt, dayNum } from './dataset.mjs';

const clip = (x, a, b) => (x < a ? a : x > b ? b : x);
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

// ------------------------------------------------------------------ modelli semplici
function solve(A, b) {   // eliminazione di Gauss con pivot
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]]; const v = M[c][c] || 1e-12;
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / v; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / (M[i][i] || 1e-12));
}
// regressione lineare con ridge, sui sensi + costante
export function ridge(X, y, idx, nin, lambda = 1) {
  const d = nin + 1, A = Array.from({ length: d }, () => new Float64Array(d)), b = new Float64Array(d);
  for (const k of idx) { const o = k * nin; for (let i = 0; i < d; i++) { const xi = i < nin ? X[o + i] : 1; b[i] += xi * y[k]; for (let j = 0; j < d; j++) A[i][j] += xi * (j < nin ? X[o + j] : 1); } }
  for (let i = 0; i < nin; i++) A[i][i] += lambda;
  return solve(A.map((r) => Array.from(r)), Array.from(b));
}
export const linPredict = (w, X, k, nin) => { let s = w[nin]; for (let i = 0; i < nin; i++) s += w[i] * X[k * nin + i]; return s; };
// regressione logistica con IRLS e ridge
export function logistic(X, y, idx, nin, lambda = 1, iters = 12) {
  const d = nin + 1; let w = new Array(d).fill(0);
  for (let it = 0; it < iters; it++) {
    const H = Array.from({ length: d }, () => new Float64Array(d)), g = new Float64Array(d);
    for (const k of idx) {
      const o = k * nin; let z = w[nin]; for (let i = 0; i < nin; i++) z += w[i] * X[o + i];
      const p = 1 / (1 + Math.exp(-z)), r = p * (1 - p), e = p - y[k];
      for (let i = 0; i < d; i++) { const xi = i < nin ? X[o + i] : 1; g[i] += e * xi; for (let j = 0; j < d; j++) H[i][j] += r * xi * (j < nin ? X[o + j] : 1); }
    }
    for (let i = 0; i < nin; i++) { H[i][i] += lambda; g[i] += lambda * w[i]; }
    const step = solve(H.map((r) => Array.from(r)), Array.from(g)); w = w.map((v, i) => v - step[i]);
  }
  return w;
}
export const logPredict = (w, X, k, nin) => 1 / (1 + Math.exp(-linPredict(w, X, k, nin)));
function aucOf(pr) {
  const P = pr.filter((p) => p[1] === 1).length, N = pr.length - P; if (!P || !N) return null;
  const s = pr.slice().sort((a, b) => a[0] - b[0]); let sum = 0;
  for (let i = 0; i < s.length;) { let j = i; while (j < s.length && s[j][0] === s[i][0]) j++; const avg = (i + j + 1) / 2; for (let k = i; k < j; k++) if (s[k][1] === 1) sum += avg; i = j; }
  return (sum - P * (P + 1) / 2) / (P * N);
}
// bootstrap a blocchi: quanto è probabile che A abbia davvero un errore medio più basso di B
function blockBootstrap(errA, errB, blocks, reps = 600, seed = 7) {
  const by = new Map(); errA.forEach((e, i) => { const b = blocks[i]; let g = by.get(b); if (!g) by.set(b, (g = [0, 0, 0])); g[0] += e; g[1] += errB[i]; g[2]++; });
  const G = [...by.values()], r = rng(seed); if (G.length < 3) return null;
  let wins = 0; for (let k = 0; k < reps; k++) { let a = 0, b = 0, n = 0; for (let j = 0; j < G.length; j++) { const g = G[Math.floor(r() * G.length)]; a += g[0]; b += g[1]; n += g[2]; } if (a / n < b / n) wins++; }
  return wins / reps;
}
const pct = (lnErr) => (Math.exp(lnErr) - 1) * 100;

// ------------------------------------------------------------------ rete 1: il prezzo giusto
export function judgeTicket(ds, model) {
  const { X, Y, n, vsplit, split, routes, weeks, meta } = ds, nin = model.L[0];
  const train = [], test = []; for (let k = 0; k < vsplit; k++) train.push(k); for (let k = split; k < n; k++) test.push(k);
  const zY = new Float64Array(n), dY = new Float64Array(n); for (let k = 0; k < n; k++) { zY[k] = SCALE * Math.atanh(clip(Y[k * 2 + 1], -.98, .98)); dY[k] = Y[k * 2]; }
  const wLin = ridge(X, zY, train, nin, 2);
  const trainDrop = train.filter((k) => dY[k] >= 0), wLog = trainDrop.length > 50 ? logistic(X, dY, trainDrop, nin, 2) : null;
  const med = new Map(); { const g = new Map(); for (const k of train) (g.get(routes[k]) || g.set(routes[k], []).get(routes[k])).push(zY[k]); for (const [r, a] of g) { a.sort((x, y) => x - y); med.set(r, a[Math.floor(a.length / 2)]); } }
  const eNet = [], eLin = [], eMed = [], blocks = [], prNet = [], prLog = []; let pos = 0, nd = 0, bNet = 0, bLog = 0, bBase = 0;
  for (const k of test) {
    const o = out(model, X.subarray(k * nin, (k + 1) * nin)), z = zY[k], sd = meta.sd;
    const zNet = SCALE * Math.atanh(clip(o[1], -.98, .98)), zLin = linPredict(wLin, X, k, nin), zMed = med.has(routes[k]) ? med.get(routes[k]) : zLin;
    eNet.push(Math.abs(zNet - z) * sd); eLin.push(Math.abs(zLin - z) * sd); eMed.push(Math.abs(zMed - z) * sd); blocks.push(weeks[k]);
    if (dY[k] >= 0) { nd++; pos += dY[k]; prNet.push([o[0], dY[k]]); bNet += (o[0] - dY[k]) ** 2; if (wLog) { const p = logPredict(wLog, X, k, nin); prLog.push([p, dY[k]]); bLog += (p - dY[k]) ** 2; } }
  }
  const base = nd ? pos / nd : null; if (nd) for (const k of test) if (dY[k] >= 0) bBase += (dY[k] - base) ** 2;
  const mean = (a) => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length);
  const mNet = mean(eNet), mLin = mean(eLin), mMed = mean(eMed), best = Math.min(mLin, mMed), bestName = mLin <= mMed ? 'lineare' : 'mediana della rotta';
  const pBetter = blockBootstrap(eNet, mLin <= mMed ? eLin : eMed, blocks);
  const promoted = pBetter != null && pBetter >= .9 && pct(best) - pct(mNet) >= .5;
  return {
    nTrain: train.length, nTest: test.length, testFrom: meta.cutT, data: meta,
    price: { rete: pct(mNet), lineare: pct(mLin), mediana: pct(mMed), avversario: bestName, pBetter, promoted },
    drop: nd ? { n: nd, base, rete: { auc: aucOf(prNet), brier: bNet / nd }, logistica: wLog ? { auc: aucOf(prLog), brier: bLog / nd } : null, ingenuo: { brier: bBase / nd } } : null,
    linear: { price: wLin, drop: wLog },
    verdict: promoted ? `La rete sbaglia il prezzo giusto del ${pct(mNet).toFixed(1)}% in media sul periodo di prova, contro il ${pct(best).toFixed(1)}% del modello ${bestName}: probabilità di essere davvero migliore ${Math.round(pBetter * 100)}%. Decide la rete.`
      : `La rete (${pct(mNet).toFixed(1)}% di errore medio) non batte con abbastanza sicurezza il modello ${bestName} (${pct(best).toFixed(1)}%)${pBetter != null ? `: probabilità ${Math.round(pBetter * 100)}%, ne serve il 90` : ''}. Decide il modello ${bestName}.`,
  };
}

// ------------------------------------------------------------------ rete 2: quando comprare
// Simula una vedetta che inizia a guardare un volo a 150, 90, 60 o 30 giorni dalla partenza e deve comprare entro
// 3 giorni dalla partenza. Rimpianto = quanto hai pagato in più del prezzo più basso che si poteva prendere.
const STARTS = [150, 90, 60, 30];
const FIXED = [120, 90, 75, 60, 45, 30, 21, 14];
function trials(series) {
  const out = [];
  for (const s of series) {
    const end = s.hist.findLastIndex((h) => dayNum(s.dep) - dayNum(h.seen) >= 3); if (end < 0) continue;
    if (dayNum(s.dep) - dayNum(s.hist[end].seen) > 6) continue;   // il volo non è ancora vicino alla partenza: la storia è incompleta
    for (const a0 of STARTS) {
      const st = s.hist.findIndex((h) => dayNum(s.dep) - dayNum(h.seen) <= a0); if (st < 3 || st >= end) continue;
      if (dayNum(s.dep) - dayNum(s.hist[st].seen) < a0 - 10) continue;
      let oracle = Infinity; for (let k = st; k <= end; k++) oracle = Math.min(oracle, s.hist[k].price);
      out.push({ s, st, end, a0, oracle, depDay: dayNum(s.dep) });
    }
  }
  return out;
}
function run(t, rule) { for (let k = t.st; k <= t.end; k++) if (k === t.end || rule(t, k)) return t.s.hist[k].price / t.oracle - 1; }
const rules = {
  subito: () => () => true,
  fissa: (A) => (t, k) => t.depDay - dayNum(t.s.hist[k].seen) <= A,
  minimo30: () => (t, k) => { const d = dayNum(t.s.hist[k].seen); let m = Infinity; for (let j = k - 1; j >= 0 && dayNum(t.s.hist[j].seen) >= d - 30; j--) m = Math.min(m, t.s.hist[j].price); return t.s.hist[k].price <= m; },
};
export function watchProb(watchModel, ticketModel, s, k, ctx = seriesContext(s)) {
  const f = seriesFeatures(s.hist, k, { ...ctx, fair: fairAt(ticketModel, s, ctx, s.hist[k].seen, s.hist[k].stops) });
  const o = out(watchModel, f.x); return { pDrop: o[0], chg: o[1] * CHG_SCALE, x: f.x };
}
export function judgeWatch(series, watchModel, ticketModel) {
  const all = trials(series); if (all.length < 20) return { enough: false, nTrials: all.length, verdict: `Servono almeno 20 voli seguiti fino alla partenza per giudicare la vedetta: ne ho ${all.length}. Finché non bastano, decide la regola semplice.` };
  all.sort((a, b) => a.depDay - b.depDay);
  const cut = Math.floor(all.length * .6), tr = all.slice(0, cut), te = all.slice(cut);
  const cache = new Map(), P = (t, k) => { const key = t.s.dep + t.s.from + t.s.to + k; if (!cache.has(key)) cache.set(key, watchProb(watchModel, ticketModel, t.s, k).pDrop); return cache.get(key); };
  const mean = (a) => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length);
  // si scelgono soglia e giorni sul periodo di studio, si giudica sul periodo di prova
  let bestA = 45, bestAR = Infinity; for (const A of FIXED) { const r = mean(tr.map((t) => run(t, rules.fissa(A)))); if (r < bestAR) { bestAR = r; bestA = A; } }
  let bestTh = .5, bestThR = Infinity; for (const th of [.25, .3, .35, .4, .45, .5, .55, .6]) { const r = mean(tr.map((t) => run(t, (tt, k) => P(tt, k) < th))); if (r < bestThR) { bestThR = r; bestTh = th; } }
  const res = {
    subito: te.map((t) => run(t, rules.subito())), fissa: te.map((t) => run(t, rules.fissa(bestA))),
    minimo30: te.map((t) => run(t, rules.minimo30())), rete: te.map((t) => run(t, (tt, k) => P(tt, k) < bestTh)),
  };
  const avg = Object.fromEntries(Object.entries(res).map(([k, v]) => [k, mean(v) * 100]));
  const simple = ['subito', 'fissa', 'minimo30'].sort((a, b) => avg[a] - avg[b])[0];
  const pBetter = blockBootstrap(res.rete, res[simple], te.map((t) => Math.floor(t.depDay / 7)));
  const promoted = pBetter != null && pBetter >= .9 && avg[simple] - avg.rete >= .5;
  const names = { subito: 'compra subito', fissa: `compra a ${bestA} giorni dalla partenza`, minimo30: 'compra quando tocca il minimo del mese', rete: 'la rete vedetta' };
  return {
    enough: true, nTrials: all.length, nTest: te.length, threshold: bestTh, fixedDays: bestA, regret: avg, names, best: simple, pBetter, promoted,
    verdict: promoted ? `Sui voli di prova la rete vedetta paga in media il ${avg.rete.toFixed(1)}% sopra il prezzo più basso possibile, contro il ${avg[simple].toFixed(1)}% di "${names[simple]}". Probabilità di essere davvero migliore ${Math.round(pBetter * 100)}%. Decide la rete.`
      : `La rete vedetta (${avg.rete.toFixed(1)}% sopra il minimo) non batte con abbastanza sicurezza "${names[simple]}" (${avg[simple].toFixed(1)}%)${pBetter != null ? `: probabilità ${Math.round(pBetter * 100)}%` : ''}. Decide la regola "${names[simple]}".`,
  };
}
