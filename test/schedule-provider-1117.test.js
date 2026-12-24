// 2026-11-17: inner-life items for the life plugin's 节奏复核.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {innerScheduleProvider} from '../lib/schedule-provider.js';
const MIN=60000;
function core(now){const c={now:()=>now,config:{enabled:true,minimumMinutes:45},life:{timing:()=>45},record:{nextAt:now+120*MIN,lastJudgmentAt:now-10*MIN},saved:0,save(){this.saved++;},dreams:{record:{nights:[{status:'later',nextAt:now+30*MIN}]},save(){c.dreamSaved=true;}}};return c;}
test('attention round: earlier cannot beat the minimum gap; skip, focus; dream look moves',()=>{
 const now=Date.parse('2026-11-17T09:00:00+08:00'),c=core(now),p=innerScheduleProvider(c);
 const [a,d]=p.list(now);assert.equal(a.id,'attention');assert.equal(a.min,35,'45-minute gap, 10 minutes already passed');assert.equal(d.id,'dream');
 p.apply('attention',{action:'earlier',at:now+40*MIN});assert.equal(c.record.nextAt,now+40*MIN);
 p.apply('attention',{action:'cancel'});assert.equal(c.record.nextAt,now+85*MIN);
 p.apply('attention',{action:'change',note:'她今天上午在处理漏水，可以留意这件事',reason:'r'});assert.equal(p.list(now)[0].direction,'她今天上午在处理漏水，可以留意这件事');
 p.apply('dream',{action:'later',at:now+90*MIN});assert.equal(c.dreams.record.nights[0].nextAt,now+90*MIN);assert.ok(c.dreamSaved);
});
test('the focus goes into the next attention round once; host registers lazily and unregisters',()=>{
 const src=fs.readFileSync(new URL('../lib/core.js',import.meta.url),'utf8');assert.match(src,/input:\{\.\.\.this\.takeScheduleFocus\(\),autonomousTools:/);assert.match(src,/takeScheduleFocus\(\)\{const f=this\.record\.scheduleFocus;if\(!f\)return \{\};delete this\.record\.scheduleFocus;/);
 const host=fs.readFileSync(new URL('../lib/host.js',import.meta.url),'utf8');assert.match(host,/registerSchedule\(innerScheduleProvider\(core\)\)/);assert.match(host,/scheduleUnregister\?\.\(\)/);
});
