import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {InnerLife} from '../lib/core.js';
import {markDependencies,evidenceHash} from '../lib/source-roots.js';
import {flushEvidenceProjections} from '../lib/evidence-projections.js';
import {planningContext} from '../lib/planning-context.js';
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dependency-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const mirrors={growth:[],personality:[]},life={capabilities:{personalGrowth:1,personality:1},
 personalSettings:()=>({fingerprint:'v',role:{name:'岑舒'}}),
 syncPersonalGrowth:async r=>{mirrors.growth=r.items;return {life:true,cosplay:true};},
 syncPersonality:async r=>{mirrors.personality=r.items;return {life:true,cosplay:true};}};
 const c=new InnerLife({dir,life});c.statusSnapshot={sessionIds:['main']};
 const evidence=[{id:'memory:a',text:'旧事实'}];
 c.personalGrowth.record.items=[{id:'self:a',kind:'project',text:'旧项目',evidenceSnapshots:evidence,reviewAt:Date.now()+86400000}];
 c.personality.record.items=[{id:'trait:a',text:'旧倾向',status:'tentative',expiresAt:Date.now()+86400000,evidence}];
 return {c,life,mirrors,correct:()=>markDependencies([c.personalGrowth,c.personality],[{phase:'done',revokedHash:evidenceHash('旧事实')}])};
}
test('withdraw mirrors despite model backoff and busy; survive restart and failed projection service',async t=>{
 const {c,life,mirrors,correct}=fixture(t);
 for(const p of [c.personalGrowth,c.personality]){p.busy=true;p.record.retryAt=Date.now()+86400000;p.record.attempt={id:'old-review',phase:'audit'};}
 correct();assert.equal(planningContext(c,{sessionId:'main'}).items.length,0);
 const good=life.syncPersonalGrowth;life.syncPersonalGrowth=async()=>{throw Error('offline');};
 await flushEvidenceProjections(c);assert.equal(c.personalGrowth.record.projectionDirty,true);assert.match(c.personalGrowth.record.projectionError,/offline/);
 assert.equal(c.personality.record.projectionDirty,undefined);assert.deepEqual(mirrors.personality,[]);
 const reloaded=new InnerLife({dir:c.dir,life});reloaded.statusSnapshot={sessionIds:['main']};life.syncPersonalGrowth=good;
 await flushEvidenceProjections(reloaded);assert.equal(reloaded.personalGrowth.record.projectionDirty,undefined);assert.deepEqual(mirrors.growth,[]);assert.equal(reloaded.personalGrowth.record.attempt,undefined);
});
test('a stale successful audit cannot resurrect a corrected project',async t=>{
 const {c,life,mirrors,correct}=fixture(t);let resolve,entered;
 const waiting=new Promise(r=>entered=r);
 c.record.entries=[{id:'diary:1',reviewedAt:Date.now(),at:Date.now(),reflection:'旧事实',eventIds:[]}];
 life.judge=async(_p,_s,i)=>{if(i.candidate){entered();return new Promise(r=>resolve=r);}return {changes:[{id:'self:a',operation:'upsert',kind:'project',text:'旧项目再次通过',reason:'测试',evidenceIds:['diary:1'],reviewAfterDays:30}]};};
 const run=c.personalGrowth.tick(true);await waiting;correct();await flushEvidenceProjections(c);resolve({approvedIndices:[0],reason:'迟到批准'});await run;
 assert.equal(c.personalGrowth.record.items[0].needsEvidenceReview,true);assert.equal(c.personalGrowth.record.items[0].text,'旧项目');assert.deepEqual(mirrors.growth,[]);assert.equal(c.personalGrowth.record.attempt,undefined);
});
test('rewording a withdrawn item cannot launder evidence; an approved independent source replaces old snapshots',async t=>{
 const {c,life,correct}=fixture(t);correct();await flushEvidenceProjections(c);
 c.record.entries=[{id:'fresh',at:Date.now(),reviewedAt:Date.now(),reflection:'新的票根项目',eventIds:[]}];
 let cited=['self:a'];
 life.judge=async(_p,_s,i)=>i.candidate?{approvedIndices:[0],reason:'允许'}:{changes:[{id:'self:a',operation:'upsert',kind:'project',text:'重新描述项目',reason:'测试',evidenceIds:cited,reviewAfterDays:30}]};
 await c.personalGrowth.tick(true);assert.equal(c.personalGrowth.record.items[0].needsEvidenceReview,true);
 cited=['fresh'];c.personalGrowth.record.processed=[];await c.personalGrowth.tick(true);
 const row=c.personalGrowth.record.items[0];assert.equal(row.needsEvidenceReview,false);assert.deepEqual(row.evidenceSnapshots.map(x=>x.id),['fresh']);assert.deepEqual(row.evidenceIds,['fresh']);
});
