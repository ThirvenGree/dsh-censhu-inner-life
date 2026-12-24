import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {drawActivity, validActivityChances} from '../lib/activity-draw.js';
import {attentionSchema, attentionPrompt} from '../lib/prompts.js';

test('the way of spending solitude is drawn from the chances the model gave', () => {
  const seq = v => { let i = 0; return () => v[i++ % v.length]; };
  const d = {activity: 'experience', activityChances: {experience: 50, recall: 30, browse: 20}};
  assert.equal(drawActivity(d, {autonomousTools: true, random: seq([0.1])}).activity, 'experience');
  assert.equal(drawActivity(d, {autonomousTools: true, random: seq([0.6])}).activity, 'recall');
  assert.equal(drawActivity(d, {autonomousTools: true, random: seq([0.95])}).activity, 'browse');
  // browse is out when autonomous tools are off: 50 vs 30
  assert.equal(drawActivity(d, {autonomousTools: false, random: seq([0.99])}).activity, 'recall');
  // 2026-12-12 (user: 全部处理): each way on its own chance, so one stretch can hold several
  const counts = {experience: 0, recall: 0, browse: 0}; let several = 0;
  for (let i = 0; i < 4000; i++) { const x = drawActivity(d, {autonomousTools: true}); for (const k of [x.activity, ...(x.also || [])]) counts[k]++; if (x.also) several++; }
  assert.ok(counts.experience > counts.recall && counts.recall > counts.browse && counts.browse > 600, JSON.stringify(counts));
  assert.ok(several > 600, 'several at once: ' + several);
});

test('without chances the model\'s own activity stands; all zero is not a draw', () => {
  assert.deepEqual(drawActivity({activity: 'recall'}), {activity: 'recall', drawn: false});
  assert.equal(drawActivity({activity: 'browse'}, {autonomousTools: false}).activity, 'experience');
  const z = drawActivity({activity: 'uncertain', activityChances: {experience: 0, recall: 0, browse: 0}}, {autonomousTools: true});
  assert.equal(z.activity, 'uncertain'); assert.equal(z.drawn, false);
  assert.equal(validActivityChances(undefined), true);
  assert.equal(validActivityChances({experience: 101, recall: 0, browse: 0}), false);
  assert.equal(validActivityChances({experience: 1.5, recall: 0, browse: 0}), false);
});

test('the attention step asks for chances and the core draws with the shared source', () => {
  assert.ok(attentionSchema.required.includes('activityChances'));
  assert.deepEqual(attentionSchema.properties.activityChances.required, ['experience', 'recall', 'browse']);
  assert.match(attentionPrompt, /activityChances/); assert.match(attentionPrompt, /程序按这些可能每种各抽一次/);
  assert.doesNotMatch(attentionPrompt, /不设固定概率/);
  const core = fs.readFileSync(new URL('../lib/core.js', import.meta.url), 'utf8');
  assert.match(core, /drawActivity\(decision,\{autonomousTools:this\.config\.autonomousTools,random:this\.random\}\)/);
  assert.match(core, /recollectionPlan=\{activity:drawn\.activity,/);
});
