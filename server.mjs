// Rondine — il server locale. Avvio: node server.mjs, poi http://localhost:8788
// Ascolta solo sul Mac (127.0.0.1), non dalla rete di casa. Nessuna dipendenza oltre all'SDK di Anthropic.
'use strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, settings, saveSettings, masked, quota, log } from './lib/store.mjs';
import * as P from './lib/providers/index.mjs';
import * as brain from './lib/brain.mjs';
import * as engine from './lib/engine.mjs';
import * as research from './lib/research.mjs';
import * as claudeWeb from './lib/providers/claude-web.mjs';
import { presets } from './lib/periods.mjs';
import * as watch from './lib/watch.mjs';
import * as agent from './lib/agent.mjs';
import * as council from './lib/council.mjs';
import { searchAirports, resolvePlace } from './lib/airports.mjs';
import { HACKS, STOPOVERS, AIRLINE_SITES } from './lib/hacks.mjs';

const PORT = +process.env.PORT || 8788, HOST = '127.0.0.1';
const PUB = path.join(ROOT, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.woff2': 'font/woff2' };

const send = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(obj)); };
function stream(res) { res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' }); return (m) => { if (!res.writableEnded) res.write(JSON.stringify(m) + '\n'); }; }
async function body(req) { let s = ''; for await (const c of req) { s += c; if (s.length > 1e6) throw new Error('richiesta troppo grande'); } return s ? JSON.parse(s) : {}; }
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');

function stato() {
  const s = settings(), st = P.status();
  return { ...st, ai: null, reti: brain.info(), dati: brain.dataSourceFor(), quote: { google: quota('serpapi'), googleMax: s.maxSerpPerMonth }, consiglio: { membri: s.councilMembers, disponibili: council.available() }, oggi: new Date().toISOString().slice(0, 10) };
}
function impostazioni() { const s = settings(); return { ...s, keys: Object.fromEntries(Object.entries(s.keys).map(([k, v]) => [k, { set: !!v, masked: masked(v) }])) }; }

const routes = {
  'GET /api/stato': async (req, res) => { const again = new URL(req.url, 'http://x').searchParams.has('ricontrolla'); const cs = await claudeWeb.status(again); P.setClaudeReady(cs.ok); const s = stato(); s.ai = await agent.aiStatus(again); s.claudeWeb = { ...cs, groups: claudeWeb.SOURCE_GROUPS.map(({ id, name, sites }) => ({ id, name, sites })) }; send(res, 200, s); },
  'GET /api/periodi': (req, res) => send(res, 200, presets()),
  'GET /api/aeroporti': (req, res, q) => send(res, 200, searchAirports(q.get('q') || '', 8)),
  'POST /api/cerca': async (req, res, q, b) => {
    const out = stream(res), num = (v) => (v === '' || v == null || !Number.isFinite(+v) ? undefined : +v);
    const args = { from: typeof b.from === 'string' && b.from.trim() ? b.from.slice(0, 60) : 'ROM', stops: Array.isArray(b.stops) ? b.stops.slice(0, 6).map((x) => ({ to: String(x?.to || '').slice(0, 60), nights: num(x?.nights) })) : [], back: b.back !== false, to: String(b.to || '').slice(0, 80), when: typeof b.when === 'string' ? b.when.slice(0, 120) : undefined, start: isDate(b.start) ? b.start : undefined, end: isDate(b.end) ? b.end : undefined, weekend: !!b.weekend, oneWay: !!b.oneWay, nightsMin: num(b.nightsMin), nightsMax: num(b.nightsMax), bag: ['zaino', 'trolley', 'stiva'].includes(b.bag) ? b.bag : undefined, risk: b.risk === 'basso' ? 'basso' : 'medio', hourValue: num(b.hourValue), flex: b.flex !== false, region: typeof b.region === 'string' ? b.region : undefined };
    try {
      const cs = await claudeWeb.status(); P.setClaudeReady(cs.ok);
      const viaClaude = P.source() === 'claude', E = viaClaude ? research : engine, prog = (p) => out({ t: 'progresso', ...p });
      const r = b.mode === 'multi' ? await E.multi(args, prog) : engine.isAnywhere(args.to) ? await E.explore(args, prog) : await E.plan(args, prog);
      r.source = P.source();
      out({ t: 'risultato', data: r });
    } catch (e) { out({ t: 'errore', msg: e.message }); log('cerca', e.stack); }
    res.end();
  },
  'GET /api/calendario': async (req, res, q) => {
    const p = resolvePlace(q.get('to') || ''); if (!p || !isDate(q.get('start')) || !isDate(q.get('end'))) return send(res, 400, { error: 'meta o date non valide' });
    send(res, 200, await P.calendar({ from: q.get('from') || 'ROM', to: p.code, start: q.get('start'), end: q.get('end') }));
  },
  'GET /api/storico': (req, res, q) => {
    const a = resolvePlace(q.get('from') || 'ROM'), b = resolvePlace(q.get('to') || ''); if (!a || !b || !isDate(q.get('date'))) return send(res, 400, { error: 'volo non valido' });
    send(res, 200, watch.report({ id: 'tmp', from: a.code, to: b.code, dep: q.get('date') }));
  },
  'GET /api/vedetta': (req, res) => send(res, 200, watch.list()),
  'POST /api/vedetta': (req, res, q, b) => { try { send(res, 200, watch.add(b)); } catch (e) { send(res, 400, { error: e.message }); } },
  'POST /api/vedetta/controlla': async (req, res, q, b) => { const w = watch.get(b.id); if (!w) return send(res, 404, { error: 'non trovato' }); send(res, 200, await watch.check(w)); },
  'DELETE /api/vedetta': (req, res, q) => send(res, 200, { ok: watch.remove(q.get('id')) }),
  'GET /api/rete': (req, res, q) => send(res, 200, brain.info({ weights: q.has('pesi') })),
  'POST /api/rete/allena': (req, res, q, b) => send(res, 200, { started: brain.startTraining({ epochs: Math.min(40, Math.max(6, +b.epochs || 20)) }) }),
  'GET /api/rete/eventi': (req, res) => {
    const out = stream(res); for (const m of brain.info().progress) out(m);
    const off = brain.subscribe((m) => { out(m); if (m.type === 'fatto' || m.type === 'errore') { off(); res.end(); } });
    if (!brain.info().training) { off(); out({ type: 'fermo' }); res.end(); }
    req.on('close', off);
  },
  'POST /api/chat': async (req, res, q, b) => {
    const out = stream(res); if (typeof b.text !== 'string' || !b.text.trim() || b.text.length > 4000) { out({ t: 'errore', msg: 'messaggio vuoto o troppo lungo' }); return res.end(); }
    try { await agent.chat(String(b.id || 'default'), b.text.trim(), out); } catch (e) { out({ t: 'errore', msg: e.message }); log('chat', e.stack); }
    res.end();
  },
  'POST /api/chat/nuova': (req, res, q, b) => send(res, 200, { ok: agent.reset(String(b.id || 'default')) }),
  'POST /api/consiglio': async (req, res, q, b) => {
    const out = stream(res);
    if (!b.problem || !Array.isArray(b.options) || b.options.length < 2) { out({ t: 'errore', msg: 'servono un problema e almeno due opzioni' }); return res.end(); }
    try { await council.deliberate({ problem: String(b.problem).slice(0, 4000), options: b.options.slice(0, 6).map((o) => ({ label: String(o.label).replace(/[^\w-]/g, '').slice(0, 24), text: String(o.text).slice(0, 600) })) }, out); }
    catch (e) { out({ t: 'errore', msg: e.message }); log('consiglio', e.stack); }
    res.end();
  },
  'GET /api/impostazioni': (req, res) => send(res, 200, impostazioni()),
  'POST /api/impostazioni': (req, res, q, b) => {
    const patch = {};
    if (b.keys && typeof b.keys === 'object') { patch.keys = {}; for (const k of ['travelpayouts', 'serpapi', 'duffel', 'kiwi', 'skyscanner']) if (typeof b.keys[k] === 'string') patch.keys[k] = b.keys[k].trim(); }
    if (['zaino', 'trolley', 'stiva'].includes(b.bag)) patch.bag = b.bag;
    if (Number.isFinite(+b.hourValue) && b.hourValue !== '') patch.hourValue = Math.max(0, Math.min(200, +b.hourValue));
    if (Number.isFinite(+b.maxSerpPerMonth) && b.maxSerpPerMonth !== '') patch.maxSerpPerMonth = Math.max(0, Math.min(100000, Math.round(+b.maxSerpPerMonth)));
    if (Array.isArray(b.councilMembers)) { const av = council.available(); patch.councilMembers = b.councilMembers.filter((m) => av.includes(m)).slice(0, 5); }
    if (typeof b.notify === 'boolean') patch.notify = b.notify;
    if (typeof b.groundTransport === 'boolean') patch.groundTransport = b.groundTransport;
    if (['auto', 'claude', 'api', 'demo'].includes(b.priceSource)) patch.priceSource = b.priceSource;
    if (Array.isArray(b.claudeGroups)) { const ids = claudeWeb.SOURCE_GROUPS.map((g) => g.id); patch.claudeGroups = b.claudeGroups.filter((x) => ids.includes(x)); }
    if (typeof b.claudeModel === 'string' && /^[a-z0-9.\[\]-]{0,40}$/.test(b.claudeModel)) patch.claudeModel = b.claudeModel;
    saveSettings(patch); send(res, 200, impostazioni());
  },
  'GET /api/trucchi': (req, res) => send(res, 200, { hacks: HACKS, stopovers: STOPOVERS, sites: AIRLINE_SITES }),
};

function serveStatic(req, res, pathname) {
  let f = path.normalize(path.join(PUB, pathname === '/' ? 'index.html' : decodeURIComponent(pathname)));
  if (!f.startsWith(PUB + path.sep)) { res.writeHead(403); return res.end(); }
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(PUB, 'index.html');   // le pagine sono gestite dal browser
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache' });
  fs.createReadStream(f).pipe(res);
}

const server = http.createServer(async (req, res) => {
  // solo pagine servite da questo Mac: niente richieste da altri siti né da altri nomi di dominio
  const host = (req.headers.host || '').replace(/:\d+$/, '');
  if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) { res.writeHead(421); return res.end('host non ammesso'); }
  const url = new URL(req.url, `http://${req.headers.host}`), key = `${req.method} ${url.pathname}`;
  if (!url.pathname.startsWith('/api/')) return req.method === 'GET' ? serveStatic(req, res, url.pathname) : (res.writeHead(405), res.end());
  const h = routes[key]; if (!h) return send(res, 404, { error: 'non trovato' });
  try {
    let b = {};
    if (req.method !== 'GET') {
      if (!(req.headers['content-type'] || '').startsWith('application/json')) return send(res, 415, { error: 'serve application/json' });
      b = await body(req);
    }
    await h(req, res, url.searchParams, b);
  } catch (e) { log('errore', key, e.stack); if (!res.headersSent) send(res, 500, { error: e.message }); else res.end(); }
});

if (!brain.load()) { log('nessuna rete salvata: alleno sul mondo dimostrativo'); brain.startTraining(); }
claudeWeb.status().then((cs) => { P.setClaudeReady(cs.ok); log(cs.ok ? `il tuo Claude è pronto per cercare i prezzi (${cs.bin})` : `il tuo Claude non è pronto: ${cs.why}`); });
watch.start();
server.listen(PORT, HOST, () => { log(`Rondine è su http://localhost:${PORT}`); console.log(`\n  Rondine è su http://localhost:${PORT}\n`); });
