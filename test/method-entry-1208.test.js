// 2026-12-08: the method memory held no job after five weeks, and the empty file could not say why. Its view now gives
// the entry in counts: whether it is bound, how many diary requests of the agency were reviewed since it started, how
// many of them left a result that could be checked (a file or an image), and what the last look found.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MethodMemory } from '../lib/method-memory.js';

const role = 'session-role',
  life = 'session-life';
function setup(record, ledger = {}) {
  const files = new Map([
    ['../characters/censhu/integration.json', { sessionId: role }],
    ['display-session.json', { sessionId: life }],
    ['action-ledger.json', { actions: ledger }],
  ]);
  const core = {
    now: () => 1000,
    config: { enabled: true, memoryEnabled: true },
    record,
    statusSnapshot: { sessionIds: [role] },
    read: (n, d) => structuredClone(files.get(n) ?? d),
    write: (n, v) => files.set(n, structuredClone(v)),
  };
  return { core, m: new MethodMemory(core, { browser: () => undefined, replay: () => undefined }) };
}

test('the view says in counts why nothing has entered', async () => {
  const request = (id, at) => ({ id, status: 'reviewed', at, sourceId: role, workerId: life, reflection: '把那件事想了一遍', run: 'r' + id });
  const { core, m } = setup(
    {
      agencyRequests: [request('a', 1200), request('b', 1300), { ...request('c', 1400), status: 'rejected' }],
      entries: [{ id: 'a' }, { id: 'b' }],
    },
    // what her runs left: actions that went through, none of them a file or an image that could be checked
    { x: { actionId: 'x', runId: 'agency:ra', name: 'censhu_agency_activity', state: 'completed', finishedAt: 1100 } },
  );
  assert.deepEqual(m.view().entry, { bound: true, since: 1000, lifeRequests: 2, lifeWithCheckedResult: 0, worldEpisodes: 0, lastLook: null });
  await m.tick();
  assert.deepEqual(m.view().entry.lastLook, { at: 1000, browser: 0, life: 0, world: 0 });
  assert.equal(Object.keys(m.data.jobs).length, 0);
  // not bound: it says so, and counts nothing as checkable
  core.statusSnapshot = { sessionIds: [] };
  assert.deepEqual([m.view().entry.bound, m.view().entry.lifeRequests, m.view().entry.lifeWithCheckedResult], [false, 2, 0]);
});
