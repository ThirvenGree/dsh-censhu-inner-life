// 2026-12-10 (user: “都处理”): her interests had not gained a topic for nineteen days. The reading now also writes what
// may be beginning, each with how likely, and how likely nothing is; the program draws once. Stand-ins for the model and
// the dice; no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Interests, drawSprout} from '../lib/interests.js';

const src = fs.readFileSync(new URL('../lib/interests.js', import.meta.url), 'utf8');
const DAY = 86400000, sources = [{id: 's1', body: '午休时在旧货摊翻了一会儿老邮票'}, {id: 's2', body: '看了一个修钢笔的视频'}];
const sprout = (topic, weight, more = {}) => ({topic, state: '有点想再碰', reason: '她自己停下来看了', pull: '想知道它是怎么回事', evidence: ['s1'], validDays: 5, weight, ...more});

test('one of the things that may be beginning is drawn by the numbers given, or none is', () => {
  const now = Date.now(), value = {sprouts: [sprout('老邮票', 30), sprout('修钢笔', 20, {evidence: ['s2']})], sproutNone: 50};
  const first = drawSprout(value, [], sources, now, () => 0.1);
  assert.equal(first.picked.topic, '老邮票'); assert.equal(first.picked.expiresAt, now + 5 * DAY); assert.deepEqual(first.picked.evidence, [sources[0]]); assert.equal(first.picked.pull, '想知道它是怎么回事'); assert.ok(first.picked.id);
  assert.equal(drawSprout(value, [], sources, now, () => 0.4).picked.topic, '修钢笔');
  const none = drawSprout(value, [], sources, now, () => 0.7); assert.equal(none.picked, null); assert.equal(none.none, 50); assert.deepEqual(none.options, [{topic: '老邮票', weight: 30}, {topic: '修钢笔', weight: 20}]);
});

test('what does not rest on this batch, is already hers, or comes without a number for “nothing” is not drawn', () => {
  const now = Date.now();
  assert.equal(drawSprout({sprouts: [], sproutNone: 10}, [], sources, now, () => 0), null);
  assert.equal(drawSprout({sprouts: [sprout('没有依据', 90, {evidence: ['x9']}), sprout('', 90), sprout('权重不对', 0), sprout('太久', 50, {validDays: 400})], sproutNone: 0}, [], sources, now, () => 0), null);
  assert.equal(drawSprout({sprouts: [sprout('老邮票', 90)], sproutNone: 0}, [{topic: '老邮票'}], sources, now, () => 0), null, 'a topic she already has');
  const unsaid = drawSprout({sprouts: [sprout('老邮票', 90)]}, [], sources, now, () => 0); assert.equal(unsaid.picked, null, 'how likely nothing is, is the model\'s to give'); assert.equal(unsaid.none, null);
});

function setup(reply, config = {}) {
  let now = Date.now(), store; const asked = [];
  const c = {dir: 'Z:/synthetic/inner', now: () => now, random: () => 0.1, config: {enabled: true, ...config}, read: (_f, d) => store || d, write: (_f, r) => { store = structuredClone(r); }, record: {entries: []}, sourceId: () => 'main',
    life: {status: () => ({enabled: true, sessionIds: ['main'], events: [{id: 'event', name: '午休时在旧货摊翻了一会儿老邮票'}]}), judge: async (p, _s, input) => { asked.push({p, input}); return reply(input); }}};
  return {c, asked, store: () => store};
}

test('a reading that keeps everything can still let one begin; it is kept with what it rests on and shown on the page', async () => {
  const x = setup(input => ({decision: 'keep', reason: '没有变化', nextMinutes: 60, changes: [], revisitCount: 0, sprouts: [sprout('老邮票', 80, {evidence: [input.sources[0].id]})], sproutNone: 20}));
  const interest = new Interests(x.c); await interest.tick();
  assert.match(x.asked[0].p, /sprouts 写眼下可能冒出来的新兴趣/); assert.match(x.asked[0].p, /sproutNone 写这一次什么新兴趣都没冒出来的可能性/);
  assert.deepEqual(interest.active().map(i => i.topic), ['老邮票']);
  const row = x.store().history.at(-1); assert.equal(row.drawn, true); assert.equal(row.previous, null); assert.equal(row.evidence.length, 1);
  assert.equal(interest.view().sprout.picked, '老邮票'); assert.deepEqual(interest.view().sprout.options, [{topic: '老邮票', weight: 80}]);
});

test('config "interestSprouts": false asks as before and draws nothing', async () => {
  const x = setup(input => ({decision: 'keep', reason: '没有变化', nextMinutes: 60, changes: [], revisitCount: 0, sprouts: [sprout('老邮票', 100, {evidence: [input.sources[0].id]})], sproutNone: 0}), {interestSprouts: false});
  const interest = new Interests(x.c); await interest.tick();
  assert.ok(!x.asked[0].p.includes('sprouts 写眼下')); assert.deepEqual(interest.active(), []); assert.equal(interest.view().sprout, null);
});

test('the note gives no figure and no example; a reading cut off by a shutdown no longer leaves “判断中” standing', () => {
  const note = src.match(/const sproutNote='([^']+)'/)[1];
  assert.ok(!/例如|比如|平常人|一般人|多数人|%|百分之/.test(note)); assert.match(note, /程序按这些数抽一次/);
  let store = {status: 'Gemini 判断中', items: [], history: []};
  const interest = new Interests({read: () => store, write: () => {}, now: () => Date.now(), config: {}});
  assert.equal(interest.record.status, '等待新线索');
  assert.ok(src.includes('interestSprouts!==false'));
});
