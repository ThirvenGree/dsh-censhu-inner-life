/* 2026-12-06 (user: 现在包括之后涉及到随机的都使用这个): the inner life draws from the same randomness source as the life
 * plugin (dsh-cen-shu-life/lib/entropy.js: Outshift QRNG ⊕ OS entropy → BLAKE3 → ChaCha20, unbiased sampling), found
 * through globalThis so the two packages need not import each other. Until the life plugin has made it (or in this
 * plugin's own tests) the draws use OS entropy directly, also unbiased. */
import crypto from 'node:crypto';

const SLOT = Symbol.for('dsh.censhu.entropy.v1');
const source = () => globalThis[SLOT] || null;
const TWO53 = 9007199254740992;
const os53 = () => { const b = crypto.randomBytes(8); return ((b.readUInt32LE(0) >>> 5) * 67108864 + (b.readUInt32LE(4) >>> 6)) / TWO53; };
const osBelow = n => n <= 281474976710655 ? crypto.randomInt(0, n) : Math.floor(os53() * n);

export const entropyRandom = Object.assign(() => { const s = source(); return s ? s.random() : os53(); }, {
  below: n => { n = Math.floor(Number(n)); if (!(n > 1)) return 0; const s = source(); return s ? s.below(n) : osBelow(n); },
  entropy: true,
});

/** An index in [0, n), exactly uniform for any random function on the 2^-53 grid (rejection, equal buckets). */
export function uniformIndex(n, random = entropyRandom) {
  n = Math.floor(Number(n)); if (!(n > 1)) { if (n === 1 && typeof random?.below !== 'function') random(); return 0; }   // one draw is used up as before, so stand-in sequences line up
  if (typeof random?.below === 'function') return random.below(n);
  const lim = TWO53 - (TWO53 % n), q = lim / n; let u = 0;
  for (let i = 0; i < 64; i++) { u = Math.max(0, Math.min(1 - 2 ** -53, Number(random()) || 0)); const x = Math.floor(u * TWO53); if (x < lim) return Math.min(n - 1, Math.floor(x / q)); }
  return Math.min(n - 1, Math.floor(u * n));
}
