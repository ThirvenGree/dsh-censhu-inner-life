// 2026-12-06 (an outside review, checked; user: 按核对后的改). The life plugin reads once a day which words her writing keeps
// reaching for and keeps the note in its own folder (dsh-cen-shu-life lib/wording-habits.js). The judgments in the life plugin
// got it; her diary here did not. It is a reminder: nothing is banned or rewritten.
// Later the same day (docs/real-world-research-8-20261206.md, item 2): the same reading also writes a few ways she has not
// been writing in, each with its chance. One is drawn here for each entry and handed over as a suggestion. What she has been
// repeating is not listed: a list of what was written is read as how to write.
import fs from 'node:fs';
import path from 'node:path';
import {entropyRandom} from './entropy-link.js';   // 2026-12-06: quantum ⊕ OS → BLAKE3 → ChaCha20, unbiased draws

const NL = String.fromCharCode(10);
/** A draw among the ways by their chances, with the chance of none (the same draw as in the life plugin). */
export function drawWay(ways, none, roll) {
  const list = (Array.isArray(ways) ? ways : []).filter(x => typeof x?.way === 'string' && x.way && x.chance > 0); if (!list.length) return null;
  const total = list.reduce((s, x) => s + x.chance, 0) + Math.max(0, Number(none) || 0); let r = Math.min(.999999, Math.max(0, Number(roll) || 0)) * total;
  for (const x of list) { if (r < x.chance) return x.way; r -= x.chance; }
  return null;
}
/** The note while it holds, else ''. `dir` is this plugin's folder; the life plugin's sits beside it. */
export function lifeWordingNote(dir, now = Date.now(), roll = entropyRandom()) {
  try {
    const r = JSON.parse(fs.readFileSync(path.join(dir, '..', 'cen-shu-life', 'wording-habits.json'), 'utf8'));
    if (!(Number(r?.noteUntil) > now)) return '';
    const way = drawWay(r.ways, r.wayNone, roll);
    return (typeof r.noteText === 'string' ? r.noteText.slice(0, 1600) : '')
      + (way ? NL + '【这一次可以这样写】' + way.slice(0, 100) + '。这是照你最近的写法想出来的另一种写法，只是一个建议：今天这件事不适合这样写，就按它本身来。' : '');
  } catch { return ''; }
}
