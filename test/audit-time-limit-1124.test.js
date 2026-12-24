// 2026-11-24 (user: "放宽"): the two inner-life judgments of a run (what to attend to, the diary audit) had a 60 s limit
// counted from joining the queue; in a busy queue the audit timed out (11-21, 11-22, 11-24) and the diary was not kept.
// They now carry callTimeoutMs 180000, which starts when the call's turn comes, like the other inner-life calls.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('the attention call and the diary audit wait for their turn and then get 180 s',()=>{
 const src=fs.readFileSync(new URL('../lib/core.js',import.meta.url),'utf8');
 const calls=[...src.matchAll(/feature:'inner-core',([^}]*)\}/g)].map(m=>m[1]);
 assert.equal(calls.length,2);
 for(const options of calls){assert.match(options,/callTimeoutMs:180000/);assert.doesNotMatch(options,/AbortSignal\.timeout/);}
});
