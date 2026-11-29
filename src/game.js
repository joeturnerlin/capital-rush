// Game flows: Learn, Mission (practice), Blitz, Wednesday Test, Passport. DOM + async flows.
import { COUNTRIES, shownCapital } from './data/capitals.js';
import { M, chunkList } from './mnem.js';
import { createLessons } from './lesson.js';
import { grade, markDisplay, markTyped, normalize } from './matcher.js';
import { review, pickNext, answerScore, comboMultiplier, mastery } from './scheduler.js';
import * as store from './store.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const byId = Object.fromEntries(COUNTRIES.map((c) => [c.id, c]));
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
// Same test main.js uses for html.touch (computed here because this module runs before main.js's body).
const TOUCH = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1;
// Key hint bar. On touch screens only the Hint button shows (Return on the keyboard sends).
const KEYS_BASIC = '<span class="kb-only"><kbd>Enter</kbd> send <kbd>Esc</kbd> pause</span>';
const KEYS_HINT = '<span class="kb-only"><kbd>Enter</kbd> send</span> <span class="hint-btn" data-key="Tab"><kbd>Tab</kbd> hint</span> <span class="kb-only"><kbd>Esc</kbd> pause</span>';
const HARD = Object.fromEntries(COUNTRIES.filter((c) => c.hard).map((c) => [c.id, true]));
const HUES = ['#ff3d9a', '#1fb5c9', '#8a5cff', '#ff8a3d', '#2ec27e', '#e0a000'];
class Abort extends Error {}
class TimeUp extends Error {}

export function createGame({ audio, fx, maps, fast = false }) {
  const S = store.state;
  const input = $('#answer'), qcard = $('#qcard');
  let screen = 'menu', sid = 0, paused = false, waiter = null, waitT = null, hintHandler = null, sel = 0, resultsActions = {}, confirmOpen = false;
  let q = { t: 0, timing: false, hint: false, combo: 1 };
  let autoHint = null, keyGate = null, lessonAnimOn = false, lessonSkip = false, lessonSid = 0;
  const aborters = [];
  let run = null; // current session info
  let scoreShown = 0, scoreTarget = 0;
  let ambient = 4;

  // ---------- helpers ----------
  const skin = () => store.SKINS.find((s) => s.id === S.skin) || store.SKINS[0];
  const card = (id) => S.cards[id];
  const setCard = (id, c) => { S.cards[id] = c; };

  function show(name) {
    screen = name; $('#banner').classList.remove('go');
    document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === 's-' + name));
    if (name === 'menu' || name === 'passport' || name === 'results') audio.setScene('menu');
    if (name !== 'play') input.blur();
    refreshHud();
  }
  function refreshHud() {
    const r = store.rankInfo();
    $('#rank-name').textContent = r.name; $('#rank-badge').textContent = r.i + 1;
    $('#xp-fill').style.width = Math.round(r.pct * 100) + '%';
    $('#xp-text').textContent = r.next ? `${S.xp} / ${store.RANKS[r.i + 1].xp} XP` : `${S.xp} XP MAX`;
    $('#ready-pct').textContent = store.readiness() + '%';
    $('#btn-music').setAttribute('aria-pressed', String(audio.s.music));
    $('#btn-sound').setAttribute('aria-pressed', String(audio.s.sound));
    $('#p-music').textContent = audio.s.music ? 'on' : 'off'; $('#p-sound').textContent = audio.s.sound ? 'on' : 'off';
  }
  function banner(text, color = '#fff', ms = 1600) {
    const b = $('#banner'); b.textContent = text; b.style.color = color; b.classList.remove('go'); void b.offsetWidth; b.classList.add('go');
  }
  const refocus = () => { if (screen === 'play' && !paused && !confirmOpen) input.focus({ preventScroll: true }); };

  // ---------- waiting primitives ----------
  function resolveWaiter(v) { delete qcard.dataset.ready; const w = waiter; waiter = null; if (waitT) waitT.left = 0; waitT = null; w && w(v); }
  const nextSubmit = () => new Promise((res) => { waiter = res; qcard.dataset.ready = '1'; });
  async function wait(ms, { skippable = true } = {}) {
    const mine = sid;
    await new Promise((res) => {
      const t = { left: (fast ? ms * 0.12 : ms) / 1000, res: () => res(undefined) };
      delays.push(t);
      waiter = skippable ? () => { t.left = 0; } : null; waitT = t;
    });
    if (sid !== mine) throw new Abort();
  }
  const delays = [];
  const guard = (r, mySid) => { if (sid !== mySid || (r && r.abort)) throw new Abort(); if (r && r.timeup) throw new TimeUp(); };
  function abortAll() { sid++; aborters.splice(0).forEach((f) => f()); lessons && lessons.hide(); resolveWaiter({ abort: true }); delays.splice(0).forEach((d) => d.res()); paused = false; $('#pause').hidden = true; }

  // ---------- per-frame ----------
  function tick(dt) {
    for (let i = delays.length - 1; i >= 0; i--) { if (!paused) delays[i].left -= dt; if (delays[i].left <= 0) { const d = delays.splice(i, 1)[0]; d.res(); } }
    if (screen === 'menu') { ambient -= dt; if (ambient <= 0 && !maps.menu.rocket) { ambient = 3.5 + Math.random() * 2; ambientRocket(); } }
    if (screen !== 'play' || paused) return;
    if (q.timing) {
      q.t += dt;
      if (autoHint && !autoHint.done && !q.hintLevel && q.t > 4 && !input.value) { autoHint.done = true; lessons.letterHint(autoHint.c, 0, $('#reveal')); }
      if (run && run.kind === 'test') $('#timer').textContent = fmtClock(run.elapsed + q.t);
      else {
        const frac = Math.max(0, 1 - q.t / 20);
        $('#fuel').style.width = (frac * 100).toFixed(1) + '%'; $('#fuel').classList.toggle('low', frac < 0.35);
        $('#fuel-pts').textContent = '+' + answerScore(q.t, { usedHint: q.hint, combo: q.combo });
        $('#timer').textContent = q.t.toFixed(1) + 's';
      }
    }
    if (run && run.kind === 'blitz' && run.live) {
      run.left -= dt; const l = Math.max(0, run.left);
      const el = $('#q-count'); el.textContent = Math.ceil(l) + 's left'; el.style.color = l < 10 ? '#ff5a6e' : '';
      if (run.left <= 0) { run.live = false; resolveWaiter({ timeup: true }); delays.splice(0).forEach((d) => d.res()); }
    }
    if (scoreShown !== scoreTarget) {
      scoreShown += Math.max(1, Math.round((scoreTarget - scoreShown) * Math.min(1, dt * 10)));
      if (scoreShown > scoreTarget) scoreShown = scoreTarget;
      $('#score').textContent = scoreShown.toLocaleString('en-US');
    }
  }
  const fmtClock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  // ---------- rendering pieces ----------
  const tiles = (marks) => marks.map((m) => `<span class="tile ${m.state}">${m.state === 'sp' ? '' : esc(m.ch.toUpperCase())}</span>`).join('');
  const CCOL = ['#ff6fb0', '#2de2e6', '#ffd23f', '#7cff6b', '#b99bff'];
  /** Tall Tale line with the spelling chunks colored (used as the memory cue after answers). */
  function storyHtml(m) {
    let n = 0;
    return `<div class="story">${m.story.segments.map((s) => (s.k === 'chunk' || s.k === 'trap' ? `<b class="sc" style="--c:${CCOL[n++ % 5]}">${esc(s.t)}</b>` : esc(s.t))).join('')}</div>`;
  }
  function showPictureHint(c, level) { lessons.pictureHint(c, level, $('#reveal')); }
  const afterCap = (c, label) => `<div class="after-cap"><small>${esc(label)}</small>${esc(shownCapital(c))}</div>`;
  const hideReveal = () => { $('#reveal').hidden = true; $('#reveal').innerHTML = ''; };
  // On small screens the card scrolls; keep fresh feedback in view (below the answer box).
  const setFeedback = (html) => { $('#feedback').innerHTML = html; if (html && qcard.scrollHeight > qcard.clientHeight) qcard.scrollTop = qcard.scrollHeight; };
  function setDots(total, now, results = []) {
    const d = $('#q-dots');
    if (d.children.length !== total) d.innerHTML = '<i></i>'.repeat(total);
    [...d.children].forEach((el, i) => { el.className = i === now ? 'now' : results[i] || ''; });
  }
  function missHtml(c, g, text, title) {
    const target = g.kind === 'near' ? g.target : shownCapital(c);
    const typedRow = g.kind === 'near' ? tiles(markTyped(text, g.ops)) : tiles(markTyped(text, []));
    const corrRow = g.kind === 'near' ? tiles(markDisplay(target, g.ops)) : tiles([...target].map((ch) => ({ ch, state: ch === ' ' ? 'sp' : '' })));
    const head = title || (g.kind === 'near' ? 'So close!' : 'Not quite');
    const cls = g.kind === 'near' ? 'near' : 'bad';
    const tips = g.kind === 'near' ? `<div class="tip">${g.messages.map((m) => `<div>${esc(m)}</div>`).join('')}</div>` : `<div class="tip">The capital of ${esc(c.es)} is <b>${esc(shownCapital(c))}</b>.</div>`;
    return `<div class="${target.length > 11 ? 'fb-long' : ''}"><div class="fb-title ${cls}">${head}</div><div class="row"><span class="lbl">You typed</span>${typedRow}</div><div class="row big"><span class="lbl">Correct</span>${corrRow}</div>${tips}</div>`;
  }

  function setupQuestion(c, cfg) {
    const f = $('#flag'); f.textContent = c.flag; f.style.animation = 'none'; void f.offsetWidth; f.style.animation = '';
    $('#country-es').textContent = c.es; $('#country-en').textContent = c.es.toLowerCase() === c.en.toLowerCase() ? '' : c.en;
    qcard.dataset.id = c.id; qcard.classList.remove('good', 'bad', 'fixing');
    maps.play.setFocus(c); $('#map-city').textContent = ''; $('#map-city').className = 'map-badge';
    $('#q-prompt').textContent = cfg.prompt || 'What is the capital?';
    lessons.hide(); hideReveal();
    setFeedback(cfg.feedback || '');
    input.value = ''; input.className = ''; input.placeholder = cfg.placeholder || 'type the capital...';
    q = { t: 0, timing: !!cfg.timing, hint: false, combo: cfg.combo || 1 }; qcard.scrollTop = 0;
    $('#keyhints').innerHTML = cfg.keys || KEYS_BASIC;
    refocus();
  }
  function setMeters(mode) {
    const m = $('#meters'); m.classList.remove('hide');
    const show = (sel, on) => { $(sel).style.display = on ? '' : 'none'; };
    show('.score', mode === 'score'); show('.fuelwrap', mode === 'score' || mode === 'clock'); show('.combo', mode === 'score');
    $('.fuel').style.display = mode === 'score' ? '' : 'none'; $('#fuel-pts').style.display = mode === 'score' ? '' : 'none';
    $('.fuel-lbl').style.justifyContent = mode === 'score' ? 'space-between' : 'flex-start';
    if (mode === 'none') m.classList.add('hide');
    $('.meters').style.display = mode === 'none' ? 'none' : '';
    $('#meters').style.gridTemplateColumns = mode === 'score' ? 'auto 1fr auto' : '1fr';
    $('#timer').style.fontSize = mode === 'clock' ? '28px' : '';
  }
  function updateCombo() {
    const mult = comboMultiplier(run.streak); $('#combo-x').textContent = 'x' + mult; $('#streak').textContent = run.streak + ' streak';
    $('#combo').classList.toggle('hot', run.streak >= 3);
  }

  // ---------- typing juice ----------
  const mctx = document.createElement('canvas').getContext('2d');
  function caretXY() {
    const cs = getComputedStyle(input); mctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const ls = parseFloat(cs.letterSpacing) || 0; const w = mctx.measureText(input.value).width + ls * input.value.length;
    const r = input.getBoundingClientRect();
    return [r.left + parseFloat(cs.paddingLeft) + 4 + Math.min(w, r.width - 70), r.top + r.height * 0.5];
  }
  let liveTarget = null;
  input.addEventListener('input', (e) => {
    if (screen !== 'play') return;
    const del = e.inputType && e.inputType.startsWith('delete');
    input.classList.remove('pop'); void input.offsetWidth; input.classList.add('pop');
    if (del) audio.back(); else { audio.key(input.value.length); const [x, y] = caretXY(); fx.burst(x, y, { n: 5, speed: 170, gravity: 360, life: 0.5, size: 4.5, colors: ['#2de2e6', '#ff3d9a', '#ffd23f', '#fff'] }); }
    if (liveTarget) {
      const n = normalize(input.value);
      input.classList.toggle('pre-ok', n.length > 0 && liveTarget.some((a) => normalize(a).startsWith(n)));
      input.classList.toggle('pre-bad', n.length > 0 && !liveTarget.some((a) => normalize(a).startsWith(n)));
    }
  });
  // Android soft keyboards report letters as 'Unidentified' on keydown. Lesson gates (fill the holes,
  // chant) read single keys, so for those keyboards replay the typed characters from the input event.
  let gateBefore = null;
  input.addEventListener('input', (e) => {
    if (gateBefore === null || !keyGate) { gateBefore = null; return; }
    const typed = e.data || '', before = gateBefore; gateBefore = null;
    let used = false;
    for (const ch of typed) if (keyGate({ key: ch, preventDefault() {}, stopPropagation() {} })) used = true;
    if (used) input.value = before;
  }, true);
  input.addEventListener('keydown', (e) => {
    if (paused) { return; }
    if (keyGate && (e.key === 'Unidentified' || e.keyCode === 229)) { gateBefore = input.value; return; }
    if (keyGate && keyGate(e)) { e.preventDefault(); e.stopPropagation(); return; }
    if (lessonAnimOn && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); e.stopPropagation(); lessonSkip = true; resolveWaiter({ skip: true }); return; }
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (paused) return; if (waiter) resolveWaiter({ text: input.value }); }
    else if (e.key === 'Tab') { e.preventDefault(); if (!paused && hintHandler) hintHandler(); }
  });
  input.addEventListener('blur', () => setTimeout(refocus, 0));
  document.addEventListener('click', (e) => {
    if (screen !== 'play' || e.target.closest('.chip')) return;
    if (lessonAnimOn && e.target.closest('#lesson')) { lessonSkip = true; resolveWaiter({ skip: true }); }
    refocus();
  });

  const lessons = createLessons({
    $, audio, fx, input, fast,
    wait: (ms) => wait(ms), skipped: () => lessonSkip, skipClear: () => { lessonSkip = false; },
    lessonAnim: (on) => { lessonAnimOn = on; if (on) lessonSkip = false; input.placeholder = on ? (TOUCH ? 'watch and listen... (tap to skip)' : 'watch and listen... (Space skips ahead)') : 'type...'; },
    setKeyGate: (f) => { keyGate = f; }, setPrompt: (t) => { $('#q-prompt').textContent = t; },
    abortPromise: () => new Promise((res) => aborters.push(res)), guardNow: () => { if (sid !== lessonSid) throw new Abort(); },
    aborted: () => sid !== lessonSid, paused: () => paused,
    waitKey: async () => { const my = sid; const r = await nextSubmit(); guard(r, my); },
    typeWhole: async (c) => {
      const my = sid; liveTarget = c.accept; input.value = ''; input.className = ''; refocus();
      for (;;) {
        const r = await nextSubmit(); guard(r, my);
        const t = (r.text || '').trim(); if (!t) continue;
        const gg = grade(t, c.accept); if (gg.ok) break;
        onMiss(c, gg, t, 'Almost! Try again'); input.value = ''; input.className = '';
      }
      liveTarget = null; audio.unlock(); fx.burst(...caretXY(), { n: 20, speed: 380 }); setFeedback('');
    },
  });
  // ---------- the question loop ----------
  async function ask(c, cfg) {
    const mySid = sid;
    setupQuestion(c, { ...cfg, timing: cfg.timing !== false });
    liveTarget = cfg.copy ? c.accept : null;
    hintHandler = cfg.hintOK ? () => {
      q.hint = true; q.hintLevel = Math.min(2, (q.hintLevel || 0) + 1); lessons.letterHint(c, q.hintLevel, $('#reveal')); audio.unlock();
      $('#q-prompt').textContent = q.hintLevel === 1 ? `First letters (points halved). ${TOUCH ? 'Hint' : 'Tab'} again for the tricky letters.` : 'Tricky letters shown. You fill in the rest!';
    } : null;
    autoHint = cfg.hintOK ? { c, done: false } : null;
    if (cfg.hintOK) $('#keyhints').innerHTML = KEYS_HINT;
    for (;;) {
      const r = await nextSubmit(); guard(r, mySid);
      const text = (r.text || '').trim();
      if (!text) { input.classList.remove('jiggle'); void input.offsetWidth; input.classList.add('jiggle'); continue; }
      const g = grade(text, c.accept);
      if (g.ok) { q.timing = false; liveTarget = null; hintHandler = null; return { ok: true, secs: q.t, hint: q.hint, text }; }
      if (cfg.mode === 'test') { q.timing = false; return { ok: false, text, g }; }
      if (cfg.copy) { onMiss(c, g, text); input.select(); continue; }
      q.timing = false; liveTarget = null; hintHandler = null;
      return { ok: false, text, g };
    }
  }
  function onMiss(c, g, text, title) {
    maps.play.plant(c); const bd = $('#map-city'); bd.textContent = ''; bd.className = 'map-badge';
    g.kind === 'near' ? audio.near() : audio.wrong();
    qcard.classList.remove('good', 'bad'); void qcard.offsetWidth; qcard.classList.add('bad'); setTimeout(() => qcard.classList.remove('bad'), 700);
    fx.shake(g.kind === 'near' ? 5 : 9, 300); fx.flash('rgba(255,60,90,.18)');
    input.classList.remove('jiggle'); void input.offsetWidth; input.classList.add('jiggle');
    setFeedback(missHtml(c, g, text, title));
  }
  /** After a miss: retype with the answer on screen, then once more from memory. */
  async function fixDrill(c, g, text, { memory = true } = {}) {
    const mySid = sid;
    onMiss(c, g, text); qcard.classList.add('fixing');
    hideReveal(); hintHandler = null; autoHint = null; showPictureHint(c, 2);
    $('#q-prompt').textContent = 'Fix it: type the correct spelling (yellow = the tricky letters)';
    $('#keyhints').innerHTML = KEYS_BASIC;
    liveTarget = c.accept; input.value = ''; input.className = ''; refocus();
    for (;;) {
      const r = await nextSubmit(); guard(r, mySid);
      const t = (r.text || '').trim(); if (!t) continue;
      const gg = grade(t, c.accept);
      if (gg.ok) break;
      onMiss(c, gg, t, 'Almost! Try again');
      input.value = ''; input.className = '';
    }
    audio.unlock(); fx.confetti(...caretXY(), 20);
    if (!memory) { liveTarget = null; return; }
    // stage 2: from memory, silly story only
    const m = M[c.id];
    liveTarget = null; input.value = ''; input.className = ''; hideReveal();
    $('#q-prompt').textContent = 'Locked in! Now once more from memory:';
    setFeedback(`<div class="fb-title neutral">Memory trick</div>${storyHtml(m)}`);
    for (;;) {
      const r = await nextSubmit(); guard(r, mySid);
      const t = (r.text || '').trim(); if (!t) continue;
      const gg = grade(t, c.accept);
      if (gg.ok) break;
      onMiss(c, gg, t, 'Peek, then try again');
      input.value = ''; input.className = '';
    }
    audio.unlock(); fx.burst(...caretXY(), { n: 30, speed: 420 });
  }

  /** Correct answer celebration: rocket, boom, score pop. */
  function celebrate(c, pts, { fast = false, streakMsg = null } = {}) {
    audio.correct(run ? run.streak : 1); audio.launch();
    qcard.classList.remove('bad'); qcard.classList.add('good');
    maps.play.launch(c, skin(), (px, py) => {
      audio.boom(); fx.burst(px, py, { n: 46, speed: 420, colors: skin().trail.concat(['#ffd23f']) }); fx.shake(7, 280); fx.flash('rgba(255,255,255,.12)');
      maps.play.plant(c);
      const b = $('#map-city'); b.textContent = '✔ ' + shownCapital(c); b.className = 'map-badge stamp';
      if (pts) fx.float(px, py - 20, '+' + pts.toLocaleString('en-US'));
      if (streakMsg) { fx.confetti(px, py, 60); }
    });
  }

  // ---------- Practice / Blitz ----------
  async function runMission(kind) {
    abortAll(); const mySid = sid;
    const blitz = kind === 'blitz';
    run = { kind, score: 0, streak: 0, best: 0, correct: 0, asked: 0, results: [], retry: [], recent: [], xp: 0, left: 60, live: false, missed: {}, mastered: new Set(), start: Date.now(), total: 12 };
    const before = new Set(COUNTRIES.filter((c) => mastery(card(c.id)) >= 4).map((c) => c.id));
    show('play'); audio.setScene(blitz ? 'blitz' : 'play'); audio.ensure();
    $('#q-mode').textContent = blitz ? 'BLITZ' : 'MISSION'; $('#q-mode').style.background = blitz ? '#a65b00' : '#c0176b';
    setMeters('score'); scoreShown = scoreTarget = 0; $('#score').textContent = '0'; updateCombo();
    $('#q-dots').style.display = blitz ? 'none' : ''; if (!blitz) { setDots(12, 0); $('#q-count').textContent = '1 / 12'; $('#q-count').style.color = ''; }
    $('#country-es').innerHTML = '&nbsp;'; $('#flag').textContent = '🚀';
    try {
      if (blitz) { await countdown(mySid); run.live = true; }
      while (blitz ? run.live : run.asked < run.total) {
        const id = pickNext(S.cards, COUNTRIES.map((c) => c.id), Date.now(), { recent: run.recent, retry: run.retry, hard: HARD, avoid: run.recent });
        run.retry = run.retry.filter((x) => x !== id); run.recent.push(id);
        const c = byId[id];
        if (!card(id).seen) {
          setMeters('none'); $('#q-count').textContent = 'New one!';
          await lesson(c, { short: true });
          setMeters('score');
        }
        if (!blitz) { setDots(run.total, run.asked, run.results); $('#q-count').textContent = `${run.asked + 1} / ${run.total}`; }
        const mult = comboMultiplier(run.streak);
        const res = await ask(c, { mode: kind, hintOK: !blitz, combo: mult, placeholder: 'type the capital...' });
        run.asked++;
        if (res.ok) {
          const pts = answerScore(res.secs, { usedHint: res.hint, combo: mult });
          run.score += pts; scoreTarget = run.score; run.streak++; run.correct++; run.best = Math.max(run.best, run.streak);
          const cur = card(id); const next = review(cur, true, Date.now()); setCard(id, next);
          run.results[run.asked - 1] = 'ok'; if (!blitz) setDots(run.total, run.asked, run.results);
          updateCombo();
          const milestone = run.streak % 3 === 0;
          celebrate(c, pts, { streakMsg: milestone }); audio.playMotif(M[id]);
          if (milestone) { audio.combo(); banner(`COMBO x${comboMultiplier(run.streak)}!`, '#ff3d9a'); }
          let fb = `<div class="fb-title good">${res.hint ? 'Delivered (hint)' : res.secs < 3 ? 'LIGHTNING!' : 'Delivered!'}</div>${afterCap(c, 'The capital of ' + c.es + ' is')}${storyHtml(M[id])}`;
          if (blitz) { run.left = Math.min(90, run.left + 3); fb = `<div class="fb-title good">Delivered! +3s</div>${afterCap(c, 'Capital of ' + c.es)}`; }
          setFeedback(fb);
          if (res.secs < 3 && !res.hint && store.award('speedy')) toastBadge('speedy');
          S.stats.maxStreak = Math.max(S.stats.maxStreak, run.streak);
          if (run.streak === 5 && store.award('streak5')) toastBadge('streak5');
          if (run.streak === 10 && store.award('streak10')) toastBadge('streak10');
          if (store.award('first')) toastBadge('first');
          await wait(blitz ? 750 : 1700);
        } else {
          if (run.streak >= 3) { fx.float(innerWidth * 0.7, innerHeight * 0.4, 'Streak lost', 'bad'); }
          run.streak = 0; updateCombo(); run.missed[id] = (run.missed[id] || 0) + 1;
          setCard(id, review(card(id), false, Date.now())); run.results[run.asked - 1] = 'no';
          if (!blitz) { setDots(run.total, run.asked, run.results); if (!run.retry.includes(id)) run.retry.push(id); }
          if (blitz) run.left = Math.max(0, run.left - 5);
          await fixDrill(c, res.g, res.text, { memory: !blitz });
          if (blitz) fx.float(innerWidth * 0.7, innerHeight * 0.3, '-5s', 'bad');
        }
        S.stats.answered++; if (res.ok) S.stats.correct++;
        store.save(); refreshHud();
      }
    } catch (e) { if (e instanceof Abort) return; if (!(e instanceof TimeUp)) throw e; }
    if (sid !== mySid) return;
    // XP + results
    run.live = false;
    const newly = COUNTRIES.filter((c) => mastery(card(c.id)) >= 4 && !before.has(c.id)).map((c) => c.id);
    const xp = Math.round(run.score / 40) + run.correct * 5; run.xp = xp;
    const newBest = run.score > (blitz ? S.best.blitz : S.best.practice);
    const prevBest = blitz ? S.best.blitz : S.best.practice;
    if (newBest) { blitz ? (S.best.blitz = run.score) : (S.best.practice = run.score); }
    if (blitz) S.best.blitzCount = Math.max(S.best.blitzCount, run.correct);
    if (run.streak >= 21 && store.award('streak21')) toastBadge('streak21');
    if (blitz && run.correct >= 15 && store.award('blitz15')) toastBadge('blitz15');
    finishCommon(); const up = grantXp(xp);
    store.save(); fx.confetti(innerWidth / 2, innerHeight * 0.3, 80); audio.fanfare(false);
    showResults({ kind, score: run.score, correct: run.correct, asked: run.asked, bestStreak: run.best, xp, newBest, prevBest, newly, up, missed: Object.keys(run.missed), blitz });
  }
  async function countdown(mySid) {
    const el = $('#countdown');
    for (const t of ['3', '2', '1', 'GO!']) {
      el.textContent = t; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); audio.tick(); fx.shake(4, 200);
      await wait(700, { skippable: false }); guard(null, mySid);
    }
    el.textContent = '';
  }

  // ---------- Wednesday Test ----------
  async function runTest(ids, { retry = false } = {}) {
    abortAll(); const mySid = sid;
    const list = shuffle(ids);
    run = { kind: 'test', elapsed: 0, missed: [], correct: 0, retry };
    show('play'); audio.setScene('focus'); audio.ensure();
    $('#q-mode').textContent = retry ? 'RETRY MISSES' : 'WEDNESDAY TEST'; $('#q-mode').style.background = '#5b2fd0';
    setMeters('clock'); $('#q-dots').style.display = ''; $('#q-count').style.color = ''; $('#timer').textContent = '0:00';
    const marks = [];
    try {
      for (let i = 0; i < list.length; i++) {
        const c = byId[list[i]];
        setDots(list.length, i, marks); $('#q-count').textContent = `${i + 1} / ${list.length}`;
        const res = await ask(c, { mode: 'test', timing: true, prompt: `Question ${i + 1}: spell the capital. No hints, one try.` });
        run.elapsed += q.t;
        const ok = res.ok;
        setCard(c.id, review(card(c.id), ok, Date.now()));
        marks[i] = 'done'; setDots(list.length, i + 1, marks);
        if (ok) run.correct++; else run.missed.push({ id: c.id, typed: res.text });
        audio.tick(); input.value = ''; setFeedback('<div class="fb-title neutral">Locked in</div>');
        fx.burst(...caretXY(), { n: 12, speed: 260 });
        store.save();
        if (i < list.length - 1) await wait(420, { skippable: false });
      }
    } catch (e) { if (e instanceof Abort) return; throw e; }
    if (sid !== mySid) return;
    const total = list.length; const perfect = run.correct === total && !retry && total === 21;
    let up = null, newBest = false, prevBest = S.best.test;
    if (!retry) {
      S.stats.tests++;
      if (run.correct > S.best.test || (run.correct === S.best.test && (S.best.testTime == null || run.elapsed < S.best.testTime))) { newBest = run.correct > S.best.test; S.best.test = run.correct; S.best.testTime = run.elapsed; }
      if (perfect && store.award('perfect')) toastBadge('perfect');
      if (run.correct >= 19 && store.award('ace')) toastBadge('ace');
    }
    finishCommon(); up = grantXp(run.correct * 8 + (perfect ? 100 : 0));
    store.save();
    if (run.correct === total) fx.confetti(innerWidth / 2, innerHeight * 0.3, 140);
    audio.fanfare(run.correct === total);
    showResults({ kind: 'test', retry, score: run.correct, total, elapsed: run.elapsed, missedList: run.missed, xp: run.correct * 8 + (perfect ? 100 : 0), up, newBest, prevBest });
  }

  /** First meeting: the three mnemonic channels (Tall Tale, Letter Picture, Beat Chant), each ending with typing. */
  async function lesson(c, { short = false } = {}) {
    lessonSid = sid;
    setupQuestion(c, { prompt: short ? 'New capital! Watch the story, then rebuild it:' : 'New capital! Three ways to remember it: story, picture, chant.', timing: false });
    input.placeholder = 'watch and listen... (Space skips ahead)';
    S.sharedSeen = S.sharedSeen || {};
    await lessons.run(c, { short, seenShared: S.sharedSeen });
    input.placeholder = 'type it...';
    setCard(c.id, { ...card(c.id), seen: true, lastAt: Date.now() });
    celebrate(c, 0); audio.unlock();
    setFeedback(`<div class="fb-title good">Locked in!</div>${afterCap(c, 'The capital of ' + c.es + ' is')}`);
    store.save();
    await wait(1400);
  }

  // ---------- Learn ----------
  async function runLearn() {
    abortAll(); const mySid = sid;
    run = { kind: 'learn', streak: 0 };
    show('play'); audio.setScene('menu'); audio.ensure();
    $('#q-mode').textContent = 'LEARN'; $('#q-mode').style.background = '#0a7587'; $('#q-mode').style.color = '#fff';
    setMeters('none'); $('#q-dots').style.display = ''; $('#q-count').style.color = '';
    // Short sessions: up to 6 capitals per Learn (new ones first, then the weakest), in groups of 3.
    const unseen = shuffle(COUNTRIES.filter((c) => !card(c.id).seen).map((c) => c.id));
    const weakest = COUNTRIES.filter((c) => card(c.id).seen).sort((a, b) => mastery(card(a.id)) - mastery(card(b.id))).map((c) => c.id);
    const order = (unseen.length ? unseen : weakest).slice(0, 6); const total = order.length;
    const groups = []; for (let i = 0; i < order.length; i += 3) groups.push(order.slice(i, i + 3));
    const done = []; let n = 0;
    try {
      for (let gi = 0; gi < groups.length; gi++) {
        for (const id of groups[gi]) {
          const c = byId[id];
          setDots(total, n, done); $('#q-count').textContent = `Meet ${n + 1} / ${total}`;
          await lesson(c);
          done[n] = 'done'; n++; setDots(total, n, done);
        }
        // recall round for this group
        banner('RECALL ROUND!', '#ffd23f'); audio.combo();
        await wait(900, { skippable: false });
        for (const id of shuffle(groups[gi])) {
          const c = byId[id];
          $('#q-count').textContent = 'Recall';
          const res = await ask(c, { mode: 'learn', timing: false, hintOK: true, prompt: TOUCH ? 'From memory! (Hint button if stuck)' : 'From memory! (Tab = hint)', placeholder: 'type it...' });
          if (res.ok) {
            setCard(id, review(card(id), true, Date.now())); celebrate(c, 0);
            setFeedback(`<div class="fb-title good">Yes!</div>${afterCap(c, 'The capital of ' + c.es + ' is')}`); await wait(1000);
          } else { setCard(id, review(card(id), false, Date.now())); await fixDrill(c, res.g, res.text); }
          store.save();
        }
      }
    } catch (e) { if (e instanceof Abort) return; throw e; }
    if (sid !== mySid) return;
    $('#q-mode').style.color = '';
    if (store.award('learner')) toastBadge('learner');
    finishCommon(); const up = grantXp(40); store.save(); fx.confetti(innerWidth / 2, innerHeight * 0.3, 120); audio.fanfare(true);
    showResults({ kind: 'learn', xp: 40, up, met: total, left: COUNTRIES.filter((c) => !card(c.id).seen).length });
  }

  // ---------- results / passport ----------
  const pendingBadges = [];
  function toastBadge(id) { pendingBadges.push(id); audio.unlock(); fx.float(innerWidth / 2, innerHeight * 0.2, 'Badge: ' + store.BADGES[id][0], 'combo'); }
  function grantXp(n) {
    const before = store.rankIndex(); S.xp += n; const after = store.rankIndex();
    refreshHud();
    return after > before ? { rank: store.RANKS[after].name, skin: store.SKINS.find((s) => s.rank === after) } : null;
  }
  function finishCommon() {
    const all = COUNTRIES.every((c) => mastery(card(c.id)) >= 3); if (all && store.award('globe')) toastBadge('globe');
    if (mastery(card('honduras')) >= 4 && store.award('tegu')) toastBadge('tegu');
    refreshHud();
  }
  function showResults(r) {
    show('results'); const box = $('#results'); const badges = pendingBadges.splice(0);
    let h = '';
    const statsHtml = (arr) => `<div class="res-stats">${arr.map(([v, l, cls]) => `<div class="stat ${cls || ''}"><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('')}</div>`;
    const acts = {};
    if (r.kind === 'test') {
      const pct = r.score / r.total;
      const msg = pct === 1 ? 'PERFECT. Every capital, spelled right!' : pct >= 0.9 ? 'Awesome! Almost flawless.' : pct >= 0.7 ? 'Solid. Fix the misses and you are there.' : 'Good start. The misses below are your homework.';
      h += `<div class="res-title">${r.retry ? 'RETRY RESULT' : 'WEDNESDAY TEST RESULT'}</div><div class="res-big" id="res-score" data-score="${r.score}" data-total="${r.total}">${r.score} / ${r.total}</div><div class="res-sub">${msg}</div>`;
      h += statsHtml([[fmtClock(r.elapsed), 'time'], ['+' + r.xp, 'XP'], [r.retry ? '-' : S.best.test + ' / 21', 'best score', r.newBest ? 'new' : '']]);
      if (r.missedList.length) {
        h += '<div class="misses">' + r.missedList.map((m) => { const c = byId[m.id]; return `<div class="miss"><span class="f">${c.flag}</span><div><div class="c">${esc(shownCapital(c))}</div><div class="w">${esc(c.es)} · you wrote <s>${esc(m.typed)}</s></div></div></div>`; }).join('') + '</div>';
        acts.retry = r.missedList.map((m) => m.id);
      } else h += '<div class="good-note">No misses. Not one.</div>';
    } else if (r.kind === 'learn') {
      const met = 21 - r.left;
      h += `<div class="res-title">LEARN COMPLETE</div><div class="res-big">${met} / 21</div><div class="res-sub">${r.left ? `You have met ${met} of 21 capitals. ${r.left} to go: keep learning, or take a break and come back.` : 'You have met every capital. Now make them stick with Missions.'}</div>` + statsHtml([[r.met, 'learned this round'], ['+' + r.xp, 'XP']]);
    } else {
      const acc = r.asked ? Math.round((r.correct / r.asked) * 100) : 0;
      h += `<div class="res-title">${r.blitz ? 'BLITZ OVER' : 'MISSION COMPLETE'}</div><div class="res-big" id="res-score" data-score="${r.score}">${r.score.toLocaleString('en-US')}</div><div class="res-sub">${r.newBest ? 'NEW PERSONAL BEST!' : 'Best: ' + r.prevBest.toLocaleString('en-US')}</div>`;
      h += statsHtml([[r.correct + ' / ' + r.asked, 'right first try'], [acc + '%', 'accuracy'], [r.bestStreak, 'best streak'], ['+' + r.xp, 'XP']]);
      if (r.missed.length) h += `<div class="res-sub">Still tricky: ${r.missed.map((id) => `<b style="color:var(--yellow)">${esc(shownCapital(byId[id]))}</b>`).join(', ')}. They will come back.</div>`;
      if (r.newly.length) h += `<div class="good-note">Mastered: ${r.newly.map((id) => esc(shownCapital(byId[id]))).join(', ')}</div>`;
    }
    if (r.up) h += `<div class="res-badges"><div class="badge-pop" style="background:linear-gradient(120deg,#ffb100,#ff3d9a)">RANK UP: ${esc(r.up.rank)}${r.up.skin ? ' · new rocket: ' + esc(r.up.skin.name) : ''}</div></div>`;
    if (badges.length) h += `<div class="res-badges">${badges.map((b) => `<div class="badge-pop">${esc(store.BADGES[b][0])}</div>`).join('')}</div>`;
    h += `<div class="res-actions"><span data-key="Enter"><kbd>Enter</kbd> ${r.kind === 'test' ? 'test again' : r.kind === 'learn' ? (r.left ? 'learn the next ones' : 'start a mission') : 'go again'}</span>${acts.retry ? '<span data-key="r"><kbd>R</kbd> retry just the misses</span>' : ''}<span data-key="Escape"><kbd>Esc</kbd> menu</span></div>`;
    box.innerHTML = h;
    if (r.up) { audio.levelUp(); }
    resultsActions = {
      again: () => (r.kind === 'test' ? showCram(true) : r.kind === 'learn' ? (r.left ? runLearn() : runMission('practice')) : runMission(r.kind)),
      retry: acts.retry ? () => runTest(acts.retry, { retry: true }) : null,
    };
  }

  function showCram(forTest) {
    show('cram'); audio.setScene('menu');
    $('#cram').innerHTML = `<div class="res-title" style="text-align:center">${forTest ? 'LAST LOOK BEFORE THE TEST' : 'CRAM SHEET'}</div>
      <div class="cram-grid">${COUNTRIES.map((c) => `<div class="cc"><span class="f">${c.flag}</span><div><div class="cn">${esc(c.es)}</div><div class="ct">${esc(shownCapital(c))}</div><div class="cm">${esc(M[c.id].chunks.map((w) => w.join(' · ')).join('  /  '))}</div></div></div>`).join('')}</div>
      <div class="res-actions">${forTest ? '<span data-key="Enter"><kbd>Enter</kbd> start the test (no hints!)</span>' : ''}<span data-key="Escape"><kbd>Esc</kbd> ${forTest ? 'back to menu' : 'back'}</span></div>`;
    cramTest = !!forTest;
  }
  let cramTest = false;

  function showPassport() {
    show('passport'); audio.setScene('menu');
    const pins = pinList(); maps.pass.setOverview(pins);
    $('#cards').innerHTML = COUNTRIES.map((c) => {
      const k = mastery(card(c.id)); const stars = '★'.repeat(k) + '<i>' + '☆'.repeat(5 - k) + '</i>';
      return `<div class="cardlet m${k}"><span class="f">${c.flag}</span><div><div class="n">${esc(c.es)}</div><div class="cap">${esc(shownCapital(c))}</div><div class="st">${stars}</div></div></div>`;
    }).join('');
    const rk = store.rankIndex();
    $('#hangar').innerHTML = store.SKINS.map((s, i) => {
      const locked = rk < s.rank;
      return `<button type="button" class="ship ${s.id === S.skin ? 'sel' : ''} ${locked ? 'locked' : ''}" data-skin="${s.id}" tabindex="-1"><kbd>${i + 1}</kbd>${shipSvg(s)}<b>${s.name}</b><small>${locked ? 'Rank: ' + store.RANKS[s.rank].name : s.id === S.skin ? 'equipped' : 'ready'}</small></button>`;
    }).join('');
    $('#badges').innerHTML = Object.entries(store.BADGES).map(([id, [n, d]]) => `<span class="bdg ${S.badges[id] ? 'on' : ''}" title="${esc(d)}">${esc(n)}</span>`).join('');
  }
  const shipSvg = (s) => `<svg viewBox="0 0 62 30"><path d="M14 15 L2 5 L6 15 L2 25Z" fill="${s.trim}"/><path d="M58 15 Q40 3 12 8 L12 22 Q40 27 58 15Z" fill="${s.body}"/><circle cx="36" cy="15" r="5" fill="${s.trim}"/></svg>`;
  function equip(i) {
    const s = store.SKINS[i]; if (!s || store.rankIndex() < s.rank) { audio.wrong(); return; }
    S.skin = s.id; store.save(); audio.unlock(); showPassport();
  }
  function pinList() {
    return COUNTRIES.map((c) => {
      const k = mastery(card(c.id));
      const color = k >= 4 ? '#5dff8f' : k === 3 ? '#2de2e6' : k >= 1 ? '#ffd23f' : '#9d98ee';
      return { map: c.map, lon: c.lon, lat: c.lat, color, size: k >= 4 ? 6 : 5, glow: k >= 4 };
    });
  }

  function showMenu() {
    abortAll(); show('menu'); run = null;
    const pins = pinList(); maps.menu.setOverview(pins);
    const seen = COUNTRIES.filter((c) => card(c.id).seen).length;
    const rd = store.readiness();
    $('#menu-badge').textContent = `${COUNTRIES.filter((c) => mastery(card(c.id)) >= 4).length} / 21 mastered`;
    const weak = COUNTRIES.filter((c) => card(c.id).seen).sort((a, b) => mastery(card(a.id)) - mastery(card(b.id)) || card(b.id).wrong - card(a.id).wrong).slice(0, 3);
    let plan;
    if (seen === 0) plan = '<b>Start with Learn.</b> Seven short rounds and you will have met all 21.';
    else if (seen < 21) plan = `You have met <b>${seen}</b> of 21. Finish <b>Learn</b>, then hit a Mission.`;
    else if (rd < 80) plan = `Next up: <b>Mission</b>. Tricky right now: <b>${weak.map((c) => esc(shownCapital(c))).join(', ')}</b>.`;
    else plan = `Ready for the real thing. Try the <b>Wednesday Test</b>${S.best.test ? ' and beat ' + S.best.test + ' / 21' : ''}.`;
    const dTo = (3 - new Date().getDay() + 7) % 7;
    const when = dTo === 0 ? 'Quiz day is <b>TODAY</b>.' : dTo === 1 ? 'Quiz is <b>tomorrow</b>.' : `Quiz in <b>${dTo} days</b>.`;
    $('#plan').innerHTML = `${when} ${plan}`;
    const unseenN = COUNTRIES.filter((c) => !card(c.id).seen).length;
    $('#learn-sub').textContent = unseenN === 21 ? 'Meet the capitals with silly memory tricks' : unseenN ? `${21 - unseenN} of 21 met. Meet the next ${Math.min(6, unseenN)}.` : 'All 21 met. Replay the trickiest ones.';
    $('#test-sub').textContent = S.best.test ? `All 21. No hints. One try. Best: ${S.best.test} / 21` : 'All 21. No hints. One try each.';
    $('#practice-sub').textContent = S.best.practice ? `12 deliveries. Best: ${S.best.practice.toLocaleString('en-US')}` : '12 deliveries. Misses keep coming back.';
    setSel(sel);
  }
  function setSel(i) {
    const items = [...document.querySelectorAll('.mode')]; sel = (i + items.length) % items.length;
    items.forEach((b, k) => b.classList.toggle('sel', k === sel));
  }
  function startMode(mode) {
    audio.ensure(); audio.unlock();
    if (mode === 'learn') runLearn(); else if (mode === 'practice') runMission('practice'); else if (mode === 'blitz') runMission('blitz');
    else if (mode === 'test') showCram(true); else if (mode === 'passport') showPassport();
  }
  function ambientRocket() {
    const c = COUNTRIES[(Math.random() * COUNTRIES.length) | 0];
    maps.menu.launch(c, skin(), (px, py) => { audio.boom && audio.boom(); fx.burst(px, py, { n: 26, speed: 300, colors: skin().trail }); });
  }

  // ---------- pause / global keys ----------
  function setPause(on) {
    paused = on; $('#pause').hidden = !on; if (on) { input.blur(); refreshHud(); } else refocus();
  }
  function toggleMusic() { audio.s.music = !audio.s.music; audio.ensure(); audio.applyToggles(); persistSettings(); refreshHud(); }
  function toggleSound() { audio.s.sound = !audio.s.sound; audio.ensure(); audio.applyToggles(); persistSettings(); refreshHud(); audio.unlock(); }
  function persistSettings() { if (audio.s === S.settings) store.save(); }

  document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    audio.ensure();
    const k = e.key;
    if (confirmOpen) {
      if (k === 'y' || k === 'Y') { store.reset(); confirmOpen = false; $('#confirm').hidden = true; showPassport(); refreshHud(); } else if (k === 'n' || k === 'N' || k === 'Escape') { confirmOpen = false; $('#confirm').hidden = true; }
      e.preventDefault(); return;
    }
    if (paused) {
      if (k === 'Enter' || k === 'Escape') setPause(false); else if (k === 'm' || k === 'M') toggleMusic(); else if (k === 's' || k === 'S') toggleSound(); else if (k === 'q' || k === 'Q') { setPause(false); showMenu(); }
      e.preventDefault(); return;
    }
    if (screen === 'play') {
      if (k === 'Escape') { e.preventDefault(); setPause(true); return; }
      if (document.activeElement !== input && k.length === 1) input.focus();
      return;
    }
    if (screen === 'menu') {
      if (k >= '1' && k <= '5') { e.preventDefault(); startMode(['learn', 'practice', 'blitz', 'test', 'passport'][+k - 1]); }
      else if (k === 'ArrowDown') { setSel(sel + 1); audio.tick(); e.preventDefault(); } else if (k === 'ArrowUp') { setSel(sel - 1); audio.tick(); e.preventDefault(); }
      else if (k === 'Enter') { e.preventDefault(); startMode(document.querySelectorAll('.mode')[sel].dataset.mode); }
      else if (k === 'c' || k === 'C') showCram(false); else if (k === 'm' || k === 'M') toggleMusic(); else if (k === 's' || k === 'S') toggleSound();
    } else if (screen === 'results') {
      if (k === 'Enter') { e.preventDefault(); resultsActions.again && resultsActions.again(); } else if ((k === 'r' || k === 'R') && resultsActions.retry) { e.preventDefault(); resultsActions.retry(); } else if (k === 'Escape') showMenu();
    } else if (screen === 'cram') {
      if (k === 'Enter' && cramTest) { e.preventDefault(); runTest(COUNTRIES.map((c) => c.id)); } else if (k === 'Escape') showMenu();
    } else if (screen === 'passport') {
      if (k === 'Escape') showMenu(); else if (k >= '1' && k <= '7') equip(+k - 1); else if (k === 'x' || k === 'X') { confirmOpen = true; $('#confirm').hidden = false; }
    }
  });

  document.querySelectorAll('.mode').forEach((b, i) => { b.addEventListener('mouseenter', () => setSel(i)); b.addEventListener('click', () => startMode(b.dataset.mode)); });
  $('#btn-music').addEventListener('click', () => { toggleMusic(); refocus(); });
  $('#btn-sound').addEventListener('click', () => { toggleSound(); refocus(); });
  $('#btn-menu').addEventListener('click', () => { if (screen === 'play') setPause(!paused); else showMenu(); });
  $('#btn-reset').addEventListener('click', () => { confirmOpen = true; $('#confirm').hidden = false; });
  $('#hangar').addEventListener('click', (e) => { const b = e.target.closest('.ship'); if (b) equip(store.SKINS.findIndex((s) => s.id === b.dataset.skin)); });
  // Tap a key label (iPad has no Enter/Esc/Tab on screen) = press that key.
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-key]'); if (!t) return;
    if (t.dataset.key === 'Tab') { if (!paused && hintHandler) hintHandler(); refocus(); return; }
    // Space goes through the answer box (lesson skip lives there); Enter/Esc/letters go to the page handler.
    (t.dataset.key === ' ' ? input : document).dispatchEvent(new KeyboardEvent('keydown', { key: t.dataset.key, bubbles: true, cancelable: true }));
  });
  $('#brand').addEventListener('click', () => { if (screen !== 'play') showMenu(); });

  return { tick, showMenu, refreshHud, get screen() { return screen; } };
}
