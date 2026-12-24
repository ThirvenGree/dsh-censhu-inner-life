// 2026-11-28 (an outside review; user: "完成其他的" / "选什么这些都是交给Gemini"): the inner worker's run trail no longer
// repeats the calls its action ledger already holds; the images seen are a candidate of their own for the planner.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('the run trail lists only calls the ledger does not hold; the images seen are a candidate', () => {
  const w = fs.readFileSync(new URL('../lib/dsh-worker.js', import.meta.url), 'utf8');
  assert.ok(w.includes("const durable=ledger.view(),held=new Set(durable.map(x=>x.callId).filter(Boolean)),seen=images.catalog();"));
  assert.ok(w.includes("priorActions:(this.core.record.actions?.filter(x=>x.runId===runId)||[]).filter(x=>!x.callId||!held.has(x.callId))"));
  assert.ok(w.includes("...(seen.length?{seenImagesCount:seen.length}:{})"), 'she knows there are images even when they were not brought in');
  assert.ok(w.includes("if(seen.length)data.push({owner:'inner',priority:88,key:'inner:seen-images:'+runId,text:JSON.stringify({runId,seenImages:seen})});"));
  assert.ok(!/required:true,text:JSON\.stringify\(\{runId,seenImages/.test(w));
  // the ledger keeps the call id that the trail is matched on
  assert.match(fs.readFileSync(new URL('../lib/action-ledger.js', import.meta.url), 'utf8'), /data\.actions\[key\]=\{actionId:key,runId:this\.runId,name:exec\.name,callId:exec\.callId/);
});
