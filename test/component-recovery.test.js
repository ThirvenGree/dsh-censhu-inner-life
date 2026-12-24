import test from 'node:test';import assert from 'node:assert/strict';import {recoverComponent} from '../lib/component-recovery.js';
test('recovery archives stale errors while retaining unknown action and independent choice',()=>{
 let writes=0;const record={error:'provider paused',configurationError:true,retryAt:999,attempt:{id:'stable-action',phase:'generate'},items:[{id:'kept'}]};
 const component={record,save:()=>writes++};recoverComponent(component,{id:'restart'},200,{agencyOwned:true});
 assert.equal(record.error,'');assert.equal(record.status,'waiting-choice');assert.equal(record.previousFailure.error,'provider paused');assert.equal(record.attempt.id,'stable-action');assert.equal(record.retryAt,0);assert.equal(record.items.length,1);assert.equal(writes,1);
 assert.equal(recoverComponent(component,{id:'restart'},300),false);
});
test('review and apply checkpoints are retained without declaring success',()=>{const c={record:{error:'temporary',attempt:{id:'x',phase:'audit'}}};recoverComponent(c,{id:'r'},1,{agencyOwned:true});assert.equal(c.record.status,'waiting');assert.equal(c.record.attempt.phase,'audit');});
