// 2026-12-06 (user: 上班也照常): 节奏复核 may bring the next attention round earlier or leave a focus, but no longer put it
// off (it moved it to the evening whenever she was at work) or skip it; her rest hours are kept out by quiet() already.
import test from 'node:test';import assert from 'node:assert/strict';
import {innerScheduleProvider} from '../lib/schedule-provider.js';
const MIN=60000;
test('the attention round can only come earlier or get a focus',()=>{
 const now=Date.parse('2026-12-07T10:00:00+08:00');
 const c={now:()=>now,config:{enabled:true,minimumMinutes:20},life:{timing:()=>20},record:{nextAt:now+60*MIN,lastJudgmentAt:now-30*MIN},save(){},dreams:{record:{nights:[]}}};
 const [item]=innerScheduleProvider(c).list(now);
 assert.equal(item.id,'attention');assert.deepEqual(item.actions,['earlier','change']);assert.match(item.what,/上班时也会想事情/);
});
