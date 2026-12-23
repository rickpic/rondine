// Rondine online — carica le reti già allenate, intercetta le chiamate a api/ e poi avvia l'interfaccia.
globalThis.__RONDINE_RETI = await (await fetch('static/reti.json')).json();
const { handle } = await import('../api.mjs?v=' + (new URL(import.meta.url).searchParams.get('v') || ''));
const orig = window.fetch.bind(window);
window.fetch = (input, init) => { const url = new URL(typeof input === 'string' ? input : input.url, location.href); return url.pathname.includes('/api/') ? handle(url, init) : orig(input, init); };
const V = new URL(import.meta.url).searchParams.get('v') || '';
const s = document.createElement('script'); s.src = 'app.js?v=' + V; document.body.appendChild(s);
