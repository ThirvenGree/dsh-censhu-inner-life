// 2026-12-12 (user: 查这两处; 不要沿用上一版的): an answer that goes ahead but lacks the tendency's texts is asked once more at
// once; nothing of the version before is carried in; what came back is kept by shape only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {InnerState, validateInnerState} from '../lib/inner-state.js';

const value = (id, label, tendency = {summary: '看不出', reason: 'r', validHours: 24}) => ({summary: label, reason: 'r', tendency, states: [{id, label, description: 'd', reason: 'r', intensity: null, influence: 'i'}], conflicts: [], effects: {life: 'a', mood: 'a', expression: 'a', initiative: 'a', reflection: 'a'}, nextMinutes: 60, validMinutes: 120});
function setup(answers) {
  let now = 100000; const files = new Map(), calls = [];
  const core = {config: {enabled: true, innerStateEnabled: true, maxInnerStatesDaily: 96}, now: () => now, date: () => 'd', read: (n, f) => structuredClone(files.get(n) || f), write: (n, v) => files.set(n, structuredClone(v)), record: {entries: []}, sourceId: () => 'session-x',
    personality: {record: {items: []}, active: () => [{text: '遇事沉稳'}]}, personalGrowth: {record: {items: []}},
    life: {status: () => ({activity: {at: 1}, life: {}, events: []}), recentRecords: () => [{at: '2026-12-12 09:00', kind: 'event', what: '灯泡坏了'}], personalSettings: () => ({role: {behavior: '核心【性格发展·自动同步开始】遇事沉稳【性格发展·自动同步结束】'}}),
      judge: async (system, _s, input, options) => { calls.push({feature: options.feature}); const a = answers.shift(); if (a instanceof Error) throw a; return a; }}};
  return {state: new InnerState(core), calls, later: () => { now += 61000; }};
}

test('the tendency without its texts is asked once more; the second answer is taken', async () => {
  const x = setup([value('a', '安稳', {validHours: 24}), value('b', '有点烦')]);
  await x.state.tick(true);
  assert.equal(x.calls.length, 2); assert.equal(x.state.record.status, 'ready'); assert.equal(x.state.active().states[0].label, '有点烦');
  assert.deepEqual(x.state.record.lastBad.fields, [{field: 'tendency.summary', shape: '没有'}, {field: 'tendency.reason', shape: '没有'}]); assert.equal(x.state.record.lastBad.retried, true);
});

test('missing again: it fails as before, naming what came back; nothing older stands in', async () => {
  const x = setup([value('a', '安稳'), value('b', '又少了', {summary: ['x'], validHours: 24}), value('c', '还是少了', {summary: ['x'], validHours: 24})]);
  await x.state.tick(true); assert.equal(x.state.active().states[0].label, '安稳');
  x.later(); await x.state.tick(true);
  assert.equal(x.calls.length, 3, 'one more ask, not two'); assert.equal(x.state.record.status, 'degraded');
  assert.match(x.state.record.error, /tendency\.summary（不是文字（数组））、tendency\.reason（没有）/);
  assert.equal(x.state.active().states[0].label, '安稳', 'what she had stays as it was; nothing new is made of it');
  assert.throws(() => validateInnerState(value('d', 'x', {summary: 3, reason: 'r', validHours: 3}), 0), e => e.fields[0].shape === '不是文字（number）');
});

test('an answer that is fine is asked once; a skip is not asked again', async () => {
  const x = setup([value('a', '安稳')]); await x.state.tick(true); assert.equal(x.calls.length, 1);
  const y = setup([{decision: 'skip', reason: '没变', nextMinutes: 30}]); await y.state.tick(true); assert.equal(y.calls.length, 1);
});
