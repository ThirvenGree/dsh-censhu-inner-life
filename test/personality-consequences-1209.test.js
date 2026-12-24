// 2026-12-09 (life plugin docs/living-persona-research-20261209.md, item 9; user: 人设应该是动态的、符合真实世界的 → 都做):
// her personality is judged from what happened and what came of it, and the direction is left open.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {consequenceNote, evidenceReading} from '../lib/personality.js';

test('the personality judgment is asked from events and what came of them, in either direction', () => {
  assert.match(consequenceNote, /从发生过的事和它的后果里来/);
  assert.match(consequenceNote, /变化的方向不限于变好/);
  assert.match(consequenceNote, /轻重到中等为止/);
  assert.match(consequenceNote, /也可以什么都没有改变/);
  assert.doesNotMatch(consequenceNote, /比如|例如/, 'no example lines');
  assert.doesNotMatch(consequenceNote, /\d/, 'no number to lean on');
  const source = fs.readFileSync(new URL('../lib/personality.js', import.meta.url), 'utf8');
  assert.ok(source.includes("+(c.config.personalityConsequences===false?'':consequenceNote)"), 'the switch gives the earlier prompt back');
});

test('what a thing left behind reaches the judgment as a world record it can read', () => {
  const reading = evidenceReading([{id: 'world:aftermath:l1', origin: 'world-record', text: '一件事过去以后留下的：一件事 → 一个后果'}, {id: 'm1', origin: 'memory', text: '一条记忆'}]);
  assert.equal(reading.readable.worldEvidence.rows.length, 1);
  assert.match(reading.readable.worldEvidence.description, /一件事过去以后留下的/);
  assert.deepEqual(reading.upfront.map(x => x.id), ['m1']);
});
