// Rondine — i dati di studio: i prezzi veri studiati (da Claude in chat, dal tuo Claude o dalla raccolta delle 7:01).
// Sono gli stessi file per il sito in locale e per quello online:
//   docs/data/prezzi.json            le rotte studiate ("ROM-LIS", "LIS-ROM") con i loro biglietti, e le mete viste verso ovunque
//   docs/data/storico/AAAA-MM.jsonl  ogni prezzo visto, una riga ciascuno: lo storico della vedetta e delle reti
// Chi studia aggiunge: le offerte nuove si uniscono a quelle che ci sono, le uguali si contano una volta,
// quelle già partite o viste troppo tempo fa escono da prezzi.json (restano nello storico).
'use strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { itemOf } from './research.mjs';
import { resolvePlace, originOf, cityOf, BY_IATA, AIRPORTS } from './airports.mjs';
import { usefulTip } from './tricks.mjs';

export const DIR = process.env.RONDINE_STUDIO || path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), 'docs', 'data');
const DAY = 864e5, today = () => new Date().toISOString().slice(0, 10);
const air = (c) => BY_IATA.get(c) || AIRPORTS.find((a) => a.metro === c);
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
export const MAX_AGE = 7;   // giorni: oltre, un prezzo esce da prezzi.json

export function load(dir = DIR) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, 'prezzi.json'), 'utf8')); } catch { return { routes: {}, anywhere: null, mete: [], storico: [] }; }
}
export function save(snap, dir = DIR) {
  fs.mkdirSync(path.join(dir, 'storico'), { recursive: true });
  snap.storico = fs.readdirSync(path.join(dir, 'storico')).filter((f) => f.endsWith('.jsonl')).sort();
  snap.origins = [...new Set(Object.keys(snap.routes || {}).map((k) => k.split('-')[0]).filter((c) => (snap.mete || []).every((m) => m !== c)))];
  const o = originOf(snap.origins[0] || 'ROM'); snap.origin = { code: o.code, name: o.name, lon: o.lon, lat: o.lat };
  const tmp = path.join(dir, 'prezzi.json.tmp'); fs.writeFileSync(tmp, JSON.stringify(snap)); fs.renameSync(tmp, path.join(dir, 'prezzi.json'));
  return snap;
}
const itemKey = (it) => [it.legs[0].from, it.legs.at(-1).to, it.legs[0].dep, it.price, it.carriers.join('+'), it.returnDate || ''].join('|');
export const obsOf = (it, seen = today()) => ({ seen, dep: it.legs[0].dep.slice(0, 10), from: it.legs[0].from, to: it.legs.at(-1).to, price: it.price, stops: it.stops, durationMin: it.durationMin, carriers: it.carriers, ctype: it.ctype, self: false, oneWay: !it.roundTrip, source: `claude:${it.sourceName || 'web'}`, exact: it.exact, url: it.link });
export function appendStorico(rows, dir = DIR) {
  if (!rows.length) return;
  fs.mkdirSync(path.join(dir, 'storico'), { recursive: true });
  fs.appendFileSync(path.join(dir, 'storico', `${today().slice(0, 7)}.jsonl`), rows.map((x) => JSON.stringify(x)).join('\n') + '\n');
}

// le offerte di una rotta (nel formato di Claude, lib/providers/claude-web.mjs) entrano nei dati di studio.
// Ritorna { out, back, scartate }: quante andate e ritorni nuovi, quante offerte non erano di questa rotta.
export function addRoute(snap, { from, to, offers = [], tips = [], consulted = [], seen = today() }, dir = DIR) {
  const O = originOf(from || 'ROM'), P = resolvePlace(to); if (!O || !P) throw new Error(`Rotta sconosciuta: ${from} → ${to}`);
  const dest = P.code, destAir = P.airports.map((a) => a.iata), D0 = P.airports[0];
  const fromOk = new Set([...O.airports, ...O.alts]), toOk = new Set(destAir);
  const go = [], ret = []; let scartate = 0;
  for (const o of offers) {
    const isBack = o.tratta === 2, it = itemOf(o, isBack ? D0.iata : O.main.iata, isBack ? O.main.iata : D0.iata); if (!it) { scartate++; continue; }
    const a = it.legs[0].from, b = it.legs.at(-1).to; it.seen = seen;
    if (!isBack && fromOk.has(a) && toOk.has(b)) go.push(it); else if (isBack && toOk.has(a) && fromOk.has(b)) ret.push(it); else scartate++;
  }
  const merge = (key, items, extra = {}) => {
    const cur = snap.routes[key]?.items || [], byKey = new Map(cur.map((x) => [itemKey(x), x])); let n = 0;
    for (const it of items) { const k = itemKey(it); if (!byKey.has(k)) n++; byKey.set(k, it); }
    snap.routes[key] = { ...(snap.routes[key] || {}), ...extra, at: seen, items: [...byKey.values()] };
    return n;
  };
  snap.routes ||= {};
  const nOut = merge(`${O.code}-${dest}`, go, { tips: [...new Set([...(snap.routes[`${O.code}-${dest}`]?.tips || []), ...tips])].filter(usefulTip).slice(-8), consulted: [...new Set([...(snap.routes[`${O.code}-${dest}`]?.consulted || []), ...consulted])] });
  const nBack = merge(`${dest}-${O.code}`, ret);
  snap.mete = [...new Set([...(snap.mete || []), dest])];
  snap.at = seen; snap.consulted = [...new Set([...(snap.consulted || []), ...consulted])];
  appendStorico([...go, ...ret].map((it) => obsOf(it, seen)), dir);
  return { route: `${O.name} → ${P.name}`, out: nOut, back: nBack, totOut: snap.routes[`${O.code}-${dest}`].items.length, totBack: snap.routes[`${dest}-${O.code}`].items.length, scartate };
}
// le mete viste verso ovunque (pagine "Ovunque" dei comparatori)
export function addAnywhere(snap, { from = 'ROM', destinations = [], consulted = [], seen = today() }, dir = DIR) {
  const O = originOf(from), rows = new Map((snap.anywhere?.rows || []).map((x) => [x.code, x])); let n = 0; const st = [];
  for (const d of destinations) {
    const a = air(String(d.iata || '').toUpperCase()) || resolvePlace(d.city)?.airports?.[0]; if (!a || !(d.price_eur > 0)) continue;
    const c = a.metro || a.iata; if (c === O.code || O.airports.includes(a.iata)) continue;
    const row = { code: c, name: cityOf(c) || d.city, country: a.country, region: a.region, lon: a.lon, lat: a.lat, price: Math.round(d.price_eur), date: /^\d{4}-\d{2}-\d{2}$/.test(d.date || '') ? d.date : null, returnDate: /^\d{4}-\d{2}-\d{2}$/.test(d.return_date || '') ? d.return_date : null, airline: d.airline || null, exact: !!d.exact, source: d.source_name || host(d.source_url), link: d.source_url || null, seen };
    const cur = rows.get(c); if (!cur || cur.seen < seen || cur.price > row.price) { if (!cur) n++; rows.set(c, row); }
    if (row.date) st.push({ seen, dep: row.date, from: O.main.iata, to: c, price: row.price, stops: null, carriers: row.airline ? [row.airline] : [], ctype: null, self: false, oneWay: !row.returnDate, source: `claude:${row.source}`, exact: row.exact, url: row.link });
  }
  snap.anywhere = { at: seen, rows: [...rows.values()], consulted: [...new Set([...(snap.anywhere?.consulted || []), ...consulted])] };
  snap.at = seen; appendStorico(st, dir);
  return { mete: n, tot: snap.anywhere.rows.length };
}
// via le offerte già partite e quelle viste troppo tempo fa
export function expire(snap, maxAge = MAX_AGE) {
  const t = today(), old = (s) => !s || (Date.parse(t) - Date.parse(s)) / DAY > maxAge;
  for (const [k, v] of Object.entries(snap.routes || {})) { v.items = (v.items || []).filter((it) => it.legs[0].dep.slice(0, 10) > t && !old(it.seen || v.at)); if (!v.items.length && old(v.at)) delete snap.routes[k]; }
  if (snap.anywhere) { snap.anywhere.rows = snap.anywhere.rows.filter((x) => (!x.date || x.date > t) && !old(x.seen || snap.anywhere.at)); if (!snap.anywhere.rows.length) snap.anywhere = null; }
  snap.mete = (snap.mete || []).filter((m) => Object.keys(snap.routes || {}).some((k) => k.endsWith('-' + m)));
  return snap;
}
// tutte le righe dello storico (per la vedetta e le reti)
export function storico(dir = DIR) {
  const d = path.join(dir, 'storico'); let out = [];
  try { for (const f of fs.readdirSync(d).filter((x) => x.endsWith('.jsonl')).sort()) for (const line of fs.readFileSync(path.join(d, f), 'utf8').split('\n')) if (line.trim()) try { out.push(JSON.parse(line)); } catch {} } catch {}
  return out;
}

export { explore, decorate } from './studio-view.mjs';
