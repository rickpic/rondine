// Dai contorni delle terre emerse (Natural Earth 1:110m, pubblico dominio, pacchetto world-atlas) ai punti del globo:
// una griglia quasi uniforme sulla sfera, tenendo solo i punti che cadono sulla terra. Uscita: public/globe-dots.json
import fs from 'node:fs';
const topo = JSON.parse(fs.readFileSync(new URL('../vendor/land-110m.json', import.meta.url)));
const { scale: [sx, sy], translate: [tx, ty] } = topo.transform;
const arcs = topo.arcs.map((a) => { let x = 0, y = 0; return a.map(([dx, dy]) => [(x += dx) * sx + tx, (y += dy) * sy + ty]); });
const ring = (ids) => ids.flatMap((i, k) => { const a = i >= 0 ? arcs[i] : arcs[~i].slice().reverse(); return k ? a.slice(1) : a; });
const polys = [];
for (const g of topo.objects.land.geometries) {
  const list = g.type === 'Polygon' ? [g.arcs] : g.arcs;
  for (const p of list) polys.push(p.map(ring));
}
const inRing = (x, y, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
const bbox = polys.map((p) => { let a = 180, b = 90, c = -180, d = -90; for (const [x, y] of p[0]) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } return [a, b, c, d]; });
const onLand = (x, y) => polys.some((p, i) => { const [a, b, c, d] = bbox[i]; return x >= a && x <= c && y >= b && y <= d && inRing(x, y, p[0]) && !p.slice(1).some((h) => inRing(x, y, h)); });
const STEP = 1.45, out = [];
for (let lat = -58; lat <= 82; lat += STEP) {
  const dl = STEP / Math.max(.2, Math.cos((lat * Math.PI) / 180));
  for (let lon = -180 + ((lat * 7) % dl); lon < 180; lon += dl) if (onLand(lon, lat)) out.push(Math.round(lon * 10) / 10, Math.round(lat * 10) / 10);
}
fs.writeFileSync(new URL('../public/globe-dots.json', import.meta.url), JSON.stringify(out));
console.log('punti sulla terra:', out.length / 2);
