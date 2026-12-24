// Rondine — come si leggono i prezzi studiati: "ovunque" e le informazioni sulla fonte di un risultato.
// Senza moduli di Node, così lo usano allo stesso modo il server sul Mac e il sito online nel browser.
'use strict';
import { originOf, cityOf, BY_IATA, AIRPORTS, km, CAPITALS } from './airports.mjs';
import { bagCost, carrierName } from './hacks.mjs';
import { resolveWhen, resolveTrip, nightsFor, isWeekendStart } from './periods.mjs';
import { areaFrom } from './engine.mjs';
import { usefulTip } from './tricks.mjs';
const DAY = 864e5, today = () => new Date().toISOString().slice(0, 10);
const air = (c) => BY_IATA.get(c) || AIRPORTS.find((a) => a.metro === c);
// solo nomi di siti, non note: "google.com/travel/flights (bloccato…)" diventa "google.com"
const sites = (xs) => [...new Set((xs || []).map((x) => { const m = String(x).match(/([a-z0-9-]+\.)+[a-z]{2,}/i); return m ? m[0].replace(/^www\./, '') : String(x).split(/[\s(]/)[0]; }).filter((x) => x && x.length < 40))].slice(0, 8);

// "ovunque" con i prezzi studiati: le rotte studiate (andata e ritorno veri) e le mete viste sui comparatori
// le capitali della zona che non hanno un prezzo: in fondo all'elenco, «da vedere», così non spariscono
// con un'area scelta (Ovunque Europa, Asia…) ci sono tutte le città della zona; con Ovunque nel mondo solo le capitali
export function withCapitals(rows, { home, ok = () => true, O = null, area = null }) {
  const have = new Set(rows.flatMap((x) => [x.code, x.iata])), out = [...rows], add = []; let rank = rows.length;
  const pool = area ? [...new Map(AIRPORTS.filter((a) => ok(a)).map((a) => [a.metro || a.iata, a])).keys()] : CAPITALS;
  for (const c of pool) {
    const a = BY_IATA.get(c) || AIRPORTS.find((x) => x.metro === c); if (!a || have.has(c) || have.has(a.iata) || (a.metro && have.has(a.metro))) continue; have.add(c);
    if (O && (O.airports?.includes(a.iata) || a.metro === O.code)) continue; if (!ok(a)) continue;
    add.push({ code: a.metro || a.iata, iata: a.iata, name: cityOf(a.metro || a.iata) || a.city, country: a.country, region: a.region, lon: a.lon, lat: a.lat, km: Math.round(km(home, a)), total: null, price: null, missing: true, undated: true, out: { date: null, price: null, stops: null, carriers: [] }, back: null, nights: null, source: '', link: null, exact: false });
  }
  add.sort((x, y) => x.km - y.km).forEach((x) => { x.rank = ++rank; out.push(x); });
  return out;
}
export function explore(snap, q) {
  const t0 = today(), area = areaFrom(q.to), bag = q.bag || 'trolley';
  const when = q.start ? resolveWhen({ start: q.start, end: q.end || q.start }, t0) : resolveWhen(q.when || '', t0);
  const trip = resolveTrip(typeof q.when === 'string' ? q.when : '', { oneWay: q.oneWay, nightsMin: q.nightsMin, nightsMax: q.nightsMax });
  if (when.weekend || q.weekend) { trip.weekend = true; if (q.nightsMin == null) Object.assign(trip, { nightsMin: 1, nightsMax: 3 }); }
  const start = when.windows[0]?.start || t0, end = when.windows.slice(0, 6).at(-1)?.end || t0;
  const O = originOf(q.from || 'ROM'), home = O.main;
  const ok = (a) => a && (!area || area.test(a)), bags = (c, long) => bagCost(c, bag, long);
  const best = new Map(), put = (row) => { if (!best.has(row.code) || best.get(row.code).total > row.total) best.set(row.code, row); };
  for (const m of snap.mete || []) {
    const a = air(m); if (!ok(a)) continue; const long = km(home, a) >= 4200;
    const outs = (snap.routes[`${O.code}-${m}`]?.items || []).filter((it) => !it.roundTrip && it.legs[0].dep.slice(0, 10) >= start && it.legs[0].dep.slice(0, 10) <= end && (!trip.weekend || isWeekendStart(it.legs[0].dep.slice(0, 10))));
    const backs = snap.routes[`${m}-${O.code}`]?.items || [];
    for (const o of outs) {
      const d = o.legs[0].dep.slice(0, 10), ob = o.price + bags(o.carriers[0], long);
      if (trip.oneWay) { put({ code: m, o, total: ob, b: null, nights: null }); continue; }
      const ns = trip.weekend ? nightsFor(d, trip) : Array.from({ length: trip.nightsMax - trip.nightsMin + 1 }, (_, i) => trip.nightsMin + i);
      for (const n of ns) for (const b of backs) { const bd = b.legs[0].dep.slice(0, 10), gap = (Date.parse(bd) - Date.parse(d)) / DAY; if (Math.abs(gap - n - (long ? 1 : 0)) > 1) continue; put({ code: m, o, b, total: ob + b.price + bags(b.carriers[0], long), nights: gap }); }
    }
  }
  const rows = [...best.values()].map(({ code, o, b, total, nights }) => { const a = air(code); return { code, iata: a.iata, name: cityOf(code), country: a.country, region: a.region, lon: a.lon, lat: a.lat, km: Math.round(km(home, a)), total: Math.round(total), price: o.price + (b?.price || 0), out: { date: o.legs[0].dep.slice(0, 10), price: o.price, stops: o.stops, carriers: o.carriers.map(carrierName) }, back: b ? { date: b.legs[0].dep.slice(0, 10), price: b.price, stops: b.stops, carriers: b.carriers.map(carrierName) } : null, nights, source: o.sourceName, link: o.link, exact: o.exact && (!b || b.exact) }; });
  if (O.code === (snap.origin?.code || 'ROM')) for (const x of snap.anywhere?.rows || []) {
    const a = air(x.code); if (!ok(a) || best.has(x.code) || (x.date && (x.date < start || x.date > end))) continue; const long = km(home, a) >= 4200;
    // il prezzo è di andata e ritorno solo se la pagina dava anche il ritorno; se no è una sola andata, e lo dico
    const partial = !trip.oneWay && !x.returnDate, total = Math.round(x.price + bags(long ? 'TK' : 'FR', long) * (trip.oneWay || partial ? 1 : 2));
    rows.push({ code: x.code, iata: air(x.code)?.iata || x.code, name: x.name, country: x.country, region: x.region, lon: x.lon, lat: x.lat, km: Math.round(km(home, a)), total, partial, undated: !x.date, seen: x.seen || snap.anywhere?.at || null, price: x.price, out: { date: x.date, price: x.price, stops: null, carriers: x.airline ? [x.airline] : [] }, back: x.returnDate ? { date: x.returnDate, price: null, carriers: [] } : null, nights: x.date && x.returnDate ? Math.round((Date.parse(x.returnDate) - Date.parse(x.date)) / DAY) : null, source: x.source, link: x.link, exact: false });
  }
  // prima le mete con un prezzo vero e datato, poi quelle con solo un «da»
  const soft = (x) => (x.partial || x.undated ? 1 : 0);
  rows.sort((a, b) => soft(a) - soft(b) || a.total - b.total).forEach((x, i) => { x.rank = i + 1; });
  return { kind: 'ovunque', by: 'claude', source: 'raccolta', ground: false, query: { ...q, bag, start, end }, period: { kind: when.kind, label: when.label, weekend: !!trip.weekend }, trip, region: area?.id || null, area: area ? { id: area.id, label: area.label } : null, results: withCapitals(rows.slice(0, 40), { home, ok, O, area }), demo: false, tried: rows.length, home: { code: O.code, name: O.name, lon: O.lon, lat: O.lat }, research: { raccolta: snap.anywhere?.at || snap.at, consulted: sites(snap.anywhere?.consulted || snap.consulted) } };
}
// le informazioni di studio da attaccare a un risultato (fonte, quando, quali mete sono studiate)
export function decorate(r, snap) {
  const dest = r.place?.code, o = r.home?.code || 'ROM', route = dest ? snap.routes?.[`${o}-${dest}`] : null;
  r.by = 'claude'; r.demo = false; r.collected = (snap.mete || []).map((m) => ({ code: m, name: cityOf(m) }));
  // i trucchi notati studiando questa rotta si aggiungono a quelli della rotta
  for (const t of (route?.tips || []).filter(usefulTip).slice(-3)) if (!(r.tricks || []).some((x) => x.how === t)) (r.tricks ||= []).push({ id: 'studio', name: 'Da quello che ho studiato', how: t, study: null });
  // solo nomi di siti (non note), e niente data di studio per una meta che non è stata studiata
  r.research = { raccolta: dest ? route?.at || null : snap.at, consulted: sites(route?.consulted || (dest ? [] : snap.consulted)), sources: [...new Set((r.candidates || []).flatMap((c) => [...c.out.tickets, ...(c.back?.tickets || [])].map((t) => t.sourceName)).filter(Boolean))] };
  return r;
}
