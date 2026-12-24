import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {InnerState,validateInnerState,dimensions} from '../lib/inner-state.js';
import {readInnerState,innerStateContext} from '../../dsh-cen-shu-life/lib/inner-state-view.js';
const value=()=>({summary:'想分享，也想留些给自己',reason:'画刚完成',tendency:{summary:'更愿意探索',reason:'最近尝试新画法',validHours:48},states:[{id:'complexity',label:'复杂度',description:'几种感受并存',reason:'想分享又不确定',intensity:null,influence:'允许只发图'}],conflicts:[{id:'sharing',sideA:'想得到回应',sideB:'想独处',status:'open',reason:'期待又有些疲惫',influence:'可以晚点分享'}],effects:{life:'先完成画',mood:'期待和疲惫并存，不重复加分',expression:'可以轻轻埋怨',initiative:'模型重新判断是否想分享',reflection:'可以继续保留困惑'},nextMinutes:30,validMinutes:90});
test('all twelve dimensions available; partial invalid items do not discard valid state',()=>{assert.equal(Object.keys(dimensions).length,12);const v=value();v.states[0].id='复杂度';v.states.push({id:'bad'});const x=validateInnerState(v,1000);assert.equal(x.states.length,1);assert.equal(x.rejected.length,1);assert.equal(x.expiresAt,5401000);/* 2026-11-19: a recheck later than the expiry is moved to the expiry instead of discarding the judgment */const late=validateInnerState({...v,nextMinutes:100},0);assert.equal(late.nextAt,late.expiresAt);assert.match(late.adjusted[0],/nextMinutes 100/);});
test('shared projection expires and respects disabled configuration',()=>{const home=fs.mkdtempSync(path.join(os.tmpdir(),'inner-state-'));try{const dir=path.join(home,'censhu-inner-life');fs.mkdirSync(dir);fs.writeFileSync(path.join(dir,'inner-state.json'),JSON.stringify({version:1,current:validateInnerState(value(),1000)}));assert.match(innerStateContext(home,2000),/想得到回应/);assert.ok(readInnerState(home,2000),'missing config uses enabled defaults');assert.equal(readInnerState(home,6000000),null);fs.writeFileSync(path.join(dir,'config.json'),'{"innerStateEnabled":false}');assert.equal(readInnerState(home,2000),null);}finally{fs.rmSync(home,{recursive:true,force:true});}});
test('state persists, same input waits, new activity coalesces then revisits; errors retain valid state',async()=>{let now=100000,at=0,calls=0,fail=false;const files=new Map();const core={config:{enabled:true,innerStateEnabled:true,maxInnerStatesDaily:96},now:()=>now,date:()=> '2026-10-31',read:(n,f)=>structuredClone(files.get(n)||f),write:(n,v)=>files.set(n,structuredClone(v)),record:{entries:[]},sourceId:()=> 'session-x',personality:{record:{items:[]},active:()=>[]},personalGrowth:{record:{items:[]}},life:{status:()=>({activity:{at},life:{},events:[]}),judge:async()=>{calls++;if(fail)throw Error('offline');return value();}}};const state=new InnerState(core);await state.tick();assert.equal(calls,1);await state.tick();assert.equal(calls,1);at++;now+=1000;await state.tick();assert.equal(calls,1);now+=60000;await state.tick();assert.equal(calls,2);const saved=state.active().id;fail=true;now+=60000;at++;await state.tick();assert.equal(state.active().id,saved);assert.equal(state.view().status,'degraded');const restored=new InnerState(core);assert.equal(restored.active().id,saved);core.config.innerStateEnabled=false;assert.equal(restored.active(),null);});
// 2026-11-06：心情慢层由 Gemini 判断已积累到应进入内在状态的感受，交给内在状态判断，并留下回执；淡去后移除回执。
test('accumulated feelings handed over by the mood slow layer reach the inner-state judgment and leave a receipt',async()=>{let now=200000;const files=new Map(),inputs=[];let handoff={enter:[{id:'acc:miss',name:'挂念青枔',toward:'青枔',level:'明显',stage:'已沉淀',summary:'几天来反复想起',basis:'多次克制不看手机',reason:'已经稳定影响期待'}],leave:[]};
 const core={config:{enabled:true,innerStateEnabled:true,maxInnerStatesDaily:96},now:()=>now,date:()=> '2026-11-06',read:(n,f)=>structuredClone(files.get(n)||f),write:(n,v)=>files.set(n,structuredClone(v)),record:{entries:[]},sourceId:()=> 'session-x',personality:{record:{items:[]},active:()=>[]},personalGrowth:{record:{items:[]}},
  life:{status:()=>({activity:{at:1},life:{},events:[],mood:{mixedMood:null,reason:'r',undertone:{label:'平稳里带点挂念'},toInnerState:handoff}}),judge:async(system,_s,input)=>{inputs.push({system,input});return value();}}};
 const state=new InnerState(core);await state.tick();
 assert.equal(inputs[0].input.mood.toInnerState.enter[0].name,'挂念青枔');assert.equal(inputs[0].input.mood.undertone.label,'平稳里带点挂念');assert.match(inputs[0].system,/toInnerState\.enter/);
 assert.equal(files.get('inner-state.json').moodIntegrated['acc:miss'],now);
 now+=61000;handoff={enter:[],leave:[{id:'acc:miss',name:'挂念青枔'}]};await state.tick();
 assert.equal(inputs.length,2,'a new handoff wakes the inner state before its own next time');assert.equal(files.get('inner-state.json').moodIntegrated['acc:miss'],undefined);
});

test('inner state re-reads activity and mood after asynchronous memory retrieval',async()=>{
 let stage=0,now=100000;const core={config:{enabled:true,maxInnerStatesDaily:96},sourceId:()=> 'unbound-test',now:()=>now,date:()=> 'day',read:(_n,f)=>structuredClone(f),write:()=>{},record:{entries:[]},life:{status:()=>({activity:{at:stage},life:{activity:stage?'已结束':'进行中'},mood:{reason:stage?'放松':'紧张'},events:[]}),personalitySources:async()=>{stage=1;now+=1000;return {memories:[]};},judge:async(_p,_s,input)=>{assert.equal(input.life.activity,'已结束');assert.equal(input.mood.reason,'放松');assert.equal(input.now,101000);return {decision:'skip',reason:'无需改变',nextMinutes:30};}}};
 const state=new InnerState(core);await state.tick(true);assert.equal(state.record.status,'deferred');assert.equal(state.record.inputAt,101000);
});

// 2026-11-19: over-long texts and out-of-range times are fitted, not thrown away; missing fields are named.
test('a long judgment is kept: texts cut at the limit, times fitted, each adjustment listed; real gaps named',()=>{
 const v=value();v.reason='因'.repeat(450);v.summary='想'.repeat(401);v.tendency.validHours=900;v.validMinutes=3000;v.nextMinutes=2000;v.effects.life='先'.repeat(260);v.states[0].influence='允'.repeat(300);
 const x=validateInnerState(v,0);
 assert.equal(x.reason.length,400);assert.ok(x.reason.endsWith('…'));assert.equal(x.summary.length,400);
 assert.equal(x.tendency.expiresAt,720*3600000);assert.equal(x.expiresAt,1440*60000);assert.equal(x.nextAt,1440*60000);
 assert.equal(x.effects.life.length,240);assert.equal(x.states.length,1,'a long state text no longer drops the state');
 for(const k of ['reason','summary','tendency.validHours','validMinutes','nextMinutes','effects.life','states[0].influence'])assert.ok(x.adjusted.some(a=>a.startsWith(k)),k);
 assert.equal(validateInnerState(value(),0).adjusted,undefined,'nothing listed when nothing changed');
 const missing=value();delete missing.reason;delete missing.nextMinutes;
 assert.throws(()=>validateInnerState(missing,0),/格式无效：reason（没有）、nextMinutes（没有）/);
 const leak=value();leak.summary='key AIzaSyAAAAAAAAAAAAAA';assert.throws(()=>validateInnerState(leak,0),/summary/);
});
