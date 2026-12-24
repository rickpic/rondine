// Costruisce la versione online di Rondine in docs/, per GitHub Pages: le pagine di public/, il motore di lib/
// che gira nel browser (senza disco né Claude), le reti già allenate sul mondo dimostrativo. Solo prezzi sintetici.
import fs from 'node:fs';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), OUT = path.join(ROOT, 'docs');
// tutto si ricostruisce, tranne docs/data: i prezzi raccolti dal tuo Claude ogni giorno
fs.mkdirSync(OUT, { recursive: true }); for (const f of fs.readdirSync(OUT)) if (f !== 'data') fs.rmSync(path.join(OUT, f), { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'static'), { recursive: true });
const copy = (from, to) => fs.cpSync(path.join(ROOT, from), path.join(OUT, to), { recursive: true });
copy('public', '.');
copy('lib', 'lib');
for (const f of ['agent.mjs', 'council.mjs', 'train-worker.mjs', 'research.mjs', 'studio.mjs', 'mcp-rondine.mjs', 'providers/claude-web.mjs']) fs.rmSync(path.join(OUT, 'lib', f), { force: true });   // Claude e l'addestramento restano sul Mac   // Claude e l'addestramento restano sul Mac
for (const f of fs.readdirSync(path.join(ROOT, 'static'))) copy(path.join('static', f), path.join(f === 'api.mjs' ? '.' : 'static', f));
// le reti: allenate apposta sul mondo dimostrativo, mai sui prezzi veri
const reti = await new Promise((res, rej) => {
  const w = new Worker(path.join(ROOT, 'lib', 'train-worker.mjs'), { workerData: { source: 'demo', epochs: 20 } });
  w.on('message', (m) => { if (m.type === 'fatto') res({ ticket: m.ticket, watch: m.watch, reports: m.reports, source: 'demo', at: Date.now(), seconds: m.seconds }); });
  w.on('error', rej);
});
fs.writeFileSync(path.join(OUT, 'static', 'reti.json'), JSON.stringify(reti));
// la pagina: la mappa degli import porta i moduli di Node verso le loro versioni per il browser
let html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const map = { imports: { './lib/store.mjs': './static/store.mjs', './public/neural.mjs': './neural.mjs', 'node:worker_threads': './static/node-shim.mjs', 'node:child_process': './static/node-shim.mjs' } };
html = html.replace('<script src="app.js"></script>', `<script type="importmap">${JSON.stringify(map)}</script>\n<script type="module" src="static/boot.mjs"></script>`);
// ogni pubblicazione ha la sua versione, così il browser non tiene i file vecchi in memoria
const V = Date.now().toString(36);
html = html.replace('<link rel="stylesheet" href="styles.css">', `<link rel="stylesheet" href="styles.css?v=${V}">\n<meta name="robots" content="noindex">`)
  .replace('<script src="charts.js"></script>', `<script src="charts.js?v=${V}"></script>`).replace('<script src="globe.js"></script>', `<script src="globe.js?v=${V}"></script>`).replace('<script src="land.js"></script>', `<script src="land.js?v=${V}"></script>`)
  .replace('src="static/boot.mjs"', `src="static/boot.mjs?v=${V}"`);
// verifica del sito per Travelpayouts (solo nella copia pubblica, non nel sito sul Mac)
const TRAVELPAYOUTS = "<script nowprocket data-noptimize=\"1\" data-cfasync=\"false\" data-wpfc-render=\"false\" seraph-accel-crit=\"1\" data-no-defer=\"1\" data-cmp-ab=\"2\">\n  (function () {\n      var script = document.createElement(\"script\");\n      script.async = 1;\n      script.setAttribute(\"data-cmp-ab\",\"2\");\n      script.src = 'https://emrldtp.com/NjI0MjI0.js?t=624224';\n      document.head.appendChild(script);\n  })();\n</script>\n";
html = html.replace('</head>', TRAVELPAYOUTS + '</head>');
fs.writeFileSync(path.join(OUT, 'index.html'), html);
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
console.log('docs/ pronta:', fs.readdirSync(OUT).join(' '), `· reti in ${reti.seconds} s`);
