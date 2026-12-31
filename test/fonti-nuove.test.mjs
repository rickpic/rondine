// Amadeus, Ignav e il ritorno di Duffel: le risposte sono finte ma con la forma documentata, e nessuna chiamata esce.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as amadeus from '../lib/providers/amadeus.mjs';
import * as ignav from '../lib/providers/ignav.mjs';
import * as duffel from '../lib/providers/duffel.mjs';

const calls = [];
function fake(routes) {
  globalThis.fetch = async (url, opt = {}) => {
    calls.push({ url: String(url), opt });
    const hit = Object.entries(routes).find(([k]) => String(url).includes(k));
    const [status, body] = hit ? hit[1] : [404, {}];
    return { ok: status < 400, status, json: async () => body };
  };
}

test('Amadeus: andata e ritorno con due tratte, ora locale, link della compagnia', async () => {
  fake({ 'api.amadeus.com': [200, { results: [
    { merchant: 'AZ', deep_link: 'https://www.ita-airways.com/x', fare: { currency: 'EUR', itinerary_price: { total_fare: 189.4 } },
      bounds: [
        { duration: '02:05', included_checked_bags: [{ type: 'piece', quantity: 1 }], flights: [{ marketing_airline: 'AZ', flight_number: '610', origin: { airport: 'FCO' }, destination: { airport: 'LHR' }, departs_at: '2027-03-05T08:00:00+01:00', arrives_at: '2027-03-05T10:05:00Z', duration: '02:05', booking_infos: [{ travel_class: 'ECONOMY' }] }] },
        { duration: '02:20', flights: [{ marketing_airline: 'AZ', flight_number: '611', origin: { airport: 'LHR' }, destination: { airport: 'FCO' }, departs_at: '2027-03-08T11:00:00Z', arrives_at: '2027-03-08T14:20:00+01:00', duration: '02:20', booking_infos: [{ travel_class: 'ECONOMY' }] }] },
      ] },
  ] }] });
  const [it] = await amadeus.search('k', { from: 'ROM', to: 'LON', date: '2027-03-05', ret: '2027-03-08' });
  const u = new URL(calls.at(-1).url);
  assert.equal(u.searchParams.get('origins'), 'ROM,LON');
  assert.equal(u.searchParams.get('destinations'), 'LON,ROM');
  assert.equal(calls.at(-1).opt.headers['X-API-Key'], 'k');
  assert.equal(it.price, 189);
  assert.equal(it.legs[0].dep, '2027-03-05T08:00');   // l'ora del posto, non convertita
  assert.equal(it.backLegs[0].from, 'LHR');
  assert.equal(it.returnDate, '2027-03-08');
  assert.equal(it.link, 'https://www.ita-airways.com/x');
  assert.equal(it.checkedBag, '1 bagaglio in stiva');
});

test('Ignav: andata e ritorno in due acquisti hanno due link', async () => {
  fake({
    '/fares/round-trip': [200, { itineraries: [{ ignav_id: 'x1', price: { amount: 74, currency: 'EUR', status: 'verified' }, has_mixed_carriers: true, price_context: { level: 'low' },
      outbound: { duration_minutes: 125, segments: [{ marketing_carrier_code: 'FR', flight_number: '1', departure_airport: 'CIA', arrival_airport: 'OTP', departure_time_local: '2027-03-05T06:10:00', arrival_time_local: '2027-03-05T09:15:00', duration_minutes: 125 }] },
      inbound: { duration_minutes: 130, segments: [{ marketing_carrier_code: 'W6', flight_number: '2', departure_airport: 'OTP', arrival_airport: 'FCO', departure_time_local: '2027-03-06T20:00:00', arrival_time_local: '2027-03-06T21:10:00', duration_minutes: 130 }] } }] }],
    '/fares/booking-links': [200, { booking_options: [
      { legs: ['outbound'], links: [{ provider_name: 'Ryanair', specificity: 'exact_flight', url: 'https://ryanair.com/a' }] },
      { legs: ['inbound'], links: [{ provider_name: 'Wizz Air', specificity: 'exact_flight', url: 'https://wizzair.com/b' }] },
    ] }],
  });
  const [it] = await ignav.search('k', { from: 'ROM', to: 'BUH', date: '2027-03-05', ret: '2027-03-06' });
  assert.equal(JSON.parse(calls.find((c) => c.url.includes('round-trip')).opt.body).market, 'IT');
  assert.equal(it.price, 74);
  assert.equal(it.legs[0].from, 'CIA');
  assert.equal(it.backLegs[0].to, 'FCO');   // si torna in un altro aeroporto: lo si vede
  assert.equal(it.oneTicket, false);
  assert.equal(it.link, 'https://ryanair.com/a');
  assert.equal(it.backLink, 'https://wizzair.com/b');
  assert.equal(it.twoPurchases, true);
});

test('Ignav: il calendario oltre 31 giorni diventa più richieste', async () => {
  calls.length = 0;
  fake({ '/fares/cheapest-dates': [200, { dates: [{ departure_date: '2027-03-01', status: 'priced', price: { amount: 40.6, currency: 'EUR' } }, { departure_date: '2027-03-02', status: 'no_price', price: null }] }] });
  const days = await ignav.cheapestDates('k', { from: 'ROM', to: 'BUH', start: '2027-03-01', end: '2027-04-15' });
  assert.equal(calls.length, 2);
  assert.deepEqual(days[0], { date: '2027-03-01', returnDate: null, price: 41 });
  assert.equal(days.length, 2);   // una data con prezzo per richiesta, quelle senza si saltano
});

test('Duffel: il ritorno di un biglietto di andata e ritorno non si perde più', async () => {
  const seg = (o, d, t) => ({ origin: { iata_code: o }, destination: { iata_code: d }, departing_at: t, arriving_at: t, marketing_carrier: { iata_code: 'AZ', name: 'ITA' }, marketing_carrier_flight_number: '1', duration: 'PT2H' });
  fake({ 'api.duffel.com': [200, { data: { offers: [{ id: 'o1', total_amount: '210.00', total_currency: 'EUR', slices: [{ duration: 'PT2H', segments: [seg('FCO', 'CDG', '2027-03-05T08:00:00')] }, { duration: 'PT2H', segments: [seg('ORY', 'FCO', '2027-03-08T18:00:00')] }] }] } }] });
  const [it] = await duffel.search('duffel_live_x', { from: 'ROM', to: 'PAR', date: '2027-03-05', ret: '2027-03-08' });
  assert.equal(it.backLegs[0].from, 'ORY');
  assert.equal(it.returnDate, '2027-03-08');
});
