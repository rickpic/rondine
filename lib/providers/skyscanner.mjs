// Skyscanner Partners API (developers.skyscanner.net). Due servizi:
//   live: i prezzi dal vivo di compagnie e agenzie per una data (crea la ricerca, poi la interroga finché è completa);
//   indicative: i prezzi indicativi di un mese intero, anche verso "ovunque".
// L'accesso è solo per partner approvati: serve una chiave. Senza chiave Rondine non lo usa.
'use strict';
import { carrierType } from '../hacks.mjs';
const BASE = 'https://partners.api.skyscanner.net/apiservices/v3/flights';
const ymd = (s) => ({ year: +s.slice(0, 4), month: +s.slice(5, 7), day: +s.slice(8, 10) });
const iso = (d) => (d ? `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}T${String(d.hour ?? 0).padStart(2, '0')}:${String(d.minute ?? 0).padStart(2, '0')}` : null);
const money = (p) => { const a = +p?.amount; if (!isFinite(a)) return null; const u = p.unit || 'PRICE_UNIT_WHOLE'; return Math.round(u === 'PRICE_UNIT_MILLI' ? a / 1000 : u === 'PRICE_UNIT_CENTI' ? a / 100 : u === 'PRICE_UNIT_MICRO' ? a / 1e6 : a); };
async function post(key, path, body) {
  const r = await fetch(`${BASE}${path}`, { method: 'POST', headers: { 'x-api-key': key, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30000) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`Skyscanner: ${j.message || r.status}`); return j;
}
export async function search(key, { from, to, date, ret = null }) {
  const legs = [{ originPlaceId: { iata: from }, destinationPlaceId: { iata: to }, date: ymd(date) }];
  if (ret) legs.push({ originPlaceId: { iata: to }, destinationPlaceId: { iata: from }, date: ymd(ret) });
  let j = await post(key, '/live/search/create', { query: { market: 'IT', locale: 'it-IT', currency: 'EUR', queryLegs: legs, adults: 1, cabinClass: 'CABIN_CLASS_ECONOMY' } });
  for (let k = 0; k < 3 && j.status !== 'RESULT_STATUS_COMPLETE' && j.sessionToken; k++) { await new Promise((r) => setTimeout(r, 1500)); j = await post(key, `/live/search/poll/${j.sessionToken}`); }
  const R = j.content?.results || {}, P = R.places || {}, C = R.carriers || {}, S = R.segments || {}, L = R.legs || {};
  const code = (id) => P[id]?.iata || id, car = (id) => C[id]?.iata || C[id]?.name || id;
  const legOf = (lid) => (L[lid]?.segmentIds || []).map((sid) => { const s = S[sid]; return { from: code(s.originPlaceId), to: code(s.destinationPlaceId), dep: iso(s.departureDateTime), arr: iso(s.arrivalDateTime), carrier: car(s.marketingCarrierId), flight: `${car(s.marketingCarrierId)}${s.marketingFlightNumber || ''}`, min: s.durationInMinutes }; });
  return Object.entries(R.itineraries || {}).map(([id, it]) => {
    const po = it.pricingOptions?.[0], price = money(po?.price); if (price == null) return null;
    const out = legOf(it.legIds?.[0]), back = it.legIds?.[1] ? legOf(it.legIds[1]) : null; if (!out.length) return null;
    const carriers = [...new Set(out.map((l) => l.carrier))], types = [...new Set(carriers.map(carrierType))];
    return { id: `sky-${id}`, price, currency: 'EUR', legs: out, backLegs: back, stops: out.length - 1, durationMin: L[it.legIds[0]]?.durationInMinutes ?? null, carriers, ctype: types.length > 1 ? 'mix' : types[0], oneTicket: true, roundTrip: !!back, source: 'skyscanner', link: po?.items?.[0]?.deepLink || null };
  }).filter(Boolean);
}
// prezzi indicativi di un mese da Roma verso ovunque: [{ to, date, price, direct }]
export async function anywhere(key, { from, month }) {
  const [y, m] = month.split('-').map(Number);
  const j = await post(key, '/indicative/search', { query: { market: 'IT', locale: 'it-IT', currency: 'EUR', queryLegs: [{ originPlace: { queryPlace: { iata: from } }, destinationPlace: { anywhere: true }, dateRange: { startDate: { year: y, month: m }, endDate: { year: y, month: m } } }] } });
  const R = j.content?.results || {}, P = R.places || {};
  return Object.values(R.quotes || {}).map((q) => { const o = q.outboundLeg || {}, p = P[o.destinationPlaceId]; return p?.iata ? { to: p.iata, date: iso(o.departureDateTime)?.slice(0, 10), price: money(q.minPrice), direct: !!q.isDirect, source: 'skyscanner' } : null; }).filter((x) => x && x.price);
}
