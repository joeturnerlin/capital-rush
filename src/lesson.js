// The three mnemonic channels from mnemonics/CHANNELS.md: Tall Tale (words), Letter Picture (eyes),
// Beat Chant (ears + fingers). Each ends with a small typing act. Rendered into #lesson.
import { M, SHARED } from './mnem.js';
import { shownCapital } from './data/capitals.js';
import { normalize } from './matcher.js';
import { voiceKey } from './voice.js';

const COLORS = ['#ff6fb0', '#2de2e6', '#ffd23f', '#7cff6b', '#b99bff'];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const frame = () => new Promise((r) => requestAnimationFrame(r));

export function createLessons(env) {
  const { $, audio, fx, input } = env;
  const root = () => $('#lesson');
  const K = () => (env.fast ? 0.12 : 1);
  const step = async (ms) => { if (env.skipped()) return; await env.wait(ms * K()); };

  // ---- helpers shared by the channels ----
  const flatIdx = (m) => { const out = []; m.chunks.forEach((w, wi) => w.forEach((t, ci) => out.push({ t, wi, ci, i: out.length }))); return out; };
  const colorOf = (i) => COLORS[i % COLORS.length];
  const head = (name, n, total) => { root().innerHTML = `<div class="ls-head"><span class="ls-chan">${esc(name)}</span><span class="ls-step">channel ${n} of ${total}</span><button type="button" class="ls-skip" data-key=" "><kbd>Space</kbd> skip ahead</button></div><div class="ls-body" id="ls-body"></div>`; return $('#ls-body'); };
  const awaiting = (v) => { if (v) root().dataset.await = v; else delete root().dataset.await; };
  const shake = (el) => { el.classList.remove('shk'); void el.offsetWidth; el.classList.add('shk'); };
  // Recorded ElevenLabs lines (audio/voice/, see scripts/make-voice.mjs) play through the game's audio
  // context; any line without a recording falls back to the browser's speech voice.
  let voiceIndex = null, voiceSrc = null; const voiceBufs = new Map();
  const loadVoiceIndex = () => voiceIndex || (voiceIndex = fetch('audio/voice/index.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})));
  async function playRecorded(text, lang) {
    const file = (await loadVoiceIndex())[voiceKey(text, lang)];
    if (!file || !audio.ensure()) return false;
    try {
      let buf = voiceBufs.get(file);
      if (!buf) { buf = await audio.ctx.decodeAudioData(await (await fetch('audio/voice/' + file)).arrayBuffer()); voiceBufs.set(file, buf); }
      if (!audio.s.sound) return true;
      quiet();
      return await new Promise((res) => {
        const src = audio.ctx.createBufferSource(); src.buffer = buf; src.connect(audio.master);
        src.onended = () => { if (voiceSrc === src) voiceSrc = null; res(true); };
        voiceSrc = src; src.start();
        setTimeout(() => res(true), env.fast ? 300 : buf.duration * 1000 + 400);
      });
    } catch (e) { return false; }
  }
  const speak = (text, lang = 'en-US', rate = 1.05) => new Promise(async (res) => {
    if (!audio.s.sound) { res(); return; }
    if (await playRecorded(text, lang)) { res(); return; }
    if (!('speechSynthesis' in window)) { res(); return; }
    try {
      const u = new SpeechSynthesisUtterance(text); u.lang = lang; u.rate = rate;
      const v = speechSynthesis.getVoices().find((x) => x.lang === lang) || speechSynthesis.getVoices().find((x) => x.lang.startsWith(lang.slice(0, 2)));
      if (v) u.voice = v;
      u.onend = () => res(); u.onerror = () => res(); speechSynthesis.cancel(); speechSynthesis.speak(u);
      setTimeout(res, env.fast ? 300 : 6000);
    } catch (e) { res(); }
  });
  function quiet() { try { if (voiceSrc) { voiceSrc.onended = null; voiceSrc.stop(); voiceSrc = null; } } catch (e) { /* already stopped */ } try { speechSynthesis.cancel(); } catch (e) { /* no voice */ } }
  /** Per-letter expectations for gated typing. */
  const gate = (fn) => env.setKeyGate(fn);

  // ================= CHANNEL 1: TALL TALE =================
  async function tallTale(c, m, n, total) {
    const body = head('TALL TALE', n, total);
    const flat = flatIdx(m);
    body.innerHTML = '<div class="story-line" id="sl"></div><div class="tray" id="tray"></div><div class="true-chip" id="tchip" hidden></div>';
    const sl = $('#sl'), tray = $('#tray');
    // tray groups per word
    tray.innerHTML = m.chunks.map((w, wi) => `<div class="tw" data-w="${wi}"></div>`).join('');
    const bd = $('#map-city'); bd.className = 'map-badge cue'; bd.textContent = m.story.countryCue;
    // build story spans
    const spans = []; let chunkN = 0;
    for (const s of m.story.segments) {
      if (s.k === 'plain') { for (const tok of s.t.split(/(\s+)/)) { if (!tok) continue; const sp = document.createElement('span'); sp.className = 'sw plain'; sp.textContent = tok; sl.appendChild(sp); spans.push({ sp, space: !tok.trim() }); } }
      else {
        const sp = document.createElement('span'); sp.className = `sw k-${s.k}`; sp.textContent = s.t;
        if (s.k !== 'country') { sp.style.setProperty('--c', colorOf(chunkN)); sp.dataset.chunk = chunkN; chunkN++; } else sp.style.setProperty('--c', '#ffe27a');
        sl.appendChild(sp); spans.push({ sp, k: s.k, chunk: s.k === 'country' ? -1 : chunkN - 1 });
      }
    }
    env.lessonAnim(true);
    await step(800);
    if (!env.skipped()) bd.textContent = '';
    if (audio.s.sound) speak(m.story.say, 'en-US', 1.05);
    const tiles = [];
    const addTile = (idx, from) => {
      const f = flat[idx] || { t: from.textContent, wi: m.chunks.length - 1, i: idx };
      const tile = document.createElement('div'); tile.className = 'ltile'; tile.textContent = f.t; tile.style.setProperty('--c', colorOf(idx));
      tray.querySelector(`.tw[data-w="${f.wi}"]`).appendChild(tile); tiles.push(tile);
      if (!env.skipped()) { const a = from.getBoundingClientRect(), b = tile.getBoundingClientRect(); tile.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(.6)`, opacity: 0.2 }, { transform: 'none', opacity: 1 }], { duration: 350 * K(), easing: 'ease-out' }); audio.tick(); }
    };
    for (const s of spans) {
      s.sp.classList.add('in');
      if (s.chunk >= 0 && s.k) addTile(s.chunk, s.sp);
      if (!s.space && !env.skipped()) await env.wait(180 * K());
    }
    // any chunk that the story did not tile (data mismatch): complete the tray from the chunk list
    for (let i = tiles.length; i < flat.length; i++) addTile(i, sl);
    await step(600);
    tray.classList.add('closed'); await step(350); tray.classList.add('flash'); audio.unlock();
    if (m.story.fact) { const t = $('#tchip'); t.hidden = false; t.innerHTML = `<b>TRUE</b> ${esc(m.story.fact)}`; await step(1800); }
    if (m.bonus) { const t = $('#tchip'); t.hidden = false; t.innerHTML = `<b>BONUS</b> ${esc(m.bonus.line)}`; await step(1800); }
    env.lessonAnim(false); quiet();
    await rebuild(c, m, body);
  }

  async function rebuild(c, m, body) {
    const flat = flatIdx(m); $('#tchip').hidden = true;
    const order = flat.map((f) => f.i);
    const pool = env.shuffle(order);
    if (pool.length > 1 && pool.every((v, i) => v === i)) pool.push(pool.shift());
    body.insertAdjacentHTML('beforeend', `<div class="rb-msg" id="rbmsg">Rebuild it! <span class="kb-only">Press the number of</span><span class="touch-only">Tap</span> the next chunk.</div><div class="pool" id="pool">${pool.map((idx, pos) => `<button type="button" class="rb" data-pos="${pos}" data-want="${idx}" style="--c:${colorOf(idx)}"><kbd>${pos + 1}</kbd>${esc(flat[idx].t)}</button>`).join('')}</div>`);
    $('#tray').classList.remove('closed', 'flash'); $('#tray').innerHTML = m.chunks.map((w, wi) => `<div class="tw" data-w="${wi}">${w.map((t, ci) => `<div class="ltile slot" data-slot="${flat.find((f) => f.wi === wi && f.ci === ci).i}"></div>`).join('')}</div>`).join('');
    let next = 0; awaiting('rebuild');
    const choose = (pos) => {
      const b = $(`.rb[data-pos="${pos}"]`); if (!b || b.disabled) return;
      if (normalize(flat[+b.dataset.want].t) === normalize(flat[next].t)) {
        const slot = $(`.slot[data-slot="${next}"]`); slot.textContent = flat[next].t; slot.style.setProperty('--c', colorOf(next)); slot.classList.add('filled');
        b.disabled = true; next++; audio.key(next); fx.burst(...centerOf(slot), { n: 10, speed: 220 });
        if (next === flat.length) done();
      } else { shake(b); audio.wrong(); }
    };
    let finish; const fin = new Promise((r) => { finish = r; });
    const done = () => { $('#tray').classList.add('closed', 'flash'); audio.unlock(); finish(); };
    gate((e) => { if (e.key >= '1' && e.key <= '9') { choose(+e.key - 1); return true; } return e.key.length === 1; });
    $('#pool').onclick = (e) => { const b = e.target.closest('.rb'); if (b) choose(+b.dataset.pos); };
    await env.waitGate(fin);
    gate(null); awaiting(null);
    $('#rbmsg').textContent = 'Now type the whole capital once:'; $('#pool').style.display = 'none';
    await typeWhole(c);
  }
  const centerOf = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };

  async function typeWhole(c) { awaiting('type'); env.setPrompt('Type the whole capital once to lock this channel in:'); await env.typeWhole(c); awaiting(null); }

  // ================= CHANNEL 2: LETTER PICTURE =================
  function buildPicture(m, { arts = true, plain = false } = {}) {
    const cap = m.capital, words = cap.split(' '), flat = flatIdx(m);
    const el = document.createElement('div'); el.className = 'pic';
    el.innerHTML = `<div class="backdrop">${m.picture.backdrop.map((e, i) => `<span style="--i:${i}">${e}</span>`).join('')}</div><div class="pic-word"></div><div class="pic-cap" hidden>${esc(m.picture.caption)}</div>`;
    const pw = el.querySelector('.pic-word');
    const holeLetters = [];
    words.forEach((w, wi) => {
      const wEl = document.createElement('div'); wEl.className = 'pwd'; pw.appendChild(wEl);
      // chunk index per letter
      const chunkIdxOfLetter = []; flat.filter((f) => f.wi === wi).forEach((f) => { for (let k = 0; k < f.t.length; k++) chunkIdxOfLetter.push(f.i); });
      const items = (m.picture.letterArt || []).filter((a) => a.word === wi).sort((a, b) => a.start - b.start);
      let pos = 0;
      const mk = (ch, ci) => { const s = document.createElement('span'); s.className = 'pl'; s.textContent = ch; s.style.setProperty('--c', plain ? '#fff' : colorOf(chunkIdxOfLetter[ci] ?? 0)); return s; };
      for (const a of items) {
        if (a.start < pos) continue;
        for (; pos < a.start; pos++) wEl.appendChild(mk(w[pos], pos));
        const g = document.createElement('span'); g.className = 'ag'; g.dataset.motion = a.motion; g.dataset.letters = a.letters;
        for (let k = 0; k < a.len; k++, pos++) { const s = mk(w[pos], pos); s.style.setProperty('--n', k); g.appendChild(s); holeLetters.push(s); }
        const art = document.createElement('span'); art.className = 'art' + (a.motion === 'drip' ? ' below' : ''); art.textContent = a.emoji; art.title = a.becomes; g.appendChild(art);
        if (!arts) art.hidden = true; wEl.appendChild(g);
      }
      for (; pos < w.length; pos++) wEl.appendChild(mk(w[pos], pos));
    });
    el.dataset.size = Math.max(...words.map((w) => w.length)) > 9 ? 'm' : 'l';
    return { el, holeLetters };
  }
  async function pictureChannel(c, m, n, total) {
    const body = head('LETTER PICTURE', n, total);
    const { el, holeLetters } = buildPicture(m); body.appendChild(el);
    const bd = $('#map-city'); bd.textContent = '';
    env.lessonAnim(true);
    await step(500); el.classList.add('show-backdrop'); await step(500);
    el.classList.add('dim-others');
    for (const g of el.querySelectorAll('.ag')) { g.classList.add('on'); audio.tick(); await step(700); }
    el.querySelector('.pic-cap').hidden = false; el.classList.add('captioned'); await step(2000);
    env.lessonAnim(false);
    // Fill the holes
    const holes = holeLetters; el.classList.remove('dim-others');
    holes.forEach((h) => { h.dataset.ch = h.textContent; h.textContent = ''; h.classList.add('hole'); });
    const expected = holes.map((h) => normalize(h.dataset.ch));
    root().dataset.holes = expected.join('');
    body.insertAdjacentHTML('beforeend', '<div class="rb-msg" id="fillmsg">Fill the holes: type only the missing letters.</div>');
    let k = 0; awaiting('fill'); holes[0].classList.add('cur');
    let finish; const fin = new Promise((r) => { finish = r; });
    gate((e) => {
      if (e.key.length !== 1) return false;
      if (e.key === ' ' || k >= holes.length) return true;
      if (normalize(e.key) === expected[k]) {
        const h = holes[k]; h.textContent = h.dataset.ch; h.classList.remove('hole', 'cur'); h.classList.add('filled'); audio.key(k + 3); fx.burst(...centerOf(h), { n: 8, speed: 200 });
        k++; if (k === holes.length) finish(); else holes[k].classList.add('cur');
      } else { shake(holes[k]); audio.wrong(); }
      return true;
    });
    await env.waitGate(fin);
    gate(null); awaiting(null); delete root().dataset.holes;
    el.classList.add('flash'); audio.unlock();
    $('#fillmsg').textContent = 'Now type the whole capital once:';
    await typeWhole(c);
  }

  // ================= CHANNEL 3: BEAT CHANT =================
  async function chantChannel(c, m, n, total) {
    const guard = env.checkpoint();
    const body = head('BEAT CHANT', n, total);
    const ch = m.chant; const flat = flatIdx(m);
    body.innerHTML = `<div class="chant-msg" id="cmsg">Listen...</div><div class="call-row" id="crow">${ch.call.map((x, i) => `<span class="ctile" data-i="${i}">${esc(x.syl)}</span>`).join('')}</div><div class="resp-row" id="rrow">${ch.beats.map((b, i) => `<div class="rtile" data-i="${i}" style="--c:${colorOf(i)}"><b>${esc(b.chunk)}</b><small>${esc(b.cue)}</small></div>`).join('')}</div>`;
    const msg = $('#cmsg'), bpmEff = ch.bpm / K(), B = 60 / bpmEff;
    const callSum = ch.call.reduce((a, x) => a + x.dur, 0), respSum = ch.beats.reduce((a, b) => a + b.dur, 0);
    const callBeats = callSum <= 2 ? 2 : 4, respBeats = Math.ceil(respSum / 2) * 2; const passBeats = callBeats + respBeats;
    env.lessonAnim(true);
    // 1. listen
    $('#map-city').textContent = '';
    if (audio.s.sound && !env.skipped()) { await speak(c.en, 'en-US', 1); await speak(shownCapital(c), ch.lang, 0.85); } else await step(1200);
    quiet();
    guard();
    // 2-6. count-in, call/response passes, ghost pass
    const cEl = (i) => $(`.ctile[data-i="${i}"]`), rEl = (i) => $(`.rtile[data-i="${i}"]`);
    const light = (el, on) => el && el.classList.toggle('lit', on);
    let skipped = false;
    const t0 = audio.startDrums(bpmEff, ch.groove, 0.8, 4);
    const vis0 = env.playClock() + (t0 - audio.clock()) * 1000;
    const atBeat = (b) => vis0 + b * B * 1000;
    for (let i = 0; i < 4; i++) audio.click(t0 - (4 - i) * B);
    msg.textContent = 'Count in... 1 2 3 4';
    async function mark(beat, fn) {
      while (true) {
        guard();
        if (env.skipped()) { skipped = true; return; }
        if (!env.paused() && env.playClock() >= atBeat(beat) - 6) break;
        await frame();
      }
      fn();
    }
    await mark(0, () => {});
    for (let p = 0; p < 3 && !skipped; p++) {
      const ps = p * passBeats; const ghost = p === 2;
      msg.textContent = p === 0 ? 'Call...' : p === 1 ? 'Shout it with the beat!' : 'Ghost pass: say the chunks from memory!';
      $('#rrow').classList.toggle('ghost', ghost);
      // schedule audio for this pass up front, exact on the audio clock
      let cb = 0; for (const x of ch.call) { audio.clap(t0 + (ps + cb) * B); cb += x.dur; }
      let rb = callBeats; for (const b of ch.beats) {
        b.notes.forEach((nt, i) => audio.chantNote(nt, t0 + (ps + rb + (i * b.dur) / b.notes.length) * B));
        if (b.hit) audio.hit(b.hit, t0 + (ps + rb) * B); rb += b.dur;
      }
      cb = 0; for (let i = 0; i < ch.call.length && !skipped; i++) { await mark(ps + cb, () => { light(cEl(i), true); }); await mark(ps + cb + ch.call[i].dur * 0.9, () => light(cEl(i), false)); cb += ch.call[i].dur; }
      rb = callBeats; for (let i = 0; i < ch.beats.length && !skipped; i++) { await mark(ps + rb, () => { light(rEl(i), true); rEl(i).classList.add('hop'); }); await mark(ps + rb + ch.beats[i].dur * 0.9, () => { light(rEl(i), false); rEl(i).classList.remove('hop'); }); rb += ch.beats[i].dur; }
      await mark(ps + passBeats - 0.05, () => {});
    }
    guard();
    audio.stopDrums(); env.lessonAnim(false); env.skipClear();
    $('#rrow').classList.remove('ghost');
    root().querySelectorAll('.lit, .hop').forEach((tile) => tile.classList.remove('lit', 'hop'));
    // 7. shout
    msg.textContent = `Shout it: ${ch.shout}`;
    if (audio.s.sound) await speak(ch.shout, 'en-US', 1.1); else await step(900);
    quiet(); guard();
    // 8. play it
    msg.textContent = 'Play it! Type the capital: every right letter plays the tune.';
    $('#rrow').classList.add('playit');
    const cap = [...shownCapital(c)]; const exp = [];
    // expected letters with chunk bookkeeping (capital string comes from the answer key's display form)
    const mc = m.capital; let ci = 0;
    const chunkOfLetter = []; flat.forEach((f) => { for (let k = 0; k < f.t.length; k++) chunkOfLetter.push({ f: f.i, k, len: f.t.length }); });
    let li = 0; for (const chr of [...mc]) { if (chr === ' ') exp.push({ sp: true, ch: ' ' }); else { exp.push({ ch: chr, ...chunkOfLetter[li] }); li++; } }
    void cap; void ci;
    let pos = 0; input.value = ''; awaiting('play');
    const drumT = audio.startDrums(bpmEff, ch.groove, 0.25, 0); void drumT;
    let finish; const fin = new Promise((r) => { finish = r; });
    gate((e) => {
      if (e.key.length !== 1) return false;
      if (e.key === ' ') { audio.hit('thud', audio.clock() + 0.01); return true; }
      while (exp[pos] && exp[pos].sp) { input.value += ' '; pos++; }
      const w = exp[pos]; if (!w) return true;
      if (normalize(e.key) === normalize(w.ch)) {
        const b = ch.beats[w.f]; const noteIdx = Math.min(b.notes.length - 1, Math.floor((w.k / w.len) * b.notes.length));
        audio.chantNote(b.notes[noteIdx], audio.clock() + 0.01, 0.35, 0.2); if (w.k === 0 && b.hit) audio.hit(b.hit, audio.clock() + 0.01);
        input.value += w.ch; pos++;
        const t = rEl(w.f); t.classList.add('hop', 'lit'); setTimeout(() => t.classList.remove('hop', 'lit'), 220 * Math.max(0.3, K() * 3));
        fx.burst(...centerOf(t), { n: 6, speed: 220 });
        if (pos >= exp.length) finish();
      } else { audio.hit('thud', audio.clock() + 0.01); shake(rEl(w.f)); }
      return true;
    });
    await env.waitGate(fin);
    gate(null); awaiting(null);
    audio.stopDrums(); input.value = '';
    msg.textContent = 'Here is your tune!';
    audio.playMotif(m); $('#rrow').classList.add('reward'); for (let i = 0; i < ch.beats.length; i++) { light(rEl(i), true); await env.wait(Math.max(0.12, ch.beats[i].dur * B * 0.9) * 1000 * K()); light(rEl(i), false); }
    $('#rrow').classList.remove('playit', 'reward');
  }

  // ================= shared-hook card (first meeting) =================
  async function sharedCard(c, m, seenShared) {
    const groups = Object.entries(SHARED).filter(([k, g]) => g.countries.includes(c.en) && !seenShared[k]);
    for (const [k, g] of groups) {
      root().innerHTML = `<div class="shared"><div class="shared-t">${esc(g.title)}</div><div class="shared-l">${esc(g.line)}</div><div class="shared-k"><button type="button" data-key="Enter"><kbd>Enter</kbd> got it</button></div></div>`;
      awaiting('shared'); env.lessonAnim(true);
      await env.waitKey();
      seenShared[k] = true;
      awaiting(null); env.lessonAnim(false);
    }
    return groups.length > 0;
  }

  /** Full first-meeting lesson. short = story channel only (used inside missions). */
  async function run(c, { short = false, seenShared = {} } = {}) {
    const m = M[c.id]; root().hidden = false; env.skipClear();
    await sharedCard(c, m, seenShared);
    const total = short ? 1 : 3;
    await tallTale(c, m, 1, total);
    if (!short) { env.skipClear(); await pictureChannel(c, m, 2, total); env.skipClear(); await chantChannel(c, m, 3, total); }
    env.skipClear(); root().hidden = true; root().innerHTML = '';
  }

  /** Drill hint (level 1: backdrop + caption only; level 2: the whole picture). */
  function pictureHint(c, level, into) {
    const m = M[c.id]; const { el } = buildPicture(m, { arts: level >= 2 });
    el.classList.add('show-backdrop', 'static'); if (level >= 2) el.classList.add('captioned', 'dim-others'); else el.classList.add('hidewords');
    el.querySelector('.pic-cap').hidden = false;
    if (level >= 2) el.querySelectorAll('.ag').forEach((g) => g.classList.add('on'));
    into.innerHTML = ''; into.appendChild(el); into.hidden = false;
  }
  /**
   * In-question hint that never gives the whole word away (player feedback: "the hints give away the entire thing").
   * level 0: blank tiles only (how many letters, where the spaces are). Free, shown automatically.
   * level 1: + the first letter of each word.
   * level 2: + the tricky letters with their picture art, capped so at most half the letters show.
   * No caption: the captions spell the answer out ("SUgar + CREam = SUCRE").
   */
  function letterHint(c, level, into) {
    const m = M[c.id]; const { el } = buildPicture(m, { arts: level >= 2 });
    el.classList.add('show-backdrop', 'static');
    const words = el.querySelectorAll('.pwd');
    const total = el.querySelectorAll('.pl').length, cap = Math.floor(total / 2);
    const keep = new Set();
    if (level >= 1) words.forEach((w) => { const first = w.querySelector('.pl'); if (first) keep.add(first); });
    if (level >= 2) {
      for (const g of el.querySelectorAll('.ag')) {
        const ls = [...g.querySelectorAll('.pl')].filter((l) => !keep.has(l));
        if (keep.size + ls.length > cap) { g.querySelector('.art').hidden = true; continue; }
        ls.forEach((l) => keep.add(l)); g.classList.add('on');
      }
    }
    el.querySelectorAll('.ag:not(.on) .art').forEach((a) => { a.hidden = true; });
    el.querySelectorAll('.pl').forEach((l) => { if (!keep.has(l)) { l.textContent = ''; l.classList.add('blank'); } });
    into.innerHTML = ''; into.appendChild(el); into.hidden = false;
  }
  const hide = () => { root().hidden = true; root().innerHTML = ''; delete root().dataset.holes; awaiting(null); gate(null); env.lessonAnim(false); env.skipClear(); audio.stopDrums(); quiet(); };
  return { run, pictureHint, letterHint, hide };
}
