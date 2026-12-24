// Rondine — le reti neurali.
// Stessa famiglia della rete di Vedetta: percettroni scritti da zero, tanh negli strati nascosti, Adam, rumore sugli
// ingressi, arresto sul periodo di validazione e giudizio finale su un periodo che non hanno mai visto.
// Due reti:
//   · Biglietto: 26 sensi → 48 → 24 → 2. Dal volo (distanza, data, anticipo, scali, compagnia, trucco usato) stima
//     il prezzo giusto e la probabilità generica che aspettando due settimane il prezzo scenda.
//   · Vedetta: 16 sensi → 24 → 12 → 2. Guarda l'andamento di un prezzo nel tempo (tendenza, minimi, volatilità,
//     offerte lampo, distanza dal prezzo giusto) e stima se scenderà nei prossimi 14 giorni e di quanto.
// Lo stesso file gira nel server (Node) e nel browser: niente dipendenze, niente DOM.

export const REGION_IDS = ['EU', 'ME', 'AF', 'AS', 'NA', 'LA', 'OC'];
const REGION_NAME = { EU: 'Europa', ME: 'Medio Oriente e Nord Africa', AF: 'Africa', AS: 'Asia', NA: 'Nord America', LA: 'America Latina', OC: 'Oceania' };
const DOW = ['lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica'];
export const HORIZON = 14;     // giorni: "se aspetti due settimane, scende?"
export const DROP = .95;       // "scende" = almeno il 5% sotto il prezzo di oggi
const clip = (x, a, b) => (x < a ? a : x > b ? b : x);
const DAY = 864e5;
const dayNum = (s) => Math.floor(Date.parse(String(s).slice(0, 10) + 'T00:00:00Z') / DAY);
function season(date) { const d = new Date(date + 'T00:00:00Z'), doy = (d - Date.UTC(d.getUTCFullYear(), 0, 1)) / DAY, a = 2 * Math.PI * doy / 365.25; return [Math.sin(a), Math.cos(a), (d.getUTCDay() + 6) % 7]; }
const mkInputs = (arr) => arr.map(([id, name, group]) => ({ id, name, group }));

// ------------------------------------------------------------------ rete 1: il biglietto
const TICKET_INPUTS = mkInputs([
  ['km', 'Distanza', 'rotta'], ['anticipo', 'Giorni di anticipo', 'quando'], ['stag-s', 'Stagione (seno)', 'quando'], ['stag-c', 'Stagione (coseno)', 'quando'],
  ...DOW.map((d) => ['dow-' + d.slice(0, 3), 'Parte di ' + d, 'quando']),
  ['scali', 'Scali', 'volo'], ['durata', 'Durata rispetto al diretto', 'volo'], ['lc', 'Low cost', 'volo'], ['lh', 'Low cost a lungo raggio', 'volo'],
  ['fai-da-te', 'Biglietti separati', 'trucco'], ['alt', 'Parte da un altro aeroporto', 'trucco'], ['picco', 'Festività italiane', 'quando'], ['sola', 'Sola andata', 'volo'],
  ...REGION_IDS.map((r) => ['reg-' + r, 'Meta in ' + REGION_NAME[r], 'rotta']),
]);
export const idealMinutes = (km) => km / 800 * 60 + 40;
// o: { km, ahead, date, stops, durRatio, ctype: 'lc'|'lh'|'fs'|'mix', self, alt, peak, oneWay, region }
function encodeTicket(o) {
  const x = new Float32Array(TICKET_INPUTS.length); let i = 0; const [s, c, dow] = season(o.date);
  x[i++] = clip((Math.log(Math.max(100, o.km)) - 7.5) / 1.2, -2.5, 2.5);
  x[i++] = clip((Math.log1p(Math.max(0, o.ahead)) - 3.8) / 1.0, -2.5, 2.5);
  x[i++] = s; x[i++] = c;
  for (let k = 0; k < 7; k++) x[i++] = k === dow ? 1 : 0;
  x[i++] = Math.min(2, o.stops || 0) / 2;
  x[i++] = clip(((o.durRatio || 1.2) - 1.3) / .8, -1, 2);
  x[i++] = o.ctype === 'lc' ? 1 : o.ctype === 'mix' ? .5 : 0;
  x[i++] = o.ctype === 'lh' ? 1 : 0;
  x[i++] = o.self ? 1 : 0;
  x[i++] = o.alt ? 1 : 0;
  x[i++] = clip(o.peak || 0, 0, 1);
  x[i++] = o.oneWay === false ? 0 : 1;
  for (const r of REGION_IDS) x[i++] = o.region === r ? 1 : 0;
  return x;
}
export const SCALE = 2.5;
export const TICKET = { id: 'biglietto', name: 'Prezzo giusto', INPUTS: TICKET_INPUTS, LAYERS: [TICKET_INPUTS.length, 128, 96, 48, 2], encode: encodeTicket, outputs: ['Scende se aspetti', 'Prezzo giusto'] };

// ------------------------------------------------------------------ rete 2: la vedetta
const WATCH_INPUTS = mkInputs([
  ['anticipo', 'Giorni alla partenza', 'quando'], ['lungo', 'Lungo raggio', 'rotta'], ['giusto', 'Prezzo contro prezzo giusto', 'prezzo'],
  ['m7', 'Contro la media di 7 giorni', 'andamento'], ['min30', 'Contro il minimo di 30 giorni', 'andamento'], ['max30', 'Contro il massimo di 30 giorni', 'andamento'],
  ['pend7', 'Tendenza a 7 giorni', 'andamento'], ['pend21', 'Tendenza a 21 giorni', 'andamento'], ['vol', 'Nervosismo a 14 giorni', 'andamento'],
  ['dal-min', 'Giorni dall\'ultimo minimo', 'andamento'], ['lampo', 'Offerta lampo nell\'ultimo mese', 'andamento'], ['picco', 'Festività italiane', 'quando'],
  ['lc', 'Low cost', 'volo'], ['stag-s', 'Stagione (seno)', 'quando'], ['stag-c', 'Stagione (coseno)', 'quando'], ['storia', 'Quanta storia c\'è', 'prezzo'],
]);
// Dai prezzi visti (ordinati per giorno) ai sensi della vedetta al giorno t. hist: [{seen, price}], ctx: { dep, long, fair, peak, lc }
export function seriesFeatures(hist, t, ctx) {
  const p = hist[t].price, lp = Math.log(p), day = dayNum(hist[t].seen);
  const win = (n) => { const out = []; for (let k = t; k >= 0 && dayNum(hist[k].seen) > day - n; k--) out.push(hist[k]); return out; };
  const w7 = win(7), w21 = win(21), w30 = win(30), w14 = win(14);
  const mean = (a) => a.reduce((s, h) => s + Math.log(h.price), 0) / a.length;
  const slope = (a) => { if (a.length < 3) return 0; const xs = a.map((h) => dayNum(h.seen) - day), ys = a.map((h) => Math.log(h.price)), mx = xs.reduce((s, v) => s + v, 0) / xs.length, my = ys.reduce((s, v) => s + v, 0) / ys.length; let n = 0, d = 0; xs.forEach((x, i) => { n += (x - mx) * (ys[i] - my); d += (x - mx) ** 2; }); return d ? n / d : 0; };
  let vol = 0; for (let k = 1; k < w14.length; k++) vol += (Math.log(w14[k - 1].price) - Math.log(w14[k].price)) ** 2; vol = Math.sqrt(vol / Math.max(1, w14.length - 1));
  let mi = Infinity, miDay = day, ma = 0, flash = 0;
  for (const h of w30) { if (h.price < mi) { mi = h.price; miDay = dayNum(h.seen); } ma = Math.max(ma, h.price); }
  for (let k = 1; k < w30.length; k++) if (w30[k - 1].price < w30[k].price * .85) flash = 1;   // w30 va dal più recente al più vecchio
  const ahead = dayNum(ctx.dep) - day, [s, c] = season(ctx.dep);
  return {
    ahead, x: Float32Array.from([
      clip((Math.log1p(Math.max(0, ahead)) - 3.8) / 1.0, -2.5, 2.5), ctx.long ? 1 : 0, ctx.fair ? clip(Math.log(p / ctx.fair) * 3, -2, 2) : 0,
      clip((lp - mean(w7)) * 8, -2, 2), clip(Math.log(p / mi) * 6, 0, 3), clip(Math.log(p / ma) * 6, -3, 0),
      clip(slope(w7) * 40, -2, 2), clip(slope(w21) * 60, -2, 2), clip(vol * 15, 0, 3), clip((day - miDay) / 15, 0, 2), flash,
      clip(ctx.peak || 0, 0, 1), ctx.lc ? 1 : 0, s, c, clip(Math.log1p(t) / 4, 0, 1.5),
    ]),
  };
}
// le etichette: nei 14 giorni dopo il giorno t il prezzo scende di almeno il 5%? E di quanto cambia il minimo?
export function seriesLabels(hist, t, lastSeen) {
  const day = dayNum(hist[t].seen); if (day + HORIZON > dayNum(lastSeen)) return null;
  let m = Infinity; for (let k = t + 1; k < hist.length && dayNum(hist[k].seen) <= day + HORIZON; k++) m = Math.min(m, hist[k].price);
  if (!isFinite(m)) return null;
  return { drop: m < hist[t].price * DROP ? 1 : 0, chg: Math.log(m / hist[t].price) };
}
export const CHG_SCALE = .3;
export const WATCH = { id: 'vedetta', name: 'Vedetta', INPUTS: WATCH_INPUTS, LAYERS: [WATCH_INPUTS.length, 64, 48, 24, 2], outputs: ['Scende nei prossimi 14 giorni', 'Variazione attesa'] };

// ------------------------------------------------------------------ il percettrone, uguale per le due reti
// model: { L: [n0, n1, ...], W: [Float32Array], b: [Float32Array], meta }
export function forward(m, x) {
  const L = m.L, NL = L.length - 1, acts = [x]; let a = x;
  for (let l = 0; l < NL; l++) {
    const nIn = L[l], nOut = L[l + 1], W = m.W[l], b = m.b[l], o = new Float32Array(nOut);
    for (let j = 0; j < nOut; j++) { let s = b[j]; for (let i = 0; i < nIn; i++) s += a[i] * W[i * nOut + j]; o[j] = l < NL - 1 ? Math.tanh(s) : (j === 0 ? 1 / (1 + Math.exp(-s)) : Math.tanh(s)); }
    acts.push(o); a = o;
  }
  return acts;
}
export const out = (m, x) => { const a = forward(m, x); return a[a.length - 1]; };
export const toTarget = (price, mu, sd) => clip((Math.log(price) - mu) / sd / SCALE, -.98, .98);
export const fromTarget = (t, mu, sd) => Math.exp(mu + sd * SCALE * Math.atanh(clip(t, -.98, .98)));
export function predictTicket(m, o) { const x = TICKET.encode(o), acts = forward(m, x), y = acts[acts.length - 1]; return { pDrop: y[0], fair: fromTarget(y[1], m.meta.mu, m.meta.sd), x, acts }; }
// quanto ogni senso ha spinto un'uscita: differenza finita × ingresso, come in Vedetta
export function attribution(m, x, inputs, k = 1) {
  const base = out(m, x)[k], res = [];
  for (let i = 0; i < x.length; i++) { if (!x[i]) continue; const xx = Float32Array.from(x); xx[i] += .05; res.push({ i, id: inputs[i].id, name: inputs[i].name, g: (out(m, xx)[k] - base) / .05 * x[i] }); }
  return res.sort((a, b) => Math.abs(b.g) - Math.abs(a.g));
}
export const params = (L) => L.slice(1).reduce((s, n, i) => s + n * L[i] + n, 0);
export const serialize = (m) => ({ L: m.L, W: m.W.map((w) => Array.from(w)), b: m.b.map((w) => Array.from(w)), meta: m.meta });
export const deserialize = (j, spec) => (j && JSON.stringify(j.L) === JSON.stringify(spec.LAYERS) ? { L: j.L, W: j.W.map((w) => Float32Array.from(w)), b: j.b.map((w) => Float32Array.from(w)), meta: j.meta } : null);

// ------------------------------------------------------------------ l'addestramento
// X: Float32Array(n·nin); Y: Float32Array(n·2) = [scende 0/1 oppure −1 se non si sa ancora, seconda uscita in scala tanh]
// Righe ordinate nel tempo: [0, vsplit) studio, [vsplit, split) validazione, [split, n) prova.
function rnd(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
export function train({ L, X, Y, n, vsplit, split, epochs = 24, lr = .0015, l2 = 4e-4, bs = 128, noise = .12, seed = 20101, wDrop = 1, wReg = 1 }, onEpoch) {
  const NL = L.length - 1, r = rnd(seed), rand = rnd(seed + 1), nin = L[0];
  const W = [], b = [], mW = [], vW = [], mb = [], vb = [];
  for (let l = 0; l < NL; l++) { const k = L[l] * L[l + 1], s = Math.sqrt(1 / L[l]); const w = new Float32Array(k); for (let i = 0; i < k; i++) w[i] = (r() * 2 - 1) * s * 1.7; W.push(w); b.push(new Float32Array(L[l + 1])); mW.push(new Float32Array(k)); vW.push(new Float32Array(k)); mb.push(new Float32Array(L[l + 1])); vb.push(new Float32Array(L[l + 1])); }
  const m = { L, W, b }; let step = 0;
  const NX = new Float32Array(nin);
  function epoch(idx) {
    for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); const t = idx[i]; idx[i] = idx[j]; idx[j] = t; }
    let loss = 0; const gW = W.map((w) => new Float32Array(w.length)), gb = b.map((v) => new Float32Array(v.length));
    for (let s = 0; s < idx.length; s += bs) {
      gW.forEach((g) => g.fill(0)); gb.forEach((g) => g.fill(0));
      const end = Math.min(idx.length, s + bs), mm = end - s;
      for (let q = s; q < end; q++) {
        const k = idx[q]; for (let i = 0; i < nin; i++) NX[i] = X[k * nin + i] + (noise ? (rand() * 2 - 1) * noise : 0);
        const a = forward(m, NX), o = a[NL], yd = Y[k * 2], yr = Y[k * 2 + 1];
        let d = new Float32Array(2);
        if (yd >= 0) { const p = clip(o[0], 1e-6, 1 - 1e-6); loss += -wDrop * (yd * Math.log(p) + (1 - yd) * Math.log(1 - p)); d[0] = wDrop * (o[0] - yd); }
        if (yr > -2) { loss += wReg * .5 * (o[1] - yr) ** 2; d[1] = wReg * (o[1] - yr) * (1 - o[1] * o[1]); }
        for (let l = NL - 1; l >= 0; l--) {
          const nI = L[l], nO = L[l + 1], inp = a[l], w = W[l], gw = gW[l], dn = new Float32Array(nI);
          for (let j = 0; j < nO; j++) { const dj = d[j]; if (!dj) continue; gb[l][j] += dj; for (let i = 0; i < nI; i++) { gw[i * nO + j] += inp[i] * dj; dn[i] += w[i * nO + j] * dj; } }
          if (l > 0) { for (let i = 0; i < nI; i++) dn[i] *= (1 - inp[i] * inp[i]); d = dn; }
        }
      }
      step++; const b1 = .9, b2 = .999, c1 = 1 - b1 ** step, c2 = 1 - b2 ** step;
      for (let l = 0; l < NL; l++) {
        const w = W[l], g = gW[l], m1 = mW[l], v1 = vW[l];
        for (let i = 0; i < w.length; i++) { const gi = g[i] / mm + l2 * w[i]; m1[i] = b1 * m1[i] + (1 - b1) * gi; v1[i] = b2 * v1[i] + (1 - b2) * gi * gi; w[i] -= lr * (m1[i] / c1) / (Math.sqrt(v1[i] / c2) + 1e-8); }
        const bb = b[l], gg = gb[l], m2 = mb[l], v2 = vb[l];
        for (let i = 0; i < bb.length; i++) { const gi = gg[i] / mm; m2[i] = b1 * m2[i] + (1 - b1) * gi; v2[i] = b2 * v2[i] + (1 - b2) * gi * gi; bb[i] -= lr * (m2[i] / c1) / (Math.sqrt(v2[i] / c2) + 1e-8); }
      }
    }
    return loss / idx.length;
  }
  const trainIdx = Array.from({ length: vsplit }, (_, i) => i);
  let best = null, bestLoss = Infinity; const hist = [];
  for (let ep = 1; ep <= epochs; ep++) {
    const tl = epoch(trainIdx);
    const va = evaluate(m, X, Y, vsplit, split), te = evaluate(m, X, Y, split, n);
    hist.push({ ep, train: tl, val: va.loss, test: te.loss, mae: te.mae, auc: te.auc });
    if (va.loss < bestLoss) { bestLoss = va.loss; best = { ep, W: W.map((w) => Float32Array.from(w)), b: b.map((v) => Float32Array.from(v)) }; }
    onEpoch?.({ ep, epochs, hist, val: va, test: te });
  }
  return { L, W: best.W, b: best.b, bestEpoch: best.ep, hist };
}

// errore medio sulla seconda uscita (in scala tanh invertita), Brier e AUC sulla prima
export function evaluate(m, X, Y, from, to) {
  const nin = m.L[0]; let n = 0, loss = 0, ae = 0, nr = 0, nw = 0, brier = 0, pos = 0; const pr = [];
  for (let k = from; k < to; k++) {
    const a = out(m, X.subarray(k * nin, (k + 1) * nin)), yd = Y[k * 2], yr = Y[k * 2 + 1];
    n++;
    if (yr > -2) { nr++; loss += .5 * (a[1] - yr) ** 2; ae += Math.abs(Math.atanh(clip(a[1], -.98, .98)) - Math.atanh(clip(yr, -.98, .98))); }
    if (yd >= 0) { nw++; brier += (a[0] - yd) ** 2; pos += yd; pr.push([a[0], yd]); const p = clip(a[0], 1e-6, 1 - 1e-6); loss += -(yd * Math.log(p) + (1 - yd) * Math.log(1 - p)); }
  }
  return { n, loss: loss / Math.max(1, n), mae: nr ? ae / nr : null, brier: nw ? brier / nw : null, base: nw ? pos / nw : null, auc: auc(pr), nDrop: nw };
}
export function auc(pr) {
  const P = pr.filter((p) => p[1] === 1).length, N = pr.length - P; if (!P || !N) return null;
  const s = pr.slice().sort((a, b) => a[0] - b[0]); let sum = 0;
  for (let i = 0; i < s.length;) { let j = i; while (j < s.length && s[j][0] === s[i][0]) j++; const avg = (i + j + 1) / 2; for (let k = i; k < j; k++) if (s[k][1] === 1) sum += avg; i = j; }
  return (sum - P * (P + 1) / 2) / (P * N);
}
