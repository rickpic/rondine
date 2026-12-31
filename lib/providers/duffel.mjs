// Duffel (duffel.com): offerte prenotabili da centinaia di compagnie via NDC e GDS. Le prime 1.500 ricerche per ogni
// biglietto comprato sono gratis, oltre costano mezzo centesimo di dollaro l'una. Un token di
// prova (duffel_test_...) restituisce solo la compagnia finta "Duffel Airways" e il sito lo segnala.
'use strict';
import { carrierType } from '../hacks.mjs';

const toMin = (iso) => { const m = /P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/.exec(iso || ''); return m ? (+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0) : null; };
const FX = { EUR: 1, USD: .92, GBP: 1.17, CHF: 1.05 };   // cambio di massima, solo per confrontare: il prezzo vero è quello in valuta

export async function search(token, { from, to, date, ret }) {
  const slices = [{ origin: from, destination: to, departure_date: date }]; if (ret) slices.push({ origin: to, destination: from, departure_date: ret });
  const r = await fetch('https://api.duffel.com/air/offer_requests?return_offers=true&supplier_timeout=20000', {
    method: 'POST', signal: AbortSignal.timeout(45000),
    headers: { Authorization: `Bearer ${token}`, 'Duffel-Version': 'v2', 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ data: { slices, passengers: [{ type: 'adult' }], cabin_class: 'economy', max_connections: 1 } }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Duffel: ${j.errors?.[0]?.message || r.status}`);
  const test = token.startsWith('duffel_test');
  return (j.data?.offers || []).slice(0, 40).map((o) => {
    const segs = (sl) => (sl?.segments || []).map((g) => ({ from: g.origin?.iata_code, to: g.destination?.iata_code, dep: String(g.departing_at).slice(0, 16), arr: String(g.arriving_at).slice(0, 16), carrier: g.marketing_carrier?.iata_code, airline: g.marketing_carrier?.name, flight: `${g.marketing_carrier?.iata_code}${g.marketing_carrier_flight_number}`, min: toMin(g.duration) }));
    const s = o.slices?.[0] || {}, legs = segs(s), b = o.slices?.[1], back = ret && b ? segs(b) : null;
    const carriers = [...new Set(legs.map((l) => l.carrier))], types = [...new Set(carriers.map(carrierType))], cur = o.total_currency;
    return { id: `df-${o.id}`, price: Math.round(+o.total_amount * (FX[cur] || 1)), priceOriginal: `${o.total_amount} ${cur}`, currency: 'EUR', legs, stops: Math.max(0, legs.length - 1), durationMin: toMin(s.duration), carriers, ctype: types.length > 1 ? 'mix' : types[0], oneTicket: true, source: test ? 'duffel-prova' : 'duffel', roundTrip: !!ret, link: null,
      ...(back?.length ? { backLegs: back, backStops: Math.max(0, back.length - 1), backDurationMin: toMin(b.duration), backCarriers: [...new Set(back.map((l) => l.carrier))], returnDate: ret } : {}) };
  });
}
