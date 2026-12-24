// Rondine online — le stesse risposte di server.mjs, calcolate nel browser con lo stesso motore (lib/),
// solo con il mondo dimostrativo. Claude, il consiglio e le fonti vere funzionano solo avviando Rondine sul Mac.
import * as brain from './lib/brain.mjs';
import * as engine from './lib/engine.mjs';
import * as watch from './lib/watch.mjs';
import * as P from './lib/providers/index.mjs';
import { settings, saveSettings } from './lib/store.mjs';
import { searchAirports, resolvePlace } from './lib/airports.mjs';
import { HACKS, STOPOVERS, AIRLINE_SITES } from './lib/hacks.mjs';
import { presets, resolveWhen, resolveTrip, nightsFor, isWeekendStart } from './lib/periods.mjs';
import { BY_IATA, AIRPORTS, km, cityOf } from './lib/airports.mjs';
import { bagCost, carrierName } from './lib/hacks.mjs';

brain.load();
const OFF = 'versione online: Claude funziona solo avviando Rondine sul Mac';
const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
function ndjson(run) {
  const enc = new TextEncoder();
  return new Response(new ReadableStream({ async start(ctrl) { const out = (m) => ctrl.enqueue(enc.encode(JSON.stringify(m) + '\n')); try { await run(out); } catch (e) { out({ t: 'errore', msg: e.message }); } ctrl.close(); } }), { headers: { 'content-type': 'application/x-ndjson' } });
}
const impostazioni = () => { const s = settings(); return { ...s, keys: Object.fromEntries(Object.keys(s.keys).map((k) => [k, { set: false, masked: '' }])), online: true }; };
// "ovunque" con i prezzi raccolti: le rotte raccolte (andata e ritorno veri) e le mete viste da Claude sui comparatori
function snapshotExplore(q) {
  const s = P.snap(), t0 = new Date().toISOString().slice(0, 10), area = engine.areaFrom(q.to), bag = q.bag || 'trolley';
  const when = q.start ? resolveWhen({ start: q.start, end: q.end || q.start }, t0) : resolveWhen(q.when || '', t0);
  const trip = resolveTrip(typeof q.when === 'string' ? q.when : '', { oneWay: q.oneWay, nightsMin: q.nightsMin, nightsMax: q.nightsMax });
  if (when.weekend || q.weekend) { trip.weekend = true; if (q.nightsMin == null) Object.assign(trip, { nightsMin: 1, nightsMax: 3 }); }
  const start = when.windows[0]?.start || t0, end = when.windows.slice(0, 6).at(-1)?.end || t0, O = s.origin;
  const air = (c) => BY_IATA.get(c) || AIRPORTS.find((a) => a.metro === c), home = air(O.code) || BY_IATA.get('FCO');
  const ok = (a) => a && (!area || area.test(a)), bags = (c, long) => bagCost(c, bag, long);
  const best = new Map(), put = (row) => { if (!best.has(row.code) || best.get(row.code).total > row.total) best.set(row.code, row); };
  for (const m of s.mete || []) {
    const a = air(m); if (!ok(a)) continue; const long = km(home, a) >= 4200;
    const outs = (s.routes[`${O.code}-${m}`]?.items || []).filter((it) => !it.roundTrip && it.legs[0].dep.slice(0, 10) >= start && it.legs[0].dep.slice(0, 10) <= end && (!trip.weekend || isWeekendStart(it.legs[0].dep.slice(0, 10))));
    const backs = s.routes[`${m}-${O.code}`]?.items || [];
    for (const o of outs) {
      const d = o.legs[0].dep.slice(0, 10), ob = o.price + bags(o.carriers[0], long);
      if (trip.oneWay) { put({ code: m, o, total: ob, back: null, nights: null }); continue; }
      const ns = trip.weekend ? nightsFor(d, trip) : Array.from({ length: trip.nightsMax - trip.nightsMin + 1 }, (_, i) => trip.nightsMin + i);
      for (const n of ns) for (const b of backs) { const bd = b.legs[0].dep.slice(0, 10), gap = (Date.parse(bd) - Date.parse(d)) / 864e5; if (Math.abs(gap - n - (long ? 1 : 0)) > 1) continue; put({ code: m, o, b, total: ob + b.price + bags(b.carriers[0], long), nights: gap }); }
    }
  }
  const rows = [...best.values()].map(({ code, o, b, total, nights }) => { const a = air(code); return { code, name: cityOf(code), country: a.country, region: a.region, lon: a.lon, lat: a.lat, km: Math.round(km(home, a)), total: Math.round(total), price: o.price + (b?.price || 0), out: { date: o.legs[0].dep.slice(0, 10), price: o.price, stops: o.stops, carriers: o.carriers.map(carrierName) }, back: b ? { date: b.legs[0].dep.slice(0, 10), price: b.price, stops: b.stops, carriers: b.carriers.map(carrierName) } : null, nights, source: o.sourceName, link: o.link, exact: o.exact && (!b || b.exact) }; });
  // le mete viste da Claude sui comparatori: prezzo "da", stimato per l'andata e ritorno se serve
  for (const x of s.anywhere?.rows || []) {
    const a = air(x.code); if (!ok(a) || best.has(x.code) || (x.date && (x.date < start || x.date > end))) continue; const long = km(home, a) >= 4200;
    const legs = trip.oneWay || x.returnDate ? 1 : 2, total = Math.round(x.price * (x.returnDate || trip.oneWay ? 1 : 2) + bags(long ? 'TK' : 'FR', long) * (trip.oneWay ? 1 : 2));
    rows.push({ code: x.code, name: x.name, country: x.country, region: x.region, lon: x.lon, lat: x.lat, km: Math.round(km(home, a)), total, price: x.price, out: { date: x.date, price: x.price, stops: null, carriers: x.airline ? [x.airline] : [] }, back: x.returnDate ? { date: x.returnDate, price: null, carriers: [] } : null, nights: x.date && x.returnDate ? Math.round((Date.parse(x.returnDate) - Date.parse(x.date)) / 864e5) : null, source: x.source + (legs === 2 ? ', ritorno stimato' : ''), link: x.link, exact: false });
  }
  rows.sort((a, b) => a.total - b.total).forEach((x, i) => { x.rank = i + 1; });
  return { kind: 'ovunque', by: 'claude', source: 'raccolta', ground: false, query: { ...q, bag, start, end }, period: { kind: when.kind, label: when.label, weekend: !!trip.weekend }, trip, region: area?.id || null, area: area ? { id: area.id, label: area.label } : null, results: rows.slice(0, 40), demo: false, tried: rows.length, home: { code: O.code, name: O.name, lon: O.lon, lat: O.lat }, research: { raccolta: s.at, consulted: s.consulted } };
}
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
      const r = b.mode === 'multi' ? await engine.multi(args, prog) : anywhere ? (raccolta ? snapshotExplore(args) : await engine.explore(args, prog)) : await engine.plan(args, prog);
      r.source = P.source();
      if (raccolta) { const s = P.snap(); r.by = 'claude'; r.demo = false; r.collected = (s.mete || []).map((m) => ({ code: m, name: cityOf(m) })); r.research = { raccolta: s.at, consulted: s.consulted, sources: [...new Set((r.candidates || []).flatMap((c) => [...c.out.tickets, ...(c.back?.tickets || [])].map((t) => t.sourceName)).filter(Boolean))] }; }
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
