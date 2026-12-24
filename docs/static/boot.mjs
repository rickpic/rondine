// Rondine online — carica le reti già allenate, intercetta le chiamate a api/ e poi avvia l'interfaccia.
globalThis.__RONDINE_RETI = await (await fetch('static/reti.json')).json();
// i prezzi veri raccolti ogni giorno dal tuo Claude (scripts/raccogli.mjs), se ci sono e sono recenti
try {
  const r = await fetch('data/prezzi.json?t=' + Date.now(), { cache: 'no-store' });
  if (r.ok) {
    const snap = await r.json(), age = (Date.now() - Date.parse(snap.at + 'T00:00:00Z')) / 864e5;
    if (age <= 14) {   // i prezzi studiati restano validi fino a due settimane (ogni prezzo dice quando è stato visto)
      globalThis.__RONDINE_PREZZI = snap;
      const rows = [];
      for (const f of (snap.storico || []).slice(-4)) { const t = await fetch('data/storico/' + f).then((x) => (x.ok ? x.text() : '')).catch(() => ''); for (const line of t.split('\n')) if (line.trim()) try { rows.push(JSON.parse(line)); } catch {} }
      globalThis.__RONDINE_STORICO = rows;
    }
  }
} catch {}
const { handle } = await import('../api.mjs?v=' + (new URL(import.meta.url).searchParams.get('v') || ''));
const orig = window.fetch.bind(window);
window.fetch = (input, init) => { const url = new URL(typeof input === 'string' ? input : input.url, location.href); return url.pathname.includes('/api/') ? handle(url, init) : orig(input, init); };
const V = new URL(import.meta.url).searchParams.get('v') || '';
const s = document.createElement('script'); s.src = 'app.js?v=' + V; document.body.appendChild(s);
