// Canvas world map (Natural Earth 1:110m, public domain) with a glowing focus country,
// a camera that glides between countries, pins, and the delivery rocket.
import { WORLD } from '../vendor/data/world.js';
import { shownCapital } from './data/capitals.js';

const TAU = Math.PI * 2;
const bboxOf = (rings) => {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const r of rings) for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); y0 = Math.min(y0, r[i + 1]); y1 = Math.max(y1, r[i + 1]); }
  return [x0, y0, x1, y1];
};
const LAND = Object.entries(WORLD).map(([name, rings]) => ({ name, rings, bb: bboxOf(rings) }));
const byName = Object.fromEntries(LAND.map((l) => [l.name, l]));

// Natural Earth has Spain's Canary Islands off the main polygon list; use the biggest ring for framing.
function mainBox(rings) {
  let best = rings[0], area = 0;
  for (const r of rings) { const b = bboxOf([r]); const a = (b[2] - b[0]) * (b[3] - b[1]); if (a > area) { area = a; best = r; } }
  return bboxOf([best]);
}

export class MapView {
  constructor(canvas, fx) {
    this.c = canvas; this.ctx = canvas.getContext('2d'); this.fx = fx;
    this.cam = { lon: -70, lat: -10, s: 4, k: 1 }; this.from = null; this.to = null; this.tw = 1;
    this.focus = null; this.pins = []; this.rocket = null; this.t = 0; this.overview = false; this.skin = null; this.stamp = null;
    this.dirty = true; this.glowingPins = false;
    this.resize(); new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
  }
  resize() {
    const { offsetWidth: w, offsetHeight: h } = this.c.parentElement;
    this.visible = w >= 20 && h >= 20;
    if (!this.visible) return; // keep the last size available for camera framing
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (w === this.w && h === this.h && dpr === this.dpr) return;
    this.w = w; this.h = h; this.dpr = dpr;
    this.dirty = true;
    this.c.width = this.w * dpr; this.c.height = this.h * dpr;
    this.c.style.width = this.w + 'px'; this.c.style.height = this.h + 'px';
    this.tw = 1; this.from = null;
    if (this.overview) this.cam = this.fitBox([-118, -57, 12, 46], 1.12);
    else if (this.focus) this.cam = this.fitCountry(this.focus);
  }
  fitBox([x0, y0, x1, y1], pad = 1.3, exact = false) {
    const lon = (x0 + x1) / 2, lat = (y0 + y1) / 2, k = Math.cos((lat * Math.PI) / 180);
    const spanX = Math.max((x1 - x0) * k * (exact ? 1 : pad), 1), spanY = Math.max((y1 - y0) * (exact ? 1 : pad), 1);
    return { lon, lat, s: Math.min(this.w / spanX, this.h / spanY), k };
  }
  fitCountry(c) {
    const land = byName[c.map]; const b = mainBox(land.rings);
    const minSpan = 16;
    const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    const hx = Math.max((b[2] - b[0]) / 2, minSpan / 2), hy = Math.max((b[3] - b[1]) / 2, (minSpan / 2) * (this.h / this.w));
    return this.fitBox([cx - hx, cy - hy, cx + hx, cy + hy], 1.55);
  }
  /** Glide the camera to a country and make it the glowing one. */
  setFocus(country, { instant = false } = {}) {
    this.resize(); this.overview = false; this.focus = country; this.stamp = null;
    this.rocket = null; this.pins = []; this.dirty = true;
    const target = this.fitCountry(country);
    if (instant || !this.cam) { this.cam = target; this.tw = 1; } else { this.from = { ...this.cam }; this.to = target; this.tw = 0; }
  }
  setOverview(pins) {
    this.resize(); this.overview = true; this.focus = null; this.pins = pins;
    this.rocket = null; this.dirty = true; this.glowingPins = pins.some((pin) => pin.glow);
    this.cam = this.fitBox([-118, -57, 12, 46], 1.12); this.tw = 1;
  }
  hideFocus() { this.focus = null; }
  proj(lon, lat) {
    const { cam, w, h } = this; const k = Math.cos((cam.lat * Math.PI) / 180);
    return [w / 2 + (lon - cam.lon) * k * cam.s, h / 2 - (lat - cam.lat) * cam.s];
  }
  pagePos(lon, lat) {
    const [x, y] = this.proj(lon, lat); const r = this.c.getBoundingClientRect(); return [r.left + x, r.top + y];
  }
  launch(country, skin, onHit) {
    this.rocket = { k: 0, dur: 0.85, skin, onHit, country };
  }
  plant(country) { this.stamp = { country, t: 0 }; }
  clearStamp() { this.stamp = null; }
  draw(dt) {
    if (!this.visible) return;
    if (this.overview && !this.dirty && !this.rocket && !this.glowingPins) return;
    this.dirty = !!this.rocket; // redraw once after its final frame to clear the trail
    this.t += dt;
    if (this.tw < 1 && this.from) {
      this.tw = Math.min(1, this.tw + dt / 0.8);
      const e = 1 - Math.pow(1 - this.tw, 3);
      this.cam = { lon: this.from.lon + (this.to.lon - this.from.lon) * e, lat: this.from.lat + (this.to.lat - this.from.lat) * e, s: this.from.s * Math.pow(this.to.s / this.from.s, e) };
    }
    const { ctx: g, w, h, dpr } = this;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    // ocean glow
    const og = g.createRadialGradient(w * 0.5, h * 0.5, 10, w * 0.5, h * 0.5, Math.max(w, h) * 0.75);
    og.addColorStop(0, 'rgba(34,24,120,0.55)'); og.addColorStop(1, 'rgba(8,6,40,0.15)');
    g.fillStyle = og; g.fillRect(0, 0, w, h);
    this.graticule(g);
    const cam = this.cam; const k = Math.cos((cam.lat * Math.PI) / 180);
    const x0 = cam.lon - w / 2 / (k * cam.s) - 2, x1 = cam.lon + w / 2 / (k * cam.s) + 2, y0 = cam.lat - h / 2 / cam.s - 2, y1 = cam.lat + h / 2 / cam.s + 2;
    const pinned = new Set(this.pins.map((p) => p.map));
    let focusLand = null;
    for (const l of LAND) {
      if (l.bb[2] < x0 || l.bb[0] > x1 || l.bb[3] < y0 || l.bb[1] > y1) continue;
      if (this.focus && l.name === this.focus.map) { focusLand = l; continue; }
      g.beginPath(); this.path(g, l.rings);
      const mark = pinned.has(l.name);
      g.fillStyle = mark ? 'rgba(122,92,255,0.50)' : 'rgba(70,58,170,0.42)';
      g.fill(); g.strokeStyle = 'rgba(160,150,255,0.35)'; g.lineWidth = 1; g.stroke();
    }
    if (this.overview) {
      for (const p of this.pins) {
        const l = byName[p.map]; if (!l) continue;
        g.beginPath(); this.path(g, l.rings);
        g.fillStyle = p.color + '66'; g.fill(); g.strokeStyle = p.color; g.lineWidth = 1.5; g.stroke();
      }
    }
    if (focusLand) {
      const pulse = 0.5 + 0.5 * Math.sin(this.t * 3);
      g.beginPath(); this.path(g, focusLand.rings);
      g.lineJoin = 'round';
      g.strokeStyle = `rgba(255,61,154,${0.18 + pulse * 0.12})`; g.lineWidth = 14; g.stroke();
      g.strokeStyle = 'rgba(255,61,154,0.35)'; g.lineWidth = 6; g.stroke();
      const lg = g.createLinearGradient(0, 0, w, h); lg.addColorStop(0, '#ffb347'); lg.addColorStop(0.5, '#ff5fa8'); lg.addColorStop(1, '#8a5cff');
      g.fillStyle = lg; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke();
    }
    // pins
    if (this.overview) {
      for (const p of this.pins) this.pin(g, p.lon, p.lat, p.color, p.size || 5, p.glow);
    } else if (this.stamp) {
      const s = this.stamp; s.t += dt; const c = s.country;
      this.pin(g, c.lon, c.lat, '#ffd23f', 9, true, Math.min(1, s.t * 4));
      this.label(g, c, Math.min(1, s.t * 5));
    }
    this.drawRocket(g, dt);
    // vignette
    const vg = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.72);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(4,2,30,0.55)');
    g.fillStyle = vg; g.fillRect(0, 0, w, h);
  }
  /** Big readable capital name next to the pin (dark pill, white text). */
  label(g, c, k) {
    const [x, y] = this.proj(c.lon, c.lat);
    const text = shownCapital(c); const size = Math.max(22, Math.min(34, this.w / 16));
    g.font = `700 ${size}px Fredoka, system-ui, sans-serif`; g.textBaseline = 'middle';
    const tw = g.measureText(text).width, pw = tw + 28, ph = size + 16;
    let px = x - pw / 2, py = y - 26 - ph; if (py < 8) py = y + 24;
    px = Math.max(8, Math.min(this.w - pw - 8, px));
    g.save(); g.globalAlpha = k; g.translate(0, (1 - k) * 12);
    g.fillStyle = '#0b0530'; g.strokeStyle = '#ffd23f'; g.lineWidth = 3;
    g.beginPath(); g.roundRect(px, py, pw, ph, ph / 2); g.fill(); g.stroke();
    g.fillStyle = '#ffffff'; g.fillText(text, px + 14, py + ph / 2 + 1);
    g.restore();
  }
  graticule(g) {
    g.strokeStyle = 'rgba(140,130,255,0.10)'; g.lineWidth = 1; g.beginPath();
    for (let lon = -180; lon <= 180; lon += 10) { const [x, y] = this.proj(lon, 80); const [x2, y2] = this.proj(lon, -80); if (x > -50 && x < this.w + 50) { g.moveTo(x, y); g.lineTo(x2, y2); } }
    for (let lat = -80; lat <= 80; lat += 10) { const [x, y] = this.proj(-180, lat); const [x2] = this.proj(180, lat); if (y > -5 && y < this.h + 5) { g.moveTo(x, y); g.lineTo(x2, y); } }
    g.stroke();
  }
  path(g, rings) {
    for (const r of rings) {
      for (let i = 0; i < r.length; i += 2) { const [x, y] = this.proj(r[i], r[i + 1]); if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.closePath();
    }
  }
  pin(g, lon, lat, color, size, glow, grow = 1) {
    const [x, y] = this.proj(lon, lat);
    const ring = (this.t * 1.2) % 1;
    if (glow) { g.strokeStyle = color; g.globalAlpha = 1 - ring; g.lineWidth = 2; g.beginPath(); g.arc(x, y, size * (1 + ring * 2.6) * grow, 0, TAU); g.stroke(); g.globalAlpha = 1; }
    g.fillStyle = '#12093f'; g.beginPath(); g.arc(x, y, (size + 2.5) * grow, 0, TAU); g.fill();
    g.fillStyle = color; g.beginPath(); g.arc(x, y, size * grow, 0, TAU); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x - size * 0.3, y - size * 0.3, size * 0.28 * grow, 0, TAU); g.fill();
  }
  drawRocket(g, dt) {
    const r = this.rocket; if (!r) return;
    r.k += dt / r.dur; const k = Math.min(1, r.k), e = k * k * (3 - 2 * k) * 0.35 + k * 0.65;
    const [x1, y1] = this.proj(r.country.lon, r.country.lat);
    const x0 = this.w * 0.08, y0 = this.h * 0.92;
    const mx = (x0 + x1) / 2, my = Math.min(y0, y1) - this.h * 0.45;
    const q = (a, b, c, t) => (1 - t) * (1 - t) * a + 2 * (1 - t) * t * b + t * t * c;
    const x = q(x0, mx, x1, e), y = q(y0, my, y1, e);
    const ex = q(x0, mx, x1, Math.min(1, e + 0.01)), ey = q(y0, my, y1, Math.min(1, e + 0.01));
    const ang = Math.atan2(ey - y, ex - x);
    const { left: px, top: py } = this.c.getBoundingClientRect();
    for (let i = 0; i < 3; i++) this.fx.puff(px + x - Math.cos(ang) * 10, py + y - Math.sin(ang) * 10, r.skin.trail);
    g.save(); g.translate(x, y); g.rotate(ang);
    g.fillStyle = r.skin.trim; g.beginPath(); g.moveTo(-2, 0); g.lineTo(-13, -9); g.lineTo(-10, 0); g.lineTo(-13, 9); g.closePath(); g.fill();
    g.fillStyle = r.skin.body; g.beginPath(); g.moveTo(18, 0); g.quadraticCurveTo(6, -9, -9, -6); g.lineTo(-9, 6); g.quadraticCurveTo(6, 9, 18, 0); g.fill();
    g.fillStyle = r.skin.trim; g.beginPath(); g.arc(5, 0, 3.4, 0, TAU); g.fill();
    g.restore();
    if (k >= 1) { const cb = r.onHit; this.rocket = null; cb && cb(px + x1, py + y1); }
  }
}
