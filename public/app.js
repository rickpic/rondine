// Rondine — l'interfaccia. Cinque schermate, un router a hash, nessuna dipendenza oltre a charts.js.
'use strict';
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const nfE = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  const eur = (v) => (v == null || !isFinite(v) ? '—' : nfE.format(Math.round(v)));
  const MINUS = '\u2212';
  const pct = (v, d = 0) => (v == null || !isFinite(v) ? '—' : `${(v < 0 ? MINUS : '')}${Math.abs(v).toLocaleString('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d })}%`);
  const sgnPct = (v, d = 0) => (v == null || !isFinite(v) ? '—' : `${v > 0 ? '+' : v < 0 ? MINUS : ''}${Math.abs(v).toLocaleString('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d })}%`);
  const hm = (min) => { min = Math.round(min); const h = Math.floor(min / 60), m = min % 60; return h ? `${h} h${m ? ` ${String(m).padStart(2, '0')} min` : ''}` : `${m} min`; };
  const day = (iso) => !iso ? 'data da scegliere' : new Date(iso.slice(0, 10) + 'T12:00:00Z').toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  const dayShort = (iso) => !iso ? 'data da scegliere' : new Date(iso.slice(0, 10) + 'T12:00:00Z').toLocaleDateString('it-IT', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const monthName = (ym) => new Date(ym + '-15T12:00:00Z').toLocaleDateString('it-IT', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const hhmm = (s) => (s || '').slice(11, 16);
  const DAY = 864e5, dnum = (s) => Math.floor(Date.parse(s.slice(0, 10) + 'T00:00:00Z') / DAY), dstr = (n) => new Date(n * DAY).toISOString().slice(0, 10);
  const today = () => new Date().toISOString().slice(0, 10);
  const minutes = (a, b) => (Date.parse(b) - Date.parse(a)) / 6e4;
  const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('rondine.' + k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('rondine.' + k, JSON.stringify(v)); } catch {} } };

  async function api(path, body, method) {
    const r = await fetch(path, body !== undefined || method ? { method: method || 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) } : undefined);
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `errore ${r.status}`); return j;
  }
  async function ndjson(path, body, on, signal) {
    const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal });
    if (!r.ok || !r.body) throw new Error(`errore ${r.status}`);
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
    for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (l.trim()) on(JSON.parse(l)); } }
    if (buf.trim()) on(JSON.parse(buf));
  }

  const S = { stato: null, hacks: null, plan: store.get('plan2', null), prev: store.get('prev2', null), sel: 0, q: store.get('q2', null), chat: [], chatId: 'c' + Date.now().toString(36), busy: false, council: null, tab: 'claude', watchSel: null, showAdd: false };
  const KIND = { 'biglietto-unico': 'Un biglietto solo', 'altro-aeroporto': 'Parti da un altro aeroporto', 'fai-da-te': 'Due biglietti, scalo fai da te' };
  const hackName = (id) => S.hacks?.hacks.find((h) => h.id === id)?.name || id;
  const city = (c) => S.plan?.names?.[c] || c;
  const airline = (c) => S.plan?.airlines?.[c] || c;
  const gfLink = (from, to, date, ret) => `https://www.google.com/travel/flights?hl=it&q=${encodeURIComponent(`Voli da ${from} a ${to} il ${date}${ret ? ' ritorno il ' + ret : ' solo andata'}`)}`;
  const yymmdd = (d) => d.slice(2, 4) + d.slice(5, 7) + d.slice(8, 10), ddmm = (d) => d.slice(8, 10) + d.slice(5, 7);
  // dove controllare lo stesso volo: i comparatori e le agenzie, poi il sito della compagnia
  function compareLinks(from, to, dep, ret, carrier, label = 'Confronta su') {
    const F = from.toUpperCase(), T = to.toUpperCase(), f = from.toLowerCase(), t = to.toLowerCase();
    // senza una data i link aprono la rotta, e il giorno lo scegli sul sito
    const L = dep ? [
      ['Google Voli', gfLink(F, T, dep, ret)],
      ['Skyscanner', `https://www.skyscanner.it/trasporti/voli/${f}/${t}/${yymmdd(dep)}/${ret ? yymmdd(ret) + '/' : ''}?adultsv2=1&cabinclass=economy`],
      ['Kayak', `https://www.kayak.it/flights/${F}-${T}/${dep}${ret ? '/' + ret : ''}?sort=price_a`],
      ['Momondo', `https://www.momondo.it/flight-search/${F}-${T}/${dep}${ret ? '/' + ret : ''}?sort=price_a`],
      ['Aviasales', `https://www.aviasales.com/search/${F}${ddmm(dep)}${T}${ret ? ddmm(ret) : ''}1`],
      ['eDreams', `https://www.edreams.it/travel/#results/type=${ret ? 'R' : 'O'};dep=${dep};from=${F};to=${T}${ret ? ';ret=' + ret : ''};collectionmethod=false;airlinescodes=false;internalSearch=true`],
    ] : [
      ['Google Voli', `https://www.google.com/travel/flights?hl=it&q=${encodeURIComponent(`Voli da ${F} a ${T}`)}`],
      ['Skyscanner', `https://www.skyscanner.it/trasporti/voli/${f}/${t}/`],
      ['Kayak', `https://www.kayak.it/flights/${F}-${T}?sort=price_a`],
    ];
    const site = S.hacks?.sites?.[carrier]; if (site) L.push([`Sito di ${airline(carrier)}`, `https://www.${site}`]);
    return `<div class="compare"><span>${esc(label)}</span>${L.map(([n, u]) => `<a class="link" href="${esc(u)}" target="_blank" rel="noopener">${esc(n)}</a>`).join('')}</div>`;
  }
  // la ricerca esatta di questa soluzione (aeroporti e date): sul sito della compagnia quando si sa come, se no su Kayak
  function exactHref(F, T, dep, ret, carrier) {
    if (!F || !T || !dep) return null;
    if (carrier === 'FR') return { href: `https://www.ryanair.com/it/it/trip/flights/select?adults=1&teens=0&children=0&infants=0&dateOut=${dep}&dateIn=${ret || ''}&isConnectedFlight=false&discount=0&isReturn=${ret ? 'true' : 'false'}&promoCode=&originIata=${F}&destinationIata=${T}`, label: 'Prenota su Ryanair' };
    if (['W6', 'W4', 'W9', 'W1'].includes(carrier)) return { href: `https://wizzair.com/it-it/booking/select-flight/${F}/${T}/${dep}/${ret || 'null'}/1/0/0/null`, label: 'Prenota su Wizz Air' };
    if (carrier === 'U2') return { href: `https://www.easyjet.com/it/buy/flights?dep=${F}&dest=${T}&dd=${dep}${ret ? `&rd=${ret}` : ''}&apax=1&cpax=0&ipax=0&isOneWay=${ret ? 'off' : 'on'}`, label: 'Prenota su easyJet' };
    return { href: `https://www.kayak.it/flights/${F}-${T}/${dep}${ret ? '/' + ret : ''}?sort=price_a`, label: 'Cerca su Kayak' };
  }
  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return 'il sito'; } };
  const apName = (c) => S.plan?.apts?.[c] || city(c);
  // i biglietti da comprare: uno per ogni biglietto vero, con i suoi aeroporti e la sua data (come i "biglietti separati" di Google Voli)
  function ticketsOf(c) {
    const d = (t) => t.legs[0].dep.slice(0, 10);
    if (c.rt || c.back?.unknown) { const t = c.out.tickets[0]; return [{ dir: 'Andata e ritorno, un solo biglietto', t, from: t.legs[0].from, to: t.legs.at(-1).to, dep: d(t), ret: c.back?.date || c.back?.dep?.slice(0, 10) || null }]; }
    const rows = [], add = (p, dir) => (p?.tickets || []).forEach((t, i) => rows.push({ dir: p.tickets.length > 1 ? `${dir}, biglietto ${i + 1} di ${p.tickets.length}` : dir, t, from: t.legs[0].from, to: t.legs.at(-1).to, dep: d(t), ret: null }));
    add(c.out, 'Andata'); add(c.back, 'Ritorno'); return rows;
  }
  function bookingHTML(c) {
    const rows = ticketsOf(c); if (!rows.length) return '';
    const o = c.out.tickets[0].legs[0].from, back = c.back && !c.back.unknown ? c.back.tickets.at(-1)?.legs.at(-1)?.to : null;
    const note = back && back !== o ? `Parti da ${esc(apName(o))} e torni a ${esc(apName(back))}. ` : '';
    const many = rows.length > 1 ? `Sono ${rows.length} biglietti separati: comprali uno per uno, ognuno dal suo pulsante.` : '';
    return `<h2 class="p-sec">Dove prenotare</h2>${note || many ? `<p class="bk-note">${note}${many}</p>` : ''}<ol class="book">${rows.map((x) => {
      const k = exactHref(x.from, x.to, x.dep, x.ret, x.t.carriers?.[0]);
      return `<li><div class="bk-what"><b>${esc(x.dir)}</b><span>${esc(apName(x.from))} → ${esc(apName(x.to))} · ${esc((x.t.carriers || []).map(airline).join(' + '))}</span><small>${esc(dayShort(x.dep))}${x.ret ? ' → ' + esc(dayShort(x.ret)) : ''}${x.t.price ? ' · ' + eur(x.t.price) : ''}</small></div>`
        + `<div class="bk-go">${k ? `<a class="btn primary small" href="${esc(k.href)}" target="_blank" rel="noopener">${esc(k.label)}</a>` : ''}<a class="link" href="${esc(gfLink(x.from, x.to, x.dep, x.ret))}" target="_blank" rel="noopener">Google Voli</a>${x.t.link ? `<a class="link" href="${esc(x.t.link)}" target="_blank" rel="noopener">Prezzo visto su ${esc(x.t.sourceName || host(x.t.link))}</a>` : ''}</div></li>`;
    }).join('')}</ol>`;
  }
  // i confronti: un andata e ritorno solo se si torna dagli stessi aeroporti, se no una ricerca per tratta
  function compareHTML(c) {
    const f = c.out.tickets[0].legs[0], l = c.out.tickets.at(-1).legs.at(-1), dep = c.dep.slice(0, 10);
    if (!c.back) return compareLinks(f.from, l.to, dep, null, f.carrier);
    const rd = c.back.date || c.back.dep?.slice(0, 10);
    if (c.back.unknown || !c.back.tickets?.length) return compareLinks(f.from, l.to, dep, rd, f.carrier);
    const bf = c.back.tickets[0].legs[0], bl = c.back.tickets.at(-1).legs.at(-1);
    if (bf.from === l.to && bl.to === f.from) return compareLinks(f.from, l.to, dep, rd, f.carrier);
    return compareLinks(f.from, l.to, dep, null, f.carrier, "Confronta l'andata su") + compareLinks(bf.from, bl.to, rd, null, bf.carrier, 'Confronta il ritorno su');
  }
  // Ovunque: una meta è "ferma" se il prezzo è stato visto con la data (e con il ritorno, se lo vuoi); se no è solo un «da»
  const firmRow = (x) => !x.partial && !x.undated;
  // da dove vengono i prezzi di questo risultato
  function sourceBanner(r) {
    const seenR = r.kind === 'ovunque' ? (r.results || []).filter((x) => !x.missing) : [], softN = seenR.filter((x) => !firmRow(x)).length, mix = softN ? ` Per ${seenR.length - softN} mete ho visto un prezzo con la data; per le altre ${softN} solo un «da» letto su pagine generiche.` : '';
    if (r.source === 'raccolta' && !r.research?.raccolta) return '';
    if (r.source === 'raccolta') { const x = r.research || {}, fonti = x.sources?.length ? x.sources : (x.consulted || []).slice(0, 6); return `<p class="notice good">${softN ? 'Prezzi studiati' : 'Prezzi veri studiati'} il ${esc(dayShort(x.raccolta || ''))}${fonti.length ? ' su ' + fonti.map(esc).join(', ') : ''}. ${S.stato?.online ? 'Si aggiornano ogni mattina, solo per le mete studiate.' : 'Per una meta nuova chiedi a Claude in chat di studiarla.'}${mix} Controlla il prezzo dal link prima di pagare.</p>`; }
    if (r.source === 'claude' || r.by === 'claude') { const x = r.research || {}; return `<p class="notice good">${softN ? 'Prezzi trovati' : 'Prezzi veri trovati'} dal tuo Claude sul web${x.sources?.length ? ' su ' + x.sources.map(esc).join(', ') : x.consulted?.length ? ' su ' + x.consulted.slice(0, 5).map(esc).join(', ') : ''}: ${x.groups?.length ? x.groups.length + ' Claude insieme, ' : ''}${x.searches || 0} ricerche, ${x.fetches || 0} pagine lette${x.failed?.length ? ` (non riusciti: ${x.failed.map(esc).join(', ')})` : ''}.${mix} Controlla il prezzo dal link prima di pagare.</p>`; }
    if (r.demo) return `<p class="notice bad">Prezzi inventati per provare Rondine: non sono offerte vere. ${S.stato?.online ? 'Per i prezzi veri avvia Rondine sul Mac e collega il tuo Claude.' : '<a class="link" href="#/impostazioni">Collega il tuo Claude o una fonte</a> per i prezzi veri.'}</p>`;
    return `<p class="notice good">Prezzi veri dalle fonti collegate.</p>`;
  }
  const srcTag = (t) => (t.source === 'claude' ? ` · <a class="link" href="${esc(t.link || '#')}" target="_blank" rel="noopener">${esc(t.sourceName || 'fonte')}</a>${t.exact ? '' : ' (prezzo indicativo)'}` : '');

  // ------------------------------------------------------------------ stato e barra
  async function refreshStato(force) {
    try { S.stato = await api('api/stato' + (force ? '?ricontrolla' : '')); } catch { return; }
    const pill = $('#demo-pill'), src = S.stato.source || (S.stato.demo ? 'demo' : 'api');
    pill.hidden = false; pill.textContent = src === 'demo' ? 'Prezzi inventati' : src === 'claude' ? 'Prezzi veri: il tuo Claude' : src === 'raccolta' ? (S.stato.raccolta?.at ? `Prezzi veri ${S.stato.online ? 'del' : 'studiati il'} ${dayShort(S.stato.raccolta.at)}` : 'Prezzi veri da studiare') : 'Prezzi veri';
    pill.className = `pill ${src === 'demo' ? 'warn' : 'pos'}`; pill.title = src === 'demo' ? 'I prezzi sono inventati per provare Rondine: collega il tuo Claude o una fonte' : 'Da dove vengono i prezzi';
    // la chat e il consiglio hanno un accesso loro (la Messages API): i prezzi col tuo Claude funzionano anche senza
    const ai = $('#ai-pill'); ai.hidden = S.stato.ai?.ok; ai.textContent = 'Chat spenta';
    if (!S.stato.ai?.ok) ai.title = `La chat e il consiglio non sono collegati (${S.stato.ai?.why || ''}). Le ricerche dei prezzi non c'entrano: usano il tuo Claude.`;
  }
  window.addEventListener('scroll', () => $('#bar').classList.toggle('scrolled', scrollY > 4), { passive: true });
  $('#menu-btn').addEventListener('click', () => { const n = $('#nav'), open = !n.classList.contains('open'); n.classList.toggle('open', open); $('#menu-btn').setAttribute('aria-expanded', open); });

  // ------------------------------------------------------------------ router
  const views = { cerca, vedetta, chiedi, reti, impostazioni };
  const TITLES = { cerca: 'Cerca', vedetta: 'Vedetta', chiedi: 'Chiedi', reti: 'Reti neurali', impostazioni: 'Impostazioni' };
  function route() {
    const name = (location.hash.replace(/^#\/?/, '') || 'cerca').split('?')[0], v = views[name] ? name : 'cerca';
    for (const a of $$('#nav a')) { if (a.getAttribute('href') === '#/' + v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
    $('#nav').classList.remove('open'); $('#menu-btn').setAttribute('aria-expanded', 'false');
    document.title = `${TITLES[v]} · Rondine`;
    const el = $('#view'); el.innerHTML = ''; el.classList.remove('full'); if (v !== 'cerca') globe = null; views[v](el); scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);

  // ------------------------------------------------------------------ CERCA (il globo al centro)
  const MONTHS_IT = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  // il tipo di viaggio; le notti dell'andata e ritorno si scelgono con la barra (con un giorno di margine)
  const TRIPS = { ar: ['Andata e ritorno'], weekend: ['Un weekend', 1, 3], solo: ['Solo andata'], multi: ['Più tappe'] };
  const OLD_TRIPS = { '4-8': [4, 8], '2-4': [2, 4], '6-8': [6, 8], '9-14': [9, 14], '15-21': [15, 21] };   // le scelte di prima, nelle idee e nei link
  const normTrip = (q) => { const o = OLD_TRIPS[q?.trip]; if (o) return { ...q, trip: 'ar', nights: Math.round((o[0] + o[1]) / 2), flex: Math.max(1, Math.ceil((o[1] - o[0]) / 2)) }; return { nights: 6, flex: 1, ...q, trip: TRIPS[q?.trip] ? q.trip : 'ar' }; };
  const nightsTxt = (n, f) => `${n} nott${n === 1 ? 'e' : 'i'}${f ? ` ± ${f}` : ''}`;
  const tripLabel = (q) => (q.trip === 'ar' ? `andata e ritorno, ${nightsTxt(q.nights || 6, q.flex ?? 1)}` : (TRIPS[q.trip] || TRIPS.ar)[0].toLowerCase());
  const ANY = [['Ovunque', 'tutto il mondo'], ['Ovunque in Europa'], ['Ovunque in Italia', 'isole comprese'], ['Ovunque sul Mediterraneo'], ['Ovunque nel Nord Europa'], ['Ovunque nei Balcani e nell\'Est'], ['Ovunque in Nord Africa'], ['Ovunque in Africa'], ['Ovunque in Medio Oriente'], ['Ovunque in Asia'], ['Ovunque nel Sud-est asiatico'], ['Ovunque in Nord America'], ['Ovunque ai Caraibi'], ['Ovunque in America Latina'], ['Ovunque in Oceania']].map(([label, hint]) => ({ code: 'OVUNQUE', label, hint: hint || 'le mete più economiche' }));
  const isAny = (t) => !t || /^ovunque/i.test(t) || ANY.some((x) => x.label.toLowerCase().replace(/^ovunque (in |nel |nei |sul |ai |nell')?/, '') === t.toLowerCase().trim());
  let globe = null;
  const door = () => (S.plan?.ground ? 'porta a porta' : 'dal decollo all\'atterraggio');
  async function dots() { if (!S.dots) { const get = (f, d) => fetch(f).then((r) => r.json()).catch(() => d); [S.dots, S.lines] = await Promise.all([get('globe-dots.json', []), get('globe-lines.json', null)]); } return S.dots; }

  function cerca(el) {
    const q = normTrip({ from: 'Roma', to: '', when: 'Quando costa meno', trip: 'ar', nights: 6, flex: 1, bag: 'trolley', self: true, stops: [], back: true, ...(S.q || {}) });
    el.innerHTML = `
      <section class="stage" aria-label="Cerca un viaggio">
        <canvas class="globe" id="globe" role="img" aria-label="Il globo con Roma e le rotte"></canvas>
        <div class="zoom" role="group" aria-label="Zoom del globo"><button type="button" id="z-in" aria-label="Avvicina">+</button><button type="button" id="z-out" aria-label="Allontana">${MINUS}</button><button type="button" id="z-all" class="z-all">Mondo</button></div>
        <form class="sbar" id="sf" autocomplete="off" novalidate>
          <div class="ac sf-field sf-from"><label for="q-from">Da</label>
            <input id="q-from" value="${esc(q.from || 'Roma')}" placeholder="Roma" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="ac-from">
            <ul class="ac-list" id="ac-from" role="listbox" aria-label="Partenze" hidden></ul></div>
          <div class="ac sf-field sf-to"><label for="q-to">Dove</label>
            <input id="q-to" value="${esc(q.to)}" placeholder="Ovunque, Bangkok, Asia…" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="ac-list">
            <ul class="ac-list" id="ac-list" role="listbox" aria-label="Mete" hidden></ul></div>
          <div class="ac sf-field sf-when"><label for="q-when">Quando</label>
            <input id="q-when" value="${esc(q.when)}" placeholder="Quando costa meno" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="when-list" ${q.start ? `data-start="${esc(q.start)}" data-end="${esc(q.end)}"` : ''}>
            <ul class="ac-list when-list" id="when-list" role="listbox" aria-label="Periodi" hidden></ul>
            <div class="when-dates" id="when-dates" hidden><label>Dal<input type="date" id="wd-a"></label><label>Al<input type="date" id="wd-b"></label><button type="button" class="btn small" id="wd-ok">Usa queste date</button></div></div>
          <div class="sf-field"><label for="q-trip">Viaggio</label><select id="q-trip">${Object.entries(TRIPS).map(([k, v]) => `<option value="${k}" ${k === q.trip ? 'selected' : ''}>${esc(v[0])}</option>`).join('')}</select></div>
          <div class="sf-field sf-nights"><label for="q-nights">Notti <b id="q-nights-v">${esc(nightsTxt(q.nights, q.flex))}</b></label><input type="range" id="q-nights" min="1" max="30" step="1" value="${esc(q.nights)}" data-flex="${esc(q.flex)}" aria-valuetext="${esc(nightsTxt(q.nights, q.flex))}"></div>
          <div class="sf-field"><label for="q-bag">Bagaglio</label><select id="q-bag">${[['zaino', 'Solo zaino'], ['trolley', 'Trolley'], ['stiva', 'Valigia in stiva']].map(([k, v]) => `<option value="${k}" ${k === q.bag ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
          <label class="sf-check"><input type="checkbox" id="q-self" ${q.self !== false ? 'checked' : ''}> Scali fai da te</label>
          <label class="sf-check"><input type="checkbox" id="q-land" ${q.land ? 'checked' : ''}> Treno e FlixBus</label>
          <button class="btn primary" type="submit" id="go">Cerca</button>
          <div class="multi" id="multi" hidden>
            <ol class="stops" id="stops"></ol>
            <div class="multi-foot"><button type="button" class="btn small" id="add-stop">Aggiungi una tappa</button><label class="sf-check"><input type="checkbox" id="q-back" ${q.back !== false ? 'checked' : ''}> Alla fine torna a casa</label></div>
          </div>
        </form>
        <aside class="side" id="panel" aria-live="polite"></aside>
      </section>`;
    el.closest('main').classList.add('full');
    const canvas = $('#globe');
    dots().then((d) => { if (!canvas.isConnected) return; globe = new Globe(canvas, { dots: d, lines: S.lines }); placeGlobe(); window.addEventListener('resize', placeGlobe); if (S.busy) globe.searching(true); else if (S.plan) showOnGlobe(); });
    $('#z-in').addEventListener('click', () => globe?.zoomBy(1.6)); $('#z-out').addEventListener('click', () => globe?.zoomBy(1 / 1.6)); $('#z-all').addEventListener('click', () => globe?.world());
    autocomplete($('#q-to'), $('#ac-list'));
    autocomplete($('#q-from'), $('#ac-from'), { cities: true });
    whenPicker($('#q-when'), $('#when-list'));
    // più tappe: le tappe con le notti in ciascuna
    const drawStops = (list) => {
      $('#stops').innerHTML = list.map((x, i) => `<li><div class="ac sf-field"><label for="st-${i}">Tappa ${i + 1}</label><input id="st-${i}" class="st-to" value="${esc(x.to || '')}" placeholder="Tokyo, Lisbona…" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="st-ac-${i}"><ul class="ac-list" id="st-ac-${i}" role="listbox" aria-label="Città della tappa ${i + 1}" hidden></ul></div><div class="sf-field st-n"><label for="sn-${i}">Notti</label><input id="sn-${i}" class="st-nights" type="number" min="1" max="30" value="${esc(x.nights || 4)}"></div>${list.length > 1 ? `<button type="button" class="st-x" data-i="${i}" aria-label="Togli la tappa ${i + 1}">${MINUS}</button>` : ''}</li>`).join('');
      list.forEach((_, i) => autocomplete($('#st-' + i), $('#st-ac-' + i), { cities: true }));
      for (const b of $$('.st-x')) b.addEventListener('click', () => { const l = readStops(); l.splice(+b.dataset.i, 1); drawStops(l); });
    };
    const setMode = () => {
      const multi = $('#q-trip').value === 'multi'; $('#multi').hidden = !multi; $('.sf-to').hidden = multi; $('#sf').classList.toggle('is-multi', multi); $('.sf-nights').hidden = $('#q-trip').value !== 'ar';
      if (multi && !$('#stops').children.length) drawStops(q.stops?.length ? q.stops : [{ to: $('#q-to').value && !isAny($('#q-to').value) ? $('#q-to').value : '', nights: 4 }, { to: '', nights: 4 }]);
      placeGlobe();
    };
    $('#q-trip').addEventListener('change', setMode); setMode();
    const nr = $('#q-nights'); nr.addEventListener('input', () => { const t = nightsTxt(+nr.value, +nr.dataset.flex); $('#q-nights-v').textContent = t; nr.setAttribute('aria-valuetext', t); nr.dataset.flex = 1; $('#q-nights-v').textContent = nightsTxt(+nr.value, 1); });
    $('#add-stop').addEventListener('click', () => { const l = readStops(); if (l.length < 6) drawStops([...l, { to: '', nights: 4 }]); $('#st-' + (Math.min(l.length, 5)))?.focus(); });
    $('#sf').addEventListener('submit', (e) => { e.preventDefault(); runSearch(); });
    const hp = new URLSearchParams(location.hash.split('?')[1] || '');
    if (hp.get('da')) $('#q-from').value = hp.get('da');
    if (hp.get('tappe')) { $('#q-trip').value = 'multi'; $('#stops').innerHTML = ''; drawStops(hp.get('tappe').split(',').map((t) => { const [to, n] = t.split(':'); return { to, nights: +n || 4 }; })); setMode(); if (hp.get('quando')) $('#q-when').value = hp.get('quando'); history.replaceState(null, '', '#/cerca'); setTimeout(runSearch, 50); return; }
    if (hp.get('meta') || hp.get('quando')) { $('#q-to').value = hp.get('meta') || 'Ovunque'; if (hp.get('quando')) $('#q-when').value = hp.get('quando'); if (hp.get('viaggio')) { const t = normTrip({ trip: hp.get('viaggio') }); $('#q-trip').value = t.trip; if (t.trip === 'ar') { nr.value = t.nights; nr.dataset.flex = t.flex; $('#q-nights-v').textContent = nightsTxt(t.nights, t.flex); } } else if ($('#q-trip').value === 'multi') $('#q-trip').value = 'ar'; setMode(); history.replaceState(null, '', '#/cerca'); setTimeout(runSearch, 50); return; }
    if (S.plan) renderResult(); else renderStart();
  }
  // la ×: da una città scelta in Ovunque torna all'elenco delle mete; altrimenti alla pagina iniziale
  const closeBtn = () => `<button type="button" class="p-close" id="p-close" aria-label="${S.prev ? 'Torna alle mete di prima' : 'Chiudi il risultato'}" title="${S.prev ? 'Torna alle mete di prima' : 'Chiudi'}">×</button>`;
  function bindClose() {
    $('#p-close')?.addEventListener('click', () => {
      if (S.ctrl) { S.ctrl.abort(); S.ctrl = null; S.busy = false; const g = $('#go'); if (g) g.textContent = 'Cerca'; }
      if (S.prev?.plan) {
        const pv = S.prev; S.prev = null; store.set('prev2', null); S.plan = pv.plan; S.q = pv.q; S.xsel = pv.xsel; store.set('plan2', S.plan); store.set('q2', S.q);
        if (S.q?.to != null) $('#q-to').value = S.q.to; renderResult(); showOnGlobe(); return;
      }
      S.plan = null; store.set('plan2', null); globe?.clear(); globe?.idle(); globe?.world(); renderStart();
    });
  }
  const renderResult = () => { (S.plan.kind === 'ovunque' ? renderExplore : S.plan.kind === 'multitratta' ? renderMulti : renderPlan)(); bindClose(); };
  const readStops = () => $$('#stops li').map((li) => ({ to: $('.st-to', li).value.trim(), nights: Math.max(1, Math.min(30, +$('.st-nights', li).value || 4)) }));
  // il menu "Quando": tutti i mesi, le stagioni, le feste e i ponti, le date precise; si può anche scrivere
  function whenPicker(input, list) {
    let items = [], at = -1;
    const box = $('#when-dates'), close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); at = -1; };
    const load = async () => { if (!S.periodi) try { S.periodi = await api('api/periodi'); } catch { S.periodi = []; } return S.periodi; };
    const draw = async (filter = '') => {
      const f = filter.toLowerCase().trim(), groups = [...(await load()), { group: 'Date precise', items: [{ label: 'Scegli le date…', dates: true }] }];
      items = []; let html = '';
      for (const g of groups) { const its = g.items.filter((x) => !f || x.label.toLowerCase().includes(f) || x.dates); if (!its.length) continue; html += `<li class="ac-group" role="presentation">${esc(g.group)}</li>`; for (const it of its) { const i = items.push(it) - 1; html += `<li role="option" id="wl-${i}" data-i="${i}" aria-selected="${i === at}"><span>${esc(it.label)}</span><span class="k">${esc(it.hint || '')}</span></li>`; } }
      list.innerHTML = html; list.hidden = false; input.setAttribute('aria-expanded', 'true'); if (at >= 0) $('#wl-' + at)?.scrollIntoView({ block: 'nearest' });
    };
    const pick = (i) => {
      const it = items[i]; if (!it) return; close();
      if (it.dates) { box.hidden = false; const t = new Date(Date.now() + 864e5 * 30).toISOString().slice(0, 10); $('#wd-a').value ||= t; $('#wd-b').value ||= new Date(Date.now() + 864e5 * 40).toISOString().slice(0, 10); $('#wd-a').focus(); return; }
      input.value = it.label; delete input.dataset.start; delete input.dataset.end;
      if (it.trip && $('#q-trip').value !== 'multi') { const t = normTrip({ trip: it.trip }); $('#q-trip').value = t.trip; if (t.trip === 'ar') { const nr = $('#q-nights'); nr.value = t.nights; nr.dataset.flex = t.flex; $('#q-nights-v').textContent = nightsTxt(t.nights, t.flex); } $('#q-trip').dispatchEvent(new Event('change')); }
    };
    input.addEventListener('focus', () => { at = -1; draw(''); });
    input.addEventListener('click', () => { if (list.hidden) draw(''); });
    input.addEventListener('input', () => { delete input.dataset.start; delete input.dataset.end; at = -1; draw(input.value); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { if (list.hidden) draw(''); at = Math.min(items.length - 1, at + 1); draw(input.dataset.f || ''); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { at = Math.max(0, at - 1); draw(''); e.preventDefault(); }
      else if (e.key === 'Enter' && !list.hidden && at >= 0) { pick(at); e.preventDefault(); }
      else if (e.key === 'Escape') close();
    });
    list.addEventListener('mousedown', (e) => { const li = e.target.closest('li[data-i]'); if (li) { e.preventDefault(); pick(+li.dataset.i); } else e.preventDefault(); });
    input.addEventListener('blur', () => setTimeout(close, 150));
    $('#wd-ok').addEventListener('click', () => {
      const a = $('#wd-a').value, b = $('#wd-b').value || a; if (!a) return;
      const [x, y] = a <= b ? [a, b] : [b, a];
      input.value = `dal ${dayShort(x)} al ${dayShort(y)} ${y.slice(0, 4)}`; input.dataset.start = x; input.dataset.end = y; box.hidden = true;
    });
  }
  function placeGlobe() { if (!globe || !$('#panel')) return; const wide = innerWidth > 1100; globe.setInset(wide ? $('#panel').offsetWidth + 32 : 0, 0); }
  function readQ() {
    const w = $('#q-when');
    return { from: $('#q-from').value.trim() || 'Roma', to: $('#q-to').value.trim(), when: w.value.trim() || 'Quando costa meno', start: w.dataset.start || null, end: w.dataset.end || null, trip: $('#q-trip').value, nights: +$('#q-nights').value || 6, flex: +$('#q-nights').dataset.flex || 1, bag: $('#q-bag').value, self: $('#q-self').checked, land: $('#q-land').checked, stops: $('#q-trip').value === 'multi' ? readStops().filter((x) => x.to) : [], back: $('#q-back').checked };
  }
  function autocomplete(input, list, { cities = false } = {}) {
    let items = [], at = -1, t;
    const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); at = -1; };
    const id = list.id;
    // il nome scelto resta nel campo così com'è: "Ovunque in Asia", "Tokyo", "Milano"
    const pick = (i) => { if (!items[i]) return; input.value = items[i].code === 'OVUNQUE' ? items[i].label : items[i].label.replace(/ \(tutti gli aeroporti\)$/, '').replace(/ · [A-Z]{3}$/, '').replace(/ → [A-Z]{3}$/, ''); close(); input.dispatchEvent(new Event('change')); };
    const draw = () => { list.innerHTML = items.map((it, i) => `<li role="option" id="${id}-${i}" aria-selected="${i === at}" data-i="${i}"><span>${esc(it.label)}</span><span class="k">${esc(it.code === 'OVUNQUE' ? it.hint : it.country || it.code)}</span></li>`).join(''); list.hidden = !items.length; input.setAttribute('aria-expanded', String(!!items.length)); if (at >= 0) input.setAttribute('aria-activedescendant', `${id}-${at}`); };
    const any = cities ? [] : ANY, anyFor = (v) => { const f = v.toLowerCase(); return any.filter((x) => x.label.toLowerCase().includes(f)); };
    input.addEventListener('focus', () => { if (!input.value.trim() && any.length) { items = any; at = -1; draw(); } });
    input.addEventListener('input', () => { clearTimeout(t); const v = input.value.trim(); if (!v) { items = any; draw(); return; } if (/^ov/i.test(v)) { items = anyFor(v); draw(); return; } if (v.length < 2) return close(); t = setTimeout(async () => { try { const hits = await api('api/aeroporti?q=' + encodeURIComponent(v)); items = [...anyFor(v), ...hits]; at = -1; draw(); } catch {} }, 120); });
    input.addEventListener('keydown', (e) => {
      if (list.hidden) return;
      if (e.key === 'ArrowDown') { at = Math.min(items.length - 1, at + 1); draw(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { at = Math.max(0, at - 1); draw(); e.preventDefault(); }
      else if (e.key === 'Enter' && at >= 0) { pick(at); e.preventDefault(); }
      else if (e.key === 'Escape') close();
    });
    list.addEventListener('mousedown', (e) => { const li = e.target.closest('li'); if (li) { e.preventDefault(); pick(+li.dataset.i); } });
    input.addEventListener('blur', () => setTimeout(close, 120));
  }
  function bodyOf(q, extra = {}) {
    q = normTrip(q); const t = q.trip === 'ar' ? [null, Math.max(1, q.nights - q.flex), q.nights + q.flex] : TRIPS[q.trip] || TRIPS.ar;
    if (q.trip === 'multi') return { mode: 'multi', from: q.from, stops: q.stops, back: q.back !== false, when: q.start ? undefined : q.when, start: q.start || undefined, end: q.end || undefined, bag: q.bag, ...extra };
    return { from: q.from, to: q.to || 'Ovunque', when: q.start ? undefined : q.when, start: q.start || undefined, end: q.end || undefined, oneWay: q.trip === 'solo', weekend: q.trip === 'weekend' || /weekend|wk\b|fine settimana/i.test(q.when), nightsMin: q.trip === 'solo' ? undefined : t[1], nightsMax: q.trip === 'solo' ? undefined : t[2], bag: q.bag, risk: q.self ? 'medio' : 'basso', ...extra };
  }
  async function runSearch(override, extra, { keepBack = false } = {}) {
    if (!keepBack) { S.prev = null; store.set('prev2', null); }
    // una ricerca nuova ferma quella in corso (e, sul server, i Claude che stava usando)
    if (S.busy && S.ctrl) S.ctrl.abort();
    const ctrl = (S.ctrl = new AbortController()), mine = () => S.ctrl === ctrl;
    const q = override || readQ(), panel = $('#panel'); if (!panel) return;
    S.q = q; store.set('q2', q); S.busy = true; const go = $('#go'); go.textContent = 'Cerco…';
    if (q.trip === 'multi' && q.stops.length < 1) { panel.innerHTML = `<div class="p-head"><h1>Più tappe</h1></div><p class="muted">Scrivi almeno una tappa.</p>`; S.busy = false; go.disabled = false; go.textContent = 'Cerca'; return; }
    const anywhere = isAny(q.to), title = q.trip === 'multi' ? [q.from, ...q.stops.map((x) => x.to), ...(q.back ? [q.from] : [])].map(esc).join(' → ') : anywhere ? esc(q.to || 'Ovunque') : `${esc(q.from)} → ${esc(q.to)}`;
    panel.innerHTML = `<div class="p-head"><h1>${title}</h1><p class="sub">${esc(q.when)} · ${esc(tripLabel(normTrip(q)))}</p></div><div class="prog" id="prog"><div class="prog-bar" role="progressbar" aria-label="Avanzamento della ricerca" aria-valuemin="0" aria-valuemax="100" aria-valuenow="3"><i style="width:3%"></i></div><p class="prog-lab" id="prog-lab">La rondine parte</p></div>`;
    globe?.searching(true);
    // una barra sola: quanto manca, non l'elenco di ogni sito letto
    const P = { pct: 3, total: 0, done: 0, steps: 0 };
    const PHASE = { calendario: [18, 'Guardo il calendario dei prezzi'], date: [32, 'Scelgo i giorni migliori'], ricerche: [50, "Cerco i voli dell'andata"], ritorno: [78, 'Cerco il ritorno'], ovunque: [45, 'Confronto le mete'], tratta: [60, 'Combino le tratte'], voli: [85, 'Cerco i voli di ogni tratta'] };
    const progress = (m) => {
      let label = null;
      if (m.step === 'claude') {
        if (m.kind === 'inizio') { P.total = m.total || 1; label = `Il tuo Claude verifica ${P.total} gruppi di fonti`; }
        else if (m.kind === 'fatto') { P.done++; label = `Il tuo Claude verifica le fonti · ${P.done} di ${P.total || '?'} gruppi fatti`; }
        else if (m.kind === 'cerca' || m.kind === 'legge') P.steps++;
        const t = P.total || 9, est = (P.done + Math.min((t - P.done) * .8, Math.max(0, P.steps / 10 - P.done) * .8)) / t;
        P.pct = Math.max(P.pct, 6 + 88 * Math.min(1, est));
      } else if (PHASE[m.step]) { P.pct = Math.max(P.pct, PHASE[m.step][0]); label = PHASE[m.step][1]; }
      const bar = $('#prog .prog-bar'); if (!bar) return;
      bar.querySelector('i').style.width = P.pct.toFixed(0) + '%'; bar.setAttribute('aria-valuenow', P.pct.toFixed(0));
      if (label) $('#prog-lab').textContent = label;
    };
    try {
      await ndjson('api/cerca', bodyOf(q, extra), (m) => {
        if (!mine()) return;
        if (m.t === 'progresso') progress(m);
        else if (m.t === 'risultato') { S.plan = m.data; S.sel = 0; S.xsel = 0; store.set('plan2', m.data); globe?.searching(false); renderResult(); showOnGlobe(); }
        else if (m.t === 'errore') { globe?.searching(false); globe?.idle(); panel.innerHTML = `<div class="p-head"><h1>Non ci sono riuscito</h1></div><p class="err">${esc(m.msg)}</p><button class="btn small" id="retry">Riprova</button>`; $('#retry')?.addEventListener('click', () => runSearch(q, extra)); }
      }, ctrl.signal);
    } catch (e) {
      if (!mine() || e.name === 'AbortError') return;
      globe?.searching(false); console.error(e);
      const down = e instanceof TypeError && /fetch|network|load failed/i.test(e.message);
      panel.innerHTML = down ? `<div class="p-head"><h1>Rondine non risponde</h1></div><p class="err">Il server non risponde: è acceso? Riavvialo con Avvia Rondine.command.</p>` : `<div class="p-head"><h1>Non riesco a mostrare il risultato</h1></div><p class="err">${esc(e.message)}</p><p class="muted">La ricerca è finita e i prezzi trovati sono salvati: è un errore della pagina. Riprova, e se torna dimmelo.</p><button class="btn small" id="retry">Riprova</button>`;
      $('#retry')?.addEventListener('click', () => runSearch(q, extra));
    }
    if (!mine()) return;
    S.busy = false; S.ctrl = null; const g = $('#go'); if (g) { g.disabled = false; g.textContent = 'Cerca'; }
  }
  // la rotta della soluzione scelta, sul globo
  function showOnGlobe() {
    const r = S.plan; if (!globe || !r) return;
    if (r.home) globe.setHome(r.home.lon, r.home.lat, r.home.name);
    if (r.kind === 'multitratta') {
      const pts = [[r.home.lon, r.home.lat]], marks = [];
      for (const l of r.legs) { const c = r.coords?.[l.part?.tickets?.[0]?.legs.at(-1)?.to] || r.coords?.[l.to]; if (c) { pts.push(c); if (l.to !== r.home.code) marks.push({ lon: c[0], lat: c[1], label: l.toName }); } }
      $('#globe')?.setAttribute('aria-label', `La rondine vola ${[r.home.name, ...r.legs.map((l) => l.toName)].join(', ')}`);
      if (pts.length > 1) globe.fly(pts, { label: r.total != null ? `${eur(r.total)} in tutto` : '', markers: marks }); else { globe.clear(); globe.idle(); globe.world(); }
      return;
    }
    if (r.kind === 'ovunque') { globe.explore(r.results.filter((x) => !x.missing).slice(0, 30).map((x) => ({ lon: x.lon, lat: x.lat, label: `${x.name}${x.missing ? '' : ' ' + (firmRow(x) ? eur(x.total) : 'da ' + eur(x.price))}` }))); return; }
    const c = r.candidates[S.sel] || r.candidates[0]; if (!c) { globe.idle(); return; }
    // la rondine rimbalza su ogni scalo: quelli tra due voli e quelli dentro un volo ("via Istanbul")
    const co = (k) => r.coords?.[k], hop = (p) => [co(p.tickets[0].legs[0].from), ...p.tickets.flatMap((t) => t.legs.flatMap((l) => [...(l.viaCodes || []).map(co), co(l.to)]))].filter(Boolean);
    const stops = hop(c.out), back = c.back && !c.back.unknown ? hop(c.back) : c.back ? [...stops].reverse() : null;
    const ends = new Set([c.out.tickets[0].legs[0].from, c.out.tickets.at(-1).legs.at(-1).to]), seen = new Set(), markers = [];
    for (const p of [c.out, c.back?.unknown ? null : c.back]) for (const t of p?.tickets || []) for (const l of t.legs) for (const k of [...(l.viaCodes || []), l.to]) if (!ends.has(k) && !seen.has(k) && co(k) && !(c.back?.tickets?.at(-1)?.legs.at(-1)?.to === k)) { seen.add(k); markers.push({ lon: co(k)[0], lat: co(k)[1], label: `scalo a ${city(k)}` }); }
    $('#globe')?.setAttribute('aria-label', `La rondine vola da ${city(c.out.from)} a ${city(c.out.to)}${c.back ? ' e ritorno' : ''}`);
    globe.fly(stops, { back, label: `${r.place.name} ${eur(c.total)}`, markers });
  }
  async function renderStart() {
    const panel = $('#panel'); if (!panel) return;
    if (!S.hacks) try { S.hacks = await api('api/trucchi'); } catch {}
    let w = { watches: [] }; try { w = await api('api/vedetta'); } catch {}
    const m = new Date().getUTCMonth(), mon = (k) => MONTHS_IT[(m + k) % 12];
    const ideas = [['Un weekend ovunque', { to: 'Ovunque', when: 'Un weekend', trip: 'weekend' }], [`Ovunque a ${mon(2)}`, { to: 'Ovunque', when: mon(2), trip: '4-8' }], ['L\'Asia quando costa meno', { to: 'Ovunque in Asia', when: 'Quando costa meno', trip: '9-14' }], [`Bangkok a ${mon(2)}`, { to: 'Bangkok', when: mon(2), trip: '9-14' }], ['New York in primavera', { to: 'New York', when: 'Primavera', trip: '6-8' }], [`Un weekend a Lisbona`, { to: 'Lisbona', when: 'Un weekend', trip: 'weekend' }], ['Tokyo quando costa meno', { to: 'Tokyo', when: 'Quando costa meno', trip: '9-14' }]];
    const hs = (S.hacks?.hacks || []).filter((h) => h.engine && !h.banned);
    panel.innerHTML = `<div class="p-head"><h1>Dove andiamo?</h1><p class="sub">Da Roma, andata e ritorno, con il bagaglio già nel prezzo. Scrivi una meta o lascia Ovunque.</p></div>
      ${S.stato?.demo ? `<p class="notice bad">Prezzi inventati per provare Rondine: non sono offerte vere. ${S.stato?.online ? 'Per i prezzi veri avvia Rondine sul Mac o attiva la raccolta giornaliera.' : '<a class="link" href="#/impostazioni">Collega il tuo Claude</a> per i prezzi veri.'}</p>` : ''}
      ${S.stato?.raccolta ? `<p class="notice good">Prezzi veri raccolti dal tuo Claude il ${esc(dayShort(S.stato.raccolta.at))} per ${S.stato.raccolta.mete.map((m) => esc(m.name)).join(', ')}${S.stato.raccolta.ovunque ? ', e le mete più economiche verso ovunque' : ''}.</p><div class="ideas" style="margin-bottom:8px">${S.stato.raccolta.mete.map((m) => `<button class="btn small" data-meta="${esc(m.code)}">${esc(m.name)}</button>`).join('')}</div>` : ''}
      <h2 class="p-sec">Idee</h2><div class="ideas">${ideas.map(([t], i) => `<button class="btn small" data-idea="${i}">${esc(t)}</button>`).join('')}</div>
      <h2 class="p-sec">Voli sorvegliati <a class="right link" href="#/vedetta">Apri la vedetta</a></h2>
      ${w.watches.length ? w.watches.slice(0, 4).map((x) => `<a class="watch-row" href="#/vedetta" style="text-decoration:none"><span>${esc(x.fromName)} → ${esc(x.toName)}<br><small>${esc(day(x.dep))}</small></span><span class="r">${eur(x.verdict?.stats.price)}<br><small>${x.verdict ? (x.verdict.decision === 'compra' ? 'Compra ora' : 'Aspetta') : '—'}</small></span></a>`).join('') : `<p class="empty">Nessuno. Dopo una ricerca premi "Sorveglia il prezzo": la vedetta ti dirà quando comprare.</p>`}
      <h2 class="p-sec">I trucchi che provo</h2><ul class="hk">${hs.map((h) => `<li><b>${esc(h.name)}</b><span>${esc(h.what)}</span></li>`).join('')}</ul>`;
    for (const b of $$('[data-meta]', panel)) b.addEventListener('click', () => { $('#q-to').value = b.textContent; runSearch({ ...readQ(), to: b.dataset.meta }); });
    for (const b of $$('[data-idea]', panel)) b.addEventListener('click', () => { const q = normTrip({ ...readQ(), ...ideas[+b.dataset.idea][1] }); $('#q-to').value = q.to; $('#q-when').value = q.when; $('#q-trip').value = q.trip; const nr = $('#q-nights'); nr.value = q.nights; nr.dataset.flex = q.flex; $('#q-nights-v').textContent = nightsTxt(q.nights, q.flex); $('#q-trip').dispatchEvent(new Event('change')); runSearch(q); });
    globe?.idle();
  }

  // ------------------------------------------------------------------ il pannello di una meta
  function segmentsOf(p, dir) {
    const segs = [];
    if (dir === 'out' && p.ground) segs.push({ k: 'ground', min: p.ground.min, title: `Da Roma a ${city(p.from)}: ${p.ground.how}` });
    segs.push({ k: 'wait', min: 90, title: `In aeroporto a ${city(p.from)}` });
    p.tickets.forEach((t, ti) => {
      t.legs.forEach((l, li) => { segs.push({ k: 'fly', min: l.min || minutes(l.dep, l.arr), title: `${city(l.from)} → ${city(l.to)}, ${airline(l.carrier)}` }); const nx = t.legs[li + 1]; if (nx) segs.push({ k: 'wait', min: Math.max(30, minutes(l.arr, nx.dep)), title: `Scalo a ${city(l.to)}` }); });
      const nt = p.tickets[ti + 1]; if (nt) segs.push({ k: p.hotel ? 'night' : 'wait', min: Math.max(60, minutes(t.legs.at(-1).arr, nt.legs[0].dep)), title: `Scalo fai da te a ${city(p.hub)}${p.hotel ? ', con una notte' : ''}` });
    });
    if (dir === 'back' && p.ground) segs.push({ k: 'ground', min: p.ground.min, title: `Da ${city(p.to)} a Roma: ${p.ground.how}` });
    return segs;
  }
  const laneHTML = (p, dir) => { const segs = segmentsOf(p, dir); return `<div class="lane" role="img" aria-label="${esc(segs.map((s) => `${s.title} ${hm(s.min)}`).join(', '))}">${segs.map((s) => `<span class="seg-t ${s.k}" style="flex:${Math.max(1, s.min)} 1 0" title="${esc(`${s.title}: ${hm(s.min)}`)}"></span>`).join('')}</div>`; };
  function legsHTML(p, dir, c) {
    const rows = [], bagName = { zaino: 'solo zaino', trolley: 'trolley a bordo', stiva: 'valigia in stiva' }[S.plan.query.bag] || S.plan.query.bag;
    if (dir === 'out' && p.ground) rows.push(['', `Da ${esc(S.plan.home?.name || 'Roma')} a ${esc(city(p.from))}<small>${esc(p.ground.how.charAt(0).toUpperCase() + p.ground.how.slice(1))} · ${hm(p.ground.min)}</small>`, eur(p.ground.eur)]);
    p.tickets.forEach((t, ti) => {
      t.legs.forEach((l, li) => rows.push([l.noTime ? '' : hhmm(l.dep), `<span class="fly-dot" aria-hidden="true"></span>${esc(city(l.from))} → ${esc(city(l.to))} · ${esc(airline(l.carrier))} ${esc(l.flight || '')}<small>${l.noTime ? esc(dayShort(l.dep.slice(0, 10))) : esc(day(l.dep))}${l.arr && !l.noTime ? `, arrivo ${esc(hhmm(l.arr))}` : ''}${l.min || (l.arr && !l.noTime) ? ` · ${hm(l.min || minutes(l.dep, l.arr))}` : ''}${l.via ? ` · scalo a ${esc(l.via)}` : ''}${li === 0 && p.tickets.length > 1 ? ` · biglietto ${ti + 1} di ${p.tickets.length}` : ''}${li === 0 ? srcTag(t) : ''}</small>`, li === 0 ? (t.price ? eur(t.price) : dir === 'back' && c.rt ? 'compreso' : '') : '']));
      if (p.tickets[ti + 1]) { const lay = minutes(t.legs.at(-1).arr, p.tickets[ti + 1].legs[0].dep); rows.push(['', `Scalo fai da te a ${esc(city(p.hub))}: ${hm(lay)}<small>${p.risk ? `Probabilità di perdere il volo dopo: ${pct(p.risk.p * 100, 1)}` : ''}${p.transfer ? ` · cambio d'aeroporto ${hm(p.transfer.min)}` : ''}</small>`, p.transfer?.eur ? eur(p.transfer.eur) : '']); if (p.hotel) rows.push(['', `Una notte vicino all'aeroporto di ${esc(city(p.hub))}`, eur(p.hotel)]); }
    });
    if (p.bags) rows.push(['', `Bagaglio: ${esc(bagName)}`, eur(p.bags)]);
    if (dir === 'back' && p.ground) rows.push(['', `Da ${esc(city(p.to))} a Roma<small>${esc(p.ground.how.charAt(0).toUpperCase() + p.ground.how.slice(1))} · ${hm(p.ground.min)}</small>`, eur(p.ground.eur)]);
    return `<ol class="legs">${rows.map(([t, d, e]) => `<li><span class="t">${t || ''}</span><span class="d">${d}</span><span class="e">${e}</span></li>`).join('')}</ol>`;
  }
  function finding(r, c) {
    const best = r.candidates[0];
    if (c !== best) return `<b>${eur(c.total - best.total)} in più</b> della soluzione migliore.`;
    if (r.direct && r.direct !== c && r.direct.total > c.total) return `<b>${eur(r.direct.total - c.total)} in meno</b> del miglior biglietto da Fiumicino o Ciampino (${eur(r.direct.total)}).`;
    const cur = r.months.find((m) => m.current), bm = r.months.filter((m) => m.min != null).sort((a, b) => a.min - b.min)[0];
    if (cur && bm && bm !== cur && bm.min < cur.min * .9) return `A ${esc(MONTHS_IT[+bm.month.slice(5) - 1])} l'andata parte da <b>${eur(bm.min)}</b>, contro ${eur(cur.min)}.`;
    if (c.dealSignificant) return `<b>${c.deal}% sotto il prezzo giusto</b> stimato dalla rete (che sbaglia in media del ${c.dealErr}%).`;
    return 'Il biglietto da Roma è già la soluzione più conveniente in questo periodo.';
  }
  function calendarHTML(r) {
    const days = r.calendar; if (!days?.length) return '';
    const priced = days.filter((d) => d.price && d.weekendOk !== false).map((d) => d.price).sort((a, b) => a - b), cut = priced.length ? priced[Math.max(0, Math.floor(priced.length * .2) - 1)] : 0;
    const first = dnum(days[0].date), lead = (new Date(days[0].date + 'T12:00:00Z').getUTCDay() + 6) % 7, by = new Map(days.map((d) => [d.date, d])), last = dnum(days.at(-1).date), cells = [];
    for (let i = 0; i < lead; i++) cells.push('<div class="d out" aria-hidden="true"></div>');
    for (let n = first; n <= last; n++) { const d = by.get(dstr(n)), p = d?.price, off = d?.weekendOk === false, cheap = p && !off && p <= cut, tried = r.dates.includes(dstr(n)); cells.push(`<div class="d${cheap ? ' cheap' : ''}${tried ? ' tried' : ''}${off ? ' off' : ''}" title="${esc(`${day(dstr(n))}: ${p ? eur(p) : 'nessun prezzo'}`)}"><span class="n">${new Date(n * DAY).getUTCDate()}</span><span class="p">${p ? eur(p) : '—'}</span></div>`); }
    const ms = r.months.filter((m) => m.min != null), best = ms.slice().sort((a, b) => a.min - b.min)[0], maxM = Math.max(...ms.map((m) => m.min), 1);
    return `<div class="cal" role="table" aria-label="Andata: il prezzo più basso di ogni giorno">${['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'].map((d) => `<div class="dow">${d}</div>`).join('')}${cells.join('')}</div>
      <div class="cal-key"><span><i style="background:#262e0a;border:1px solid var(--accent)"></i>I giorni più economici</span><span><i style="border:1px solid var(--text)"></i>Cercati a fondo</span>${r.period?.weekend ? '<span><i style="background:transparent;border:1px solid var(--raised)"></i>Non è weekend</span>' : ''}</div>
      ${ms.length > 1 ? `<div class="months">${ms.map((m) => `<div class="month${m === best ? ' best' : ''}"><span class="l">${esc(MONTHS_IT[+m.month.slice(5) - 1])}${m.current ? '<br><small>scelto</small>' : ''}</span><span class="b" style="width:${(m.min / maxM) * 100}%"></span><span class="v">${eur(m.min)}</span></div>`).join('')}</div>` : ''}`;
  }
  // "Da sapere": le note in gruppi, senza doppioni, le prime due di ogni gruppo in vista e le altre sotto "Mostra tutto"
  const NOTE_GROUPS = [
    ['Prezzi e fonti', /prezz|fonte|link|indicativ|verific|blocc|cookie|consenso|pagina|cache|aggiorna|claude/i],
    ['Quando partire', /mese|mesi|gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre|giorn|settiman|stagion|luned|marted|mercoled|gioved|venerd|sabato|domenica|period/i],
    ['Il viaggio', /ritorno|andata|bigliett|scalo|coincidenz|stopover|aeroporto|bagagli|trolley|valigia|treno|bus|notte|albergo|visto/i],
  ];
  function notesHTML(notes = [], title = 'Da sapere') {
    const seen = new Set(), groups = new Map();
    for (const n0 of notes) {
      const n = String(n0 || '').trim(), k = n.toLowerCase().slice(0, 70); if (!n || seen.has(k)) continue; seen.add(k);
      const g = (NOTE_GROUPS.find(([, re]) => re.test(n)) || ['Altro'])[0]; (groups.get(g) || groups.set(g, []).get(g)).push(n);
    }
    if (!groups.size) return '';
    const order = [...NOTE_GROUPS.map(([g]) => g), 'Altro'].filter((g) => groups.has(g));
    const li = (n) => `<li class="done" title="${esc(n)}">${esc(n.length > 230 ? n.slice(0, 227).replace(/\s\S*$/, '') + '…' : n)}</li>`;
    return `<section class="p-block"><h2 class="p-sec">${title}</h2>${order.map((g) => { const xs = groups.get(g); return `<div class="note-group"><h3>${esc(g)}</h3><ul class="steps">${xs.slice(0, 2).map(li).join('')}</ul>${xs.length > 2 ? `<details><summary>Mostra tutto (${xs.length})</summary><ul class="steps">${xs.slice(2).map(li).join('')}</ul></details>` : ''}</div>`; }).join('')}</section>`;
  }
  // i trucchi per questa rotta: sempre, anche con pochi prezzi; ognuno si può far studiare in chat
  function tricksHTML(r) {
    const ts = (r.tricks || []).filter((t) => t.id !== 'bagaglio' || !r.candidates?.length); if (!ts.length) return '';
    const local = !S.stato?.online;
    return `<section class="p-block"><h2 class="p-sec">I trucchi per questa rotta <span class="right">cosa provare per spendere meno</span></h2><ul class="hk">${ts.map((t) => `<li><b>${esc(t.name)}</b><span>${esc(t.how)}</span>${t.study && local ? `<a class="link study" href="#/chiedi?testo=${encodeURIComponent(t.study)}">Fammelo studiare</a>` : ''}</li>`).join('')}</ul></section>`;
  }
  const KIND2 = { 'biglietto-unico': 'Un biglietto per tratta', 'altro-aeroporto': 'Parti da un altro aeroporto', 'fai-da-te': 'Scalo fai da te', 'andata-ritorno': 'Andata e ritorno, un biglietto solo' };
  // via terra: treno e FlixBus da Roma, solo con la spunta. Niente prezzi inventati: durate indicative e link.
  const LAND = window.RondineLand;
  const landOn = (r) => !!(S.q?.land && LAND && LAND.fromRome(r.home));
  function landHTML(code, name) {
    const l = LAND.forPlace(code, name); if (!l) return '';
    return `<section class="p-block land"><h2 class="p-sec">Anche in treno o in FlixBus</h2><ul class="land-list">
      ${l.train ? `<li><span><b>Treno</b> · circa ${hm(l.train)} da Roma Termini</span><span class="lk"><a class="link" href="https://www.trenitalia.com/" target="_blank" rel="noopener">Trenitalia</a><a class="link" href="https://www.italotreno.com/" target="_blank" rel="noopener">Italo</a></span></li>` : ''}
      ${l.flix ? `<li><span><b>FlixBus</b> · c'è la linea da Roma</span><span class="lk"><a class="link" href="${esc(l.flix)}" target="_blank" rel="noopener">Orari e prezzi su FlixBus</a></span></li>` : ''}
      <li><span>Treni e bus insieme, con gli orari</span><span class="lk"><a class="link" href="${esc(l.maps)}" target="_blank" rel="noopener">Google Maps</a></span></li></ul>
      <p class="faint" style="font-size:12px;margin:8px 0 0">${l.train ? 'La durata è quella del treno più veloce di solito. ' : ''}Prezzi e orari li vedi sui siti: qui non li stimo.</p></section>`;
  }
  function nearHTML() {
    const rows = LAND.near();
    return `<h2 class="p-sec">Vicine, in treno o in FlixBus <span class="right">${rows.length}</span></h2><p class="faint" style="font-size:12px;margin:0 0 8px">Sotto i 350 km non si vola: si va via terra. Le più veloci prima.</p>
      <ul class="land-list near">${rows.map((x) => `<li><span><b>${esc(x.name)}</b>${x.train ? ` · treno circa ${hm(x.train)}` : ' · in bus'}</span><span class="lk">${x.train ? `<a class="link" href="https://www.trenitalia.com/" target="_blank" rel="noopener">Trenitalia</a>` : ''}${x.flix ? `<a class="link" href="${esc(x.flix)}" target="_blank" rel="noopener">FlixBus</a>` : ''}<a class="link" href="${esc(x.maps)}" target="_blank" rel="noopener">Orari</a></span></li>`).join('')}</ul>`;
  }
  function renderPlan() {
    const r = S.plan, panel = $('#panel'); if (!panel || !r) return;
    const tripTxt = r.trip?.oneWay ? 'solo andata' : r.trip?.weekend ? 'un weekend' : `${r.trip?.nightsMin}-${r.trip?.nightsMax} notti`;
    const head = `${closeBtn()}<div class="p-head"><h1>${esc(r.home?.name || 'Roma')} → ${esc(r.place.name)}</h1><p class="sub">${esc(r.period?.chosen || '')} · ${esc(tripTxt)}</p></div>${sourceBanner(r)}`;
    if (!r.candidates.length) {
      const ro = S.stato?.raccolta?.origin;
      if (r.source === 'raccolta' && ro && r.home?.code !== ro.code) { panel.innerHTML = head + `<p class="muted">La raccolta giornaliera del tuo Claude parte da ${esc(ro.name)}: da ${esc(r.home?.name || '')} qui non ci sono prezzi veri. Per partire da un'altra città avvia Rondine sul Mac.</p><div class="ideas"><button class="btn small" id="use-origin">Parti da ${esc(ro.name)}</button></div>`; $('#use-origin').addEventListener('click', () => { $('#q-from').value = ro.name; runSearch(); }); return; }
      if (r.source === 'raccolta') { const local = !S.stato?.online, ready = local && S.stato?.claudeWeb?.ok; panel.innerHTML = head + `<p class="muted">${esc(r.place.name)} non è ancora studiata, o non ha prezzi in questo periodo.${local ? ` Chiedi a Claude in chat: «studia i voli per ${esc(r.place.name)}». Il sito si aggiorna da solo quando ha finito.` : ''}</p>${ready ? `<div class="ideas"><button class="btn small" id="force-claude">Fai cercare al tuo Claude adesso</button></div><p class="faint" style="font-size:12px">Usa il tuo piano Claude: uno o due minuti.</p>` : ''}${compareLinks(r.home?.code === 'ROM' ? 'FCO' : r.home?.code || 'FCO', r.place.airports?.[0] || r.place.code, null, null, null, 'Controlla da te su')}${tricksHTML(r)}${(r.collected || []).length ? '<p class="muted">Le mete studiate:</p>' : ''}<div class="ideas">${(r.collected || []).map((m) => `<button class="btn small" data-meta="${esc(m.code)}">${esc(m.name)}</button>`).join('')}</div>`; for (const b of $$('[data-meta]', panel)) b.addEventListener('click', () => { $('#q-to').value = b.textContent; runSearch({ ...readQ(), to: b.dataset.meta }); }); $('#force-claude')?.addEventListener('click', () => runSearch(S.q, { force: 'claude' })); return; }
      panel.innerHTML = head + `<p class="muted">Nessun volo trovato in questo periodo. Prova un altro periodo, un'altra durata o togli il limite sugli scali fai da te.</p>${landOn(r) ? landHTML(r.place.code, r.place.name) : ''}`; return;
    }
    const c = r.candidates[S.sel] || r.candidates[0], first = c.out.tickets[0].legs[0], lastL = c.out.tickets.at(-1).legs.at(-1);
    panel.innerHTML = `${head}
      <div class="answer-top"><div class="answer-fig">${eur(c.total)}</div><div class="what">${c.back ? 'andata e ritorno' : 'solo andata'}${r.ground ? ', porta a porta' : ', bagaglio compreso'}${c.nights != null ? `, ${c.nights} nott${c.nights === 1 ? 'e' : 'i'}` : ''}.<br>${esc(KIND2[c.kind] || c.kind)}${c.kind === 'altro-aeroporto' ? `: ${esc(city(c.from))}` : c.kind === 'fai-da-te' ? ` a ${esc(city(c.hub))}` : ''}.</div></div>
      <p class="finding">${finding(r, c)}</p>
      <h2 class="p-sec">Andata <span class="right">${esc(day(c.out.dep))} · ${hm(c.out.totalMin)} ${door()}</span></h2>${laneHTML(c.out, 'out')}${legsHTML(c.out, 'out', c)}
      ${c.back ? `<h2 class="p-sec">Ritorno <span class="right">${esc(day(c.back.unknown ? c.back.date + 'T12:00' : c.back.dep))}${c.back.unknown ? '' : ` · ${hm(c.back.totalMin)}`}</span></h2>${c.back.unknown ? `<p class="muted">Compreso nel biglietto di andata e ritorno: gli orari li scegli sul sito.</p>` : laneHTML(c.back, 'back') + legsHTML(c.back, 'back', c)}` : ''}
      <ol class="legs"><li><span class="t"></span><span class="d"><b>Totale</b></span><span class="e"><b>${eur(c.total)}</b></span></li></ol>
      <div class="lane-key"><span><i style="background:var(--accent)"></i>In volo</span>${r.ground ? '<span><i style="background:#9a9a9e"></i>Treno o bus</span>' : ''}<span><i style="background:var(--raised)"></i>Aeroporto e scali</span></div>
      <div class="pills" style="margin-top:16px">${c.hacks.map((h) => `<span class="pill">${esc(hackName(h))}</span>`).join('')}</div>
      ${c.notes.length ? `<ul class="steps" style="margin-top:14px">${c.notes.map((n) => `<li class="done">${esc(n)}</li>`).join('')}</ul>` : ''}
      ${bookingHTML(c)}
      <div class="answer-actions"><button class="btn small" id="watch-it">Sorveglia il prezzo</button><a class="link" href="#/chiedi?consiglio">Chiedi al consiglio</a><span class="saved" id="watch-msg" role="status"></span></div>
      ${compareHTML(c)}
      ${landOn(r) ? landHTML(r.place.code, r.place.name) : ''}
      <section id="verdict" class="p-block"><h2 class="p-sec">Compro adesso o aspetto?</h2><span class="ph" style="height:40px"></span></section>
      <div class="compare"><span>Lo storico dei prezzi, da guardare tu</span><a class="link" href="https://www.faredetective.com/farehistory/" target="_blank" rel="noopener">FareDetective</a></div>
      <section class="p-block"><h2 class="p-sec">Quando partire <span class="right">${esc(dayShort(r.query.start))} – ${esc(dayShort(r.query.end))}</span></h2>${calendarHTML(r)}</section>
      <section class="p-block"><h2 class="p-sec">Tutte le soluzioni <span class="right">${r.candidates.length} da ${r.searches} ricerche</span></h2>
        <div class="sols">${r.candidates.map((x, i) => `<button class="sol${i === S.sel ? ' sel' : ''}" data-i="${i}" aria-pressed="${i === S.sel}"><span class="rk">${x.rank}</span><span class="w">${esc([...new Set(x.out.tickets.flatMap((t) => t.carriers))].map(airline).join(' + '))}${x.rt ? ' · A/R unico' : ''}<small>${esc(dayShort(x.dep))}${x.back ? ` → ${esc(dayShort(x.back.date || x.back.dep))}` : ''} · ${esc(KIND2[x.kind] || x.kind)}${x.kind === 'altro-aeroporto' ? ` da ${esc(city(x.from))}` : x.hub ? ` a ${esc(city(x.hub))}` : ''}${x.risk ? ` · rischio ${pct(x.risk.p * 100, 1)}` : ''}</small></span><span class="v">${eur(x.total)}<small>${x.deal == null ? '' : `<span style="color:${x.dealSignificant ? 'var(--positive)' : 'inherit'}">${sgnPct(-x.deal)}</span> sul giusto`}</small></span></button>`).join('')}</div>
        <p class="faint" style="font-size:12px;margin:10px 0 0">In fila per costo vero: prezzo + ${eur(r.query.hourValue)} per ogni ora di viaggio + rischio. "Sul giusto" è in volt solo quando supera l'errore medio della rete (${c.dealErr ?? '—'}%).</p></section>
      ${tricksHTML(r)}
      ${notesHTML(r.notes)}`;
    for (const b of $$('.sol', panel)) b.addEventListener('click', () => { S.sel = +b.dataset.i; renderPlan(); bindClose(); showOnGlobe(); $('#panel').scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); });
    $('#watch-it').addEventListener('click', async (e) => { const b = e.currentTarget; b.disabled = true; try { const w = await api('api/vedetta', { from: first.from, to: lastL.to, dep: c.dep.slice(0, 10) }); S.watchSel = w.id; $('#watch-msg').innerHTML = `Sorvegliato. <a class="link" href="#/vedetta">Apri la vedetta</a>`; } catch (err) { $('#watch-msg').textContent = err.message; b.disabled = false; } });
    loadVerdict(first.from, lastL.to, c.dep.slice(0, 10));
  }
  async function loadVerdict(from, to, date) {
    const box = $('#verdict'); if (!box) return;
    try {
      const r = await api(`api/storico?from=${from}&to=${to}&date=${date}`), v = r.verdict; if (!$('#verdict')) return;
      if (!v) { box.innerHTML = `<h2 class="p-sec">Compro adesso o aspetto?</h2><p class="muted">La vedetta non ha ancora visto prezzi per questo volo. Sorveglialo e ti dirà quando comprare.</p>`; return; }
      box.innerHTML = `<h2 class="p-sec">Compro adesso o aspetto? <span class="right">${v.stats.ahead} giorni alla partenza</span></h2>
        <div class="verdict"><span class="w${v.decision === 'compra' ? ' buy' : ''}" style="font-size:28px">${v.decision === 'compra' ? 'Compra ora' : 'Aspetta'}</span><span class="muted">${esc(v.by)}</span></div>
        <dl class="kv" style="margin:12px 0 0"><dt>Probabilità che l'andata scenda entro 14 giorni</dt><dd>${v.pDrop == null ? '—' : pct(v.pDrop * 100)}</dd><dt>Minimo degli ultimi 30 giorni</dt><dd>${eur(v.stats.min30)}</dd><dt>Ultima settimana</dt><dd>${sgnPct(v.stats.trend7 * 100)}</dd></dl>`;
    } catch { box.innerHTML = `<h2 class="p-sec">Compro adesso o aspetto?</h2><p class="muted">La vedetta non ha risposto. <button class="link" id="v-retry">Riprova</button></p>`; $('#v-retry')?.addEventListener('click', () => loadVerdict(from, to, date)); }
  }
  // ------------------------------------------------------------------ il pannello della multitratta
  function renderMulti() {
    const r = S.plan, panel = $('#panel'); if (!panel || !r) return;
    const names = [r.home.name, ...r.stops.map((x) => x.name), ...(r.query.back !== false ? [r.home.name] : [])];
    const head = `${closeBtn()}<div class="p-head"><h1>${names.map(esc).join(' → ')}</h1><p class="sub">${esc(r.period?.label || '')} · ${r.stops.map((x) => `${x.nights} nott${x.nights === 1 ? 'e' : 'i'} a ${esc(x.name)}`).join(', ')}</p></div>${sourceBanner(r)}`;
    if (!r.legs.length || r.total == null) { panel.innerHTML = head + `<ul class="steps">${(r.notes || []).map((n) => `<li class="done">${esc(n)}</li>`).join('')}</ul>`; return; }
    const hacks = [...new Set(r.legs.flatMap((l) => l.part?.hacks || []))];
    const kayak = `https://www.kayak.it/flights/${r.legs.map((l) => `${l.from}-${l.to}/${l.date}`).join('/')}?sort=price_a`, momondo = `https://www.momondo.it/flight-search/${r.legs.map((l) => `${l.from}-${l.to}/${l.date}`).join('/')}?sort=price_a`;
    const gf = `https://www.google.com/travel/flights?hl=it&q=${encodeURIComponent('Voli multitratta ' + r.legs.map((l) => `da ${l.fromName} a ${l.toName} il ${l.date}`).join(', '))}`;
    panel.innerHTML = `${head}
      <div class="answer-top"><div class="answer-fig">${eur(r.total)}</div><div class="what">${r.legs.length} tratte, un biglietto per tratta${r.bags ? ', bagaglio compreso' : ''}.<br>${esc(dayShort(r.legs[0].date))} – ${esc(dayShort(r.legs.at(-1).date))}</div></div>
      ${r.legs.map((l, i) => `<h2 class="p-sec">Tratta ${i + 1}: ${esc(l.fromName)} → ${esc(l.toName)} <span class="right">${esc(dayShort(l.date))}${l.part?.off ? ` · ${l.part.off > 0 ? 'un giorno dopo' : 'un giorno prima'}` : ''}</span></h2>${l.part ? laneHTML(l.part, 'out') + legsHTML(l.part, 'out', { rt: false }) + compareLinks(l.part.tickets[0].legs[0].from, l.part.tickets[0].legs.at(-1).to, l.date, null, l.part.tickets[0].carriers[0]) : '<p class="muted">Nessun volo trovato quel giorno.</p>'}`).join('')}
      <ol class="legs"><li><span class="t"></span><span class="d"><b>Totale</b></span><span class="e"><b>${eur(r.total)}</b></span></li></ol>
      ${hacks.length ? `<div class="pills" style="margin-top:16px">${hacks.map((h) => `<span class="pill">${esc(hackName(h))}</span>`).join('')}</div>` : ''}
      ${notesHTML(r.notes)}
      <div class="compare"><span>Tutto il giro su</span><a class="link" href="${esc(gf)}" target="_blank" rel="noopener">Google Voli</a><a class="link" href="${esc(kayak)}" target="_blank" rel="noopener">Kayak</a><a class="link" href="${esc(momondo)}" target="_blank" rel="noopener">Momondo</a></div>
      ${r.options.length > 1 ? `<section class="p-block"><h2 class="p-sec">Altre date <span class="right">stima dai calendari</span></h2><div class="sols">${r.options.map((o, i) => `<div class="sol${i === 0 ? ' sel' : ''}" style="cursor:default"><span class="rk">${i + 1}</span><span class="w">${o.dates.map((d) => esc(dayShort(d))).join(' · ')}</span><span class="v">${eur(o.est)}<small>solo voli</small></span></div>`).join('')}</div></section>` : ''}`;
  }
  // ------------------------------------------------------------------ il pannello di "ovunque"
  function exploreHero(r, sel) {
    if (sel.missing) return `<div class="answer-top soft"><div class="what"><b style="font-weight:600">${esc(sel.name)}</b>, ${esc(sel.country)}<br><span class="soft-price">Prezzo non ancora visto</span><br><span class="faint">Aprila e cerco i voli veri nel periodo che hai scelto.</span></div></div><div class="answer-actions" style="margin-top:14px"><button class="btn primary" id="x-go">Vedi come arrivarci</button></div>`;
    const firm = firmRow(sel), src = sel.source?.split(',')[0] || (sel.link ? host(sel.link) : ''), seen = sel.seen ? ` il ${esc(dayShort(sel.seen))}` : '';
    const srcA = sel.link ? `<a class="link" href="${esc(sel.link)}" target="_blank" rel="noopener">${esc(src || 'fonte')}</a>` : esc(src);
    const when = sel.out.date ? esc(dayShort(sel.out.date)) + (sel.back?.date ? ` → ${esc(dayShort(sel.back.date))}${sel.nights != null ? `, ${sel.nights} nott${sel.nights === 1 ? 'e' : 'i'}` : ''}` : '') : 'senza data';
    const top = firm
      ? `<div class="answer-top"><div class="answer-fig">${eur(sel.total)}</div><div class="what"><b style="font-weight:600">${esc(sel.name)}</b>, ${esc(sel.country)}<br>${when} · ${r.trip.oneWay ? 'solo andata' : 'andata e ritorno'}, ${r.ground ? 'bagaglio e treno compresi' : 'bagaglio compreso'}${src ? ` · visto${seen} su ${srcA}${sel.exact ? '' : ' (indicativo)'}` : ''}</div></div>`
      : `<div class="answer-top soft"><div class="what"><b style="font-weight:600">${esc(sel.name)}</b>, ${esc(sel.country)}<br><span class="soft-price">da circa ${eur(sel.price)}, ${sel.partial ? 'solo andata' : r.trip.oneWay ? 'solo andata' : 'andata e ritorno'}${sel.undated ? ', senza data' : ` il ${esc(dayShort(sel.out.date))}`}</span>${src ? ` · visto${seen} su ${srcA}` : ''}<br><span class="faint">È il prezzo minimo di una pagina generica, non un'offerta${sel.partial ? ', e il ritorno non l\'ho visto' : ''}. Il prezzo vero lo cerco quando apri la meta.</span></div></div>`;
    const go = sel.link ? `<a class="btn small" href="${esc(sel.link)}" target="_blank" rel="noopener">${sel.exact && sel.out.date ? 'Vai a prenotare su ' : 'Vedi la fonte su '}${esc(src)}</a>` : '';
    return `${top}<div class="answer-actions" style="margin-top:14px"><button class="btn primary" id="x-go">Vedi come arrivarci</button>${go}<span class="saved">${sel.out.date ? 'cerco i voli veri intorno a quella data' : 'cerco i voli veri nel periodo che hai scelto'}</span></div>`;
  }
  const solRow = (x, i) => { const firm = firmRow(x); return `<button class="sol${i === (S.xsel || 0) ? ' sel' : ''}${firm ? '' : ' soft'}" data-i="${i}" aria-pressed="${i === (S.xsel || 0)}"><span class="rk">${x.rank}</span><span class="w">${esc(x.name)}<small>${esc(x.country)}${x.out.date ? ` · ${esc(dayShort(x.out.date))}` : ''}${x.back?.date ? ` → ${esc(dayShort(x.back.date))}` : ''}${(x.out.carriers || []).length ? ` · ${esc(x.out.carriers.slice(0, 2).join(' + '))}` : ''}${x.out.stops == null ? '' : x.out.stops ? ` · ${x.out.stops} scal${x.out.stops > 1 ? 'i' : 'o'}` : ' · diretto'}</small></span><span class="v">${x.missing ? 'da vedere' : firm ? eur(x.total) : 'da ' + eur(x.price)}<small>${firm ? (x.source ? esc(x.source) + (x.exact ? '' : ', indicativo') : 'voli ' + eur(x.price)) : x.missing ? `${Math.round(x.km / 100) * 100} km` : [x.partial ? 'solo andata' : '', x.undated ? 'senza data' : ''].filter(Boolean).join(', ')}</small></span></button>`; };
  function renderExplore() {
    const r = S.plan, panel = $('#panel'); if (!panel || !r) return;
    const tripTxt = r.trip.oneWay ? 'solo andata' : r.trip.weekend ? 'partenza gio-sab, ritorno dom o lun' : `${r.trip.nightsMin}-${r.trip.nightsMax} notti`;
    const sel = r.results[S.xsel || 0], home = r.home || { lon: 12.25, lat: 41.8 };
    panel.innerHTML = `${closeBtn()}<div class="p-head"><h1>Ovunque${r.area ? ' ' + esc(r.area.label) : ''}</h1><p class="sub">da ${esc(r.home?.name || 'Roma')} · ${esc(r.period.label)} · ${esc(tripTxt)} · ${r.tried} mete${r.by === 'claude' ? ' trovate' : ' provate'}</p></div>${sourceBanner(r)}
      ${sel ? exploreHero(r, sel) : '<p class="muted">Nessuna meta trovata in questo periodo.</p>'}
      ${sel ? compareLinks(r.home?.code === 'ROM' ? 'FCO' : r.home?.code || 'FCO', sel.iata || sel.code, sel.out.date || null, sel.back?.date || null) : ''}
      ${sel && landOn(r) ? landHTML(sel.code, sel.name) : ''}
      ${((hard, soft) => `${hard.length ? `<h2 class="p-sec">Le mete con un prezzo visto, dalla più economica</h2><div class="sols">${hard.map(([x, i]) => solRow(x, i)).join('')}</div>` : ''}${soft.length ? `<h2 class="p-sec">Solo un prezzo «da» <span class="right">${soft.length} mete</span></h2><p class="faint" style="font-size:12px;margin:0 0 8px">Prezzi minimi letti su pagine generiche, ${r.trip.oneWay ? 'senza data' : 'di sola andata o senza data'}: sono idee, non offerte.</p><div class="sols">${soft.map(([x, i]) => solRow(x, i)).join('')}</div>` : ''}`)(r.results.map((x, i) => [x, i]).filter(([x]) => firmRow(x)), r.results.map((x, i) => [x, i]).filter(([x]) => !firmRow(x) && !x.missing))}${((miss) => miss.length ? `<h2 class="p-sec">${r.area ? 'Le altre città della zona' : 'Capitali da vedere'} <span class="right">${miss.length}</span></h2><p class="faint" style="font-size:12px;margin:0 0 8px">Qui non ho ancora un prezzo: aprila e lo cerco. Le più vicine prima.</p><div class="sols">${miss.map(([x, i]) => solRow(x, i)).join('')}</div>` : '')(r.results.map((x, i) => [x, i]).filter(([x]) => x.missing))}
      ${landOn(r) && (!r.area || ['europa', 'italia', 'mediterraneo'].includes(r.area.id)) ? nearHTML() : ''}
      <p class="faint" style="font-size:12px;margin:10px 0 0">I totali comprendono il bagaglio${r.ground ? ' e il treno per Fiumicino o Ciampino' : ''}. Il prezzo vero, con tutti i trucchi, lo calcolo quando apri la meta.</p>`;
    for (const b of $$('.sol', panel)) b.addEventListener('click', () => { S.xsel = +b.dataset.i; renderExplore(); bindClose(); $('#panel').scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); const x = r.results[S.xsel]; globe?.fly([[home.lon, home.lat], [x.lon, x.lat]], { back: x.back ? [[x.lon, x.lat], [home.lon, home.lat]] : null, label: `${x.name}${x.missing ? '' : ' ' + (firmRow(x) ? eur(x.total) : 'da ' + eur(x.price))}` }); });
    $('#x-go')?.addEventListener('click', () => {
      const x = r.results[S.xsel || 0], q = { ...readQ(), to: x.code };
      const shift = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10), t0 = today();
      S.prev = { plan: S.plan, q: S.q, xsel: S.xsel || 0 }; store.set('prev2', S.prev);   // la × torna qui, anche dopo un ricaricamento
      $('#q-to').value = x.name;
      runSearch({ ...q, trip: q.trip === 'multi' ? 'ar' : q.trip }, x.out.date ? { start: shift(x.out.date, -3) > shift(t0, 2) ? shift(x.out.date, -3) : shift(t0, 2), end: shift(x.out.date, 3), when: undefined } : {}, { keepBack: true });
    });
  }

  // ------------------------------------------------------------------ VEDETTA
  async function vedetta(el) {
    el.innerHTML = `<div class="title-row"><div><h1>Vedetta</h1><p class="sub" id="w-sub">Carico i voli sorvegliati…</p></div><div class="actions"><button class="btn primary" id="w-add-btn">Sorveglia un volo</button></div></div>
      <form class="card add-watch" id="w-add" ${S.showAdd ? '' : 'hidden'} style="margin-bottom:16px" autocomplete="off">
        <label class="f">Da <input class="input" name="from" value="Roma" required></label>
        <label class="f">A <input class="input" name="to" placeholder="Tokyo, BKK, Lisbona" required></label>
        <label class="f">Partenza <input class="input" type="date" name="dep" min="${dstr(dnum(today()) + 1)}" required></label>
        <label class="f">Avvisami sotto (€) <input class="input" type="number" name="below" min="1" inputmode="numeric" placeholder="Facoltativo"></label>
        <button class="btn primary" type="submit" style="height:40px">Sorveglia</button>
        <p class="err" id="w-err" role="alert" style="grid-column:1/-1;margin:0" hidden></p>
      </form>
      <div class="grid" id="w-grid"><section class="card s5"><div class="card-head"><h2>Sorvegliati</h2></div><span class="ph" style="height:44px"></span></section><section class="card s7"><span class="ph" style="height:300px"></span></section></div>`;
    $('#w-add-btn').addEventListener('click', () => { S.showAdd = !S.showAdd; $('#w-add').hidden = !S.showAdd; if (S.showAdd) $('#w-add [name=to]').focus(); });
    $('#w-add').addEventListener('submit', async (e) => {
      e.preventDefault(); const fd = new FormData(e.target), err = $('#w-err'); err.hidden = true;
      try { const w = await api('api/vedetta', { from: fd.get('from'), to: fd.get('to'), dep: fd.get('dep'), below: fd.get('below') || null }); S.watchSel = w.id; S.showAdd = false; route(); }
      catch (x) { err.textContent = x.message; err.hidden = false; }
    });
    let data; try { data = await api('api/vedetta'); } catch (e) { $('#w-grid').innerHTML = `<section class="card s12"><p class="err">La vedetta non risponde: ${esc(e.message)}.</p></section>`; return; }
    const ws = data.watches.filter((w) => !w.departed), gone = data.watches.length - ws.length;
    $('#w-sub').textContent = ws.length ? `${ws.length} vol${ws.length === 1 ? 'o' : 'i'} sorvegliat${ws.length === 1 ? 'o' : 'i'}${gone ? `, ${gone} già partit${gone === 1 ? 'o' : 'i'}` : ''}. Con fonti vere ricontrollo ogni 12 ore; nel mondo dimostrativo una volta al giorno.` : 'Nessun volo sorvegliato. La vedetta studia il prezzo di un volo nel tempo e ti dice quando comprarlo.';
    if (!ws.length) { S.showAdd = true; $('#w-add').hidden = false; }
    if (!ws.find((w) => w.id === S.watchSel)) S.watchSel = ws[0]?.id || null;
    $('#w-grid').innerHTML = `
      <div class="s5 stack">
        <section class="card"><div class="card-head"><h2>Sorvegliati</h2><span class="right">prezzo di oggi</span></div>
          ${ws.length ? `<div role="list">${ws.map((w) => `<button class="watch-row" role="listitem" data-id="${esc(w.id)}" aria-current="${w.id === S.watchSel}"><span>${esc(w.fromName)} → ${esc(w.toName)}<br><small>${esc(day(w.dep))}${w.below ? ` · avviso sotto ${eur(w.below)}` : ''}</small></span><span class="r">${eur(w.verdict?.stats.price)}<br><small>${w.verdict ? (w.verdict.decision === 'compra' ? 'Compra ora' : 'Aspetta') : 'nessun prezzo'}</small></span></button>`).join('')}</div>` : '<p class="empty">Aggiungi un volo con "Sorveglia un volo", oppure dai risultati di una ricerca.</p>'}
        </section>
        <section class="card"><div class="card-head"><h2>Avvisi</h2><span class="right">gli ultimi ${Math.min(6, data.alerts.length) || ''}</span></div>
          ${data.alerts.length ? `<ul class="alerts">${data.alerts.slice(0, 6).map((a) => `<li><span>${esc(a.text)}</span><span class="faint num">${esc(new Date(a.at).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }))}</span></li>`).join('')}</ul>` : '<p class="empty">Nessun avviso. Arrivano quando il prezzo scende, tocca la tua soglia o è il momento di comprare.</p>'}
        </section>
      </div>
      <section class="card s7" id="w-detail">${ws.length ? '<span class="ph" style="height:300px"></span>' : `<div class="card-head"><h2>Come lavora la vedetta</h2></div><ul class="steps">${['Ogni giro salva il prezzo più basso del volo con il giorno in cui l\'ha visto', 'Studia la tendenza, i minimi del mese, la volatilità e le offerte lampo', 'La rete dice quanto è probabile che il prezzo scenda entro 14 giorni', 'Decide la rete solo se, sui voli già partiti, ha fatto pagare meno delle regole semplici', 'Ti avvisa quando conviene comprare, quando scende o quando tocca la tua soglia'].map((t) => `<li class="done">${esc(t)}</li>`).join('')}</ul>`}</section>`;
    for (const b of $$('.watch-row', $('#w-grid'))) b.addEventListener('click', () => { S.watchSel = b.dataset.id; for (const x of $$('.watch-row')) x.setAttribute('aria-current', x === b); watchDetail(ws.find((w) => w.id === S.watchSel)); });
    if (S.watchSel) watchDetail(ws.find((w) => w.id === S.watchSel));
  }
  async function watchDetail(w) {
    const box = $('#w-detail'); if (!box || !w) return;
    let r; try { r = await api(`api/storico?from=${w.from}&to=${w.to}&date=${w.dep}`); } catch (e) { box.innerHTML = `<p class="err">Non riesco a leggere lo storico: ${esc(e.message)}. <button class="link" id="wd-retry">Riprova</button></p>`; $('#wd-retry')?.addEventListener('click', () => watchDetail(w)); return; }
    const v = r.verdict, h = r.hist, ahead = dnum(w.dep) - dnum(today());
    box.innerHTML = `<div class="card-head"><h2>${esc(r.fromName)} → ${esc(r.toName)}</h2><span class="right">partenza ${esc(day(w.dep))} · fra ${ahead} giorni${r.demo ? ' · prezzi dimostrativi' : ''}</span></div>
      ${v ? `<div class="verdict"><span class="w${v.decision === 'compra' ? ' buy' : ''}">${v.decision === 'compra' ? 'Compra ora' : 'Aspetta'}</span><span class="p">${eur(v.stats.price)}</span></div>
      <p class="finding">${v.pDrop != null ? `Probabilità che scenda entro 14 giorni: <b>${pct(v.pDrop * 100)}</b>${v.expectedChange != null ? `, variazione attesa ${sgnPct(v.expectedChange * 100)}` : ''}. ` : ''}<span class="muted">Decide: ${esc(v.by)}.</span></p>` : '<p class="muted">Ancora nessun prezzo visto per questo volo.</p>'}
      <div class="card-head" style="margin:24px 0 8px"><h3>Il prezzo più basso, giorno per giorno</h3><span class="right">${h.length} giorni${v?.stats.fair ? ` · linea: prezzo giusto ${eur(v.stats.fair)}` : ''}</span></div>
      <div id="w-chart"></div>
      ${v ? `<div class="grid" style="margin-top:24px;gap:24px">
        <div class="s6"><h3 style="margin-bottom:6px">Perché</h3><ul class="why">${v.why.length ? v.why.map((x) => `<li><span>${esc(x.name)}</span><span class="${x.g > 0 ? 'muted' : ''}">${esc(x.effect)}</span></li>`).join('') : '<li><span class="muted">Servono almeno 4 prezzi visti</span><span></span></li>'}</ul></div>
        <div class="s6"><h3 style="margin-bottom:6px">I numeri</h3><dl class="kv">
          <dt>Minimo 30 giorni</dt><dd>${eur(v.stats.min30)}</dd><dt>Massimo 30 giorni</dt><dd>${eur(v.stats.max30)}</dd>
          <dt>Ultima settimana</dt><dd>${sgnPct(v.stats.trend7 * 100)}</dd><dt>Rispetto al giusto</dt><dd>${v.stats.vsFair == null ? '—' : sgnPct(v.stats.vsFair * 100)}</dd></dl></div></div>` : ''}
      ${r.curve ? `<div class="card-head" style="margin:28px 0 8px"><h3>Quanto prima prenotare su questa rotta</h3><span class="right">sopra il minimo, per giorni alla partenza</span></div><div id="w-curve"></div>
        <p class="muted" style="margin:10px 0 0">Il prezzo è stato più basso tra <b style="color:var(--text)">${r.curve.best.lo} e ${r.curve.best.hi} giorni</b> prima della partenza (${r.curve.series} voli studiati).</p>` : ''}
      ${compareLinks(w.from === 'ROM' ? 'FCO' : w.from, w.to, w.dep, null, null, 'Compralo su')}
      <div class="answer-actions"><button class="btn small" id="wd-check">Ricontrolla ora</button><button class="link danger" id="wd-del">Smetti di sorvegliare</button><span class="saved" id="wd-msg" role="status"></span></div>`;
    if (h.length > 1) Charts.line($('#w-chart'), { labels: h.map((x) => dayShort(x.seen)), series: [{ name: 'Prezzo più basso', values: h.map((x) => x.price) }], format: Charts.fmt.money('EUR', 0), height: 220, reference: v?.stats.fair ? { value: v.stats.fair, label: `giusto ${eur(v.stats.fair)}` } : undefined });
    else $('#w-chart').innerHTML = '<p class="empty">Un solo prezzo visto finora: la linea comparirà dal secondo giro.</p>';
    if (r.curve) { const pts = r.curve.points; Charts.bars($('#w-curve'), { labels: pts.map((p) => `${p.lo}–${p.hi}`), values: pts.map((p) => Math.round((p.rel - 1) * 100)), highlight: pts.indexOf(pts.find((p) => p.lo === r.curve.best.lo)), format: (x) => `+${x}%`, height: 150 }); }
    $('#wd-check').addEventListener('click', async (e) => { e.currentTarget.disabled = true; $('#wd-msg').textContent = 'Controllo…'; try { await api('api/vedetta/controlla', { id: w.id }); $('#wd-msg').textContent = 'Controllato adesso'; watchDetail(w); } catch (x) { $('#wd-msg').textContent = x.message; } });
    $('#wd-del').addEventListener('click', async () => { if (!confirm(`Smettere di sorvegliare ${r.fromName} → ${r.toName} del ${day(w.dep)}? Lo storico dei prezzi resta salvato.`)) return; await api('api/vedetta?id=' + encodeURIComponent(w.id), {}, 'DELETE'); S.watchSel = null; route(); });
  }

  // ------------------------------------------------------------------ CHIEDI (Claude e il consiglio)
  const md = (t) => {
    const inline = (s) => s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>');
    let html = '', list = false;
    for (const l of esc(t).split('\n')) {
      const m = l.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)/);
      if (m) { if (!list) { html += '<ul>'; list = true; } html += `<li>${inline(m[1])}</li>`; continue; }
      if (list) { html += '</ul>'; list = false; }
      if (!l.trim()) continue; const hd = l.match(/^#{1,4}\s+(.*)/);
      html += hd ? `<p><b>${inline(hd[1])}</b></p>` : `<p>${inline(l)}</p>`;
    }
    return html + (list ? '</ul>' : '');
  };
  const TOOL_NAMES = { cerca_viaggio: 'Cerco il viaggio', calendario: 'Guardo il calendario', cerca_voli: 'Cerco i voli', andamento_prezzo: 'Chiedo alla vedetta', sorveglia_volo: 'Metto il volo sotto sorveglianza', prezzo_giusto: 'Chiedo il prezzo giusto alla rete', trucchi: 'Consulto i trucchi', trova_aeroporti: 'Cerco gli aeroporti' };
  function connectHTML() {
    return `<div class="card-head"><h2>Collega Claude</h2></div>
      <p class="muted" style="margin:0 0 12px;max-width:68ch">La chat e il consiglio usano il tuo Claude: basta che Claude Code abbia fatto l'accesso con il tuo account. Ricerca, calendario, vedetta e reti funzionano anche senza. ${esc(S.stato?.ai?.why ? `Adesso: ${S.stato.ai.why}.` : '')}</p>
      <ol style="margin:0 0 14px;padding-left:20px;line-height:24px;max-width:70ch">
        <li>Installa Claude Code, se non c'è: <pre>curl -fsSL https://claude.ai/install.sh | bash</pre></li>
        <li>Accedi con il tuo account Claude: <pre>claude auth login</pre></li>
        <li>Premi "Ho fatto, ricontrolla".</li>
      </ol>
      <p class="muted" style="margin:0 0 8px;max-width:68ch">In alternativa, con un account della Claude Console (si paga a parte):</p>
      <ol style="margin:0;padding-left:20px;line-height:24px;max-width:70ch">
        <li>Installa la riga di comando di Anthropic, se non c'è: <pre>brew install anthropics/tap/ant</pre></li>
        <li>Accedi dal tuo terminale (si apre il browser; serve un account della Claude Console, diverso da claude.ai): <pre>ant auth login</pre></li>
        <li>Riavvia Rondine. In alternativa imposta <code>ANTHROPIC_API_KEY</code> prima di avviarla.</li>
      </ol>
      <div class="answer-actions"><button class="btn small" id="ai-retry">Ho fatto, ricontrolla</button><span class="saved" id="ai-msg" role="status"></span></div>`;
  }
  function bindRetry(rerender) { $('#ai-retry')?.addEventListener('click', async () => { $('#ai-msg').textContent = 'Controllo…'; await refreshStato(true); if (S.stato?.ai?.ok) rerender(); else $('#ai-msg').textContent = `Ancora spento: ${S.stato?.ai?.why || 'nessuna risposta'}`; }); }
  function chiedi(el) {
    if (location.hash.includes('consiglio')) { S.tab = 'council'; history.replaceState(null, '', '#/chiedi'); }
    const pre = new URLSearchParams(location.hash.split('?')[1] || '').get('testo'); if (pre) { S.tab = 'claude'; S.prefill = pre; history.replaceState(null, '', '#/chiedi'); }
    el.innerHTML = `<div class="title-row"><div><h1>Chiedi</h1><p class="sub">Claude usa gli stessi strumenti di Rondine: il motore dei trucchi, il calendario, la vedetta e le reti. Ogni prezzo che scrive viene da uno strumento.</p></div><div class="actions"><button class="btn small" id="chat-new">Nuova conversazione</button></div></div>
      <div class="tabs" role="tablist"><button role="tab" id="tab-claude" aria-selected="${S.tab === 'claude'}" aria-controls="pane">Claude</button><button role="tab" id="tab-council" aria-selected="${S.tab === 'council'}" aria-controls="pane">Il consiglio</button></div>
      <div id="pane" role="tabpanel"></div>`;
    $('#tab-claude').addEventListener('click', () => { S.tab = 'claude'; chiedi(el); });
    $('#tab-council').addEventListener('click', () => { S.tab = 'council'; chiedi(el); });
    $('#chat-new').hidden = S.tab !== 'claude';
    $('#chat-new').addEventListener('click', async () => { try { await api('api/chat/nuova', { id: S.chatId }); } catch {} S.chat = []; S.chatId = 'c' + Date.now().toString(36); chiedi(el); });
    (S.tab === 'claude' ? chatPane : councilPane)($('#pane'), () => chiedi(el));
  }
  function chatPane(p, rerender) {
    const off = !S.stato?.ai?.ok;
    const lastName = S.plan?.place?.name || S.plan?.stops?.map((x) => x.name).join(' e ') || null;   // l'ultima ricerca: una meta, ovunque o più tappe
    const starters = [lastName ? `Conviene davvero la soluzione per ${lastName}? Compro ora?` : S.plan?.kind === 'ovunque' ? 'Tra le mete che hai trovato, quale conviene davvero?' : 'Come arrivo a Bangkok a febbraio spendendo poco?', 'Qual è il mese migliore per andare a Tokyo in primavera?', 'Studia i voli Roma–Tokyo per marzo', 'Spiegami lo scalo fai da te e quanto rischio'];
    p.innerHTML = `<div class="grid"><section class="card s12 chat">
      <div class="msgs" id="msgs" aria-live="polite">${off ? connectHTML() : S.chat.length ? '' : `<p class="muted" style="margin:0">Scrivi dove vuoi andare e quando, anche in modo vago. Claude cerca, confronta i trucchi e ti dice come e quando partire.</p>`}</div>
      <div>${!off && !S.chat.length ? `<div class="starters">${starters.map((s, i) => `<button class="btn small" data-s="${i}">${esc(s)}</button>`).join('')}</div>` : ''}
      <form class="composer" id="composer"><label class="sr" for="say">Messaggio per Claude</label><textarea class="input" id="say" rows="1" placeholder="${off ? 'Collega Claude per scrivere' : 'Dove vuoi andare?'}" ${off ? 'disabled' : ''}></textarea><button class="btn primary" type="submit" style="height:48px" ${off ? 'disabled' : ''}>Invia</button></form></div>
    </section></div>`;
    if (off) { bindRetry(rerender); return; }
    const msgs = $('#msgs');
    const draw = () => { msgs.innerHTML = S.chat.map((m) => m.role === 'me' ? `<div class="msg me">${esc(m.text)}</div>` : m.role === 'tool' ? `<div class="tool"><b>${esc(m.name)}</b><span>${esc(m.detail || '')}</span><span>${m.ok === false ? `non riuscito${m.msg ? ': ' + esc(m.msg) : ''}` : m.ok ? 'fatto' : '…'}</span></div>` : m.role === 'err' ? `<div class="msg err">${esc(m.text)}</div>` : m.role === 'link' ? `<div class="tool"><a class="link" href="${esc(m.href)}">${esc(m.text)}</a></div>` : `<div class="msg">${m.think ? `<details class="think"><summary>Ragionamento</summary><div>${esc(m.think)}</div></details>` : ''}${md(m.text || '')}</div>`).join(''); };
    draw();
    const send = async (text) => {
      if (S.busy || !text.trim()) return; S.busy = true; S.chat.push({ role: 'me', text }); let cur = null; draw();
      const btn = $('#composer button'); btn.disabled = true; $('#say').value = ''; $('.starters')?.remove();
      try {
        await ndjson('api/chat', { id: S.chatId, text }, (m) => {
          if (m.t === 'testo') { if (!cur || cur.role !== 'ai') S.chat.push((cur = { role: 'ai', text: '' })); cur.text += m.d; }
          else if (m.t === 'pensiero') { if (!cur || cur.role !== 'ai') S.chat.push((cur = { role: 'ai', text: '' })); cur.think = (cur.think || '') + m.d; }
          else if (m.t === 'strumento') { cur = null; S.chat.push({ role: 'tool', name: TOOL_NAMES[m.name] || m.name, detail: Object.values(m.input || {}).filter((x) => x != null && x !== '').join(' · ') }); }
          else if (m.t === 'risultato') { const t = [...S.chat].reverse().find((x) => x.role === 'tool' && x.ok === undefined); if (t) Object.assign(t, { ok: m.ok, msg: m.msg }); }
          else if (m.t === 'viaggio') { S.plan = m.data; S.sel = 0; store.set('plan2', m.data); S.prev = null; store.set('prev2', null); S.chat.push({ role: 'link', href: '#/cerca', text: `Apri il risultato ${m.data.kind === 'ovunque' ? `per Ovunque${m.data.area ? ' ' + m.data.area.label : ''}` : m.data.kind === 'multitratta' ? `del giro ${(m.data.stops || []).map((x) => x.name).join(', ')}` : `per ${m.data.place?.name || ''}`} in Cerca` }); }
          else if (m.t === 'progresso') { const t = [...S.chat].reverse().find((x) => x.role === 'tool'); if (t) t.detail = m.msg; }
          else if (m.t === 'errore') S.chat.push({ role: 'err', text: m.msg });
          if ($('#msgs')) draw();
        });
      } catch (e) { S.chat.push({ role: 'err', text: `Rondine non risponde: ${e.message}` }); }
      S.busy = false; if ($('#msgs')) { draw(); $('#composer button').disabled = false; $('#say').focus(); }
    };
    $('#composer').addEventListener('submit', (e) => { e.preventDefault(); send($('#say').value); });
    $('#say').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send($('#say').value); } });
    $('#say').addEventListener('input', (e) => { e.target.style.height = 'auto'; e.target.style.height = Math.min(200, e.target.scrollHeight) + 'px'; });
    for (const b of $$('[data-s]', p)) b.addEventListener('click', () => send(starters[+b.dataset.s]));
    // "Fammelo studiare": la domanda è già scritta, la mandi tu
    if (S.prefill) { const say = $('#say'); say.value = S.prefill; S.prefill = null; say.focus(); say.dispatchEvent(new Event('input')); }
  }
  const MEMBER_HUE = ['#d4ff1f', '#f5f5f7', '#9a9a9e', '#c8c8cc', '#6e6e73'];
  const titleCase = (s) => s.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
  function councilOptions() {
    const r = S.plan, opts = r.candidates.slice(0, 3).map((c) => ({ label: c.id, text: `${c.text}. Totale ${c.total} €, ${Math.round(c.totalMin / 6) / 10} ore${c.risk ? `, rischio di perdere la coincidenza ${(c.risk.p * 100).toFixed(1)}%` : ''}. Trucchi: ${c.hacks.map(hackName).join(', ') || 'nessuno'}.` }));
    opts.push({ label: 'aspetta', text: 'Non comprare niente adesso: metti il volo sotto sorveglianza e aspetta un prezzo migliore.' });
    const problem = `Voglio andare da ${r.home?.name || 'Roma'} a ${r.place.name}, partenza tra il ${r.query.start} e il ${r.query.end}${r.trip?.oneWay ? ', solo andata' : r.trip?.weekend ? ', un weekend' : `, andata e ritorno con ${r.trip?.nightsMin}-${r.trip?.nightsMax} notti`}. Bagaglio: ${r.query.bag}. Devo scegliere come andarci e se comprare adesso o aspettare.${r.demo ? ' (I prezzi sono inventati, per provare.)' : ' (Prezzi veri, con la loro fonte.)'}`;
    return { problem, options: opts };
  }
  function councilPane(p, rerender) {
    const off = !S.stato?.ai?.ok, members = S.stato?.consiglio?.membri || ['munger', 'taleb', 'kahneman'];
    p.innerHTML = `<div class="grid">
      <section class="card s4"><div class="card-head"><h2>Chi siede</h2><a class="right link" href="#/impostazioni">Cambia</a></div>
        ${members.map((m, i) => `<div class="member"><span class="avatar" style="background:${MEMBER_HUE[i % 5]}" aria-hidden="true">${esc(m[0].toUpperCase())}</span><span>${esc(titleCase(m))}<br><small class="faint">${m === 'munger' ? 'seggio dell\'economia, il suo voto pesa 1,5' : 'voto pieno'}</small></span></div>`).join('')}
        <p class="muted" style="margin:16px 0 0;line-height:21px">Due giri: prima ognuno da solo, poi ognuno legge gli altri senza sapere chi sono e deve dire su cosa non è d'accordo. Vince una posizione con due terzi del peso; altrimenti il consiglio è diviso e te lo dico.</p>
      </section>
      <section class="card s8" id="council-out">${off ? connectHTML() : !S.plan?.candidates?.length ? `<div class="card-head"><h2>Prima una ricerca verso una meta</h2></div><p class="muted">Il consiglio sceglie tra le soluzioni trovate dal motore per una meta, più "aspetta". <a class="link" href="#/cerca">Fai una ricerca</a>, poi torna qui.</p>` : `<div class="card-head"><h2>${esc(S.plan.place.name)}: quale soluzione, e quando?</h2></div>
        <ul class="steps">${councilOptions().options.map((o) => `<li class="done"><span><b>${esc(o.label === 'aspetta' ? 'Aspetta' : 'Soluzione ' + o.label.slice(1))}</b> · ${esc(o.text)}</span></li>`).join('')}</ul>
        <div class="answer-actions"><button class="btn primary" id="council-go">Chiedi al consiglio</button><span class="saved">Tre membri, due giri e il presidente: circa un minuto.</span></div><div id="council-run"></div>`}</section></div>`;
    if (off) return bindRetry(rerender);
    if (!S.plan?.candidates?.length) return;
    if (S.council) drawCouncil();
    $('#council-go').addEventListener('click', async (e) => {
      if (S.busy) return; S.busy = true; e.currentTarget.disabled = true;
      S.council = { members: [], r1: {}, r2: {}, thinking: {}, tally: null, verdict: null, error: null };
      drawCouncil();
      try { await ndjson('api/consiglio', councilOptions(), (m) => {
        const C = S.council;
        if (m.t === 'membri') C.members = m.members; else if (m.t === 'pensa') C.thinking[m.member] = m.round;
        else if (m.t === 'giro1') C.r1[m.member] = m.text; else if (m.t === 'giro2') C.r2[m.member] = m; else if (m.t === 'conteggio') C.tally = m.tally;
        else if (m.t === 'verdetto') C.verdict = m.text; else if (m.t === 'errore') C.error = m.msg;
        drawCouncil();
      }); } catch (x) { S.council.error = x.message; drawCouncil(); }
      S.busy = false; const b = $('#council-go'); if (b) b.disabled = false;
    });
  }
  function drawCouncil() {
    const C = S.council, box = $('#council-run'); if (!box || !C) return;
    const name = (id) => C.members.find((m) => m.name === id)?.figure || titleCase(id);
    const lab = (l) => (l === 'aspetta' ? 'Aspetta' : `Soluzione ${String(l).slice(1)}`);
    const votes = C.tally ? Object.entries(C.tally.votes).sort((a, b) => b[1] - a[1]) : [];
    box.innerHTML = `${C.error ? `<p class="err">${esc(C.error)}</p>` : ''}
      ${C.verdict ? `<div class="round"><h3>Il verdetto del presidente</h3><div class="verdict-text">${md(C.verdict)}</div></div>` : ''}
      ${C.tally ? `<div class="round tally"><h3>Il voto</h3>${votes.map(([l, v]) => `<div class="row${l === C.tally.winner && C.tally.consensus ? ' win' : ''}"><span>${esc(lab(l))}</span><span class="b" style="width:${(v / C.tally.base) * 100}%"></span><span class="num" style="text-align:right">${v.toLocaleString('it-IT', { maximumFractionDigits: 2 })}</span></div>`).join('')}<p class="muted" style="margin:8px 0 0">${C.tally.consensus ? `Consenso su ${esc(lab(C.tally.winner))}: almeno due terzi di ${C.tally.base.toLocaleString('it-IT')} punti.` : 'Nessun consenso: il consiglio è diviso.'}${C.tally.dealbreakers.length ? ` Veto di ${C.tally.dealbreakers.map((d) => esc(name(d.member))).join(', ')}.` : ''}</p></div>` : ''}
      <div class="round"><h3>Secondo giro: le posizioni finali</h3>${C.members.map((m) => C.r2[m.name] ? `<div class="speech"><div class="who">${esc(m.figure)}${C.r2[m.name].stance ? ` <span class="pill">${esc(lab(C.r2[m.name].stance.label))}, fiducia ${{ high: 'alta', med: 'media', low: 'bassa' }[C.r2[m.name].stance.conf]}</span>` : ''}</div><div class="txt">${esc(C.r2[m.name].text)}</div></div>` : `<div class="speech"><div class="who">${esc(m.figure)}</div><div class="txt faint">${C.thinking[m.name] === 2 ? 'sta leggendo gli altri…' : 'in attesa'}</div></div>`).join('')}</div>
      <div class="round"><h3>Primo giro: ognuno da solo</h3>${C.members.map((m) => `<div class="speech"><div class="who">${esc(m.figure)} <span class="faint" style="font-weight:400">${esc(m.domain)}</span></div><div class="txt${C.r1[m.name] ? '' : ' faint'}">${C.r1[m.name] ? esc(C.r1[m.name]) : 'sta pensando…'}</div></div>`).join('') || '<p class="muted">Convoco il consiglio…</p>'}</div>`;
  }

  // ------------------------------------------------------------------ RETI
  let netTimer = null;
  async function reti(el) {
    el.innerHTML = `<div class="title-row"><div><h1>Reti neurali</h1><p class="sub" id="n-sub">Carico le reti…</p></div><div class="actions"><button class="btn primary" id="n-train">Riallena</button></div></div><div id="n-body"></div>`;
    let info; try { info = await api('api/rete?pesi'); } catch (e) { $('#n-body').innerHTML = `<section class="card"><p class="err">${esc(e.message)}</p></section>`; return; }
    const rep = info.reports, t = info.ticket, w = info.watch, rt = rep?.ticket, rw = rep?.watch;
    $('#n-sub').textContent = info.trained ? `Allenate il ${new Date(info.at).toLocaleString('it-IT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })} su ${info.source === 'reale' ? 'prezzi veri' : 'il mondo dimostrativo'} in ${info.seconds} secondi. Decidono solo se battono i modelli semplici su un periodo che non hanno mai visto.` : 'Le reti non sono ancora allenate.';
    const train = $('#n-train'); train.disabled = info.training; if (info.training) train.textContent = 'Mi alleno…';
    train.addEventListener('click', async () => { train.disabled = true; train.textContent = 'Mi alleno…'; try { await api('api/rete/allena', { epochs: 20 }); } catch {} follow(); });
    const d = S.stato?.dati || { nObs: 0, nDays: 0 };
    const cmp = (rows) => { const mx = Math.max(...rows.map((r) => r[1])); return `<div class="compare">${rows.map(([n, v, net]) => `<div class="row${net ? ' net' : ''}"><span>${esc(n)}</span><span class="b" style="width:${(v / mx) * 100}%"></span><span class="v">${pct(v, 1)}</span></div>`).join('')}</div>`; };
    $('#n-body').innerHTML = `
      <section class="card" id="n-progress" hidden style="margin-bottom:16px"><div class="card-head"><h2>Addestramento</h2><span class="right" id="n-ep"></span></div><ul class="steps" id="n-steps"></ul></section>
      <div class="grid">
        <section class="card s6"><div class="card-head"><h2>Quanto dovrebbe costare</h2><span class="right">${t ? `${t.L.join(' → ')} neuroni` : ''}</span></div>
          ${rt ? `<div class="answer-top"><div class="net-fig">${pct(rt.price.rete, 1)}</div><div class="what">di errore medio della rete sul prezzo, sui voli del periodo di prova (dal ${esc(dayShort(rt.testFrom))}).</div></div>
          <p class="finding">${esc(rt.verdict)}</p>
          ${cmp([['La rete', rt.price.rete, true], ['Modello lineare', rt.price.lineare], ['Mediana della rotta', rt.price.mediana]])}
          <p class="faint" style="font-size:12px;margin:8px 0 0">Errore medio sul prezzo: più corto è meglio.</p>
          <div class="card-head" style="margin:24px 0 8px"><h3>Allenamento</h3><span class="right">errore sul periodo di convalida, per epoca</span></div><div id="n-c1"></div>
          <dl class="kv" style="margin-top:16px"><dt>Prezzi di studio · di prova</dt><dd>${rt.nTrain.toLocaleString('it-IT')} · ${rt.nTest.toLocaleString('it-IT')}</dd>${rt.drop ? `<dt>Indovina se il prezzo scende (AUC rete · logistica)</dt><dd>${rt.drop.rete.auc?.toFixed(3) ?? '—'} · ${rt.drop.logistica?.auc?.toFixed(3) ?? '—'}</dd>` : ''}<dt>Epoca migliore</dt><dd>${t?.meta?.bestEpoch ?? '—'}</dd></dl>` : '<p class="empty">Nessun rapporto del giudice ancora.</p>'}
        </section>
        <section class="card s6"><div class="card-head"><h2>Compro adesso o aspetto</h2><span class="right">${w ? `${w.L.join(' → ')} neuroni` : ''}</span></div>
          ${rw?.enough ? `<div class="answer-top"><div class="net-fig">${pct(rw.regret.rete, 1)}</div><div class="what">pagato in media sopra il prezzo più basso possibile, seguendo la rete su ${rw.nTest} voli già partiti.</div></div>
          <p class="finding">${esc(rw.verdict)}</p>
          ${cmp([['La rete vedetta', rw.regret.rete, true], [`Compra a ${rw.fixedDays} giorni`, rw.regret.fissa], ['Compra subito', rw.regret.subito], ['Al minimo del mese', rw.regret.minimo30]])}
          <p class="faint" style="font-size:12px;margin:8px 0 0">Quanto si paga sopra il minimo possibile: più corto è meglio.</p>
          <div class="card-head" style="margin:24px 0 8px"><h3>Allenamento</h3><span class="right">errore sul periodo di convalida, per epoca</span></div><div id="n-c2"></div>
          <dl class="kv" style="margin-top:16px"><dt>Voli simulati · di prova</dt><dd>${rw.nTrials} · ${rw.nTest}</dd><dt>Soglia: compra se la probabilità di calo è sotto</dt><dd>${pct(rw.threshold * 100)}</dd><dt>Epoca migliore</dt><dd>${w?.meta?.bestEpoch ?? '—'}</dd></dl>` : `<p class="empty">${esc(rw?.verdict || 'La vedetta non è ancora allenata.')}</p>`}
        </section>
        <section class="card s12"><div class="card-head"><h2>Come sono fatte</h2><span class="right">le linee sono i pesi più forti; più chiare, più contano</span></div>
          <div class="grid"><div class="s6"><h3 style="margin-bottom:10px">Prezzo giusto</h3><div id="n-map1"></div></div><div class="s6"><h3 style="margin-bottom:10px">Vedetta</h3><div id="n-map2"></div></div></div>
        </section>
        <section class="card s12"><div class="card-head"><h2>Prezzi veri raccolti</h2><span class="right">quando bastano, le reti si allenano su quelli</span></div>
          <div class="grid"><div class="s6"><div class="meter"><i style="width:${Math.min(100, (d.nObs / 3000) * 100)}%"></i></div><div class="meter-ends"><span>${d.nObs.toLocaleString('it-IT')} prezzi</span><span>servono 3.000</span></div></div>
          <div class="s6"><div class="meter"><i style="width:${Math.min(100, (d.nDays / 30) * 100)}%"></i></div><div class="meter-ends"><span>${d.nDays} giorni diversi</span><span>servono 30</span></div></div></div>
          <p class="muted" style="margin:14px 0 0">Ogni prezzo vero visto da una ricerca o dalla vedetta resta salvato sul Mac. I prezzi del mondo dimostrativo non si mescolano mai con quelli veri.</p></section>
      </div>`;
    const curve = (el, m) => { const h = m?.meta?.hist; if (!el || !h?.length) return; Charts.line(el, { labels: h.map((x) => String(x.ep)), series: [{ name: 'Errore di convalida', values: h.map((x) => +x.val.toFixed(4)) }], format: Charts.fmt.dec(3), height: 150 }); };
    curve($('#n-c1'), t); curve($('#n-c2'), w);
    neuronMap($('#n-map1'), t); neuronMap($('#n-map2'), w);
    if (info.training) follow();
  }
  function neuronMap(el, m) {
    if (!el || !m?.W) return;
    const L = m.L, labels = m.inputs.map((i) => i.name), outs = m.outputs || [];
    const W = el.clientWidth || 520, padL = 150, padR = 150, rowH = 13, H = Math.max(L[0], 24) * rowH + 20;
    const colX = (l) => padL + (l * (W - padL - padR)) / (L.length - 1), y = (l, i) => 10 + ((i + .5) * (H - 20)) / L[l];
    let lines = '';
    for (let l = 0; l < L.length - 1; l++) {
      const ws = []; const nIn = L[l], nOut = L[l + 1], Wl = m.W[l];
      for (let i = 0; i < nIn; i++) for (let j = 0; j < nOut; j++) ws.push([Math.abs(Wl[i * nOut + j]), i, j]);
      ws.sort((a, b) => b[0] - a[0]); const top = ws.slice(0, Math.min(180, ws.length)), mx = top[0]?.[0] || 1;
      for (const [a, i, j] of top) lines += `<line x1="${colX(l)}" y1="${y(l, i)}" x2="${colX(l + 1)}" y2="${y(l + 1, j)}" stroke="#f5f5f7" stroke-opacity="${(.06 + .5 * (a / mx)).toFixed(3)}" stroke-width="1"/>`;
    }
    // con tanti neuroni in uno strato i cerchi si fanno più piccoli, così non si toccano
    let dots = ''; L.forEach((n, l) => { const r = l === L.length - 1 ? 5 : Math.max(.9, Math.min(3, ((H - 20) / n) * .36)); for (let i = 0; i < n; i++) dots += `<circle cx="${colX(l)}" cy="${y(l, i)}" r="${r.toFixed(2)}" fill="${l === L.length - 1 ? '#d4ff1f' : '#9a9a9e'}"/>`; });
    const inL = labels.map((t, i) => `<text x="${padL - 12}" y="${y(0, i) + 4}" text-anchor="end" font-size="11" fill="#949494">${esc(t)}</text>`).join('');
    const outL = outs.map((t, i) => `<text x="${colX(L.length - 1) + 12}" y="${y(L.length - 1, i) + 4}" font-size="12" fill="#f5f5f7">${esc(t)}</text>`).join('');
    el.innerHTML = `<svg class="neurons" viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${esc(`Rete ${L.join(', ')}: ${labels.length} sensi in ingresso, ${outs.join(' e ')} in uscita`)}">${lines}${dots}${inL}${outL}</svg>`;
  }
  async function follow() {
    const box = $('#n-progress'); if (!box) return; box.hidden = false;
    const steps = [], ep = $('#n-ep');
    try {
      const r = await fetch('api/rete/eventi'); const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
      for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i;
        while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (!l.trim()) continue; const m = JSON.parse(l);
          if (m.type === 'fase') steps.push(`${m.rete === 'biglietto' ? 'Prezzo giusto' : 'Vedetta'}: ${m.msg}`);
          else if (m.type === 'epoca' && ep) ep.textContent = `${m.rete === 'biglietto' ? 'prezzo giusto' : 'vedetta'}, epoca ${m.ep} di ${m.epochs}`;
          else if (m.type === 'fatto') steps.push(`Fatto in ${m.seconds} secondi`);
          else if (m.type === 'errore') steps.push(`Errore: ${m.msg}`);
          if ($('#n-steps')) $('#n-steps').innerHTML = steps.map((s, k) => `<li class="${k === steps.length - 1 && m.type !== 'fatto' ? 'now' : 'done'}">${esc(s)}</li>`).join('');
          if (m.type === 'fatto') { clearTimeout(netTimer); netTimer = setTimeout(() => { if (location.hash.startsWith('#/reti')) route(); }, 900); }
        } }
    } catch {}
  }

  // ------------------------------------------------------------------ IMPOSTAZIONI
  async function impostazioni(el) {
    let s; try { s = await api('api/impostazioni'); } catch (e) { el.innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
    const st = S.stato || {}, src = Object.fromEntries((st.sources || []).map((x) => [x.id, x]));
    const KEYS = [
      ['travelpayouts', 'Aviasales (Travelpayouts)', 'Gratis. Registrati su travelpayouts.com e copia il token API dal profilo. Prezzi raccolti dalle ricerche degli ultimi giorni: ottimi per esplorare date e hub, da confermare prima di pagare.', 'https://support.travelpayouts.com/hc/en-us/articles/203956163'],
      ['serpapi', 'Google Flights (SerpApi)', 'Prezzi dal vivo di Google Flights e il suo storico dei prezzi. Piano gratuito con poche ricerche al mese, poi a pagamento: Rondine lo usa solo per confermare le soluzioni migliori.', 'https://serpapi.com/google-flights-api'],
      ['ignav', 'Ignav', 'Prezzi dal vivo di tutte le compagnie, low cost comprese, il calendario di un mese in una richiesta e i link per comprare (due, se andata e ritorno si comprano separati). 1.000 richieste gratis senza carta, poi 2 $ ogni mille. Ignav non dice da dove prende i prezzi.', 'https://ignav.com/signup'],
      ['amadeus', 'Amadeus Travel Builder', 'Gratis. Prezzi dal vivo presi dalle compagnie stesse, con il link alla loro pagina: ITA, British Airways, TAP, Finnair, Qatar, Etihad, Delta, United e una dozzina d\'altre. Niente low cost. La chiave si chiede ad Amadeus con un modulo.', 'https://eu1.ironcladapp.com/public-launch/6aaa463f6f95614fe0f6db9d'],
      ['duffel', 'Duffel', 'Offerte dal vivo delle compagnie, registrazione libera su duffel.com. Le prime 1.500 ricerche per ogni biglietto comprato sono gratis, poi mezzo centesimo di dollaro l\'una. Con un token di prova vedi solo la compagnia finta "Duffel Airways".', 'https://duffel.com/docs'],
      ['kiwi', 'Kiwi.com (Tequila)', 'Combina compagnie che non collaborano (lo scalo fai da te) e cerca anche verso ovunque. Oggi la chiave Tequila si ottiene solo come partner approvato.', 'https://tequila.kiwi.com'],
      ['skyscanner', 'Skyscanner (Partners API)', 'Prezzi dal vivo di compagnie e agenzie, e prezzi indicativi verso ovunque. Solo per partner approvati: si chiede l\'accesso dal sito degli sviluppatori.', 'https://developers.skyscanner.net'],
    ];
    const members = st.consiglio?.disponibili || [], chosen = new Set(s.councilMembers);
    const used = st.quote?.google || 0, max = s.maxSerpPerMonth;
    el.innerHTML = `<div class="title-row"><div><h1>Impostazioni</h1><p class="sub">Tutto resta su questo Mac, nella cartella data di Rondine.</p></div></div>
      <div>
      ${s.online ? '' : `<div class="set"><div class="lab"><h2>Da dove vengono i prezzi</h2><p>Il tuo Claude cerca i prezzi sul web come faresti tu: Google Voli, Skyscanner, Kayak, Momondo, Kiwi, agenzie e siti delle compagnie, e ti dà ogni prezzo con il link della pagina. Usa i limiti del tuo piano Claude e ci mette uno o due minuti a ricerca. Ogni prezzo trovato resta nello storico della vedetta.</p></div>
        <form class="panel" id="f-source">
          <div class="radios" role="radiogroup" aria-label="Fonte dei prezzi">${[['auto', 'I prezzi studiati', 'Quelli che Claude studia in chat e la raccolta delle 7:01: il sito risponde subito e non consuma il piano. Per una meta nuova chiedila in chat'], ['claude', 'Il tuo Claude a ogni ricerca', 'Prezzi veri cercati sul momento da Claude, con la fonte: uno o due minuti e un po\' del tuo piano ogni volta'], ['api', 'Solo le fonti con chiave', 'Aviasales, Google Flights (SerpApi), Duffel, Kiwi, Skyscanner'], ['demo', 'Prezzi inventati', 'Per provare Rondine senza spendere niente']].map(([v, n, h]) => `<label class="radio"><input type="radio" name="priceSource" value="${v}" ${(s.priceSource || 'auto') === v ? 'checked' : ''}><span><b>${n}</b><small>${h}</small></span></label>`).join('')}</div>
          <div class="key-row"><div class="h">Il tuo Claude ${st.claudeWeb?.ok ? '<span class="pill pos">Pronto</span>' : '<span class="pill warn">Non pronto</span>'}</div>
            ${st.claudeWeb?.ok ? `<span class="help">Uso ${esc(st.claudeWeb.bin)}${st.claudeWeb.account ? ', account ' + esc(st.claudeWeb.account) : ''}.</span>` : `<span class="help">${esc(st.claudeWeb?.why || 'non controllato')}. Nel Terminale, una volta sola:</span>
            <ol class="steps-n"><li>Installa Claude Code: <code>curl -fsSL https://claude.ai/install.sh | bash</code></li><li>Accedi con il tuo account Claude: <code>claude auth login</code></li><li>Torna qui e premi Ricontrolla.</li></ol>`}</div>
          <div class="f"><span>Le fonti, tutte insieme: un Claude per gruppo</span><div class="groups">${(st.claudeWeb?.groups || []).map((g) => `<label class="toggle" title="${esc(g.sites.join(', '))}"><input type="checkbox" name="g" value="${esc(g.id)}" ${!s.claudeGroups?.length || s.claudeGroups.includes(g.id) ? 'checked' : ''}> ${esc(g.name)}</label>`).join('')}</div><span class="help">Ogni gruppo acceso è un Claude in più che lavora insieme agli altri: la ricerca dura uguale ma usa più limiti del tuo piano.</span></div>
          <label class="f">Modello di Claude per le ricerche dei prezzi e la vedetta<select class="input" name="claudeModel" style="max-width:320px">${[['sonnet', 'Sonnet: il modello medio (consigliato)'], ['haiku', 'Haiku: veloce, consuma meno'], ['opus', 'Opus: il più bravo, consuma di più']].map(([v, n]) => `<option value="${v}" ${(s.claudeModel || 'sonnet') === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
          <div style="display:flex;gap:12px;align-items:center;justify-content:flex-end"><span class="saved" id="m-source" role="status"></span><button type="button" class="btn small" id="cl-check">Ricontrolla</button><button class="btn primary" type="submit">Salva</button></div></form></div>`}
      <div class="set"><div class="lab"><h2>I siti del tuo elenco</h2><p>Come Rondine usa comparatori, agenzie e compagnie.</p></div>
        <div class="panel"><dl class="kv src-kv"><dt>Li legge il tuo Claude</dt><dd>Google Voli, Skyscanner, Kayak, Momondo, Kiwi.com, Jetcost, Cheapflights, Trabber, eDreams, Opodo, Volagratis, lastminute.com, Trip.com, eSky e i siti delle compagnie, quando le pagine sono pubbliche</dd>
          <dt>Con una chiave</dt><dd>Aviasales (gratis), Google Flights tramite SerpApi, Duffel, Kiwi.com e Skyscanner (solo partner)</dd>
          <dt>Link per confrontare</dt><dd>Ogni risultato si apre su Google Voli, Skyscanner, Kayak, Momondo, Aviasales, eDreams e sul sito della compagnia (${Object.keys(S.hacks?.sites || {}).length} compagnie)</dd>
          <dt>Non usati</dt><dd>Skiplagged, perché vende hidden city; Hopper e Going, che non hanno pagine da leggere; Matrix ITA, che non vuole accessi automatici. Rondine non entra dove serve un accesso e non aggira i blocchi.</dd></dl></div></div>
      <div class="set"><div class="lab"><h2>Fonti dei voli</h2><p>${st.demo ? 'Adesso nessuna fonte è collegata e i prezzi sono del mondo dimostrativo: sintetici, buoni per provare.' : `Collegate: ${(st.sources || []).filter((x) => x.configured).map((x) => esc(x.name)).join(', ')}.`} Ogni prezzo vero visto resta salvato e allena le reti. Expedia e Rome2Rio danno accesso solo ai partner; Kiwi e Skyscanner funzionano se hai una chiave partner. Rondine non legge i siti che lo vietano.</p></div>
        ${s.online ? `<div class="panel"><p class="muted" style="margin:0;line-height:21px">Questa è la versione online: gira tutta nel tuo browser. ${st.raccolta ? `Usa i prezzi veri che il tuo Claude raccoglie ogni mattina su GitHub (ultimi: ${esc(dayShort(st.raccolta.at))}).` : 'Senza la raccolta giornaliera del tuo Claude usa solo prezzi inventati.'} La ricerca su qualsiasi meta, la vedetta che ricontrolla da sola, la chat e il consiglio funzionano avviando Rondine sul Mac.</p></div>` : ''}
        <form class="panel" id="f-keys" ${s.online ? 'hidden' : ''}>${KEYS.map(([id, n, help, url]) => `<div class="key-row"><div class="h"><label for="k-${id}">${esc(n)}</label>${s.keys[id]?.set ? '<span class="pill pos">Collegata</span>' : '<span class="pill">Non collegata</span>'}</div>
          <input class="input" id="k-${id}" name="${id}" type="password" autocomplete="off" spellcheck="false" placeholder="${s.keys[id]?.set ? esc(s.keys[id].masked) + ' (lascia vuoto per tenerla)' : 'Incolla la chiave'}" aria-describedby="h-${id}">
          <span class="help" id="h-${id}">${esc(help)} <a class="link" href="${url}" target="_blank" rel="noopener" style="font-weight:500">Come averla</a>${s.keys[id]?.set ? ` · <button type="button" class="link danger" data-clear="${id}" style="font-weight:500">Scollega</button>` : ''}</span></div>`).join('')}
          <div style="display:flex;gap:12px;align-items:center;justify-content:flex-end"><span class="saved" id="m-keys" role="status"></span><button class="btn primary" type="submit">Salva le chiavi</button></div></form></div>
      <div class="set"><div class="lab"><h2>Il tuo modo di viaggiare</h2><p>Il bagaglio entra in ogni prezzo. Il valore di un'ora decide quanto pesa il tempo: con 10 €, una soluzione 5 ore più lunga deve costare almeno 50 € in meno per passare davanti.</p></div>
        <form class="panel" id="f-trip"><label class="f">Bagaglio di solito<div class="seg" role="group" aria-label="Bagaglio">${['zaino', 'trolley', 'stiva'].map((b) => `<button type="button" data-bag="${b}" aria-pressed="${b === s.bag}">${b === 'zaino' ? 'Solo zaino' : b === 'trolley' ? 'Trolley' : 'Valigia in stiva'}</button>`).join('')}</div></label>
          <label class="toggle"><input type="checkbox" name="groundTransport" ${s.groundTransport ? 'checked' : ''}> Conta il treno o il bus fino all'aeroporto</label>
          <label class="f">Valore di un'ora di viaggio (€)<input class="input" type="number" name="hourValue" min="0" max="200" value="${esc(s.hourValue)}" style="max-width:160px"></label>
          <div style="display:flex;gap:12px;align-items:center;justify-content:flex-end"><span class="saved" id="m-trip" role="status"></span><button class="btn primary" type="submit">Salva</button></div></form></div>
      <div class="set"><div class="lab"><h2>Ricerche Google</h2><p>SerpApi conta ogni ricerca. Rondine si ferma al tetto del mese e passa alle altre fonti.</p></div>
        <form class="panel" id="f-quota"><div><div class="meter"><i style="width:${max ? Math.min(100, (used / max) * 100) : 0}%"></i></div><div class="meter-ends"><span>${used} usate questo mese</span><span>tetto ${max}</span></div></div>
          <label class="f">Tetto di ricerche al mese<input class="input" type="number" name="maxSerpPerMonth" min="0" value="${esc(max)}" style="max-width:160px"></label>
          <div style="display:flex;gap:12px;align-items:center;justify-content:flex-end"><span class="saved" id="m-quota" role="status"></span><button class="btn primary" type="submit">Salva</button></div></form></div>
      <div class="set"><div class="lab"><h2>Claude</h2><p>La chat e il consiglio usano il tuo Claude (Claude Code, con il tuo account), oppure la Messages API se hai un account della Console. Il resto di Rondine funziona anche senza.</p></div>
        <div class="panel">${st.ai?.ok && st.ai.via === 'claude' ? `<div class="key-row"><div class="h">Collegato <span class="pill pos">il tuo Claude</span></div><span class="help">La chat e il consiglio usano Claude Code con il tuo account (${esc(st.ai.bin || 'claude')}): consumano il tuo piano come le ricerche.</span></div>` : st.ai?.ok ? `<div class="key-row"><div class="h">Collegato <span class="pill pos">${esc(st.ai.model)}</span></div><span class="help">Le credenziali vengono da "ant auth login" o da ANTHROPIC_API_KEY: Rondine non le salva.</span></div>` : connectHTML()}</div></div>
      <div class="set"><div class="lab"><h2>Il consiglio</h2><p>Da tre a cinque membri, dai file della skill council. Munger tiene il seggio dell'economia e il suo voto pesa una volta e mezza.</p></div>
        <form class="panel" id="f-council"><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:4px 12px">${members.map((m) => `<label class="toggle"><input type="checkbox" name="m" value="${esc(m)}" ${chosen.has(m) ? 'checked' : ''}> ${esc(titleCase(m))}</label>`).join('') || '<p class="muted">Non trovo la skill council in ~/.claude/agents.</p>'}</div>
          <div style="display:flex;gap:12px;align-items:center;justify-content:flex-end"><span class="saved" id="m-council" role="status"></span><button class="btn primary" type="submit">Salva</button></div></form></div>
      <div class="set"><div class="lab"><h2>Avvisi</h2><p>Quando la vedetta trova un calo, un prezzo sotto la tua soglia o il momento di comprare.</p></div>
        <form class="panel" id="f-notify"><label class="toggle"><input type="checkbox" name="notify" ${s.notify !== false ? 'checked' : ''}> Notifiche di macOS</label>
          <div style="display:flex;gap:12px;align-items:center;justify-content:flex-end"><span class="saved" id="m-notify" role="status"></span><button class="btn primary" type="submit">Salva</button></div></form></div>
      </div>`;
    const saved = (id, msg = 'Salvato') => { const m = $(id); m.textContent = msg; setTimeout(() => { if (m.isConnected) m.textContent = ''; }, 2600); };
    const save = async (patch, id, after) => { try { await api('api/impostazioni', patch); saved(id); await refreshStato(); if (after) impostazioni(el); } catch (e) { saved(id, e.message); } };
    $('#f-keys').addEventListener('submit', (e) => { e.preventDefault(); const keys = {}; for (const [id] of KEYS) { const v = e.target[id].value.trim(); if (v) keys[id] = v; } if (!Object.keys(keys).length) return saved('#m-keys', 'Nessuna chiave nuova'); save({ keys }, '#m-keys', true); });
    for (const b of $$('[data-clear]', el)) b.addEventListener('click', () => { if (confirm('Scollegare questa fonte? La chiave viene cancellata da questo Mac.')) save({ keys: { [b.dataset.clear]: '' } }, '#m-keys', true); });
    const trip = $('#f-trip'); for (const b of $$('[data-bag]', trip)) b.addEventListener('click', () => { for (const x of $$('[data-bag]', trip)) x.setAttribute('aria-pressed', x === b); });
    trip.addEventListener('submit', (e) => { e.preventDefault(); save({ bag: $('[data-bag][aria-pressed="true"]', trip).dataset.bag, hourValue: e.target.hourValue.value, groundTransport: e.target.groundTransport.checked }, '#m-trip'); });
    $('#f-quota').addEventListener('submit', (e) => { e.preventDefault(); save({ maxSerpPerMonth: e.target.maxSerpPerMonth.value }, '#m-quota'); });
    $('#f-council').addEventListener('submit', (e) => { e.preventDefault(); const ms = $$('input[name=m]:checked', e.target).map((x) => x.value); if (ms.length < 3 || ms.length > 5) return saved('#m-council', 'Scegline da tre a cinque'); save({ councilMembers: ms }, '#m-council'); });
    $('#f-notify').addEventListener('submit', (e) => { e.preventDefault(); save({ notify: e.target.notify.checked }, '#m-notify'); });
    $('#f-source')?.addEventListener('submit', (e) => { e.preventDefault(); const gs = $$('input[name=g]', e.target), on = gs.filter((x) => x.checked).map((x) => x.value); if (gs.length && !on.length) return saved('#m-source', 'Lascia acceso almeno un gruppo'); save({ priceSource: $('input[name=priceSource]:checked', e.target).value, claudeModel: e.target.claudeModel.value.trim(), claudeGroups: on.length === gs.length ? [] : on }, '#m-source', true); });
    $('#cl-check')?.addEventListener('click', async () => { $('#m-source').textContent = 'Controllo…'; await refreshStato(true); impostazioni(el); });
    bindRetry(() => impostazioni(el));
  }

  // ------------------------------------------------------------------ dal vivo
  // Il server avvisa quando cambiano i dati di studio (li ho studiati in chat, o è arrivata la raccolta) o una pagina.
  function toast(text) { let t = $('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); } t.textContent = text; t.classList.add('on'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 5200); }
  function dalVivo() {
    if (S.stato?.online || !window.EventSource) return;
    const es = new EventSource('api/dal-vivo');
    es.onmessage = async (e) => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'pagina') { location.reload(); return; }
      if (m.t === 'prezzi') {
        await refreshStato(); toast(m.mete?.length ? `Prezzi studiati aggiornati: ${m.mete.slice(0, 6).join(', ')}${m.mete.length > 6 ? '…' : ''}` : 'Prezzi studiati aggiornati');
        const v = (location.hash.slice(2).split('?')[0] || 'cerca');
        if (v === 'cerca' && S.plan && S.q && !S.busy && (S.plan.source === 'raccolta' || S.plan.demo)) runSearch(S.q);
        else if (v === 'vedetta' || v === 'reti') route();
      }
    };
  }

  // ------------------------------------------------------------------ avvio
  (async () => {
    await refreshStato();
    try { S.hacks = await api('api/trucchi'); } catch {}
    if (S.plan && S.plan.query?.start < today()) { S.plan = null; store.set('plan2', null); }
    route();
    dalVivo();
    setInterval(() => refreshStato(), 60000);
  })();
})();
