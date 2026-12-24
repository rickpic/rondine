// Rondine — via terra da Roma: treno e FlixBus.
// Nessun prezzo qui: solo dove si arriva, quanto dura di solito il treno più veloce e i link per vedere orari e prezzi.
// Le linee FlixBus vengono dalla mappa pubblica del sito di FlixBus (le pagine /tratte-autobus/roma-…),
// le durate del treno sono indicative: partenza da Roma Termini, il collegamento più rapido di solito disponibile.
'use strict';
window.RondineLand = (() => {
  // città di Rondine → la pagina della tratta da Roma su flixbus.it
  const FLIX = { NAP: 'napoli', PSA: 'pisa', FLR: 'firenze', BLQ: 'bologna', MIL: 'milano', VEN: 'venezia', BRI: 'bari', BDS: 'brindisi', PSR: 'pescara', PEG: 'perugia', CTA: 'catania', PMO: 'palermo', TRN: 'torino', GOA: 'genova', VRN: 'verona',
    LON: 'londra', PAR: 'parigi', NCE: 'nizza', MRS: 'marsiglia', LYS: 'lione', AMS: 'amsterdam', EIN: 'eindhoven', BRS: 'bruxelles', MUC: 'monaco-di-baviera', BER: 'berlino', HAM: 'amburgo', DUS: 'dusseldorf', CGN: 'colonia', FRA: 'francoforte-sul-meno',
    VIE: 'vienna', ZRH: 'zurigo', GVA: 'ginevra', MAD: 'madrid', BCN: 'barcellona', AGP: 'malaga', VLC: 'valencia', LIS: 'lisbona', OPO: 'porto', WAW: 'varsavia', KRK: 'cracovia', GDN: 'danzica-gdansk', PRG: 'praga', BUD: 'budapest', OTP: 'bucarest',
    SOF: 'sofia', BEG: 'belgrado', ZAG: 'zagabria', SPU: 'split', TIA: 'tirana', VNO: 'vilnius', LJU: 'lubiana', BTS: 'bratislava', SJJ: 'sarajevo', LUX: 'lussemburgo', SXB: 'strasburgo', CPH: 'copenhagen',
    siena: 'siena', salerno: 'salerno', ancona: 'ancona', rimini: 'rimini', assisi: 'assisi', arezzo: 'arezzo', laquila: 'laquila', orvieto: 'orvieto', padova: 'padova', trieste: 'trieste', lecce: 'lecce', bolzano: 'bolzano', trento: 'trento', reggio: 'reggio-calabria' };
  // minuti del treno più veloce da Roma Termini, circa (solo Italia)
  const TRAIN = { NAP: 70, FLR: 95, BLQ: 125, MIL: 180, VEN: 225, VRN: 180, TRN: 255, PSA: 165, BRI: 240, BDS: 300, PSR: 225, PEG: 150, GOA: 290, CTA: 630, PMO: 690,
    siena: 180, salerno: 100, ancona: 210, rimini: 210, assisi: 135, arezzo: 65, orvieto: 75, padova: 200, trieste: 345, lecce: 330, bolzano: 280, trento: 240, reggio: 300, laquila: null };
  // le città vicine che i voli saltano (sotto i 350 km si va in treno o in bus), per «Ovunque»
  const NEAR = [['FLR', 'Firenze', 43.77, 11.25], ['NAP', 'Napoli', 40.85, 14.27], ['arezzo', 'Arezzo', 43.46, 11.88], ['orvieto', 'Orvieto', 42.72, 12.11], ['salerno', 'Salerno', 40.68, 14.77],
    ['assisi', 'Assisi', 43.07, 12.62], ['PEG', 'Perugia', 43.11, 12.39], ['PSA', 'Pisa', 43.72, 10.4], ['siena', 'Siena', 43.32, 11.33], ['BLQ', 'Bologna', 44.49, 11.34],
    ['ancona', 'Ancona', 43.62, 13.52], ['rimini', 'Rimini', 44.06, 12.57], ['PSR', 'Pescara', 42.46, 14.21], ['laquila', "L'Aquila", 42.35, 13.4]];
  const fromRome = (home) => !home || home.code === 'ROM' || /^roma/i.test(home.name || '');
  // le opzioni via terra per una meta: { train: minuti o null, flix: url o null, maps: url }
  function forPlace(code, name) {
    const train = TRAIN[code] ?? null, slug = FLIX[code];
    if (train == null && !slug) return null;
    return { train, flix: slug ? `https://www.flixbus.it/tratte-autobus/roma-${slug}` : null, maps: `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent('Roma')}&destination=${encodeURIComponent(name)}&travelmode=transit` };
  }
  const near = () => NEAR.map(([code, name, lat, lon]) => ({ code, name, lat, lon, ...forPlace(code, name) })).sort((a, b) => (a.train ?? 999) - (b.train ?? 999));
  return { forPlace, near, fromRome };
})();
