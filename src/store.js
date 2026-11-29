// Progress + settings. localStorage wrapped in try/catch; falls back to memory.
import { newCard, mastery } from './scheduler.js';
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
  cards: {}, xp: 0, skin: 'comet', badges: {}, sharedSeen: {},
  best: { practice: 0, blitz: 0, blitzCount: 0, test: 0, testTime: null },
  stats: { answered: 0, correct: 0, maxStreak: 0, tests: 0 },
});

let mem = null;
export const state = blank();

function merge(into, from) {
  for (const k of Object.keys(from || {})) {
    if (from[k] && typeof from[k] === 'object' && !Array.isArray(from[k]) && into[k] && typeof into[k] === 'object') merge(into[k], from[k]);
    else into[k] = from[k];
  }
}
export function load() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch (e) { raw = mem; }
  if (raw) { try { merge(state, JSON.parse(raw)); } catch (e) { /* ignore corrupt */ } }
  for (const c of COUNTRIES) if (!state.cards[c.id]) state.cards[c.id] = newCard();
  return state;
}
export function save() {
  const raw = JSON.stringify(state);
  mem = raw;
  try { localStorage.setItem(KEY, raw); } catch (e) { /* works without storage */ }
}
export function reset() {
  const keep = { ...state.settings };
  Object.assign(state, blank()); state.settings = keep;
  for (const c of COUNTRIES) state.cards[c.id] = newCard();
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
