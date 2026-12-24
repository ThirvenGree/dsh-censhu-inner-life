// 2026-12-06 (user: 现在包括之后涉及到随机的都使用这个): the inner life draws from the life plugin's shared source when it is
// there, from OS entropy (unbiased) when it is not; the daily lots follow the same source.
import test from 'node:test';
import assert from 'node:assert/strict';
import {entropyRandom, uniformIndex} from '../lib/entropy-link.js';
import {dayRoll} from '../lib/day-lots.js';
import {InnerLife} from '../lib/core.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SLOT = Symbol.for('dsh.censhu.entropy.v1');

test('without the life plugin: OS entropy, unbiased', () => {
  const was = globalThis[SLOT]; delete globalThis[SLOT];
  try {
    for (let i = 0; i < 1000; i++) { const u = entropyRandom(); assert.ok(u >= 0 && u < 1); }
    const c = [0, 0, 0]; for (let i = 0; i < 30000; i++) c[uniformIndex(3)]++; assert.ok(c.every(x => Math.abs(x - 10000) < 450), c.join(','));
    assert.equal(dayRoll('k', '2026-12-06'), dayRoll('k', '2026-12-06'));
  } finally { if (was) globalThis[SLOT] = was; }
});

test('with the shared source: every draw and the daily lots go through it', () => {
  const was = globalThis[SLOT]; let draws = 0, lots = 0;
  globalThis[SLOT] = {random: () => { draws++; return .25; }, below: n => { draws++; return n - 1; }, dayRoll: () => { lots++; return .5; }};
  try {
    assert.equal(entropyRandom(), .25); assert.equal(uniformIndex(5), 4); assert.equal(dayRoll('k', '2026-12-06'), .5);
    assert.equal(draws, 2); assert.equal(lots, 1);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'entropy-link-'));
    try { assert.equal(new InnerLife({dir, life: {}}).random, entropyRandom); } finally { fs.rmSync(dir, {recursive: true, force: true}); }
  } finally { if (was) globalThis[SLOT] = was; else delete globalThis[SLOT]; }
});
