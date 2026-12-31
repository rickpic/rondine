// Rondine — le fonti dei prezzi.
// Una sola porta per il resto del sito. Sceglie la fonte giusta per ogni domanda:
//   esplorare (molte ricerche, mesi interi, molti hub): Aviasales in cache, gratis;
//   confermare (le poche soluzioni finali): Google Flights via SerpApi, poi Duffel;
//   storico per la vedetta: lo storico di Google, più tutto quello che abbiamo già visto.
// Se non c'è nessuna chiave, risponde il mondo dimostrativo, e lo dice. I prezzi veri non si mescolano mai con quelli finti.
// Ogni prezzo vero visto finisce in osservazioni.jsonl con il giorno in cui è stato visto.
'use strict';
import * as world from '../world.mjs';
import * as serp from './serpapi.mjs';
import * as tp from './travelpayouts.mjs';
import * as duffel from './duffel.mjs';
import * as kiwi from './kiwi.mjs';
import * as sky from './skyscanner.mjs';
import * as amadeus from './amadeus.mjs';
import * as ignav from './ignav.mjs';
import { settings, cacheGet, cacheSet, appendObservations, quota, useQuota, readObservations, log } from '../store.mjs';
import { BY_IATA, HOME, AIRPORTS, METROS } from '../airports.mjs';

const H = 36e5;
export const SOURCES = {
  google: { name: 'Google Flights (SerpApi)', live: true, url: 'https://serpapi.com/google-flights-api', key: 'serpapi', note: 'prezzi dal vivo e storico del prezzo; piano gratuito con poche ricerche al mese' },
  aviasales: { name: 'Aviasales (Travelpayouts)', live: false, url: 'https://www.travelpayouts.com', key: 'travelpayouts', note: 'prezzi trovati nelle ultime 48 ore, gratis: per esplorare mesi e hub' },
  kiwi: { name: 'Kiwi.com (Tequila)', live: true, url: 'https://tequila.kiwi.com', key: 'kiwi', partner: true, note: 'combina compagnie diverse (scalo fai da te) e cerca anche ovunque; chiave solo per partner' },
  skyscanner: { name: 'Skyscanner (Partners API)', live: true, url: 'https://developers.skyscanner.net', key: 'skyscanner', partner: true, note: 'prezzi dal vivo di compagnie e agenzie e prezzi indicativi verso ovunque; chiave solo per partner' },
  duffel: { name: 'Duffel', live: true, url: 'https://duffel.com', key: 'duffel', note: 'offerte prenotabili via NDC e GDS; 1.500 ricerche gratis per ogni biglietto comprato, poi mezzo centesimo l\'una' },
  amadeus: { name: 'Amadeus Travel Builder', live: true, url: 'https://github.com/AmadeusITGroup/amadeus-travel-toolkit', key: 'amadeus', note: 'prezzi dal vivo dalle compagnie tradizionali (ITA, BA, TAP, Qatar...), gratis; niente low cost' },
  ignav: { name: 'Ignav', live: true, url: 'https://ignav.com', key: 'ignav', note: 'prezzi dal vivo di tutte le compagnie e calendario di 31 giorni; 1.000 richieste gratis, poi 2 $ ogni mille' },
  demo: { name: 'Mondo dimostrativo', live: false, note: 'prezzi sintetici per provare il sito: non sono prezzi reali' },
};
// ------------------------------------------------------------------ la raccolta
// I prezzi raccolti ogni giorno dal tuo Claude (scripts/raccogli.mjs), che il sito online carica all'avvio.
// Le rotte sono "ROM-BKK" e "BKK-ROM"; ogni rotta ha i suoi biglietti, con la data e la fonte.
export const snap = () => globalThis.__RONDINE_PREZZI || null;
const hasStudy = () => { const s = snap(); return !!s && (Object.values(s.routes || {}).some((v) => v.items?.length) || !!s.anywhere?.rows?.length); };
function snapItems(from, to) {
  const s = snap(); if (!s) return [];
  const keys = [`${from}-${to}`]; for (const a of expand(from)) for (const b of expand(to)) keys.push(`${a}-${b}`);
  const metroOf = (c) => AIRPORTS.find((x) => x.iata === c)?.metro || c; keys.push(`${metroOf(from)}-${metroOf(to)}`);
  const out = []; for (const k of new Set(keys)) out.push(...(s.routes?.[k]?.items || []));
  return out;
}
export const collectedRoutes = () => Object.keys(snap()?.routes || {});
// il tuo Claude è pronto? Lo aggiorna il server (lib/providers/claude-web.mjs status)
let claudeReady = false;
export const setClaudeReady = (v) => { claudeReady = !!v; };
// da dove vengono i prezzi: 'api' (chiavi), 'claude' (il tuo Claude sul web) o 'demo' (mondo dimostrativo)
export function source() {
  const s = settings(), k = s.keys, api = !!(k.serpapi || k.travelpayouts || k.duffel || k.kiwi || k.skyscanner || k.amadeus || k.ignav), pref = s.priceSource || 'auto';
  if (pref === 'demo') return 'demo';
  // i prezzi studiati (in chat, dalla raccolta, dal tuo Claude): il sito risponde da lì, senza consumare il piano a ogni ricerca
  if (!api && pref !== 'claude' && (hasStudy() || (snap() && claudeReady))) return 'raccolta';
  if (pref === 'claude') return claudeReady ? 'claude' : api ? 'api' : 'demo';
  if (pref === 'api') return api ? 'api' : claudeReady ? 'claude' : 'demo';
  return api ? 'api' : 'demo';   // il tuo Claude cerca dal sito solo se lo scegli ("Il tuo Claude sul web") o premi il pulsante
}
export function status() {
  const s = settings(), k = s.keys, src = source();
  const real = src !== 'demo';
  return { demo: !real, source: src, claude: { ready: claudeReady }, priceSource: s.priceSource || 'auto', sources: Object.entries(SOURCES).map(([id, v]) => ({ id, ...v, configured: id === 'demo' ? !real : !!k[v.key], used: id === 'google' ? quota('serpapi') : undefined, cap: id === 'google' ? s.maxSerpPerMonth : undefined })) };
}
export const isDemo = () => status().demo;
const today = () => new Date().toISOString().slice(0, 10);
// un gruppo cittadino (ROM, LON, TYO) diventa la lista dei suoi aeroporti
export const expand = (c) => (METROS[c] ? AIRPORTS.filter((a) => a.metro === c).map((a) => a.iata) : [c]);
function demoSearch(from, to, date) {
  const out = []; for (const a of expand(from)) for (const b of expand(to)) out.push(...world.search(a, b, date));
  return out.sort((x, y) => x.price - y.price);
}
// andata e ritorno con lo stesso biglietto, nel mondo dimostrativo: solo le compagnie tradizionali lo scontano
function demoRound(from, to, date, ret) {
  const outs = demoSearch(from, to, date).slice(0, 10), backs = demoSearch(to, from, ret).slice(0, 12), res = [];
  for (const o of outs) {
    if (o.ctype === 'lc' || o.ctype === 'lh') continue;
    const b = backs.find((x) => x.ctype !== 'lc' && x.carriers.some((c) => o.carriers.includes(c))); if (!b) continue;
    const f = o.durationMin > 300 ? .8 : .92;
    res.push({ ...o, id: o.id + '-ar', price: Math.round((o.price + b.price) * f), backLegs: b.legs, backStops: b.stops, backDurationMin: b.durationMin, backCarriers: b.carriers, roundTrip: true });
  }
  return res.sort((a, b) => a.price - b.price);
}
function demoCalendar(from, to, start, end) {
  const per = []; for (const a of expand(from)) for (const b of expand(to)) per.push(world.calendar(a, b, start, end));
  return per[0].map((d, i) => per.reduce((best, cal) => (cal[i].price != null && (best.price == null || cal[i].price < best.price) ? cal[i] : best), d));
}
function demoHistory(from, to, date, days) {
  const per = []; for (const a of expand(from)) for (const b of expand(to)) per.push(world.history(a, b, date, days));
  const by = new Map(); for (const h of per.flat()) { const c = by.get(h.seen); if (!c || h.price < c.price) by.set(h.seen, h); }
  return [...by.values()].sort((a, b) => (a.seen < b.seen ? -1 : 1));
}

function remember(items, q) {
  const seen = today(), rows = [];
  for (const it of items) if (it.source !== 'demo' && it.source !== 'duffel-prova') rows.push({ seen, dep: it.legs[0]?.dep?.slice(0, 10) || q.date, from: it.legs[0]?.from || q.from, to: it.legs.at(-1)?.to || q.to, price: it.price, stops: it.stops, durationMin: it.durationMin, carriers: it.carriers, ctype: it.ctype, self: false, oneWay: !it.roundTrip, source: it.source });
  appendObservations(rows);
}

// Una ricerca su una data. mode: 'explore' | 'confirm'. Ritorna { items, source, demo, insights? }
export async function search({ from, to, date, ret = null, mode = 'explore' }) {
  const s = settings(), k = s.keys;
  if (isDemo()) return { items: (ret ? demoRound(from, to, date, ret) : demoSearch(from, to, date)).slice(0, 10), source: 'demo', demo: true };
  if (source() === 'raccolta') return { items: snapItems(from, to).filter((it) => it.legs[0].dep.startsWith(date) && (ret ? it.roundTrip && it.returnDate === ret : !it.roundTrip)).sort((a, b) => a.price - b.price), source: 'raccolta', demo: false };
  const ck = `s|${from}|${to}|${date}|${ret}|${mode}`, hit = cacheGet(ck, 6 * H); if (hit) return hit;
  const order = mode === 'confirm' ? ['google', 'ignav', 'amadeus', 'skyscanner', 'kiwi', 'duffel', 'aviasales'] : ['aviasales', 'kiwi', 'skyscanner', 'ignav', 'amadeus', 'google', 'duffel'];
  const errors = [];
  for (const src of order) {
    try {
      let res = null;
      if (src === 'google' && k.serpapi && quota('serpapi') < s.maxSerpPerMonth) { useQuota('serpapi'); const r = await serp.search(k.serpapi, { from: expand(from), to: expand(to), date, ret }); res = { items: r.items, insights: r.insights, source: 'google' }; if (r.insights?.history?.length && !ret) appendObservations(r.insights.history.map((h) => ({ seen: h.seen, dep: date, from, to, price: h.price, stops: null, carriers: [], ctype: null, self: false, oneWay: true, source: 'google-storico' }))); }
      else if (src === 'kiwi' && k.kiwi) res = { items: await kiwi.search(k.kiwi, { from: expand(from), to: expand(to), date, ret }), source: 'kiwi' };
      else if (src === 'skyscanner' && k.skyscanner) res = { items: await sky.search(k.skyscanner, { from, to, date, ret }), source: 'skyscanner' };
      else if (src === 'ignav' && k.ignav) res = { items: await ignavSearch(k.ignav, { from, to, date, ret }), source: 'ignav' };
      else if (src === 'amadeus' && k.amadeus) res = { items: await amadeus.search(k.amadeus, { from, to, date, ret }), source: 'amadeus' };
      else if (src === 'duffel' && k.duffel) res = { items: await duffel.search(k.duffel, { from, to, date, ret }), source: 'duffel' };
      else if (src === 'aviasales' && k.travelpayouts) res = { items: (await tp.prices(k.travelpayouts, { from, to, when: date, ret })).filter((x) => x.legs[0].dep.startsWith(date)), source: 'aviasales' };
      if (!res) continue;
      res.items.sort((a, b) => a.price - b.price); res.demo = false;
      remember(res.items, { from, to, date }); cacheSet(ck, res);
      if (res.items.length || src === order.at(-1)) return res;
    } catch (e) { errors.push(e.message); log('fonte', src, 'errore:', e.message); }
  }
  return { items: [], source: null, demo: false, errors };
}

// Il prezzo più basso di ogni giorno in un intervallo (per il calendario e per scegliere le date).
export async function calendar({ from, to, start, end }) {
  if (isDemo()) return { days: demoCalendar(from, to, start, end), source: 'demo', demo: true };
  if (source() === 'raccolta') {
    const by = new Map(); for (const it of snapItems(from, to)) { if (it.roundTrip) continue; const d = it.legs[0].dep.slice(0, 10); if (d < start || d > end) continue; if (!by.has(d) || by.get(d).price > it.price) by.set(d, { date: d, price: it.price, stops: it.stops, carriers: it.carriers, source: 'raccolta' }); }
    const days = []; for (let d = new Date(start + 'T00:00:00Z'); d <= new Date(end + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) { const x = d.toISOString().slice(0, 10); days.push(by.get(x) || { date: x, price: null }); }
    return { days, source: 'raccolta', demo: false };
  }
  const k = settings().keys, ck = `c|${from}|${to}|${start}|${end}`, hit = cacheGet(ck, 6 * H); if (hit) return hit;
  const days = new Map();
  if (k.travelpayouts) {
    const months = new Set(); for (let d = new Date(start + 'T00:00:00Z'); d <= new Date(end + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) months.add(d.toISOString().slice(0, 7));
    for (const m of months) {
      try {
        const items = await tp.prices(k.travelpayouts, { from, to, when: m, limit: 1000 }); remember(items, { from, to });
        for (const it of items) { const d = it.legs[0].dep.slice(0, 10); if (d < start || d > end) continue; const cur = days.get(d); if (!cur || it.price < cur.price) days.set(d, { date: d, price: it.price, stops: it.stops, carriers: it.carriers, source: 'aviasales' }); }
      } catch (e) { log('calendario', e.message); }
    }
  }
  // Ignav: il prezzo dal vivo più basso di ogni giorno, una richiesta ogni 31 giorni. Vince se è più basso della cache.
  if (k.ignav) try {
    for (const d of await ignavDates(k.ignav, { from, to, start, end })) { const cur = days.get(d.date); if (!cur || d.price < cur.price) days.set(d.date, { date: d.date, price: d.price, stops: null, carriers: [], source: 'ignav' }); }
  } catch (e) { log('calendario ignav', e.message); }
  // quello che non sappiamo dalla cache lo prendiamo da ciò che abbiamo già visto
  for (const o of readObservations()) if (o.from === from && o.to === to && o.dep >= start && o.dep <= end && o.oneWay !== false) { const cur = days.get(o.dep); if (!cur) days.set(o.dep, { date: o.dep, price: o.price, stops: o.stops, carriers: o.carriers || [], source: o.source + ' (visto il ' + o.seen + ')' }); }
  const out = []; for (let d = new Date(start + 'T00:00:00Z'); d <= new Date(end + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) { const s = d.toISOString().slice(0, 10); out.push(days.get(s) || { date: s, price: null }); }
  const res = { days: out, source: k.travelpayouts ? 'aviasales' : k.ignav ? 'ignav' : 'osservazioni', demo: false };
  cacheSet(ck, res); return res;
}

// Lo storico del prezzo più basso di un volo, giorno per giorno: il pane della vedetta.
export function historyOf({ from, to, date, days = 120 }) {
  if (isDemo()) return { hist: demoHistory(from, to, date, days), source: 'demo', demo: true };
  const byDay = new Map();
  for (const o of readObservations()) {
    if (o.dep !== date || o.oneWay === false) continue;
    const okFrom = expand(from).includes(o.from) || o.from === from, okTo = expand(to).includes(o.to) || o.to === to;
    if (!okFrom || !okTo) continue;
    const cur = byDay.get(o.seen); if (!cur || o.price < cur.price) byDay.set(o.seen, { seen: o.seen, price: o.price, stops: o.stops, carriers: o.carriers || [], source: o.source });
  }
  return { hist: [...byDay.values()].sort((a, b) => (a.seen < b.seen ? -1 : 1)), source: 'osservazioni', demo: false };
}

// Da Roma verso ovunque: il prezzo più basso di sola andata per ogni meta, in una finestra di date.
// Nel mondo dimostrativo risponde null (il motore prova le mete una per una). [{ to, date, price, stops, carriers, source }]
export async function anywhere({ from = 'ROM', start, end, roundTrip = false }) {
  if (isDemo()) return null;
  if (source() === 'raccolta') return (snap()?.anywhere?.rows || []).filter((x) => !x.date || (x.date >= start && x.date <= end)).map((x) => ({ to: x.code, date: x.date, price: x.price, stops: null, carriers: x.airline ? [x.airline] : [], source: x.source }));
  const k = settings().keys, ck = `a|${from}|${start}|${end}${roundTrip ? '|ar' : ''}`, hit = cacheGet(ck, 6 * H); if (hit) return hit;
  // andata e ritorno: si tengono tutti i biglietti (date diverse = notti diverse), uno per coppia di date
  const trips = new Map(), keep = (x) => { if (!x?.to || !x.price || !x.returnDate || x.date < start || x.date > end) return; const key = `${x.to}|${x.date}|${x.returnDate}`; if (!trips.has(key) || trips.get(key).price > x.price) trips.set(key, x); };
  if (roundTrip && k.travelpayouts) for (const m of months0(start, end)) try { (await tp.anywhere(k.travelpayouts, { from, when: m, roundTrip: true })).forEach(keep); } catch (e) { log('ovunque aviasales a/r', e.message); }
  const best = new Map(), add = (x) => { if (!x?.to || !x.price || x.date < start || x.date > end) return; const cur = best.get(x.to); if (!cur || x.price < cur.price) best.set(x.to, x); };
  const months = new Set(); for (let d = new Date(start + 'T00:00:00Z'); d <= new Date(end + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) months.add(d.toISOString().slice(0, 7));
  if (k.travelpayouts) for (const m of months) try { (await tp.anywhere(k.travelpayouts, { from, when: m })).forEach(add); } catch (e) { log('ovunque aviasales', e.message); }
  if (k.skyscanner) for (const m of months) try { (await sky.anywhere(k.skyscanner, { from, month: m })).forEach(add); } catch (e) { log('ovunque skyscanner', e.message); }
  if (k.kiwi) try { (await kiwi.search(k.kiwi, { from: expand(from), date: start, dateTo: end, limit: 200 })).forEach((it) => add({ to: it.legs.at(-1).to, date: it.legs[0].dep.slice(0, 10), price: it.price, stops: it.stops, carriers: it.carriers, source: 'kiwi' })); } catch (e) { log('ovunque kiwi', e.message); }
  const out = [...trips.values(), ...best.values()]; cacheSet(ck, out); return out;
}
function months0(start, end) { const ms = new Set(); for (let d = new Date(start + 'T00:00:00Z'); d <= new Date(end + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) ms.add(d.toISOString().slice(0, 7)); return ms; }

// Ignav vuole un solo codice per parte: prima il codice della città (ROM, LON), se non lo conosce il primo aeroporto.
async function ignavTry(fn, from, to) {
  try { return await fn(from, to); }
  catch (e) { const f = expand(from)[0], t = expand(to)[0]; if (f === from && t === to) throw e; return fn(f, t); }
}
const ignavSearch = (key, q) => ignavTry((f, t) => ignav.search(key, { ...q, from: f, to: t }), q.from, q.to);
const ignavDates = (key, q) => ignavTry((f, t) => ignav.cheapestDates(key, { ...q, from: f, to: t }), q.from, q.to);
