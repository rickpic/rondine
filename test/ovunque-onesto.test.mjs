import test from 'node:test';
import assert from 'node:assert/strict';
import { explore } from '../lib/studio-view.mjs';

// una raccolta finta: due mete con solo un «da» (una senza data, una senza ritorno) e una con andata e ritorno veri
const d = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const snap = {
  at: d(0), origin: { code: 'ROM' }, routes: {},
  anywhere: { at: d(0), consulted: ['edreams.it'], rows: [
    { code: 'BCN', name: 'Barcellona', country: 'Spagna', region: 'EU', lon: 2.08, lat: 41.3, price: 20, date: null, returnDate: null, airline: 'Ryanair', exact: false, source: 'eDreams', link: 'https://www.edreams.it/voli/da-roma/ROM/', seen: d(0) },
    { code: 'LIS', name: 'Lisbona', country: 'Portogallo', region: 'EU', lon: -9.13, lat: 38.77, price: 30, date: d(20), returnDate: null, airline: 'Ryanair', exact: false, source: 'Kayak', link: 'https://www.kayak.it/', seen: d(0) },
    { code: 'ATH', name: 'Atene', country: 'Grecia', region: 'EU', lon: 23.94, lat: 37.93, price: 90, date: d(20), returnDate: d(24), airline: 'Aegean', exact: true, source: 'Google Voli', link: 'https://www.google.com/travel/flights', seen: d(0) },
  ] },
};

test('ovunque: mai un ritorno inventato raddoppiando la sola andata', () => {
  const r = explore(snap, { from: 'Roma', to: 'Ovunque', when: 'quando costa meno', nightsMin: 3, nightsMax: 5 });
  const by = Object.fromEntries(r.results.map((x) => [x.code, x]));
  assert.equal(by.ATH.partial, false); assert.equal(by.ATH.undated, false);
  assert.equal(by.LIS.partial, true, 'senza ritorno è solo un «da»');
  assert.equal(by.BCN.undated, true, 'senza data è solo un «da»');
  assert.ok(by.LIS.total < 2 * by.LIS.price, `il totale di Lisbona (${by.LIS.total}) non deve raddoppiare i ${by.LIS.price} €`);
  assert.ok(!/ritorno stimato/.test(by.LIS.source));
  assert.equal(r.results[0].code, 'ATH', 'prima le mete con un prezzo vero e datato');
});

test('ovunque: le capitali e le città della zona ci sono sempre, anche senza prezzo', () => {
  const mondo = explore(snap, { from: 'Roma', to: 'Ovunque', when: 'quando costa meno' });
  const cph = mondo.results.find((x) => x.code === 'CPH');
  assert.ok(cph && cph.missing && cph.price == null, 'Copenaghen c\'è, «da vedere», senza un prezzo inventato');
  const eu = explore(snap, { from: 'Roma', to: 'Ovunque Europa', when: 'quando costa meno' });
  assert.ok(eu.results.filter((x) => x.missing).length > mondo.results.filter((x) => x.missing && x.region === 'EU').length, 'con un\'area ci sono anche le città che non sono capitali');
  assert.ok(eu.results.every((x) => x.region === 'EU'));
});
