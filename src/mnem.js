// Loads mnemonics/mnemonics.json (the single editable source, written by the content writer)
// and keys each entry by the game's country id (matched on the English country name).
import { COUNTRIES } from './data/capitals.js';
export const M = {};
export let SHARED = {};
export async function loadMnemonics(url = 'mnemonics/mnemonics.json') {
  const r = await fetch(url); if (!r.ok) throw new Error('mnemonics.json missing');
  index(await r.json());
}
export function index(d) {
  for (const c of COUNTRIES) {
    const e = d.capitals.find((x) => x.country === c.en);
    if (!e) throw new Error('no mnemonic for ' + c.en);
    M[c.id] = e;
  }
  SHARED = d.shared || {};
}
export const chunkList = (m) => m.chunks.flat();
