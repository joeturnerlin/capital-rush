// Visual juice: parallax starfield, particles, confetti, screen shake, floating text.
const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);

export class FX {
  constructor(bgCanvas, fxCanvas, app) {
    this.bg = bgCanvas; this.fx = fxCanvas; this.app = app;
    this.bctx = bgCanvas.getContext('2d'); this.fctx = fxCanvas.getContext('2d');
    this.parts = []; this.stars = []; this.shooting = []; this.t = 0;
    this.reduced = false;
    this.resize = this.resize.bind(this);
    window.addEventListener('resize', this.resize);
    this.resize();
  }
  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.dpr = dpr; this.w = innerWidth; this.h = innerHeight;
    for (const c of [this.bg, this.fx]) { c.width = this.w * dpr; c.height = this.h * dpr; }
    this.bctx.setTransform(dpr, 0, 0, dpr, 0, 0); this.fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round((this.w * this.h) / 9000);
    this.stars = Array.from({ length: n }, () => ({
      x: Math.random() * this.w, y: Math.random() * this.h, z: rnd(0.2, 1), tw: rnd(0, TAU), hue: Math.random() < 0.2 ? (Math.random() < 0.5 ? 320 : 185) : 230,
    }));
  }
  /** Burst of sparks at page coordinates. */
  burst(x, y, { n = 24, colors = ['#ffd23f', '#ff3d9a', '#2de2e6'], speed = 320, gravity = 500, life = 0.8, size = 5, shape = 'spark' } = {}) {
    for (let i = 0; i < n; i++) {
      const a = rnd(0, TAU), s = rnd(0.25, 1) * speed;
      this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - speed * 0.2, g: gravity, life: rnd(0.5, 1) * life, max: life, size: rnd(0.6, 1) * size, c: colors[(Math.random() * colors.length) | 0], shape, rot: rnd(0, TAU), vr: rnd(-8, 8) });
    }
    if (this.parts.length > 900) this.parts.splice(0, this.parts.length - 900);
  }
  confetti(x, y, n = 70) {
    this.burst(x, y, { n, speed: 620, gravity: 700, life: 1.6, size: 9, shape: 'rect', colors: ['#ffd23f', '#ff3d9a', '#2de2e6', '#7cff6b', '#8a5cff', '#ffffff'] });
  }
  /** Single trail puff (rocket exhaust). */
  puff(x, y, colors) {
    this.parts.push({ x: x + rnd(-2, 2), y: y + rnd(-2, 2), vx: rnd(-30, 30), vy: rnd(-30, 30), g: 0, life: rnd(0.25, 0.5), max: 0.5, size: rnd(3, 7), c: colors[(Math.random() * colors.length) | 0], shape: 'glow', rot: 0, vr: 0 });
  }
  shake(amount = 8, ms = 320) {
    if (this.reduced) return;
    this.app.style.setProperty('--shake', amount + 'px');
    this.app.classList.remove('shaking'); void this.app.offsetWidth;
    this.app.style.setProperty('--shake-ms', ms + 'ms');
    this.app.classList.add('shaking');
    clearTimeout(this._st); this._st = setTimeout(() => this.app.classList.remove('shaking'), ms + 20);
  }
  flash(color = 'rgba(255,255,255,.25)') {
    const f = document.getElementById('flash'); if (!f) return;
    f.style.background = color; f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
  }
  /** Floating text at page coords. */
  float(x, y, text, cls = '') {
    const el = document.createElement('div');
    el.className = 'float ' + cls; el.textContent = text;
    el.style.left = x + 'px'; el.style.top = y + 'px';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1400);
  }
  frame(dt) {
    this.t += dt;
    const { bctx: b, fctx: f, w, h } = this;
    b.clearRect(0, 0, w, h);
    // stars drift diagonally with parallax
    for (const s of this.stars) {
      s.x -= s.z * 14 * dt; s.y += s.z * 6 * dt;
      if (s.x < -2) s.x = w + 2; if (s.y > h + 2) s.y = -2;
      const a = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(this.t * 2 * s.z + s.tw));
      b.fillStyle = `hsla(${s.hue},90%,${75 + s.z * 15}%,${a * s.z})`;
      b.beginPath(); b.arc(s.x, s.y, s.z * 1.6, 0, TAU); b.fill();
    }
    if (Math.random() < dt * 0.25 && this.shooting.length < 2) this.shooting.push({ x: rnd(w * 0.3, w), y: rnd(0, h * 0.4), l: 0 });
    this.shooting = this.shooting.filter((s) => {
      s.l += dt; const k = s.l / 0.9; if (k > 1) return false;
      const x = s.x - k * 420, y = s.y + k * 220;
      const g = b.createLinearGradient(x, y, x + 110, y - 58);
      g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      b.strokeStyle = g; b.lineWidth = 2; b.beginPath(); b.moveTo(x, y); b.lineTo(x + 110 * (1 - k), y - 58 * (1 - k)); b.stroke();
      return true;
    });
    // Clear the last frame once after the particles expire.
    if (!this.parts.length && !this.particlesDrawn) return;
    this.particlesDrawn = this.parts.length > 0;
    f.clearRect(0, 0, w, h);
    f.globalCompositeOperation = 'lighter';
    this.parts = this.parts.filter((p) => {
      p.life -= dt; if (p.life <= 0) return false;
      p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      const k = Math.max(0, p.life / p.max);
      f.globalAlpha = Math.min(1, k * 1.6); f.fillStyle = p.c;
      if (p.shape === 'rect') { f.save(); f.translate(p.x, p.y); f.rotate(p.rot); f.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2); f.restore(); }
      else if (p.shape === 'glow') { f.beginPath(); f.arc(p.x, p.y, p.size * k + 1, 0, TAU); f.fill(); }
      else { f.beginPath(); f.arc(p.x, p.y, p.size * (0.4 + k * 0.6), 0, TAU); f.fill(); }
      return true;
    });
    f.globalAlpha = 1; f.globalCompositeOperation = 'source-over';
  }
}
