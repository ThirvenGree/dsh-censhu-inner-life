// 2026-12-06 (life plugin docs/real-world-research-5-20261206.md, item 5; user: 都处理): interests and tendencies are no longer handed
// back with the reason written the last time. Stand-ins for the model.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {InnerLife} from '../lib/core.js';import {Interests} from '../lib/interests.js';

test('interests: the earlier reason is not handed back, what keeps coming back in her days is; the switch gives the old input',async()=>{
 let now=Date.now(),store,subject='想去看画框';const seen=[];
 const c={dir:'Z:/synthetic/inner',now:()=>now,config:{enabled:true},read:(_f,d)=>store||d,write:(_f,r)=>{store=structuredClone(r)},record:{entries:[]},sourceId:()=>'main',life:{status:()=>({enabled:true,sessionIds:['main'],events:[{id:'event',name:subject}],dayRepeats:'最近有记录的 10 天里反复出现：泡脚翻书（9 天）'}),judge:async(p,_s,input)=>{seen.push({p,input});return {decision:'update',reason:'有新线索',nextMinutes:5,changes:[{id:input.existing[0]?.id||'',topic:'画框',state:'刚好奇',archive:false,validDays:30,reason:'上一次写的理由',evidence:[input.sources[0].id]}]};}}};
 const interest=new Interests(c);await interest.tick();assert.equal(interest.active().length,1);assert.equal(interest.active()[0].reason,'上一次写的理由');
 now+=11*60000;subject='又看了一回画框';await interest.tick();const second=seen.at(-1);
 assert.equal(second.input.existing.length,1);assert.equal(second.input.existing[0].reason,undefined,'the wording of last time is not given');assert.equal(second.input.existing[0].topic,'画框');assert.equal(second.input.existing[0].state,'刚好奇');
 assert.match(second.input.repeats,/泡脚翻书（9 天）/);assert.match(second.p,/existing 没有带上一次写的理由/);assert.match(second.p,/不要因为出现得多就当作兴趣浓/);
 c.config.interestsFresh=false;now+=11*60000;subject='第三回';await interest.tick();const third=seen.at(-1);
 assert.equal(third.input.existing[0].reason,'上一次写的理由');assert.equal(third.input.repeats,undefined);assert.ok(!/existing 没有带上一次写的理由/.test(third.p));
});

const change=(more={})=>({id:'',operation:'upsert',text:'先听完再说自己的看法',status:'tentative',reason:'几次都是这样',evidenceIds:['m1'],validDays:30,reviewDays:7,...more});
async function fixture(fn){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'personality-five-'));let now=Date.now();const asked=[];const life={capabilities:{personality:1},personalSettings:()=>({role:{name:'岑舒',behavior:'手动核心'},profile:{},fingerprint:'v1'}),personalitySources:async()=>({memories:[{id:'m1',text:'岑舒这几次等青枔讲完遇到的事，再说自己的看法',sources:['memory','engram']}],health:[{name:'engram',status:'read'}]}),judge:async(p,_s,i)=>{asked.push({p,i});return i.candidate?{approvedIndices:[0],reason:'有具体经历'}:i.traits?{verdicts:[],reason:'都准',nextDays:30}:{changes:[change()],reason:'逐渐形成',nextHours:24};},syncPersonality:async()=>({life:true,cosplay:true})};const c=new InnerLife({dir,life,now:()=>now});c.statusSnapshot={sessionIds:['main']};try{await fn(c,asked,ms=>now+=ms);}finally{fs.rmSync(dir,{recursive:true,force:true});}}

test('personality: a tendency comes back without its old reason and evidence; keeping it takes something recent',()=>fixture(async(c,asked,advance)=>{
 await c.personality.tick();assert.equal(c.personality.record.items.length,1);const first=asked.find(a=>a.i.existing&&!a.i.candidate);assert.deepEqual(first.i.existing,[]);assert.match(first.p,/existing 只给了编号、原文、状态和已经有了多少天/);
 advance(25*3600000);c.personality.record.nextAt=0;c.personality.record.auditNextAt=c.now()+3*86400000/* 2026-12-09: a tendency can be checked from its second day on; this test is about the ordinary look */;asked.length=0;await c.personality.tick(true);
 const again=asked.find(a=>a.i.existing&&!a.i.candidate);assert.ok(again,'the proposal was asked again');assert.equal(again.i.existing.length,1);
 assert.deepEqual(Object.keys(again.i.existing[0]).sort(),['days','id','status','text']);assert.equal(again.i.existing[0].days,1);assert.match(again.p,/不写“持续印证”“继续保留”这类话/);
 const review=asked.find(a=>a.i.candidate);if(review)assert.match(review.p,/只引了旧快照（snapshot:true）的 keep 不批准/);
 c.config.personalityFresh=false;advance(25*3600000);c.personality.record.nextAt=0;asked.length=0;await c.personality.tick(true);
 const old=asked.find(a=>a.i.existing&&!a.i.candidate);assert.ok(old);assert.equal(old.i.existing[0].reason,'几次都是这样');assert.ok(!/existing 只给了编号/.test(old.p));
}));
