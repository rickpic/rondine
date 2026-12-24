// Travelpayouts / Aviasales Data API (travelpayouts.com, token gratuito). Sono i prezzi più bassi trovati dagli
// utenti di Aviasales nelle ultime 48 ore: ottimi per esplorare un mese intero e molti hub senza spendere, ma vanno
// confermati dal vivo prima di comprare. Il sito li segna come "in cache".
'use strict';
import { carrierType } from '../hacks.mjs';

const BASE = 'https://api.travelpayouts.com/aviasales/v3/prices_for_dates';
export async function prices(token, { from, to, when, ret, direct = false, limit = 200 }) {
  const q = new URLSearchParams({ origin: from, destination: to, departure_at: when, one_way: ret ? 'false' : 'true', direct: String(direct), sorting: 'price', limit: String(limit), currency: 'eur', market: 'it', token });
  if (ret) q.set('return_at', ret);
  const r = await fetch(`${BASE}?${q}`, { signal: AbortSignal.timeout(30000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.success === false) throw new Error(`Travelpayouts: ${j.error || r.status}`);
  return (j.data || []).map((d, i) => {
    const dep = String(d.departure_at || '').slice(0, 16), min = d.duration_to || d.duration || null;
    const arr = min ? new Date(Date.parse(d.departure_at) + min * 6e4).toISOString().slice(0, 16) : null;
    const carriers = [d.airline].filter(Boolean);
    return { id: `tp-${dep}-${i}`, price: d.price, currency: 'EUR', legs: [{ from: d.origin_airport || d.origin, to: d.destination_airport || d.destination, dep, arr, carrier: d.airline, flight: `${d.airline}${d.flight_number || ''}`, min, stopsInside: d.transfers || 0 }], stops: d.transfers || 0, durationMin: min, carriers, ctype: carrierType(d.airline), oneTicket: true, source: 'aviasales', cached: true, roundTrip: !!ret, link: d.link ? `https://www.aviasales.com${d.link}` : null };
  });
}

// da Roma verso ovunque in un mese: senza destinazione Aviasales risponde con le mete più economiche.
// Con one_way 'true' dà un solo volo al giorno (una trentina di mete al mese); con 'false' dà i biglietti di andata
// e ritorno di tutte le mete (centinaia), ognuno con la sua data di ritorno: per Ovunque si chiede quelli.
export async function anywhere(token, { from, when, roundTrip = false }) {
  const q = new URLSearchParams({ origin: from, departure_at: when, one_way: roundTrip ? 'false' : 'true', sorting: 'price', limit: '1000', currency: 'eur', market: 'it', token });
  const r = await fetch(`${BASE}?${q}`, { signal: AbortSignal.timeout(30000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.success === false) throw new Error(`Travelpayouts: ${j.error || r.status}`);
  return (j.data || []).map((d) => ({ to: d.destination_airport || d.destination, city: d.destination, date: String(d.departure_at || '').slice(0, 10), returnDate: roundTrip && d.return_at ? String(d.return_at).slice(0, 10) : null, price: d.price, stops: d.transfers || 0, backStops: d.return_transfers ?? null, carriers: [d.airline].filter(Boolean), source: 'aviasales', link: d.link ? `https://www.aviasales.com${d.link}` : null }));
}
