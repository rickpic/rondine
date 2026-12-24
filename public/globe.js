// Rondine — il globo. Una sfera di punti (le terre emerse di Natural Earth, pubblico dominio) in proiezione
// ortografica su un canvas, Roma segnata in volt, le rotte come archi di cerchio massimo sollevati dalla superficie,
// e la rondine: gira intorno al globo mentre la ricerca lavora, poi vola lungo la rotta e atterra sulla meta.
// Si trascina per ruotarlo. Con "riduci movimento" niente voli: il globo si mette subito nella posizione finale.
'use strict';
(() => {
  const RAD = Math.PI / 180, TAU = Math.PI * 2;
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ease = (t) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const vec = (lon, lat) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
  const ll = ([x, y, z]) => [Math.atan2(y, x) / RAD, Math.asin(Math.max(-1, Math.min(1, z / Math.hypot(x, y, z)))) / RAD];
  function slerp(a, b, t) { const d = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])), w = Math.acos(d); if (w < 1e-6) return a; const s = Math.sin(w), k1 = Math.sin((1 - t) * w) / s, k2 = Math.sin(t * w) / s; return [a[0] * k1 + b[0] * k2, a[1] * k1 + b[1] * k2, a[2] * k1 + b[2] * k2]; }
  const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
  const lerpAng = (a, b, t) => { let d = ((b - a + 540) % 360) - 180; return a + d * t; };
  const SWALLOW = new Path2D('M-9 -3c4 0 7 1.6 9.6 4.8C3 -2 6.2 -5.2 10 -6c-3.2 2.4-4.8 5.6-5.6 9.6-1.6 3.2-4.8 4.8-8 4 1.6-.8 2.4-1.6 3.2-3.2C-3.6 3.6-6.8 1.2-9 -3z');

  class Globe {
    constructor(canvas, { dots = [], lines = null, home = [12.25, 41.8], ink = '#f5f5f7', accent = '#d4ff1f' } = {}) {
      Object.assign(this, { canvas, ctx: canvas.getContext('2d'), dots, home, ink, accent });
      // i punti e le linee diventano vettori sulla sfera una volta sola: a ogni fotogramma basta ruotarli
      const prep = (flat) => { const v = new Float32Array((flat.length / 2) * 3); for (let i = 0, j = 0; i < flat.length; i += 2, j += 3) { const lo = flat[i] * RAD, la = flat[i + 1] * RAD; v[j] = Math.cos(la) * Math.cos(lo); v[j + 1] = Math.cos(la) * Math.sin(lo); v[j + 2] = Math.sin(la); } return v; };
      this.dv = prep(dots); this.coast = (lines?.coast || []).map(prep); this.border = (lines?.border || []).map(prep);
      this.center = [home[0] - 20, home[1] - 12]; this.markers = []; this.arcs = []; this.bird = null; this.mode = 'idle'; this.offsetX = 0;
      this.anim = null; this.t0 = performance.now(); this.drag = null; this.label = ''; this.zoom = 1; this.pts = new Map(); this.homeName = 'Roma';
      this.resize(); new ResizeObserver(() => this.resize()).observe(canvas);
      canvas.addEventListener('pointerdown', (e) => { this.pts.set(e.pointerId, [e.clientX, e.clientY]); canvas.setPointerCapture(e.pointerId); this.anim = null; this.startGesture(); });
      canvas.addEventListener('pointermove', (e) => {
        if (!this.pts.has(e.pointerId)) return; this.pts.set(e.pointerId, [e.clientX, e.clientY]); const g = this.gesture; if (!g) return;
        const ps = [...this.pts.values()];
        if (ps.length >= 2 && g.dist) { this.setZoom(g.zoom * Math.hypot(ps[0][0] - ps[1][0], ps[0][1] - ps[1][1]) / g.dist); }
        else { const k = 90 / this.R; this.center = [g.c[0] - (ps[0][0] - g.x) * k, Math.max(-75, Math.min(75, g.c[1] + (ps[0][1] - g.y) * k))]; }
        this.paused = true; this.kick();
      });
      const up = (e) => { this.pts.delete(e.pointerId); this.startGesture(); };
      canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
      canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.anim = null; this.paused = true; this.setZoom(this.zoom * Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0018))); }, { passive: false });
      this.kick();
    }
    resize() {
      const r = this.canvas.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
      this.w = r.width; this.h = r.height; this.canvas.width = Math.round(r.width * dpr); this.canvas.height = Math.round(r.height * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0); this.layout(); this.kick();
    }
    // lo spazio libero accanto al pannello dei risultati
    setInset(right, bottom = 0) { this.insetR = right; this.insetB = bottom; this.layout(); this.kick(); }
    layout() { const aw = this.w - (this.insetR || 0), ah = this.h - (this.insetB || 0); this.R0 = Math.max(80, Math.min(aw * .44, ah * .43)); this.R = this.R0 * this.zoom; this.cx = aw / 2; this.cy = ah / 2 + (this.insetB ? 0 : 18); }
    startGesture() { const ps = [...this.pts.values()]; this.gesture = ps.length ? { x: ps[0][0], y: ps[0][1], c: [...this.center], zoom: this.zoom, dist: ps.length >= 2 ? Math.hypot(ps[0][0] - ps[1][0], ps[0][1] - ps[1][1]) : 0 } : null; }
    setZoom(z) { this.zoom = Math.max(.8, Math.min(9, z)); this.R = this.R0 * this.zoom; this.onZoom?.(this.zoom); this.kick(); }
    zoomBy(f) { this.animateTo(this.center, this.zoom * f, 350); }
    // l'inquadratura che contiene tutti i punti [[lon,lat]...]: centro e zoom
    fit(points) {
      const vs = points.map((p) => vec(p[0], p[1])), m = vs.reduce((a, v) => [a[0] + v[0], a[1] + v[1], a[2] + v[2]], [0, 0, 0]), c = ll(m);
      const cv = vec(...c), spread = Math.max(...vs.map((v) => angle(v, cv))) / RAD + 7;
      const aw = this.w - (this.insetR || 0), ah = this.h - (this.insetB || 0), room = Math.min(aw, ah) * .4;
      const z = spread >= 80 ? 1 : Math.max(1, Math.min(7, room / (Math.sin(spread * RAD) * this.R0)));
      return { center: [c[0], Math.max(-55, Math.min(62, c[1]))], zoom: z };
    }
    animateTo(center, zoom, ms = 1100, done) {
      const c0 = [...this.center], z0 = this.zoom, z1 = Math.max(.8, Math.min(9, zoom));
      if (reduce() || ms <= 0) { this.center = [...center]; this.setZoom(z1); done?.(); return; }
      this.anim = { start: performance.now(), ms, step: (e) => { this.center = [lerpAng(c0[0], center[0], e), c0[1] + (center[1] - c0[1]) * e]; this.setZoom(z0 * Math.pow(z1 / z0, e)); }, done }; this.kick();
    }
    project(lon, lat, alt = 0) {
      const l = (lon - this.center[0]) * RAD, p = lat * RAD, p0 = this.center[1] * RAD, r = this.R * (1 + alt);
      const x = r * Math.cos(p) * Math.sin(l), y = r * (Math.cos(p0) * Math.sin(p) - Math.sin(p0) * Math.cos(p) * Math.cos(l)), z = Math.sin(p0) * Math.sin(p) + Math.cos(p0) * Math.cos(p) * Math.cos(l);
      const sx = this.cx + x, sy = this.cy - y, out = Math.hypot(x, y) > this.R;
      return { x: sx, y: sy, z, vis: z > 0 || out };
    }
    kick() { if (!this.raf) this.raf = requestAnimationFrame((t) => { this.raf = 0; this.frame(t); }); }
    frame(t) {
      const dt = Math.min(50, t - (this.last || t)); this.last = t;
      let more = false;
      if (this.anim) { more = true; const a = this.anim, k = Math.max(0, Math.min(1, (t - a.start) / a.ms)); a.step(ease(k), k); if (k >= 1 && this.anim === a) { this.anim = null; a.done?.(); } }
      else if (this.mode === 'idle' && !this.paused && !reduce()) { this.center[0] += dt * .004; more = true; }
      else if (this.mode === 'search' && !reduce()) { this.orbit = (this.orbit || 0) + dt * .00055; this.center[0] = this.orbitC + Math.sin(this.orbit * .5) * 25; more = true; }
      this.draw(t);
      if (more) this.kick();
    }
    draw(t) {
      const c = this.ctx, R = this.R; c.clearRect(0, 0, this.w, this.h);
      c.beginPath(); c.arc(this.cx, this.cy, R, 0, TAU); c.fillStyle = '#0c0c0d'; c.fill(); c.lineWidth = 1; c.strokeStyle = '#26262a'; c.stroke();
      const l0 = this.center[0] * RAD, p0 = this.center[1] * RAD, cl = Math.cos(l0), sl = Math.sin(l0), cp = Math.cos(p0), sp = Math.sin(p0), cx = this.cx, cy = this.cy, W = this.w + 4, H = this.h + 4;
      // la terra a punti: più tenui quando ci sono le coste e si è vicini
      const d = this.dv, s = Math.max(1, Math.min(2, R / 300)), lines = this.coast.length > 0, a0 = lines ? .1 : .18, a1 = lines ? Math.max(.18, .5 - (this.zoom - 1) * .06) : .62;
      for (let j = 0; j < d.length; j += 3) {
        const vx = d[j], vy = d[j + 1], vz = d[j + 2], a = vx * cl + vy * sl, Z = sp * vz + cp * a; if (Z <= 0) continue;
        const x = cx + R * (vy * cl - vx * sl), y = cy - R * (cp * vz - sp * a); if (x < -4 || y < -4 || x > W || y > H) continue;
        c.fillStyle = `rgba(150,150,156,${(a0 + a1 * Z).toFixed(3)})`; c.fillRect(x - s / 2, y - s / 2, s, s);
      }
      // coste e confini, solo sul lato visibile
      const stroke = (list, style, width) => {
        c.beginPath();
        for (const v of list) { let pen = false; for (let j = 0; j < v.length; j += 3) { const vx = v[j], vy = v[j + 1], vz = v[j + 2], a = vx * cl + vy * sl, Z = sp * vz + cp * a; if (Z <= 0) { pen = false; continue; } const x = cx + R * (vy * cl - vx * sl), y = cy - R * (cp * vz - sp * a); if (pen) c.lineTo(x, y); else { c.moveTo(x, y); pen = true; } } }
        c.strokeStyle = style; c.lineWidth = width; c.lineJoin = 'round'; c.stroke();
      };
      if (lines) { const z = Math.min(1, (this.zoom - .8) / 2.5); stroke(this.border, `rgba(150,150,156,${(.22 + .3 * z).toFixed(2)})`, .7 + .3 * z); stroke(this.coast, `rgba(200,200,206,${(.45 + .25 * z).toFixed(2)})`, 1 + .2 * z); }
      // le rotte
      for (const a of this.arcs) this.drawArc(a);
      // le mete con il prezzo
      const boxes = [];
      for (const m of this.markers) {
        const p = this.project(m.lon, m.lat); if (p.z <= 0.05) continue;
        c.beginPath(); c.arc(p.x, p.y, m.hi ? 4.5 : 3, 0, TAU); c.fillStyle = m.hi ? this.accent : this.ink; c.fill();
        if (!m.label) continue;
        c.font = `${m.hi ? 600 : 500} 12px Inter, -apple-system, sans-serif`; const tw = c.measureText(m.label).width, bx = p.x + 8, by = p.y - 10, bw = tw + 12, bh = 20;
        if (boxes.some((b) => bx < b[0] + b[2] && bx + bw > b[0] && by < b[1] + b[3] && by + bh > b[1])) continue; boxes.push([bx, by, bw, bh]);
        c.fillStyle = m.hi ? this.accent : 'rgba(0,0,0,.78)'; this.round(bx, by, bw, bh, 10); c.fill();
        c.fillStyle = m.hi ? '#000' : this.ink; c.fillText(m.label, bx + 6, by + 14);
      }
      // Roma
      const h = this.project(this.home[0], this.home[1]);
      if (h.z > 0) { c.beginPath(); c.arc(h.x, h.y, 4.5, 0, TAU); c.fillStyle = this.accent; c.fill(); c.font = '600 12px Inter, -apple-system, sans-serif'; c.fillStyle = this.ink; c.fillText(this.homeName, h.x - 9 - c.measureText(this.homeName).width, h.y + 4); }
      if (this.bird) this.drawBird(this.bird);
    }
    round(x, y, w, h, r) { const c = this.ctx; c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
    path(a, b, n = 64) { const A = vec(...a), B = vec(...b), alt = Math.min(.32, .06 + angle(A, B) * .14), pts = []; for (let i = 0; i <= n; i++) { const t = i / n, v = slerp(A, B, t), [lo, la] = ll(v); pts.push([lo, la, alt * Math.sin(Math.PI * t)]); } return pts; }
    drawArc(a) {
      const c = this.ctx; c.lineWidth = a.width || 2; c.strokeStyle = a.color || this.accent; c.setLineDash(a.dash || []); c.globalAlpha = a.alpha ?? 1;
      const upto = a.progress ?? 1, n = Math.floor((a.pts.length - 1) * upto); let pen = false; c.beginPath();
      for (let i = 0; i <= n; i++) { const [lo, la, al] = a.pts[i], p = this.project(lo, la, al); if (!p.vis) { pen = false; continue; } if (!pen) { c.moveTo(p.x, p.y); pen = true; } else c.lineTo(p.x, p.y); }
      c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
    }
    drawBird({ lon, lat, alt, heading, scale = 1 }) {
      const p = this.project(lon, lat, alt); if (!p.vis) return; const c = this.ctx;
      c.save(); c.translate(p.x, p.y); c.rotate(heading); c.scale(1.5 * scale, 1.5 * scale); c.fillStyle = this.accent; c.fill(SWALLOW); c.restore();
    }
    heading(a, b) { const p = this.project(...a), q = this.project(...b); return Math.atan2(q.y - p.y, q.x - p.x); }
    // ------------------------------------------------------------------ azioni
    setHome(lon, lat, name) { this.home = [lon, lat]; this.homeName = name || this.homeName; this.kick(); }
    idle() { this.mode = 'idle'; this.paused = false; this.bird = null; this.kick(); }
    setMarkers(ms) { this.markers = ms || []; this.kick(); }
    clear() { this.arcs = []; this.markers = []; this.bird = null; this.kick(); }
    rotateTo(lon, lat, ms = 1200, done) {
      const from = [...this.center], to = [lon, Math.max(-60, Math.min(60, lat))];
      if (reduce() || ms <= 0) { this.center = to; this.kick(); done?.(); return; }
      this.anim = { start: performance.now(), ms, step: (e) => { this.center = [lerpAng(from[0], to[0], e), from[1] + (to[1] - from[1]) * e]; }, done }; this.kick();
    }
    // mentre la ricerca lavora la rondine gira intorno al globo
    searching(on) {
      if (!on) { if (this.mode === 'search') this.mode = 'idle', this.paused = true; return; }
      this.clear(); if (this.zoom > 1.05) this.animateTo([this.home[0] - 20, this.home[1] - 12], 1, 700); this.mode = 'search'; this.orbitC = this.home[0] - 20; this.orbit = 0;
      const tick = () => {
        if (this.mode !== 'search') return;
        const t = performance.now() / 1000, lon = this.center[0] + Math.cos(t * 1.4) * 70, lat = this.center[1] + Math.sin(t * 1.4) * 32, nx = this.center[0] + Math.cos(t * 1.4 + .05) * 70, ny = this.center[1] + Math.sin(t * 1.4 + .05) * 32;
        this.bird = { lon, lat, alt: .22, heading: this.heading([lon, lat, .22], [nx, ny, .22]) };
        requestAnimationFrame(tick);
      };
      if (!reduce()) tick(); this.kick();
    }
    // la rondine vola lungo le tappe [[lon,lat], ...] e atterra sull'ultima. back: il ritorno, disegnato tratteggiato
    fly(stops, { back = null, label = '', ms, markers = [] } = {}) {
      this.mode = 'route'; this.markers = []; this.label = label;
      const segs = []; for (let i = 0; i < stops.length - 1; i++) segs.push({ pts: this.path(stops[i], stops[i + 1]), progress: 0 });
      const backArcs = back ? back.slice(0, -1).map((s, i) => ({ pts: this.path(back[i], back[i + 1]), dash: [4, 5], color: '#9a9a9e', width: 1.5, alpha: .9, progress: 0 })) : [];
      this.arcs = [...segs, ...backArcs];
      const dest = stops.at(-1), total = segs.reduce((s, a) => s + a.pts.length, 0), dur = ms || Math.min(4200, 1600 + total * 14);
      this.markers = [...markers.map((m) => ({ ...m, hi: false })), { lon: dest[0], lat: dest[1], label, hi: true }];
      const view = this.fit([...stops, ...(back || [])]), c0 = [...this.center], z0 = this.zoom;
      if (reduce()) { segs.forEach((a) => (a.progress = 1)); backArcs.forEach((a) => (a.progress = 1)); this.center = view.center; this.setZoom(view.zoom); this.bird = { lon: dest[0], lat: dest[1], alt: 0, heading: -Math.PI / 2, scale: .8 }; this.kick(); return; }
      this.anim = {
        start: performance.now(), ms: dur,
        step: (e, k) => {
          // la telecamera inquadra la rotta nel primo terzo del volo
          const w = ease(Math.min(1, k / .35)); this.center = [lerpAng(c0[0], view.center[0], w), c0[1] + (view.center[1] - c0[1]) * w]; this.setZoom(z0 * Math.pow(view.zoom / z0, w));
          // dove si trova la rondine lungo tutte le tappe
          let pos = e * total, i = 0; while (i < segs.length - 1 && pos > segs[i].pts.length) { segs[i].progress = 1; pos -= segs[i].pts.length; i++; }
          const s = segs[i], f = Math.min(1, pos / s.pts.length); s.progress = f;
          const j = Math.min(s.pts.length - 2, Math.floor(f * (s.pts.length - 1))), a = s.pts[j], b = s.pts[j + 1];
          const land = k > .92 ? (k - .92) / .08 : 0;
          this.bird = { lon: a[0], lat: a[1], alt: a[2] * (1 - land), heading: this.heading(a, b), scale: 1 - land * .3 };
        },
        done: () => { this.bird = { ...this.bird, alt: 0 }; backArcs.forEach((x) => (x.progress = 1)); this.kick(); },
      };
      this.kick();
    }
    // le mete di "ovunque": spilli con il prezzo, archi sottili verso le prime
    explore(rows) {
      this.mode = 'route'; this.bird = null;
      this.markers = rows.map((r, i) => ({ lon: r.lon, lat: r.lat, label: r.label, hi: i === 0 }));
      this.arcs = rows.slice(0, 8).map((r, i) => ({ pts: this.path(this.home, [r.lon, r.lat]), color: i === 0 ? this.accent : '#5a5a5e', width: i === 0 ? 2 : 1, alpha: i === 0 ? 1 : .8, progress: 1 }));
      const view = this.fit([this.home, ...rows.slice(0, 14).map((r) => [r.lon, r.lat])]);
      this.animateTo(view.center, view.zoom, 1400);
    }
    world() { this.animateTo([this.home[0] - 20, this.home[1] - 12], 1, 900); }
  }
  window.Globe = Globe;
})();
