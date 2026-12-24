// 2026-12-11 (user: 方法记忆“放宽”): what she did in her life, with the outcome the world read for it, enters the method
// memory as an episode. The world's reading is the result; earlier choices ride along; quotes must be in the rows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MethodMemory } from '../lib/method-memory.js';

const role = 'session-role', life = 'session-life';
function setup(rows) {
  const calls = [], files = new Map([['../characters/censhu/integration.json', { sessionId: role }], ['display-session.json', { sessionId: life }]]);
  let clock = 1000;
  const state = { rows };
  const core = {
    now: () => clock,
    config: { enabled: true, memoryEnabled: true },
    record: {},
    statusSnapshot: { sessionIds: [role] },
    read: (n, d) => structuredClone(files.get(n) ?? d),
    write: (n, v) => files.set(n, structuredClone(v)),
    life: {
      independentReviewStatus: () => ({ configured: true }),
      methodEpisodes: (request) => { calls.push({ feature: 'episodes', input: request }); return structuredClone(state.rows); },
      async judge(_s, _schema, input, { feature }) {
        calls.push({ feature, input });
        if (feature === 'inner-method-propose') return {
          decision: 'propose', reason: '两次都见效', goal: '冬夜屋里暖和', when: '起风的晚上', method: '睡前先把窗缝塞上', avoidWhen: '白天开窗通风时', verify: '看第二天早上屋里冷不冷',
          evidence: [(e => ({ id: e.id, quote: e.text.slice(-6) }))(input.evidence.filter((e) => e.tool === 'world' && !e.isError).at(-1))], counterEvidence: [],
          positiveQuestion: '又起风的晚上要睡了，先做什么？', negativeQuestion: '白天出太阳想通风，要不要塞窗缝？',
        };
        if (feature === 'inner-method-review') return { decision: 'approve', reason: '世界判断写下了结果', verifiedEvidenceIds: [input.candidate.evidence[0].id] };
        assert.fail('未知模型路径 ' + feature);
      },
    },
  };
  const replay = { async screenMethod(p) { calls.push({ feature: 'screen', input: p }); return { candidateId: p.candidateId, status: 'supported', digest: 'd', model: 'm', probes: p.probes.map((x) => ({ id: x.id, classification: 'verified' })) }; } };
  return { m: new MethodMemory(core, { browser: () => undefined, replay: () => replay }), calls, state, advance: (n) => { clock += n; } };
}
const rows = [
  { id: 'choice:1100', at: 1100, settledAt: 1150, activity: '睡前塞窗缝', expects: '夜里不被风吹醒', reach: 'feeling', actual: '那一夜风小了，她睡得安稳些' },
  { id: 'choice:1200', at: 1200, settledAt: 1250, activity: '又把窗缝塞了一遍', reach: 'feeling', actual: '第二天早上屋里没那么冷', itself: '做着顺手' },
];

test('a choice whose outcome the world read becomes an episode, with the earlier ones, and can be approved', async () => {
  const h = setup(rows);
  await h.m.tick();
  const jobs = Object.values(h.m.data.jobs);
  assert.equal(jobs.length, 2);
  assert.ok(jobs.every((j) => j.kind === 'world'));
  const propose = h.calls.find((c) => c.feature === 'inner-method-propose');
  // the first job processed is the oldest; the second carries the first as an earlier try
  assert.ok(propose.input.evidence.some((e) => e.tool === 'world' && !e.isError));
  assert.deepEqual(propose.input.known, []);
  assert.equal(h.calls.find((c) => c.feature === 'episodes').input.sessionId, role);
  assert.equal(jobs.find((j) => j.childId === 'choice:1100').phase, 'approved');
  h.advance(61000);await h.m.tick();
  assert.equal(jobs.find((j) => j.childId === 'choice:1200').phase, 'approved');
  assert.deepEqual(h.calls.filter((c) => c.feature === 'inner-method-propose')[1].input.known.map((k) => k.method), ['睡前先把窗缝塞上'], 'what she already knows is given');
  const ep = h.m.worldEpisode('choice:1200', rows);
  assert.deepEqual(ep.evidence.map((e) => e.id), ['choice:1100:did', 'choice:1100:actual', 'choice:1200:did', 'choice:1200:actual', 'choice:1200:itself']);
  assert.equal(ep.evidence.find((e) => e.id === 'choice:1200:itself').kind, 'worker-report', 'her feeling is not the result');
  assert.equal(h.m.view().entry.worldEpisodes, 2);
});

test('the approved method goes when its choice can no longer be checked; nothing comes when the outcome is not read', async () => {
  const h = setup([rows[1]]);
  h.state.rows = [rows[0], rows[1]];
  await h.m.tick();
  const job = Object.values(h.m.data.jobs).find((j) => j.childId === 'choice:1100');
  assert.equal(job.phase, 'approved');
  h.state.rows = [];
  assert.equal(await h.m.currentMethod(job), false);
  assert.equal(job.phase, 'source-unavailable');
  const none = setup([{ id: 'choice:1300', at: 1300, activity: '出门', reach: 'none', actual: '没碰上' }]);
  assert.equal(none.m.worldEpisode('choice:1300', none.state.rows), null, 'only a failure and nothing that held');
});
