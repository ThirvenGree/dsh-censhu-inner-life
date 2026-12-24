// 2026-11-23 (user: give the sentence review more read access): in a test session a read made by the review, of a tool the
// life plugin classifies read-only for its arguments, is not a test-session write. Writes stay writes.
import test from 'node:test';import assert from 'node:assert/strict';import os from 'node:os';import path from 'node:path';
import {testSessionWrite} from '../lib/tool-isolation.js';
import {withReviewRead} from '../../dsh-cen-shu-life/lib/review-read-scope.js';
import {isReadOnlyTool} from '../../dsh-cen-shu-life/lib/tool-semantics.js';

const agent={session:{id:'review-probe',cwd:path.join(os.tmpdir(),'qq-bridge-self-test')}};
test('inside a review read a read-only tool is not a test-session write; a write still is',async()=>{
 assert.equal(testSessionWrite({name:'censhu_thoughts',agent,arguments:{action:'propose'}}),true,'the probe session is recognised');
 // a role-state tool that is read-only for these arguments but is not on the test session's own read list
 const names=['censhu_surprises','censhu_schedule','censhu_world_state','censhu_processes','censhu_body_state','censhu_real_world','censhu_shared_ground','engram_recall','mnemon_search','mdcg_list'];
 const readable=names.map(name=>({name,arguments:{action:'read'}})).filter(x=>isReadOnlyTool(x)===true&&testSessionWrite({...x,agent})===true);
 await withReviewRead({sessionId:'review-probe',tool:'x'},async()=>{
  for(const x of readable)assert.equal(testSessionWrite({...x,agent}),false,x.name+' read by the review');
  assert.equal(testSessionWrite({name:'censhu_thoughts',agent,arguments:{action:'propose'}}),true,'a write is still a write');
  assert.equal(testSessionWrite({name:'censhu_correct_memory',agent,arguments:{id:'x',text:'y'}}),true);
 });
 assert.equal(testSessionWrite({name:'censhu_thoughts',agent,arguments:{action:'propose'}}),true);
});
