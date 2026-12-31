// Ignav (ignav.com): prezzi dal vivo in JSON, con 1.000 richieste gratuite (poi 2 $ ogni mille). I suoi termini
// permettono di mostrare i risultati. Non dice da dove prende i prezzi: Rondine li segna con la fonte "Ignav".
// Mercato italiano (IT): prezzi in euro. Una ricerca = una richiesta; il calendario = una richiesta ogni 31 giorni;
// i link per prenotare sono una richiesta in più, e si chiedono solo per le due offerte più economiche.
'use strict';
import { carrierType } from '../hacks.mjs';

const BASE = 'https://ignav.com/api';
async function post(key, path, body) {
  const r = await fetch(BASE + path, { method: 'POST', headers: { 'X-Api-Key': key, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ market: 'IT', ...body }), signal: AbortSignal.timeout(45000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Ignav: ${j.error?.message || j.message || j.error || r.status}`);
  return j;
}
const legsOf = (part) => (part?.segments || []).map((g) => ({ from: g.departure_airport, to: g.arrival_airport, dep: String(g.departure_time_local || '').slice(0, 16), arr: String(g.arrival_time_local || '').slice(0, 16), carrier: g.marketing_carrier_code, airline: g.marketing_carrier_name, flight: `${g.marketing_carrier_code}${g.flight_number}`, min: g.duration_minutes ?? null }));

// i link per comprare: un gruppo = un acquisto. Se andata e ritorno stanno in due gruppi, servono due link.
async function linksFor(key, id) {
  const j = await post(key, '/fares/booking-links', { ignav_id: id, adults: 1 });
  const pick = (g) => (g?.links || []).find((l) => l.specificity === 'exact_flight') || g?.links?.[0];
  const opts = j.booking_options || [], whole = opts.find((g) => (g.legs || []).includes('outbound') && (g.legs || []).includes('inbound'));
  if (whole || opts.length === 1) { const l = pick(whole || opts[0]); return { link: l?.url || null, seller: l?.provider_name }; }
  const o = pick(opts.find((g) => (g.legs || []).includes('outbound'))), b = pick(opts.find((g) => (g.legs || []).includes('inbound')));
  return { link: o?.url || null, seller: o?.provider_name, backLink: b?.url || null, backSeller: b?.provider_name, twoPurchases: !!b };
}

export async function search(key, { from, to, date, ret, withLinks = 2 }) {
  const body = { origin: from, destination: to, departure_date: date, adults: 1, cabin_class: 'economy' };
  const j = await post(key, ret ? '/fares/round-trip' : '/fares/one-way', ret ? { ...body, return_date: ret } : body);
  const items = (j.itineraries || []).filter((it) => it.price?.currency === 'EUR' && it.price?.amount > 0).map((it) => {
    const legs = legsOf(it.outbound), back = ret ? legsOf(it.inbound) : null;
    const carriers = [...new Set(legs.map((l) => l.carrier))], types = [...new Set(carriers.map(carrierType))];
    return {
      id: `ig-${it.ignav_id}`, ignavId: it.ignav_id, price: Math.round(it.price.amount), currency: 'EUR', verified: it.price.status === 'verified', legs, stops: Math.max(0, legs.length - 1), durationMin: it.outbound?.duration_minutes ?? null, carriers, ctype: types.length > 1 ? 'mix' : types[0], oneTicket: !it.has_mixed_carriers, source: 'ignav', roundTrip: !!ret,
      ...(back?.length ? { backLegs: back, backStops: Math.max(0, back.length - 1), backDurationMin: it.inbound?.duration_minutes ?? null, backCarriers: [...new Set(back.map((l) => l.carrier))], returnDate: ret } : {}),
      priceLevel: it.price_context?.level || null, link: null,
    };
  }).sort((a, b) => a.price - b.price);
  for (const it of items.slice(0, withLinks)) try { Object.assign(it, await linksFor(key, it.ignavId)); } catch {}
  return items;
}

// il prezzo più basso di ogni giorno, fino a 31 giorni per richiesta. stay = notti, per i prezzi di andata e ritorno.
export async function cheapestDates(key, { from, to, start, end, stay = null }) {
  const out = [];
  for (let s = new Date(start + 'T00:00:00Z'); s <= new Date(end + 'T00:00:00Z');) {
    const e = new Date(Math.min(Date.parse(end + 'T00:00:00Z'), s.getTime() + 30 * 864e5));
    const j = await post(key, '/fares/cheapest-dates', { origin: from, destination: to, departure_date_range: { start: s.toISOString().slice(0, 10), end: e.toISOString().slice(0, 10) }, adults: 1, ...(stay ? { stay_days: stay } : {}) });
    for (const d of j.dates || []) if (d.status === 'priced' && d.price?.currency === 'EUR') out.push({ date: d.departure_date, returnDate: d.return_date || null, price: Math.round(d.price.amount) });
    s = new Date(e.getTime() + 864e5);
  }
  return out;
}
