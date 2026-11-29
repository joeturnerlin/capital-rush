// Progress + settings. localStorage wrapped in try/catch; falls back to memory.
import { MAX_BOX, newCard, mastery } from './scheduler.js';
import { COUNTRIES } from './data/capitals.js';

const KEY = 'capitalrush.v1';
export const RANKS = [
  { name: 'Cadet', xp: 0 }, { name: 'Navigator', xp: 150 }, { name: 'Pilot', xp: 400 }, { name: 'Captain', xp: 800 },
  { name: 'Commander', xp: 1400 }, { name: 'Admiral', xp: 2200 }, { name: 'Legend', xp: 3200 },
];
export const SKINS = [
  { id: 'comet', name: 'Comet', rank: 0, body: '#ffffff', trim: '#2de2e6', trail: ['#2de2e6', '#8ff6ff', '#ffffff'] },
  { id: 'bubble', name: 'Bubblegum', rank: 1, body: '#ffd9ec', trim: '#ff3d9a', trail: ['#ff3d9a', '#ff9bd0', '#ffffff'] },
  { id: 'solar', name: 'Solar', rank: 2, body: '#fff3c4', trim: '#ffb100', trail: ['#ffd23f', '#ff8a00', '#fff3c4'] },
  { id: 'toxic', name: 'Toxic', rank: 3, body: '#e6ffd9', trim: '#4cd137', trail: ['#7cff6b', '#c8ff4d', '#ffffff'] },
  { id: 'nebula', name: 'Nebula', rank: 4, body: '#e5dcff', trim: '#8a5cff', trail: ['#8a5cff', '#ff3d9a', '#2de2e6'] },
  { id: 'rainbow', name: 'Rainbow', rank: 5, body: '#ffffff', trim: '#ff3d9a', trail: ['#ff3d3d', '#ffd23f', '#7cff6b', '#2de2e6', '#8a5cff'] },
  { id: 'gold', name: 'Golden Legend', rank: 6, body: '#fff7d1', trim: '#ffcf33', trail: ['#ffcf33', '#fff7d1', '#ff9d00'] },
];
export const BADGES = {
  first: ['First Delivery', 'Deliver your first capital'],
  streak5: ['Hot Streak', '5 correct in a row'],
  streak10: ['On Fire', '10 correct in a row'],
  streak21: ['Unstoppable', '21 correct in a row'],
  speedy: ['Lightning Fingers', 'Spell one right in under 3 seconds'],
  learner: ['Student Pilot', 'Finish Learn mode'],
  tegu: ['Tegucigalpa Tamer', 'Master Tegucigalpa'],
  blitz15: ['Blitz Master', '15 correct in one Blitz'],
  perfect: ['Perfect Quiz', '21 out of 21 on the Wednesday Test'],
  ace: ['Ace', '19 or more on the Wednesday Test'],
  globe: ['Globe Trotter', 'Get every country to 3 stars'],
};

const blank = () => ({
  v: 1,
  settings: { music: true, sound: true },
  cards: Object.fromEntries(COUNTRIES.map((c) => [c.id, newCard()])), xp: 0, skin: 'comet', badges: {}, sharedSeen: {},
  best: { practice: 0, blitz: 0, blitzCount: 0, test: 0, testTime: null },
  stats: { answered: 0, correct: 0, maxStreak: 0, tests: 0 },
});

export const state = blank();
let persistent = true;
export const canSave = () => persistent;
const nonnegative = (value) => Number.isFinite(value) && value >= 0;

function restoreKnown(target, source) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) return;
  for (const [key, fallback] of Object.entries(target)) {
    const value = source[key];
    if (typeof fallback === 'boolean' && typeof value === 'boolean') target[key] = value;
    else if (typeof fallback === 'number' && Number.isSafeInteger(value) && value >= 0) target[key] = value;
  }
}

export function load() {
  const next = blank();
  let raw;
  try { raw = localStorage.getItem(KEY); persistent = true; }
  catch { persistent = false; return state; }

  let saved;
  try { saved = JSON.parse(raw); } catch { /* keep defaults for unreadable saves */ }
  if (saved && typeof saved === 'object') {
    if (Number.isSafeInteger(saved.xp) && saved.xp >= 0) next.xp = saved.xp;
    restoreKnown(next.settings, saved.settings);
    restoreKnown(next.stats, saved.stats);
    restoreKnown(next.best, saved.best);
    next.best.test = Math.min(next.best.test, COUNTRIES.length);
    if (nonnegative(saved.best?.testTime)) next.best.testTime = saved.best.testTime;
    if (SKINS.some((skin) => skin.id === saved.skin && skin.rank <= rankIndex(next.xp))) next.skin = saved.skin;
    for (const { id } of COUNTRIES) {
      const card = next.cards[id];
      restoreKnown(card, saved.cards?.[id]);
      if (card.box > MAX_BOX) card.box = 0;
    }
    for (const id of Object.keys(BADGES)) {
      if (nonnegative(saved.badges?.[id])) next.badges[id] = saved.badges[id];
    }
    if (saved.sharedSeen && typeof saved.sharedSeen === 'object') {
      next.sharedSeen = Object.fromEntries(Object.entries(saved.sharedSeen).filter(([, seen]) => seen === true));
    }
  }
  Object.assign(state, next);
  return state;
}
export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); persistent = true; }
  catch { persistent = false; }
}
export function reset() {
  const keep = state.settings;
  Object.assign(state, blank(), { settings: keep });
  save();
}
export const rankIndex = (xp = state.xp) => RANKS.reduce((r, x, i) => (xp >= x.xp ? i : r), 0);
export function rankInfo(xp = state.xp) {
  const i = rankIndex(xp), cur = RANKS[i], next = RANKS[i + 1];
  return { i, name: cur.name, next: next ? next.name : null, into: xp - cur.xp, span: next ? next.xp - cur.xp : 1, pct: next ? (xp - cur.xp) / (next.xp - cur.xp) : 1 };
}
/** 0..100: how ready for Wednesday. Box 4+ counts as fully known. */
export function readiness() {
  const sum = COUNTRIES.reduce((a, c) => a + Math.min(mastery(state.cards[c.id]), 4) / 4, 0);
  return Math.round((sum / COUNTRIES.length) * 100);
}
export function award(id) {
  if (state.badges[id]) return false;
  state.badges[id] = Date.now(); return true;
}
