// 2026-12-13 (user: 也去检查没动静的那几个). While the main run was paused no status was taken after a restart, so the session her
// interests belong to came out empty and nothing was looked at for two days. The status the tick reads is the one it uses.
import test from 'node:test';
import assert from 'node:assert/strict';
import {Interests} from '../lib/interests.js';

test('with no status taken before, her interests still look at what came in', async () => {
  let asked = 0, store;
  const c = {dir: 'Z:/synthetic/inner', now: () => Date.now(), config: {enabled: true}, read: (_f, d) => store || d, write: (_f, r) => { store = structuredClone(r); }, record: {entries: []},
    statusSnapshot: null, sourceId() { const s = this.statusSnapshot; return s?.sessionIds?.find(x => x === s.primarySessionId) || s?.sessionIds?.[0]; },
    life: {status: () => ({enabled: true, sessionIds: ['main'], primarySessionId: 'main', events: [{id: 'e1', name: '新的一件事'}]}),
      judge: async () => { asked++; return {decision: 'keep', reason: '没有新兴趣', nextMinutes: 60, changes: []}; }}};
  await new Interests(c).tick();
  assert.equal(asked, 1); assert.equal(c.statusSnapshot.primarySessionId, 'main');
});
