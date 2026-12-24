#!/usr/bin/env node
// Un finto `claude` per le prove: risponde come Claude Code in modalità non interattiva, senza rete e senza account.
const a = process.argv.slice(2);
if (a[0] === 'auth') { console.log(JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', email: 'prova@example.com' })); process.exit(0); }
// senza --json-schema è una domanda semplice (il consiglio): una risposta di testo con la posizione
if (!a.includes('--json-schema')) {
  const prompt = a[a.indexOf('-p') + 1] || '', twice = /secondo giro|round 2|gli altri/i.test(prompt);
  console.log(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: `Scelgo la soluzione s1: costa meno e il rischio è basso.${twice ? ' Non sono d\'accordo con chi dice di aspettare.' : ''}\nSTANCE: s1 | CONFIDENCE: high | DEALBREAKER: no`, total_cost_usd: 0 }));
  process.exit(0);
}
const d = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const say = (m) => process.stdout.write(JSON.stringify(m) + '\n');
say({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'WebSearch', input: { query: 'voli Roma Bangkok' } }] } });
say({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'WebFetch', input: { url: 'https://www.skyscanner.it/rotte/rome/bkk/' } }] } });
const o = (tratta, from, to, n, price, airline, code, exact, src) => ({ tratta, from, to, date: d(n), return_date: null, dep_time: '10:15', arr_time: '06:40', duration_min: 840, price_eur: price, airline, airline_code: code, stops: 1, via: 'Istanbul', exact, source_name: src, source_url: `https://www.${src.toLowerCase().replace(/ /g, '')}.it/voli` });
const structured_output = {
  offers: [o(1, 'FCO', 'BKK', 40, 389, 'Turkish Airlines', 'TK', true, 'Skyscanner'), o(1, 'FCO', 'BKK', 42, 352, 'Etihad', null, false, 'Kayak'), o(2, 'BKK', 'FCO', 51, 401, 'Turkish Airlines', 'TK', true, 'Skyscanner'), o(2, 'BKK', 'FCO', 53, 366, 'Qatar Airways', 'QR', true, 'Google Voli'),
    { ...o(1, 'FCO', 'BKK', 41, 699, 'Thai Airways', 'TG', true, 'Momondo'), return_date: d(52) }],
  destinations: [{ city: 'Lisbona', iata: 'LIS', country: 'Portogallo', price_eur: 59, date: d(30), return_date: d(33), airline: 'Ryanair', exact: false, source_name: 'Kayak', source_url: 'https://www.kayak.it/voli-economici' }],
  tips: ['Con Turkish Airlines lo scalo lungo a Istanbul dà diritto a una notte gratis.'], consulted: ['skyscanner.it', 'kayak.it', 'google.com'],
};
say({ type: 'result', subtype: 'success', is_error: false, result: '', structured_output, total_cost_usd: 0 });
