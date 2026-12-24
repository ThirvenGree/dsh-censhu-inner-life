// 2026-12-03 (user: “前五条都做”): the inner state is written from what is recorded, and only then laid beside the last version
import test from 'node:test';
import assert from 'node:assert/strict';
import {InnerState, applyCompare} from '../lib/inner-state.js';

const value = (id, label) => ({summary: label, reason: 'r', tendency: {summary: '看不出', reason: 'r', validHours: 24}, states: [{id, label, description: 'd', reason: 'r', intensity: null, influence: 'i'}], conflicts: [], effects: {life: 'a', mood: 'a', expression: 'a', initiative: 'a', reflection: 'a'}, nextMinutes: 30, validMinutes: 90});
function setup(answers, {records = [{at: '2026-12-03 09:00', kind: 'event', what: '灯泡坏了'}], config = {}} = {}) {
  let now = 100000; const files = new Map(), calls = [];
  const core = {config: {enabled: true, innerStateEnabled: true, maxInnerStatesDaily: 96, ...config}, now: () => now, date: () => 'd', read: (n, f) => structuredClone(files.get(n) || f), write: (n, v) => files.set(n, structuredClone(v)), record: {entries: []}, sourceId: () => 'session-x',
    personality: {record: {items: []}, active: () => [{text: '遇事沉稳'}]}, personalGrowth: {record: {items: []}},
    life: {status: () => ({activity: {at: 1}, life: {}, events: []}), recentRecords: () => records, personalSettings: () => ({role: {behavior: '核心【性格发展·自动同步开始】遇事沉稳【性格发展·自动同步结束】'}}),
      judge: async (system, _s, input, options) => { calls.push({system, input, feature: options.feature}); const a = answers.shift(); if (a instanceof Error) throw a; return a; }}};
  return {state: new InnerState(core), calls, later: () => { now += 61000; }};
}

test('the old wording and her personality are not in the input; the comparison comes after', async () => {
  const x = setup([value('a', '安稳'), value('b', '有点烦'), {same: [{id: 'b', was: 'a'}], changed: '比上次烦', against: ['灯泡坏了她拖着没管，和“遇事沉稳”对不上']}]);
  await x.state.tick(true); assert.equal(x.calls.length, 1, 'nothing to compare with the first time');
  x.later(); await x.state.tick(true); assert.deepEqual(x.calls.map(c => c.feature), ['inner-state', 'inner-state', 'inner-state-compare']);
  const {input, system} = x.calls[1]; assert.ok(!('previous' in input) && !('stateStreaks' in input) && !('personality' in input)); assert.equal(input.records.length, 1); assert.ok(!JSON.stringify(input).includes('沉稳')); assert.ok(!system.includes('previous'));
  assert.equal(x.calls[2].input.before.states[0].label, '安稳');
  const now = x.state.active(); assert.equal(now.states[0].id, 'a', 'the same thing keeps its number'); assert.equal(now.states[0].label, '有点烦'); assert.equal(now.changed, '比上次烦'); assert.equal(now.against.length, 1);
});

test('a comparison that fails costs nothing; without records, or switched off, it is as before', async () => {
  let x = setup([value('a', '安稳'), value('b', '有点烦'), Error('offline')]);
  await x.state.tick(true); x.later(); await x.state.tick(true); assert.equal(x.state.active().states[0].label, '有点烦'); assert.equal(x.state.record.status, 'ready'); assert.match(x.state.active().compareError, /offline/);
  for (const o of [{records: []}, {config: {innerStateFresh: false}}]) { x = setup([value('a', '安稳'), value('b', '有点烦')], o); await x.state.tick(true); x.later(); await x.state.tick(true); assert.equal(x.calls.length, 2); assert.ok('previous' in x.calls[1].input); }
});

test('numbers are only taken over from what was there, once', () => {
  const c = {states: [{id: 'x'}, {id: 'y'}], conflicts: []};
  applyCompare(c, {states: [{id: 'old'}]}, {same: [{id: 'x', was: 'old'}, {id: 'y', was: 'old'}, {id: 'y', was: 'nowhere'}], changed: '', against: []});
  assert.deepEqual(c.states.map(s => s.id), ['old', 'y']);
});
