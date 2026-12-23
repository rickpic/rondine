// Google Flights, attraverso SerpApi (serpapi.com). Prezzi dal vivo di quasi tutte le compagnie, comprese le low cost
// che Google mostra, e lo storico del prezzo degli ultimi due mesi per quella ricerca: oro per la vedetta.
// Ogni chiamata consuma una ricerca del piano SerpApi: il registro tiene il conto e si ferma al tetto mensile.
'use strict';
import { carrierType } from '../hacks.mjs';

const URL_ = 'https://serpapi.com/search.json';
const code = (fn) => String(fn || '').trim().split(/\s+/)[0].toUpperCase();
const iso = (s) => String(s || '').replace(' ', 'T').slice(0, 16);

export async function search(key, { from, to, date, ret }) {
  const q = new URLSearchParams({ engine: 'google_flights', departure_id: [].concat(from).join(','), arrival_id: [].concat(to).join(','), outbound_date: date, type: ret ? '1' : '2', currency: 'EUR', hl: 'it', gl: 'it', api_key: key });
  if (ret) q.set('return_date', ret);
  const r = await fetch(`${URL_}?${q}`, { signal: AbortSignal.timeout(45000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(`SerpApi: ${j.error || r.status}`);
  const all = [...(j.best_flights || []), ...(j.other_flights || [])];
  const items = all.filter((o) => o.price).map((o, i) => {
    const legs = (o.flights || []).map((f) => ({ from: f.departure_airport?.id, to: f.arrival_airport?.id, dep: iso(f.departure_airport?.time), arr: iso(f.arrival_airport?.time), carrier: code(f.flight_number) || f.airline, airline: f.airline, flight: String(f.flight_number || '').replace(/\s+/g, ''), min: f.duration }));
    const carriers = [...new Set(legs.map((l) => l.carrier))], types = [...new Set(carriers.map(carrierType))];
    return { id: `g-${date}-${i}-${o.price}`, price: o.price, currency: 'EUR', legs, stops: Math.max(0, legs.length - 1), durationMin: o.total_duration, carriers, ctype: types.length > 1 ? 'mix' : types[0], oneTicket: true, source: 'google', roundTrip: !!ret, overnight: (o.layovers || []).some((l) => l.overnight), link: j.search_metadata?.google_flights_url || null };
  });
  const pi = j.price_insights || null;
  const insights = pi ? { lowest: pi.lowest_price, level: pi.price_level, typical: pi.typical_price_range, history: (pi.price_history || []).map(([ts, p]) => ({ seen: new Date(ts * 1000).toISOString().slice(0, 10), price: p })) } : null;
  return { items, insights };
}
