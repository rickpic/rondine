// Dai dati Natural Earth 1:50m (pubblico dominio, pacchetto world-atlas) al globo di Rondine:
//   public/globe-dots.json  i punti sulla terra, su una griglia quasi uniforme della sfera;
//   public/globe-lines.json le coste e i confini tra paesi, semplificati (Douglas-Peucker) e arrotondati.
import fs from 'node:fs';
const topo = JSON.parse(fs.readFileSync(new URL('../vendor/countries-50m.json', import.meta.url)));
const { scale: [sx, sy], translate: [tx, ty] } = topo.transform;
const arcs = topo.arcs.map((a) => { let x = 0, y = 0; return a.map(([dx, dy]) => [(x += dx) * sx + tx, (y += dy) * sy + ty]); });
const ring = (ids) => ids.flatMap((i, k) => { const a = i >= 0 ? arcs[i] : arcs[~i].slice().reverse(); return k ? a.slice(1) : a; });
const polysOf = (obj) => { const out = []; for (const g of obj.geometries) { const list = g.type === 'Polygon' ? [g.arcs] : g.type === 'MultiPolygon' ? g.arcs : []; for (const p of list) out.push(p); } return out; };

// 1. i punti sulla terra
const land = polysOf(topo.objects.land).map((p) => p.map(ring));
const inRing = (x, y, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
const bbox = land.map((p) => { let a = 180, b = 90, c = -180, d = -90; for (const [x, y] of p[0]) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } return [a, b, c, d]; });
const onLand = (x, y) => land.some((p, i) => { const [a, b, c, d] = bbox[i]; return x >= a && x <= c && y >= b && y <= d && inRing(x, y, p[0]) && !p.slice(1).some((h) => inRing(x, y, h)); });
const STEP = .8, dots = [];
for (let lat = -58; lat <= 83; lat += STEP) {
  const dl = STEP / Math.max(.2, Math.cos((lat * Math.PI) / 180));
  for (let lon = -180 + ((lat * 7) % dl); lon < 180; lon += dl) if (onLand(lon, lat)) dots.push(Math.round(lon * 10) / 10, Math.round(lat * 10) / 10);
}
fs.writeFileSync(new URL('../public/globe-dots.json', import.meta.url), JSON.stringify(dots));

// 2. coste e confini: un arco usato da un solo paese è costa, da due è confine
const uses = new Map();
for (const p of polysOf(topo.objects.countries)) for (const r of p) for (const i of r) { const k = i >= 0 ? i : ~i; uses.set(k, (uses.get(k) || 0) + 1); }
function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  // un anello chiuso (un'isola intera in un solo arco) va spezzato nel punto più lontano dall'inizio,
  // altrimenti inizio e fine coincidono e la semplificazione lo riduce a due punti
  const [x0, y0] = pts[0], [xn, yn] = pts.at(-1);
  if (Math.hypot(xn - x0, yn - y0) < 1e-6) { let far = 1, fd = -1; pts.forEach(([x, y], i) => { const d = Math.hypot(x - x0, y - y0); if (d > fd) { fd = d; far = i; } }); if (far > 0 && far < pts.length - 1) return [...simplify(pts.slice(0, far + 1), tol), ...simplify(pts.slice(far), tol).slice(1)]; }
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1; const st = [[0, pts.length - 1]];
  while (st.length) { const [a, b] = st.pop(); const [x1, y1] = pts[a], [x2, y2] = pts[b], dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1e-9; let m = -1, md = 0;
    for (let i = a + 1; i < b; i++) { const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + x2 * y1 - y2 * x1) / L; if (d > md) { md = d; m = i; } }
    if (md > tol) { keep[m] = 1; st.push([a, m], [m, b]); } }
  return pts.filter((_, i) => keep[i]);
}
const coast = [], border = [];
arcs.forEach((a, i) => { const n = uses.get(i) || 0; if (!n) return; const s = simplify(a, .03).flatMap(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]); if (s.length >= 4) (n >= 2 ? border : coast).push(s); });
fs.writeFileSync(new URL('../public/globe-lines.json', import.meta.url), JSON.stringify({ coast, border }));
console.log('punti', dots.length / 2, '· coste', coast.length, 'tratti', coast.reduce((s, x) => s + x.length / 2, 0), 'punti · confini', border.length, 'tratti', border.reduce((s, x) => s + x.length / 2, 0), 'punti');
