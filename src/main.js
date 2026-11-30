import * as store from './store.js';
import { Audio } from './audio.js';
import { FX } from './fx.js';
import { MapView } from './map.js';
import { createGame } from './game.js';
import { loadMnemonics } from './mnem.js';

const $ = (s) => document.querySelector(s);
// Touch devices (iPad/iPhone/Android): html.touch switches on tap targets and touch wording.
const root = document.documentElement;
if (matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1) root.classList.add('touch');
// The on-screen keyboard covers the page without resizing it on iOS. Size the app to the visible
// area instead (--vvh/--vvt) so the question and answer box always sit above the keyboard.
const vv = window.visualViewport;
function fitViewport() {
  const h = vv ? vv.height : innerHeight, top = vv ? vv.offsetTop : 0;
  root.style.setProperty('--vvh', h + 'px'); root.style.setProperty('--vvt', top + 'px');
  const keyboard = root.classList.contains('touch') && !!vv && h * vv.scale < innerHeight * 0.82;
  root.classList.toggle('kb-open', keyboard);
  root.classList.toggle('kb-tight', keyboard && h < 200);
  root.classList.toggle('kb-roomy', keyboard && h >= 400 && innerWidth > 760);
  if (scrollX || scrollY) scrollTo(0, 0);
}
fitViewport();
if (vv) { vv.addEventListener('resize', fitViewport); vv.addEventListener('scroll', fitViewport); }
addEventListener('resize', fitViewport);
// Home-screen app: cache everything so it opens offline. Only on the real site, not inside an embed.
if ('serviceWorker' in navigator && window.top === window && window.isSecureContext) {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
}
store.load();
try {
  await loadMnemonics();
} catch (error) {
  $('#startup-message').textContent = 'Capital Rush could not load its lessons. Check your connection and try again.';
  const retry = $('#startup-retry');
  retry.hidden = false;
  retry.addEventListener('click', () => location.reload());
  throw error;
}
$('#startup').hidden = true;
const params = new URLSearchParams(location.search);
// ?mute=1 silences this tab without touching the saved settings (used by the automated tests).
const settings = params.has('mute') ? { music: false, sound: false } : store.state.settings;
const audio = new Audio(settings);
const fx = new FX($('#bg'), $('#fx'), $('#app'));
if (matchMedia('(prefers-reduced-motion: reduce)').matches) fx.reduced = true;
const maps = { play: new MapView($('#map-play'), fx), menu: new MapView($('#map-menu'), fx), pass: new MapView($('#map-pass'), fx) };
const game = createGame({ audio, fx, maps, fast: params.has('fast') });
game.showMenu();

let last = performance.now();
function frame(now) {
  const elapsed = Math.max(0, (now - last) / 1000);
  last = now;
  const dt = Math.min(0.05, elapsed);
  fx.frame(dt); game.tick(elapsed);
  const s = game.screen;
  if (s === 'play') maps.play.draw(dt); else if (s === 'menu') maps.menu.draw(dt); else if (s === 'passport') maps.pass.draw(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
document.addEventListener('visibilitychange', () => {
  last = performance.now();
  if (document.hidden) game.pause();
});
// unlock audio on the first user gesture
addEventListener('pointerdown', () => audio.ensure(), { once: false });
window.__capitalRush = { ready: true, audio, voiceEvents: game.voiceEvents };
