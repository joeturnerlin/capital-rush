// Answer matching + spelling feedback. Pure functions, no DOM.

/** Lowercase, strip accents/ñ, ignore spaces, punctuation and symbols. */
export function normalize(s) {
  return String(s)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}

/** Exactly correct (ignoring case/accents/spacing/hyphens/periods) against any accepted form? */
export function isCorrect(input, accept) {
  const n = normalize(input);
  return n.length > 0 && accept.some((a) => normalize(a) === n);
}

/**
 * Optimal-string-alignment edit script between typed `a` and target `b` (both normalized).
 * Returns ops: {t:'ok'|'sub'|'ins'|'del'|'swap', a, b, ai, bi}
 *  ins = typed has an extra letter, del = typed is missing a letter, swap = two neighbours reversed.
 */
export function editScript(typed, target) {
  const a = [...typed], b = [...target];
  const n = a.length, m = b.length;
  const d = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = 0; i <= n; i++) d[i][0] = i;
  for (let j = 0; j <= m; j++) d[0][j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  const ops = [];
  let i = n, j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1] && d[i][j] === d[i - 1][j - 1]) {
      ops.push({ t: 'ok', a: a[i - 1], b: b[j - 1], ai: i - 1, bi: j - 1 }); i--; j--;
    } else if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] && d[i][j] === d[i - 2][j - 2] + 1) {
      ops.push({ t: 'swap', a: a.slice(i - 2, i).join(''), b: b.slice(j - 2, j).join(''), ai: i - 2, bi: j - 2 }); i -= 2; j -= 2;
    } else if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + 1) {
      ops.push({ t: 'sub', a: a[i - 1], b: b[j - 1], ai: i - 1, bi: j - 1 }); i--; j--;
    } else if (i > 0 && d[i][j] === d[i - 1][j] + 1) {
      ops.push({ t: 'ins', a: a[i - 1], b: '', ai: i - 1, bi: j }); i--;
    } else {
      ops.push({ t: 'del', a: '', b: b[j - 1], ai: i, bi: j - 1 }); j--;
    }
  }
  ops.reverse();
  return { distance: d[n][m], ops };
}

const up = (s) => s.toUpperCase();

/**
 * Grade a typed answer. Returns:
 *  { ok: true }                                  correct
 *  { ok: false, kind: 'near'|'wrong'|'empty', distance, target, ops, messages[] }
 * `target` is the closest accepted form (as written, with accents) so feedback is shown against it.
 */
export function grade(input, accept) {
  if (isCorrect(input, accept)) return { ok: true };
  const typed = normalize(input);
  if (!typed) return { ok: false, kind: 'empty', distance: Infinity, target: accept[0], ops: [], messages: ['Type your answer first.'] };
  let best = null;
  for (const form of accept) {
    const nf = normalize(form);
    const r = editScript(typed, nf);
    if (!best || r.distance < best.distance) best = { ...r, target: form, norm: nf };
  }
  const limit = best.norm.length <= 5 ? 2 : 3;
  const kind = best.distance <= limit ? 'near' : 'wrong';
  return { ok: false, kind, distance: best.distance, target: best.target, norm: best.norm, ops: best.ops, messages: kind === 'near' ? describe(best.ops, best.norm) : [] };
}

/** Plain-English, specific, kind messages for each wrong spot. */
export function describe(ops, norm) {
  const out = [];
  for (const o of ops) {
    if (o.t === 'sub') out.push(`You typed ${up(o.a)} but it should be ${up(o.b)} (letter ${o.bi + 1}).`);
    else if (o.t === 'ins') out.push(`There is an extra ${up(o.a)} in there. Take it out!`);
    else if (o.t === 'del') {
      const before = norm.slice(Math.max(0, o.bi - 2), o.bi);
      out.push(before ? `A letter is missing: ${up(o.b)}, right after "${up(before)}".` : `The first letter should be ${up(o.b)}.`);
    } else if (o.t === 'swap') out.push(`${up(o.a)} should be ${up(o.b)}: two letters are swapped.`);
  }
  return out;
}

/**
 * Map the edit script onto the displayed correct answer (with accents/spaces) for coloring.
 * Returns an array of {ch, state:'ok'|'fix'} for the display string; 'fix' marks letters
 * that the player got wrong or left out.
 */
export function markDisplay(display, ops) {
  const flagged = new Set();
  for (const o of ops) {
    if (o.t === 'sub' || o.t === 'del') flagged.add(o.bi);
    else if (o.t === 'swap') { flagged.add(o.bi); flagged.add(o.bi + 1); }
  }
  let k = 0;
  const marks = [];
  for (const ch of display) {
    if (normalize(ch)) { marks.push({ ch, state: flagged.has(k) ? 'fix' : 'ok' }); k++; }
    else marks.push({ ch, state: 'sp' });
  }
  return marks;
}

/** What he typed, with the wrong/extra letters flagged. */
export function markTyped(input, ops) {
  const typed = [...String(input).trim()];
  const bad = new Set();
  for (const o of ops) {
    if (o.t === 'sub' || o.t === 'ins') bad.add(o.ai);
    else if (o.t === 'swap') { bad.add(o.ai); bad.add(o.ai + 1); }
  }
  let k = 0;
  return typed.map((ch) => {
    if (normalize(ch)) { const r = { ch, state: bad.has(k) ? 'bad' : 'ok' }; k++; return r; }
    return { ch, state: 'sp' };
  });
}
