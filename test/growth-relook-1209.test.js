// 2026-12-09 (user, after the living card: “都做，还有就是时间都不要隔一周”): her accumulated items are re-looked at within six
// days, can be asked for early by the look at her card, and what the user deleted does not come back.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {InnerLife} from '../lib/core.js';
import {growthNextHours, growthPrompt, growthFreshNote} from '../lib/personal-growth.js';
import {daysUntilLot} from '../lib/day-lots.js';
import {nextLookHours} from '../lib/personality.js';

const DAY = 86400000;
const item = (id, text, v = {}) => ({id, kind: '习惯', text, reason: '当初的理由', reviewAt: 0, createdAt: 0, evidenceIds: ['diary:0'], evidenceSnapshots: [], source: 'character-life', ...v});
const change = (v = {}) => ({id: '', operation: 'upsert', kind: '习惯', text: '饭后走一圈', reason: '这几天都这样', evidenceIds: ['diary:1'], reviewAfterDays: 30, mergeIds: [], projectState: 'uncertain', completionRefs: [], ...v});
async function fixture(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'growth-relook-'));
  let now = Date.UTC(2026, 11, 9, 4); const asked = [], synced = [];
  const life = {capabilities: {personalGrowth: 1}, personalSettings: () => ({role: {id: 'r', name: '小禾'}, profile: {name: '小禾'}, fingerprint: 'v1'}),
    answer: () => ({choice: 'proceed', reason: '没有变化', changes: [], nextReviewHours: 0, dailyChance: 100}),
    judge: async (p, s, input) => { asked.push({p, s, input}); return input.candidate ? {approvedIndices: input.candidate.map((_, i) => i), reason: '有近期的事'} : life.answer(input); },
    syncPersonalGrowth: async request => { synced.push(request); return {life: true, cosplay: true}; }};
  const core = new InnerLife({dir, life, now: () => now}); core.statusSnapshot = {sessionIds: ['main']};
  core.record.entries = [{id: 'diary:1', reviewedAt: now, at: now, reflection: '饭后又走了一圈', eventIds: []}];
  try { await fn(core, life, asked, synced, ms => { now += ms; }); } finally { fs.rmSync(dir, {recursive: true, force: true}); }
}

test('the next look: hours within six days, else a chance per day, the sixth day at the latest', () => {
  const now = Date.UTC(2026, 11, 9, 4);
  assert.equal(growthNextHours({nextReviewHours: 30}, now), 30);
  assert.equal(growthNextHours({nextReviewHours: 2000}, now), 144, 'an old long answer is kept to six days');
  assert.equal(growthNextHours({nextReviewHours: 0, dailyChance: 100}, now), 24);
  assert.equal(growthNextHours({nextReviewHours: 0, dailyChance: 3}, now), Math.min(6, daysUntilLot('growth', now, 3)) * 24);
  assert.equal(growthNextHours({}, now), 144);
  // the personality look and the check of the traits likewise
  assert.equal(nextLookHours({nextHours: 168}, 'personality', now), 144); assert.equal(nextLookHours({nextHours: 168}, 'personality', now, false), 168);
  assert.equal(nextLookHours({nextHours: 0, dailyChance: 1}, 'personality', now), Math.min(144, daysUntilLot('personality', now, 1) * 24));
  const p = growthPrompt({});
  assert.match(p, /reviewAfterDays为1至6/); assert.match(p, /最迟第六天看一次/); assert.doesNotMatch(p, /2160|1至90/); assert.ok(p.endsWith(growthFreshNote));
  assert.match(growthPrompt({lookWithinWeek: false, growthFresh: false}), /1至2160小时/);
  assert.doesNotMatch(growthFreshNote, /比如|例如/);
});

test('a re-look comes by itself within six days and gets the items without their old reasons', () => fixture(async (c, l, asked, synced, advance) => {
  const g = c.personalGrowth; g.record.processed = ['diary:1']; g.record.items = [item('a', '睡前看几页书', {createdAt: c.now() - 40 * DAY, reviewAt: c.now() + 50 * DAY})]; g.record.nextReviewAt = c.now() + 5 * DAY;
  await g.tick(); assert.equal(asked.length, 0, 'not yet');
  advance(5 * DAY + 1000); await g.tick();
  assert.equal(asked.length, 1, 'the item\'s own date 50 days out no longer holds the look back');
  assert.deepEqual(asked[0].input.existing, [{id: 'a', kind: '习惯', text: '睡前看几页书', days: 45}]);
  assert.ok(asked[0].s.required.includes('dailyChance')); assert.equal(asked[0].p, growthPrompt({}));
  assert.equal(g.record.nextReviewAt, c.now() + 24 * 3600000, 'chance 100: the next day'); assert.equal(g.record.status, 'ready');
  // keeping an item on nothing but itself does not count; with something from her recent days it does, and its own date is within six days
  l.answer = () => ({choice: 'proceed', reason: 'r', changes: [change({id: 'a', operation: 'keep', text: '睡前看几页书', evidenceIds: ['a']})], nextReviewHours: 200, dailyChance: 0});
  advance(DAY + 1000); await g.tick(); assert.deepEqual(g.record.lastRejected, [0]); assert.equal(g.record.nextReviewAt, c.now() + 144 * 3600000);
  l.answer = () => ({choice: 'proceed', reason: 'r', changes: [change({id: 'a', operation: 'keep', text: '睡前看几页书', evidenceIds: ['a', 'diary:1'], reviewAfterDays: 60})], nextReviewHours: 12, dailyChance: 0});
  advance(6 * DAY + 1000); await g.tick(); assert.equal(g.record.items[0].reviewAt, c.now() + 6 * DAY); assert.equal(g.record.items[0].reviewedAt, c.now());
}));

test('the look at her card asks for items to be taken one by one; the model removes one and it leaves', () => fixture(async (c, l, asked, synced) => {
  const g = c.personalGrowth; g.record.processed = ['diary:1']; g.record.items = [item('a', '睡前看几页书'), item('b', '周末去早市')]; g.record.nextReviewAt = c.now() + 5 * DAY;
  assert.deepEqual(g.requestRecheck({ids: ['b', 'nope', 'b'], why: '最近的日子里没有出现'}), {ok: true, ids: ['b']});
  assert.deepEqual(g.requestRecheck({ids: ['nope']}), {ok: false, ids: []});
  assert.equal(g.view().recheck.why, '最近的日子里没有出现'); assert.ok(g.record.nextReviewAt <= c.now());
  l.answer = input => { assert.deepEqual(input.recheck.ids, ['b']); assert.match(input.recheck.说明, /逐条看/); return {choice: 'proceed', reason: 'r', changes: [change({id: 'b', operation: 'remove', text: '周末去早市', reason: '这阵子周末都在家', evidenceIds: ['diary:1']})], nextReviewHours: 48, dailyChance: 0}; };
  await g.tick();
  assert.deepEqual(g.record.items.map(x => x.id), ['a']); assert.equal(g.view().recheck, null, 'done with'); assert.equal(synced.length, 1); assert.deepEqual(synced[0].items.map(x => x.id), ['a']);
  assert.equal(g.record.history.at(-1).changes[0].operation, 'remove');
}));

test('what the user deleted leaves the record and the card and is not added again', () => fixture(async (c, l, asked, synced) => {
  const g = c.personalGrowth; g.record.processed = ['diary:1']; g.record.items = [item('a', '睡前看几页书'), item('b', '周末去早市')];
  await assert.rejects(() => g.userRemove('nope'), /没有这一条积累/);
  const view = await g.userRemove('b');
  assert.deepEqual(view.items.map(x => x.id), ['a']); assert.deepEqual(view.userRemoved.map(x => x.text), ['周末去早市']);
  assert.equal(synced.length, 1); assert.match(synced[0].id, /^growth:user-remove:/); assert.deepEqual(synced[0].items.map(x => x.id), ['a']);
  assert.equal(g.record.history.at(-1).reason, '用户删除');
  // the model proposes the same text again, and something new: only the new one gets through, and both judgments were told
  g.record.nextReviewAt = 0; l.answer = input => { assert.deepEqual(input.userRemoved.items, ['周末去早市']); return {choice: 'proceed', reason: 'r', changes: [change({text: '周末去早市'}), change()], nextReviewHours: 24, dailyChance: 0}; };
  await g.tick();
  assert.deepEqual(g.record.lastRejected, [0]); assert.deepEqual(g.record.items.map(x => x.text), ['睡前看几页书', '饭后走一圈']);
  const review = asked.find(a => a.input.candidate); assert.deepEqual(review.input.userRemoved, ['周末去早市']); assert.match(review.p, /userRemoved（用户删除过的条目）意思不相同也不相近/);
  assert.deepEqual(g.userAllow('b').userRemoved, []);
  // a sync that fails leaves the deletion standing; the ordinary sync catches up later
  l.syncPersonalGrowth = async () => { throw Error('角色卡接口没就绪'); };
  const after = await g.userRemove('a'); assert.ok(!after.items.some(x => x.id === 'a')); assert.equal(g.record.sync.status, 'pending');
  const host = fs.readFileSync(new URL('../lib/host.js', import.meta.url), 'utf8');
  for (const k of ['growthRecheck:', 'growthRemove:', 'growthAllow:', 'growthState:']) assert.ok(host.includes(k), k);
}));
