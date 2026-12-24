// 2026-12-12 (user: 研究下 引入隐藏状态与惯性 → 都做): a state changes by how long it has been; what the record no longer names
// fades; a state she does not notice herself stays out of her own turn.
import test from 'node:test';
import assert from 'node:assert/strict';
import {InnerState, applyCompare, lingerLeft, heldMinutes} from '../lib/inner-state.js';

const st = (id, intensity, more = {}) => ({id, label: 'l' + id, description: 'd', reason: 'r', intensity, influence: 'i', aware: 100, ...more});
const value = states => ({summary: 's', reason: 'r', tendency: {summary: '看不出', reason: 'r', validHours: 24}, states, conflicts: [], effects: {life: 'a', mood: 'a', expression: 'a', initiative: 'a', reflection: 'a'}, nextMinutes: 30, validMinutes: 600});
const MIN = 60000;

test('carry: the drawn strength replaces the fresh one; linger: what was not named stays at what is left and fades', () => {
  const before = {at: 0, states: [st('a', 60), st('b', 80)]}, now = 30 * MIN;
  const current = {states: [st('x', 20)], conflicts: []};
  applyCompare(current, before, {same: [{id: 'x', was: 'a'}], changed: '', against: [], carry: [{id: 'a', options: [{intensity: 55, chance: 100}, {intensity: 20, chance: 0}]}],
    linger: [{was: 'b', options: [{left: 50, chance: 100}], minutesLow: 60, minutesHigh: 60, half: 80}]}, {now, random: () => 0.3});
  const a = current.states.find(s => s.id === 'a'), b = current.states.find(s => s.id === 'b');
  assert.equal(a.intensity, 55); assert.deepEqual(a.carried, {fresh: 20, before: 60, minutes: 30});
  assert.equal(b.intensity, 40); assert.equal(b.lingering.until, now + 60 * MIN);
  assert.equal(lingerLeft(b.lingering, now + 30 * MIN), 0.8); assert.equal(lingerLeft(b.lingering, now + 60 * MIN), 0);
  const next = {states: [], conflicts: []}; applyCompare(next, {at: now, states: current.states}, {same: [], carry: [], linger: []}, {now: now + 10 * MIN});
  assert.ok(next.states.some(s => s.id === 'b'), 'what lingers goes on lingering on its own clock');
  const gone = {states: [], conflicts: []}; applyCompare(gone, {at: 0, states: [st('c', 50)]}, {same: [], carry: [], linger: [{was: 'c', options: [{left: 0, chance: 100}], minutesLow: 5, minutesHigh: 5, half: 50}]}, {now});
  assert.equal(gone.states.length, 0, 'left 0: gone');
  const old = {states: [], conflicts: []}; applyCompare(old, {at: 0, states: [st('d', 50)]}, {same: [], changed: '没变', against: []}, {now});
  assert.equal(old.states.length, 0, 'an answer without carry or linger is as before');
});

test('heldMinutes counts the versions the state was in without a break', () => {
  const h = [{at: 0, states: [{id: 'a'}]}, {at: 10 * MIN, states: [{id: 'b'}]}, {at: 20 * MIN, states: [{id: 'a'}]}, {at: 50 * MIN, states: [{id: 'a'}]}];
  assert.equal(heldMinutes(h, 'a', h[3]), 30);
});

test('a state she does not notice is not in her own turn; the judgments about her still have it; what lingers shows what is left now', async () => {
  let now = 100000; const files = new Map(); const answers = [value([st('a', 70, {aware: 0}), st('b', 40, {aware: 100})])];
  const core = {config: {enabled: true, innerStateEnabled: true, maxInnerStatesDaily: 96, innerStateFresh: false}, now: () => now, date: () => 'd', read: (n, f) => structuredClone(files.get(n) || f), write: (n, v) => files.set(n, structuredClone(v)), record: {entries: []}, sourceId: () => 'session-x', random: () => 0.5,
    personality: {record: {items: []}, active: () => [{text: 't'}]}, personalGrowth: {record: {items: []}},
    life: {status: () => ({activity: {at: 1}, life: {}, events: []}), personalSettings: () => ({role: {behavior: '核心【性格发展·自动同步开始】t【性格发展·自动同步结束】'}}), judge: async () => answers.shift()}};
  const s = new InnerState(core); await s.tick(true);
  assert.equal(s.active().states.find(x => x.id === 'a')['她自己没察觉'], true);
  assert.ok(!s.context().includes('"la"') && s.context().includes('"lb"') && !s.context().includes('aware'));
  assert.ok(!s.context().includes('misread'));
  s.record.current.states.push(st('c', 60, {lingering: {at: now, until: now + 60 * MIN, half: 50}})); now += 30 * MIN;
  assert.equal(s.active().states.find(x => x.id === 'c').intensity, 30); now += 31 * MIN; assert.ok(!s.active().states.some(x => x.id === 'c'));
});

// 2026-12-12 evening (user: 全部处理): noticed, yet taken for something else
test('a state she notices can be taken for something else: her turn has only what she takes it for, the judgments see both', async () => {
  let now = 100000; const files = new Map(); const answers = [value([st('a', 70, {misreadAs: '以为是天冷', misreadChance: 100}), st('b', 40, {misreadAs: '', misreadChance: 100}), st('c', 50, {aware: 0, misreadAs: '以为是困', misreadChance: 100})])];
  const core = {config: {enabled: true, innerStateEnabled: true, maxInnerStatesDaily: 96, innerStateFresh: false}, now: () => now, date: () => 'd', read: (n, f) => structuredClone(files.get(n) || f), write: (n, v) => files.set(n, structuredClone(v)), record: {entries: []}, sourceId: () => 'session-x',
    personality: {record: {items: []}, active: () => [{text: 't'}]}, personalGrowth: {record: {items: []}},
    life: {status: () => ({activity: {at: 1}, life: {}, events: []}), personalSettings: () => ({role: {behavior: '核心【性格发展·自动同步开始】t【性格发展·自动同步结束】'}}), judge: async () => answers.shift()}};
  const s = new InnerState(core); await s.tick(true);
  const states = s.active().states;
  assert.equal(states.find(x => x.id === 'a')['她以为是'], '以为是天冷'); assert.ok(!states.find(x => x.id === 'b')['她以为是']); assert.ok(!states.find(x => x.id === 'c')['她以为是']);
  const ctx = s.context(); assert.ok(ctx.includes('以为是天冷') && !ctx.includes('"la"') && ctx.includes('"lb"') && !ctx.includes('misread') && !ctx.includes('以为是困'));
});
