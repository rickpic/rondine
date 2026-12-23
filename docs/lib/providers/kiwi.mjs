// Kiwi.com Tequila (tequila.kiwi.com). Il motore di Kiwi combina compagnie che non collaborano tra loro
// (lo scalo fai da te, che Kiwi chiama "virtual interlining") e accetta mete aperte: senza fly_to cerca ovunque.
// L'accesso oggi è per partner: serve una chiave Tequila approvata. Senza chiave Rondine non lo usa.
'use strict';
import { carrierType } from '../hacks.mjs';
const BASE = 'https://api.tequila.kiwi.com/v2/search';
const dmy = (d) => d.slice(0, 10).split('-').reverse().join('/');
const leg = (x) => ({ from: x.flyFrom, to: x.flyTo, dep: String(x.local_departure).slice(0, 16), arr: String(x.local_arrival).slice(0, 16), carrier: x.airline, flight: `${x.airline}${x.flight_no ?? ''}`, min: Math.round((Date.parse(x.utc_arrival) - Date.parse(x.utc_departure)) / 6e4) });
// from/to: array di codici (to può mancare: ovunque). date..dateTo: finestra di partenza. ret o nights: andata e ritorno
export async function search(key, { from, to = null, date, dateTo = null, ret = null, nightsMin = null, nightsMax = null, limit = 30 }) {
  const q = new URLSearchParams({ fly_from: [].concat(from).join(','), date_from: dmy(date), date_to: dmy(dateTo || date), curr: 'EUR', locale: 'it', limit: String(limit), sort: 'price', max_stopovers: '2', vehicle_type: 'aircraft', one_for_city: to ? '0' : '1' });
  if (to) q.set('fly_to', [].concat(to).join(','));
  if (ret) { q.set('flight_type', 'round'); q.set('return_from', dmy(ret)); q.set('return_to', dmy(ret)); }
  else if (nightsMin) { q.set('flight_type', 'round'); q.set('nights_in_dst_from', String(nightsMin)); q.set('nights_in_dst_to', String(nightsMax || nightsMin)); }
  else q.set('flight_type', 'oneway');
  const r = await fetch(`${BASE}?${q}`, { headers: { apikey: key, accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Kiwi: ${j.error || j.message || r.status}`);
  return (j.data || []).map((d, i) => {
    const out = (d.route || []).filter((x) => !x.return), back = (d.route || []).filter((x) => x.return);
    const carriers = [...new Set(out.map((x) => x.airline))], types = [...new Set(carriers.map(carrierType))];
    return { id: `kiwi-${d.id || i}`, price: Math.round(d.price), currency: 'EUR', legs: out.map(leg), backLegs: back.length ? back.map(leg) : null, stops: Math.max(0, out.length - 1), durationMin: d.duration?.departure ? Math.round(d.duration.departure / 60) : null, carriers, ctype: types.length > 1 ? 'mix' : types[0], oneTicket: !d.virtual_interlining, selfTransfer: !!d.virtual_interlining, roundTrip: back.length > 0, source: 'kiwi', link: d.deep_link || null };
  });
}
