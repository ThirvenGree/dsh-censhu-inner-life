// 2026-12-07 (用户：改 1 到 5): each thing she noticed is attended, left for later or only recorded by a draw on the model's chances.
import test from 'node:test';
import assert from 'node:assert/strict';
import {attentionPlan, drawAttentionPlan, overallAfterDraw} from '../lib/attention-plan.js';
import {attentionSchema, attentionPrompt} from '../lib/prompts.js';

const at = u => { const f = () => u; f.below = n => Math.floor(u * n); return f; };
const item = (id, decision, chances) => ({id, decision, reason: '因为', revisitMinutes: 30, ...(chances ? {chances} : {})});

test('the schema asks chances for every item', () => {
  assert.ok(attentionSchema.properties.observationDecisions.items.required.includes('chances'));
  assert.match(attentionPrompt, /程序按这些可能逐件抽签/);
});

test('each item is drawn; the leaning is kept; items without chances keep the pick', () => {
  const plan = attentionPlan([item('a', 'record', {attend: 100, later: 0, record: 0}), item('b', 'later')], new Set(['a', 'b']));
  const drawn = drawAttentionPlan(plan, at(0.5));
  assert.deepEqual(drawn.map(x => [x.id, x.decision, x.leaning ?? null]), [['a', 'attend', 'record'], ['b', 'later', null]]);
  assert.throws(() => attentionPlan([item('a', 'record', {attend: 200, later: 0, record: 0})], new Set(['a'])), /可能无效/);
});

test('the overall decision follows the draw', () => {
  const before = [{id: 'a', decision: 'attend'}, {id: 'b', decision: 'later'}];
  assert.equal(overallAfterDraw('record', [{id: 'a', decision: 'record'}], [{id: 'a', decision: 'attend', drawn: true}]), 'attend');
  assert.equal(overallAfterDraw('attend', before, [{id: 'a', decision: 'record', drawn: true}, {id: 'b', decision: 'later', drawn: true}]), 'later');
  assert.equal(overallAfterDraw('attend', before, [{id: 'a', decision: 'record', drawn: true}, {id: 'b', decision: 'record', drawn: true}]), 'record');
  assert.equal(overallAfterDraw('attend', [{id: 'a', decision: 'record'}], [{id: 'a', decision: 'record', drawn: true}]), 'attend', 'thinking over old things stays');
  assert.equal(overallAfterDraw('later', before, [{id: 'a', decision: 'attend'}]), 'later', 'nothing drawn: unchanged');
});
