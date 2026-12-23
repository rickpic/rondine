// Rondine — l'addestramento, in un thread separato perché il server continui a rispondere.
'use strict';
import { parentPort, workerData } from 'node:worker_threads';
import { TICKET, WATCH, train, serialize } from '../public/neural.mjs';
import * as world from './world.mjs';
import { ticketDataset, watchDataset, syntheticSeries, realSeries, labelDrops } from './dataset.mjs';
import { judgeTicket, judgeWatch } from './judge.mjs';

const { source, observations = [], epochs = 20 } = workerData;
const post = (m) => parentPort.postMessage(m);
const t0 = Date.now();

const rows = source === 'reale' ? labelDrops(observations) : world.syntheticObservations();
post({ type: 'fase', rete: 'biglietto', msg: `${rows.length.toLocaleString('it-IT')} prezzi ${source === 'reale' ? 'veri' : 'del mondo dimostrativo'}` });
const ds = ticketDataset(rows);
const t = train({ L: TICKET.LAYERS, X: ds.X, Y: ds.Y, n: ds.n, vsplit: ds.vsplit, split: ds.split, epochs }, (e) => post({ type: 'epoca', rete: 'biglietto', ep: e.ep, epochs: e.epochs, hist: e.hist }));
const ticket = { L: t.L, W: t.W, b: t.b, meta: { ...ds.meta, bestEpoch: t.bestEpoch, hist: t.hist, at: Date.now(), source } };
post({ type: 'fase', rete: 'biglietto', msg: 'il giudice confronta la rete con i modelli semplici' });
const rT = judgeTicket(ds, ticket);

const series = source === 'reale' ? realSeries(observations) : syntheticSeries();
post({ type: 'fase', rete: 'vedetta', msg: `${series.length} voli seguiti nel tempo` });
const wds = watchDataset(series, ticket);
let watch = null, rW = { enough: false, verdict: 'Ancora troppo pochi voli seguiti nel tempo per allenare la vedetta: decide la regola semplice.' };
if (wds && wds.n >= 500 && wds.split < wds.n) {
  const w = train({ L: WATCH.LAYERS, X: wds.X, Y: wds.Y, n: wds.n, vsplit: wds.vsplit, split: wds.split, epochs, wReg: .5 }, (e) => post({ type: 'epoca', rete: 'vedetta', ep: e.ep, epochs: e.epochs, hist: e.hist }));
  watch = { L: w.L, W: w.W, b: w.b, meta: { ...wds.meta, bestEpoch: w.bestEpoch, hist: w.hist, at: Date.now(), source } };
  post({ type: 'fase', rete: 'vedetta', msg: 'il giudice simula gli acquisti sui voli già partiti' });
  rW = judgeWatch(series, watch, ticket);
}
post({ type: 'fatto', ticket: serialize(ticket), watch: watch && serialize(watch), reports: { ticket: rT, watch: rW }, source, seconds: Math.round((Date.now() - t0) / 1000) });
