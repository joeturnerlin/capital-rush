// Practice scheduler: Leitner boxes with short intervals (the quiz is days away) plus
// in-session retry for misses. Pure functions.

export const MAX_BOX = 5;
// Minutes until a card is due again, by box. Short on purpose: the quiz is days away, and a player who keeps
// getting a capital right should see it mastered (box 4) within about an hour of play, not the next day.
// A correct answer only moves a card up after half its interval has passed (see review), so mastery still
// needs three right answers spread over 20+ minutes.
export const INTERVALS_MIN = [0, 3, 10, 30, 240, 1440];
const MIN = 60 * 1000;

export const newCard = () => ({ box: 0, seen: false, dueAt: 0, lastAt: 0, right: 0, wrong: 0 });

/** Apply one graded answer. Returns a new card. */
export function review(card, correct, now) {
  const c = { ...card, seen: true, lastAt: now };
  if (correct) {
    c.right += 1;
    // Repeating the same card minutes apart must not inflate mastery: only box 0->1 and 1->2
    // may grow inside a session; later boxes need real time between reviews.
    const gap = now - card.lastAt;
    if (card.box < 2 || gap >= INTERVALS_MIN[card.box] * MIN * 0.5) c.box = Math.min(MAX_BOX, card.box + 1);
  } else {
    c.wrong += 1;
    c.box = card.box >= 3 ? 1 : 0; // a miss sends strong cards back to box 1, weak ones to 0
  }
  c.dueAt = correct ? now + INTERVALS_MIN[c.box] * MIN : now;
  return c;
}

export const mastery = (card) => (card.seen ? card.box : 0);
export const isMastered = (card) => card.box >= 4;

/** Higher = ask sooner. Weak and overdue first; unseen cards count as weak. */
export function priority(card, now, hard = false) {
  const overdue = Math.max(0, now - card.dueAt) / MIN;
  const due = card.dueAt <= now;
  const weak = (MAX_BOX - card.box) * 10;
  const missBias = Math.min(card.wrong, 6) * 3;
  const hardBias = hard && card.box < 4 ? 8 : 0; // tricky spellings get extra airtime until mastered
  // Asked in the last 10 minutes: push it back so back-to-back missions feel different (player feedback:
  // "the missions do the same capitals every time"). Misses are due again at once, so they still return.
  const since = (now - card.lastAt) / MIN;
  const recent = card.seen && since < 10 ? 60 * (1 - since / 10) : 0;
  return (due ? 100 : 0) + weak + missBias + hardBias - recent + Math.min(overdue, 60) * 0.2;
}

/**
 * Pick the next country id. `cards` maps id -> card. `recent` ids (most recent last) are avoided
 * if anything else is available; `retry` ids that are ripe (>= 2 questions old) jump the queue.
 */
export function pickNext(cards, ids, now, { recent = [], retry = [], rng = Math.random, hard = {}, avoid = [] } = {}) {
  const ripe = retry.filter((id) => !recent.slice(-2).includes(id));
  if (ripe.length) return ripe[0];
  // `avoid` = already asked this mission; fall back to the short recent window once those run out.
  let pool = ids.filter((id) => !avoid.includes(id) && !recent.slice(-3).includes(id));
  if (!pool.length) pool = ids.filter((id) => !recent.slice(-3).includes(id));
  if (!pool.length) pool = ids.filter((id) => id !== recent[recent.length - 1]);
  if (!pool.length) pool = ids;
  // Weighted random draw (softmax, temperature 12): weak/due/hard cards come up more often, but every
  // mission is a different mix. A strict "highest priority first" made every mission the same 12.
  const ps = pool.map((id) => priority(cards[id], now, !!hard[id]));
  const top = Math.max(...ps);
  const ws = ps.map((p) => Math.exp((p - top) / 12));
  let r = rng() * ws.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) { r -= ws[i]; if (r <= 0) return pool[i]; }
  return pool[pool.length - 1];
}

/** Score for a correct answer: drains linearly from 1000 to a floor of 150 over `drainSec`. */
export function answerScore(seconds, { drainSec = 20, usedHint = false, combo = 1 } = {}) {
  const frac = Math.max(0, 1 - seconds / drainSec);
  let s = 150 + 850 * frac;
  if (usedHint) s *= 0.5;
  return Math.round(s * combo);
}

export const comboMultiplier = (streak) => Math.min(5, 1 + Math.floor(streak / 3));
