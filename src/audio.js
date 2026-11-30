// Original synthesized music + sound effects (WebAudio only, no samples, no borrowed melodies).
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

const LOOKAHEAD = 0.12;
const MOTIF_TAIL = 0.65; // Covers the longest special hit (hiss, 0.62s).

// Chords per bar (root MIDI, triad intervals). 8-bar loop: C G Am F | C G Am G
const BARS = [[48, 0], [43, 0], [45, 1], [41, 0], [48, 0], [43, 0], [45, 1], [43, 0]];
const triad = (root, minor) => [root, root + (minor ? 3 : 4), root + 7];

// Lead melody, 16 sixteenth-steps per bar; 0 = rest. Original.
const LEAD = [
  [76, 0, 0, 79, 0, 0, 76, 0, 72, 0, 0, 76, 0, 79, 0, 0],
  [74, 0, 0, 79, 0, 0, 71, 0, 74, 0, 0, 79, 0, 83, 0, 0],
  [72, 0, 0, 76, 0, 0, 81, 0, 79, 0, 0, 76, 0, 72, 0, 0],
  [69, 0, 72, 0, 77, 0, 76, 0, 0, 0, 74, 0, 72, 0, 0, 0],
  [79, 0, 76, 0, 79, 0, 84, 0, 83, 0, 79, 0, 76, 0, 0, 0],
  [74, 0, 79, 0, 83, 0, 86, 0, 83, 0, 79, 0, 74, 0, 0, 0],
  [81, 0, 0, 79, 0, 76, 0, 72, 0, 76, 0, 79, 0, 81, 0, 0],
  [77, 0, 0, 81, 0, 79, 0, 0, 74, 0, 0, 79, 0, 0, 71, 0],
];

const SCENES = {
  menu: { bpm: 104, lead: 0.5, arp: 0.5, bass: 0.6, pad: 0.7, kick: 0.0, snare: 0, hat: 0.25 },
  play: { bpm: 128, lead: 0.62, arp: 0.5, bass: 0.8, pad: 0.45, kick: 0.9, snare: 0.7, hat: 0.5 },
  focus: { bpm: 112, lead: 0, arp: 0.55, bass: 0.7, pad: 0.7, kick: 0.5, snare: 0.0, hat: 0.3 },
  blitz: { bpm: 148, lead: 0.7, arp: 0.65, bass: 0.9, pad: 0.35, kick: 1, snare: 0.85, hat: 0.7 },
};

export class Audio {
  constructor(settings) {
    this.s = settings; this.ctx = null; this.scene = 'menu'; this.step = 0; this.next = 0; this.timer = null; this.running = false; this.paused = false;
  }
  ensure() {
    if (this.ctx) { if (!this.paused && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return true; }
    if (!(this.s.music || this.s.sound)) return false;
    try {
      // iPhone mutes web audio when the ringer switch is on silent; 'playback' makes it play like a video does.
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
      const C = window.AudioContext || window.webkitAudioContext;
      this.ctx = new C();
      this.master = this.ctx.createGain(); this.master.gain.value = 0.9; this.master.connect(this.ctx.destination);
      this.comp = this.ctx.createDynamicsCompressor(); this.comp.connect(this.master);
      this.musicBus = this.ctx.createGain(); this.musicBus.connect(this.comp);
      this.sfxBus = this.ctx.createGain(); this.sfxBus.connect(this.comp);
      this.voiceBus = this.ctx.createGain(); this.voiceBus.connect(this.comp);
      this.musicBus.gain.value = this.s.music ? 0.34 : 0;
      this.sfxBus.gain.value = this.s.sound ? 0.7 : 0;
      // shared noise buffer
      const len = this.ctx.sampleRate; const nb = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = nb.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = nb;
      this.applyToggles();
      // A browser suspension during a spoken line may leave no new cue to call ensure().
      this.ctx.addEventListener('statechange', () => {
        if (!this.paused && (this.s.sound || this.s.music) && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
      });
      if (this.paused) this.ctx.suspend().catch(() => {});
      return true;
    } catch (e) { this.ctx = null; return false; }
  }
  setPaused(paused) {
    this.paused = paused;
    if (!this.ctx) return;
    const change = paused ? this.ctx.suspend() : this.ctx.resume();
    change.catch(() => {});
  }
  applyToggles() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.updateMusicLevel();
    this.sfxBus.gain.setTargetAtTime(this.s.sound ? 0.7 : 0, t, 0.02);
    if (this.s.music) this.startMusic(); else this.stopMusic();
  }
  setScene(name) { this.scene = name; }
  startMusic() {
    if (!this.ctx || this.running || !this.s.music) return;
    this.running = true; this.next = this.ctx.currentTime + 0.08;
    this.timer = setInterval(() => this.pump(), 25);
  }
  stopMusic() { this.running = false; clearInterval(this.timer); }
  pump() {
    const sc = SCENES[this.scene] || SCENES.menu;
    const now = this.ctx.currentTime;
    const interval = 60 / sc.bpm / 4;
    if (this.next < now - LOOKAHEAD) {
      const missed = Math.ceil((now - this.next) / interval);
      this.step = (this.step + missed) % (16 * 8);
      this.next += missed * interval;
    }
    while (this.next < now + LOOKAHEAD) {
      this.playStep(this.step, this.next, sc);
      this.next += interval; this.step = (this.step + 1) % (16 * 8);
    }
  }
  osc(type, freq, t, dur, vol, dest, { attack = 0.005, detune = 0, lp = 0 } = {}) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); o.detune.value = detune;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = o;
    if (lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; o.connect(f); node = f; }
    node.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
    return o;
  }
  noiseHit(t, dur, vol, hp, dest) {
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter();
    s.buffer = this.noiseBuf; f.type = 'highpass'; f.frequency.value = hp;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  playStep(step, t, sc) {
    const bar = (step >> 4) % 8, s = step & 15, step16 = 60 / sc.bpm / 4;
    const [root, minor] = BARS[bar]; const ch = triad(root, minor);
    const out = this.musicBus;
    // drums
    if (sc.kick && s % 4 === 0) {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
      g.gain.setValueAtTime(sc.kick * 0.9, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.22);
    }
    if (sc.snare && (s === 4 || s === 12)) { this.noiseHit(t, 0.14, sc.snare * 0.5, 1800, out); this.osc('triangle', 190, t, 0.1, sc.snare * 0.25, out); }
    if (sc.hat && (s % 2 === 1 || (this.scene === 'blitz' && s % 2 === 0))) this.noiseHit(t, 0.04, sc.hat * 0.16, 7000, out);
    // bass: driving eighths with octave bounce
    if (sc.bass && s % 2 === 0) {
      const oct = (s % 8 === 6) ? 12 : 0;
      this.osc('sawtooth', mtof(root - 12 + oct), t, step16 * 1.7, sc.bass * 0.22, out, { lp: 600 });
    }
    // arpeggio, pulse-ish via two detuned squares
    if (sc.arp) {
      const pat = [0, 1, 2, 1, 0, 1, 2, 1, 0, 1, 2, 1, 2, 1, 0, 1];
      const n = ch[pat[s]] + 24;
      this.osc('square', mtof(n), t, step16 * 1.4, sc.arp * 0.07, out, { lp: 2800 });
    }
    // pad on beat 1 of each bar
    if (sc.pad && s === 0) for (const n of ch) { this.osc('sawtooth', mtof(n + 12), t, step16 * 15, sc.pad * 0.035, out, { attack: 0.3, detune: -6, lp: 1200 }); this.osc('sawtooth', mtof(n + 12), t, step16 * 15, sc.pad * 0.035, out, { attack: 0.3, detune: 6, lp: 1200 }); }
    // lead
    const note = LEAD[bar][s];
    if (sc.lead && note) {
      const o = this.osc('square', mtof(note), t, step16 * 2.6, sc.lead * 0.13, out, { lp: 3600 });
      o.detune.setValueAtTime(0, t); o.detune.linearRampToValueAtTime(14, t + step16 * 2);
      this.osc('triangle', mtof(note + 12), t, step16 * 2, sc.lead * 0.05, out);
    }
  }

  // ---- sound effects ----
  tone(freq, dur = 0.12, type = 'triangle', vol = 0.3, delay = 0, slideTo = 0) {
    if (this.paused || !this.s.sound || !this.ensure()) return;
    const t = this.ctx.currentTime + delay;
    const o = this.osc(type, freq, t, dur, vol, this.sfxBus, { attack: 0.004 });
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  }
  noise(dur, vol, hp, delay = 0) { if (this.paused || !this.s.sound || !this.ensure()) return; this.noiseHit(this.ctx.currentTime + delay, dur, vol, hp, this.sfxBus); }
  key(n) { const sc = [0, 2, 4, 7, 9, 12, 14, 16]; this.tone(mtof(72 + sc[n % sc.length]), 0.07, 'square', 0.12); }
  back() { this.tone(300, 0.06, 'triangle', 0.15, 0, 200); }
  correct(combo = 1) {
    const base = 72 + Math.min(combo, 6);
    [0, 4, 7, 12].forEach((iv, i) => this.tone(mtof(base + iv), 0.2, 'square', 0.16, i * 0.065));
    this.tone(mtof(base + 24), 0.35, 'triangle', 0.14, 0.26);
  }
  launch() { this.noise(0.5, 0.25, 800); this.tone(180, 0.5, 'sawtooth', 0.12, 0, 900); }
  boom() { this.noise(0.4, 0.4, 300); this.tone(120, 0.3, 'sine', 0.35, 0, 40); }
  wrong() { this.tone(180, 0.28, 'sawtooth', 0.22, 0, 90); this.tone(170, 0.28, 'square', 0.12, 0.12, 80); }
  near() { this.tone(330, 0.12, 'triangle', 0.22); this.tone(262, 0.22, 'triangle', 0.22, 0.12); }
  combo() { [60, 64, 67, 72, 76].forEach((n, i) => this.tone(mtof(n + 12), 0.16, 'square', 0.15, i * 0.05)); }
  tick() { this.tone(900, 0.03, 'square', 0.08); }
  whoosh() { this.noise(0.3, 0.15, 2500); }
  levelUp() { [67, 72, 76, 79, 84, 88].forEach((n, i) => this.tone(mtof(n), 0.3, 'square', 0.17, i * 0.09)); this.tone(mtof(96), 0.7, 'triangle', 0.2, 0.55); }
  fanfare(perfect) {
    const seq = perfect ? [60, 64, 67, 72, 76, 79, 84] : [62, 66, 69, 74];
    seq.forEach((n, i) => this.tone(mtof(n + 12), 0.28, 'square', 0.16, i * 0.11));
  }
  unlock() { [72, 79, 84].forEach((n, i) => this.tone(mtof(n), 0.25, 'triangle', 0.2, i * 0.08)); }

  // ---------- Beat Chant engine (CHANNELS.md): grooves, hits, notes, all WebAudio ----------
  /** Seconds on the audio clock (or a performance clock when sound is off). */
  clock() { return this.ctx && this.s.sound ? this.ctx.currentTime : performance.now() / 1000; }
  chantOn() { return !this.paused && this.s.sound && this.ensure(); }
  setVoicePlaying(playing) { this.voicePlaying = playing; this.updateMusicLevel(); }
  updateMusicLevel() {
    const ducked = this.voicePlaying || this.drum?.bus;
    if (this.ctx) this.musicBus.gain.setTargetAtTime(this.s.music ? (ducked ? 0.06 : 0.34) : 0, this.ctx.currentTime, 0.08);
  }
  /** Start the drum loop and return beat zero on the audio clock, or null for silent visuals. */
  startDrums(bpm, groove, vol = 1, lead = 0) {
    this.stopDrums();
    if (!this.chantOn()) return null;
    const B = 60 / bpm, t0 = this.ctx.currentTime + LOOKAHEAD + lead * B;
    const bus = this.ctx.createGain();
    bus.connect(this.sfxBus);
    this.drum = { B, groove, vol, step: 0, next: t0, bus };
    this.updateMusicLevel();
    this.drumTimer = setInterval(() => this.pumpDrums(), 25);
    return t0;
  }
  pumpDrums() {
    const d = this.drum; if (!d) return;
    const G = { stomp: { k: [0, 4], s: [2, 6], h: [0, 1, 2, 3, 4, 5, 6, 7] }, skip: { k: [0, 3, 4], s: [2, 6], h: [0, 1, 2, 3, 4, 5, 6, 7], swing: 1 }, gallop: { k: [0, 3, 4, 7], s: [2, 6], h: [0, 2, 4, 6] } }[d.groove] || { k: [0, 4], s: [2, 6], h: [0, 2, 4, 6] };
    const now = this.ctx.currentTime;
    if (d.next < now - LOOKAHEAD) {
      const missed = Math.ceil((now - d.next) / (d.B / 2));
      d.step += missed;
      d.next += missed * d.B / 2;
    }
    while (d.next < now + LOOKAHEAD) {
      const s = d.step % 8; let t = d.next; if (G.swing && s % 2 === 1) t += 0.06;
      const out = d.bus;
      if (G.k.includes(s)) { const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(50, t + 0.12); g.gain.setValueAtTime(0.7 * d.vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18); o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.2); }
      if (G.s.includes(s)) this.bandNoise(t, 0.1, 0.35 * d.vol, 1800);
      if (G.h.includes(s)) this.noiseHit(t, 0.03, 0.07 * d.vol, 7000, out);
      d.next += d.B / 2; d.step++;
    }
  }
  stopDrums() {
    this.drum?.bus?.disconnect();
    clearInterval(this.drumTimer);
    this.drum = null;
    this.updateMusicLevel();
  }
  chantBus() { return this.drum?.bus || this.sfxBus; }
  bandNoise(t, dur, vol, freq) {
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter();
    s.buffer = this.noiseBuf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.chantBus()); s.start(t, Math.random() * 0.4); s.stop(t + dur + 0.02);
  }
  /** One note (MIDI) at clock time `t`; triangle, quick decay. */
  chantNote(midi, t, vol = 0.32, dur = 0.18, bus) { if (!this.chantOn()) return; this.osc('triangle', mtof(midi), t, dur, vol, bus || this.chantBus(), { attack: 0.004 }); }
  clap(t) { if (!this.chantOn()) return; const bus = this.chantBus(); this.noiseHit(t, 0.08, 0.35, 1500, bus); this.osc('sine', 110, t, 0.12, 0.35, bus); }
  click(t) { if (!this.chantOn()) return; this.osc('square', 800, t, 0.03, 0.16, this.chantBus(), { attack: 0.002 }); }
  /** Special-sound palette from CHANNELS.md. */
  hit(name, t, bus) {
    if (!name || !this.chantOn()) return;
    bus ||= this.chantBus();
    const c = this.ctx;
    const sweep = (type, f0, f1, dur, vol, f2) => { const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f2) { o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.5); o.frequency.exponentialRampToValueAtTime(f2, t + dur); } else o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.02); return o; };
    const lfo = (o, rate, depth, param = 'frequency') => { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = rate; lg.gain.value = depth; l.connect(lg); lg.connect(o[param]); l.start(t); l.stop(t + 1); };
    const filt = (type, f0, f1, dur, vol) => { const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noiseBuf; f.type = type; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f); f.connect(g); g.connect(bus); s.start(t, 0); s.stop(t + dur + 0.02); };
    switch (name) {
      case 'ding': this.osc('sine', 1320, t, 0.5, 0.25, bus); this.osc('sine', 1980, t, 0.5, 0.15, bus); break;
      case 'boing': { const o = sweep('sine', 600, 600, 0.35, 0.3); o.frequency.cancelScheduledValues(t); o.frequency.setValueAtTime(200, t); o.frequency.exponentialRampToValueAtTime(600, t + 0.17); o.frequency.exponentialRampToValueAtTime(300, t + 0.35); lfo(o, 12, 12); break; }
      case 'pop': sweep('sine', 600, 100, 0.06, 0.4); break;
      case 'boom': sweep('sine', 120, 40, 0.6, 0.5); filt('lowpass', 800, 100, 0.6, 0.4); break;
      case 'thud': sweep('sine', 90, 50, 0.15, 0.35); break;
      case 'click': this.osc('square', 800, t, 0.03, 0.16, bus, { attack: 0.002 }); break;
      case 'whoosh': filt('bandpass', 400, 3000, 0.4, 0.35); break;
      case 'hiss': { const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noiseBuf; f.type = 'highpass'; f.frequency.value = 5000; g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6); s.connect(f); f.connect(g); g.connect(bus); s.start(t); s.stop(t + 0.62); break; }
      case 'buzz': { const o = sweep('sawtooth', 520, 520, 0.35, 0.18); lfo(o, 30, 25); break; }
      case 'raspberry': { const o = c.createOscillator(), g = c.createGain(), l = c.createOscillator(), lg = c.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(50, t + 0.4); g.gain.setValueAtTime(0.3, t); l.frequency.value = 25; lg.gain.value = 0.25; l.connect(lg); lg.connect(g.gain); l.start(t); l.stop(t + 0.45); o.connect(g); g.connect(bus); o.start(t); o.stop(t + 0.45); break; }
      case 'honk': this.osc('square', 349, t, 0.25, 0.16, bus, { attack: 0.01 }); this.osc('square', 440, t, 0.25, 0.16, bus, { attack: 0.01 }); break;
      case 'splash': filt('lowpass', 4000, 300, 0.5, 0.4); sweep('sine', 600, 100, 0.06, 0.3); break;
      case 'clang': [523, 1317, 1830].forEach((f, i) => this.osc('sine', f, t, 0.4, 0.2 / (i + 1), bus)); break;
      case 'zap': sweep('sawtooth', 1200, 200, 0.15, 0.25); break;
      case 'scratch': { const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noiseBuf; f.type = 'bandpass'; f.frequency.setValueAtTime(800, t); f.frequency.exponentialRampToValueAtTime(2500, t + 0.1); f.frequency.exponentialRampToValueAtTime(800, t + 0.2); g.gain.setValueAtTime(0.3, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2); s.connect(f); f.connect(g); g.connect(bus); s.start(t); s.stop(t + 0.22); break; }
      case 'crank': [0, 0.09, 0.18].forEach((d) => this.osc('square', 60, t + d, 0.05, 0.3, bus, { attack: 0.002 })); break;
      default: break;
    }
  }
  // Typed notes carry into the reward even when the backing drums stop on the last letter.
  playChantLetter(note, hit) {
    const t = this.clock() + 0.01;
    this.chantNote(note, t, 0.35, 0.2, this.sfxBus);
    this.hit(hit, t, this.sfxBus);
  }
  stopMotif() { this.motifBus?.disconnect(); this.motifBus = null; }
  /** Schedule the reward motif and return its beat-zero time and audio tail. */
  playMotif(entry, bpm = entry.chant.bpm) {
    this.stopMotif();
    if (!this.chantOn()) return null;
    const bus = this.motifBus = this.ctx.createGain();
    bus.connect(this.sfxBus);
    const B = 60 / bpm, start = this.ctx.currentTime + 0.05;
    let t = start;
    for (const b of entry.chant.beats) {
      b.notes.forEach((n, i) => this.chantNote(n, t + (i * b.dur * B) / b.notes.length, 0.28, 0.16, bus));
      if (b.hit) this.hit(b.hit, t, bus);
      t += b.dur * B;
    }
    return { start, end: t + MOTIF_TAIL };
  }
  clearEffects() {
    if (!this.ctx) return;
    this.stopMotif();
    this.sfxBus.disconnect();
    this.sfxBus = this.ctx.createGain();
    this.sfxBus.gain.value = this.s.sound ? 0.7 : 0;
    this.sfxBus.connect(this.comp);
  }
}
