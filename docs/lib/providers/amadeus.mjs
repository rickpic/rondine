// Amadeus Travel Builder (api.amadeus.com): prezzi dal vivo presi direttamente dalle compagnie, gratis con una chiave
// che si chiede ad Amadeus. Copre una ventina di compagnie tradizionali (ITA, BA, TAP, Finnair, Qatar, Etihad, Delta,
// United, Air Canada, EgyptAir, Tunisair...), niente low cost. Ogni offerta ha il link alla pagina della compagnia.
// Gli orari arrivano nell'ora locale dell'aeroporto: si tengono così, senza convertirli.
'use strict';
import { carrierType } from '../hacks.mjs';

const BASE = 'https://api.amadeus.com/api/v3/search/';
const toMin = (hm) => { const m = /^(\d+):(\d+)$/.exec(hm || ''); return m ? +m[1] * 60 + +m[2] : null; };
const local = (s) => String(s || '').slice(0, 16);   // "2027-01-03T21:00:00+01:00" → "2027-01-03T21:00", l'ora del posto

function legsOf(bound) {
  return (bound?.flights || []).map((f) => ({ from: f.origin?.airport, to: f.destination?.airport, dep: local(f.departs_at), arr: local(f.arrives_at), carrier: f.marketing_airline, flight: `${f.marketing_airline}${f.flight_number}`, min: toMin(f.duration), cabin: f.booking_infos?.[0]?.travel_class }));
}

export async function search(key, { from, to, date, ret }) {
  const q = new URLSearchParams({ origins: ret ? `${from},${to}` : from, destinations: ret ? `${to},${from}` : to, dates: ret ? `${date},${ret}` : date, locale: 'it-IT', flow: 'NETWORK', adults: '1', travel_class: 'ECONOMY', currency: 'EUR', number_of_results: '15' });
  const r = await fetch(`${BASE}?${q}`, { headers: { 'X-API-Key': key, Accept: 'application/json' }, signal: AbortSignal.timeout(45000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { let why = j.errors?.[0]?.detail || j.message || r.status; try { why = Object.entries(JSON.parse(j.message)).map(([k, v]) => `${k}: ${v}`).join(', '); } catch {} throw new Error(`Amadeus: ${why}`); }
  return (j.results || []).filter((o) => o.fare?.currency === 'EUR' && o.fare?.itinerary_price?.total_fare > 0).map((o, i) => {
    const [b0, b1] = o.bounds || [], legs = legsOf(b0), back = ret ? legsOf(b1) : null;
    const carriers = [...new Set(legs.map((l) => l.carrier))], types = [...new Set(carriers.map(carrierType))];
    const bags = b0?.included_checked_bags?.[0];
    return {
      id: `am-${o.merchant}-${date}-${i}`, price: Math.round(o.fare.itinerary_price.total_fare), currency: 'EUR', legs, stops: Math.max(0, legs.length - 1), durationMin: toMin(b0?.duration), carriers, ctype: types.length > 1 ? 'mix' : types[0], oneTicket: true, source: 'amadeus', roundTrip: !!ret,
      ...(back?.length ? { backLegs: back, backStops: Math.max(0, back.length - 1), backDurationMin: toMin(b1?.duration), backCarriers: [...new Set(back.map((l) => l.carrier))], returnDate: ret } : {}),
      checkedBag: bags ? (bags.type === 'piece' ? `${bags.quantity || 1} bagaglio in stiva` : `${bags.weight_amount} ${bags.weight_unit} in stiva`) : null,
      link: o.deep_link || null, seller: o.merchant,
    };
  });
}
