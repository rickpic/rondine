// Rondine online — le stesse risposte di server.mjs, calcolate nel browser con lo stesso motore (lib/),
// solo con il mondo dimostrativo. Claude, il consiglio e le fonti vere funzionano solo avviando Rondine sul Mac.
import * as brain from './lib/brain.mjs';
import * as engine from './lib/engine.mjs';
import * as watch from './lib/watch.mjs';
import * as P from './lib/providers/index.mjs';
import { settings, saveSettings } from './lib/store.mjs';
import { searchAirports, resolvePlace } from './lib/airports.mjs';
import { HACKS, STOPOVERS, AIRLINE_SITES } from './lib/hacks.mjs';
import { presets } from './lib/periods.mjs';
import { cityOf } from './lib/airports.mjs';
import * as studio from './lib/studio-view.mjs';

brain.load();
const OFF = 'versione online: Claude funziona solo avviando Rondine sul Mac';
const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
function ndjson(run) {
  const enc = new TextEncoder();
  return new Response(new ReadableStream({ async start(ctrl) { const out = (m) => ctrl.enqueue(enc.encode(JSON.stringify(m) + '\n')); try { await run(out); } catch (e) { out({ t: 'errore', msg: e.message }); } ctrl.close(); } }), { headers: { 'content-type': 'application/x-ndjson' } });
}
const impostazioni = () => { const s = settings(); return { ...s, keys: Object.fromEntries(Object.keys(s.keys).map((k) => [k, { set: false, masked: '' }])), online: true }; };
export async function handle(url, init = {}) {
  const path = url.pathname.slice(url.pathname.indexOf('/api/')), q = url.searchParams, method = (init.method || 'GET').toUpperCase();
  const b = init.body ? JSON.parse(init.body) : {};
  const key = `${method} ${path}`;
  switch (key) {
    case 'GET /api/stato': return json({ ...P.status(), online: true, raccolta: P.snap() ? { at: P.snap().at, origin: P.snap().origin, mete: (P.snap().mete || []).map((m) => ({ code: m, name: cityOf(m) })), ovunque: !!P.snap().anywhere } : null, ai: { ok: false, why: OFF }, reti: brain.info(), dati: { source: 'demo', nObs: 0, nDays: 0 }, quote: { google: 0, googleMax: 0 }, consiglio: { membri: settings().councilMembers, disponibili: [] }, oggi: new Date().toISOString().slice(0, 10) });
    case 'GET /api/periodi': return json(presets());
    case 'GET /api/aeroporti': return json(searchAirports(q.get('q') || '', 8));
    case 'POST /api/cerca': return ndjson(async (out) => {
      const num = (v) => (v === '' || v == null || !Number.isFinite(+v) ? undefined : +v);
      const args = { from: typeof b.from === 'string' && b.from.trim() ? b.from : 'ROM', stops: Array.isArray(b.stops) ? b.stops : [], back: b.back !== false, to: String(b.to || ''), when: typeof b.when === 'string' ? b.when : undefined, start: isDate(b.start) ? b.start : undefined, end: isDate(b.end) ? b.end : undefined, weekend: !!b.weekend, oneWay: !!b.oneWay, nightsMin: num(b.nightsMin), nightsMax: num(b.nightsMax), bag: b.bag, risk: b.risk === 'basso' ? 'basso' : 'medio', flex: b.flex !== false };
      const anywhere = engine.isAnywhere(args.to);
      const prog = (p) => out({ t: 'progresso', ...p });
      const raccolta = P.source() === 'raccolta';
      const r = b.mode === 'multi' ? await engine.multi(args, prog) : anywhere ? (raccolta ? studio.explore(P.snap(), args) : await engine.explore(args, prog)) : await engine.plan(args, prog);
      r.source = P.source();
      if (raccolta && r.kind !== 'ovunque') studio.decorate(r, P.snap());
      out({ t: 'risultato', data: r });
    });
    case 'GET /api/calendario': { const p = resolvePlace(q.get('to') || ''); if (!p) return json({ error: 'meta non valida' }, 400); return json(await P.calendar({ from: 'ROM', to: p.code, start: q.get('start'), end: q.get('end') })); }
    case 'GET /api/storico': { const a = resolvePlace(q.get('from') || 'ROM'), d = resolvePlace(q.get('to') || ''); if (!a || !d || !isDate(q.get('date'))) return json({ error: 'volo non valido' }, 400); return json(watch.report({ id: 'tmp', from: a.code, to: d.code, dep: q.get('date') })); }
    case 'GET /api/vedetta': return json(watch.list());
    case 'POST /api/vedetta': try { return json(watch.add(b)); } catch (e) { return json({ error: e.message }, 400); }
    case 'POST /api/vedetta/controlla': { const w = watch.get(b.id); return w ? json(await watch.check(w)) : json({ error: 'non trovato' }, 404); }
    case 'DELETE /api/vedetta': return json({ ok: watch.remove(q.get('id')) });
    case 'GET /api/rete': return json(brain.info({ weights: q.has('pesi') }));
    case 'POST /api/rete/allena': return json({ error: 'Nella versione online le reti non si riallenano: sono già allenate sul mondo dimostrativo.' }, 400);
    case 'GET /api/rete/eventi': return ndjson(async (out) => out({ type: 'fermo' }));
    case 'POST /api/chat': case 'POST /api/consiglio': return ndjson(async (out) => out({ t: 'errore', msg: `Claude non è collegato (${OFF}).` }));
    case 'POST /api/chat/nuova': return json({ ok: true });
    case 'GET /api/impostazioni': return json(impostazioni());
    case 'POST /api/impostazioni': { const { keys, councilMembers, ...rest } = b; saveSettings(rest); return json(impostazioni()); }
    case 'GET /api/trucchi': return json({ hacks: HACKS, stopovers: STOPOVERS, sites: AIRLINE_SITES });
  }
  return json({ error: 'non trovato' }, 404);
}
