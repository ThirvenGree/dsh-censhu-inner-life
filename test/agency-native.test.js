import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {receiveDiary,tickWithAgency,agencyDisplay} from '../lib/inner-agency.js';
import {diaryText} from '../lib/display-session.js';
import {PrivateArchive,retainPrivateEntries} from '../lib/private-archive.js';
test('主动回合只留问题：两次提交只审核一次，私有展示与收藏均保留逐字引文',async()=>{
 const {InnerLife}=await import('../lib/core.js');
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'agency-question-')),dir=path.join(home,'inner');
 const sessionId='session-role',now=Date.parse('2026-11-22T11:00:00+08:00'),question='这是谁划去的日期？',quote='蓝墨水划掉了四月';
 try{
  fs.mkdirSync(path.join(home,'censhu-agency'));fs.writeFileSync(path.join(home,'censhu-agency/control.json'),JSON.stringify({version:2,sessionId}));
  const life={contract:'censhu.life-integration',version:2,status:()=>({enabled:true,sessionIds:[sessionId],timezone:'Asia/Shanghai',life:{}}),
   changesSince:()=>({contract:'censhu.life-changes',version:1,cursor:0,items:[]}),snapshot:()=>({memories:[]}),submitInnerResult:()=>({})};
  const audited=[];life.judge=async(_p,_s,input)=>{audited.push(structuredClone(input.candidate));return {timing:{validMinutes:10080,nextReflectionMinutes:57,windowEndMinutes:73},valid:true,reason:'可保留疑问',remember:false,newFeeling:false};};
  const core=new InnerLife({dir,life,now:()=>now,reflect:()=>assert.fail('主动已写好日记')});core.ingest();
  core.enqueue('o1','event-stage',{name:'旧信',stageText:quote});
  const request={sessionId,run:'run1',question,questionQuote:quote,observationIds:['o1']};
  assert.throws(()=>receiveDiary(core,{sessionId,run:'run1',questionQuote:quote}));
  const receipt=receiveDiary(core,request);assert.deepEqual(receiveDiary(core,request),receipt);
  core.record.queue=[];const tick=()=>tickWithAgency(core,core.tick.bind(core),{ingested:true});
  await tick();await tick();
  assert.equal(audited.length,1);assert.equal(audited[0].questionSource.id,'o1');
  const entry=core.record.entries[0];assert.equal(entry.expiresAt-entry.at,10080*60000);assert.equal(entry.nextReflectionMinutes,57);assert.equal(entry.reflection,'');assert.ok(diaryText(entry).includes(quote));
  assert.equal(receiveDiary(core,request).status,'reviewed');
  assert.ok(agencyDisplay(dir,sessionId).some(x=>x.displayText.includes(question)&&x.displayText.includes(quote)));
  const archive=new PrivateArchive(dir);retainPrivateEntries(archive,[entry]);assert.equal(archive.list(question).total,1);
  assert.equal(core.questionRecall.record.diaries[0].questionQuote,quote);
  const forged={...request,question:'她猜到了吗？',questionQuote:'她已经找到了答案',actions:[{detail:'她已经找到了答案'}]};
  assert.notEqual(receiveDiary(core,forged).id,receipt.id);await tick();assert.equal(audited[1].questionQuote,undefined);
 }finally{fs.rmSync(home,{recursive:true,force:true});}
});
test('主动决定 → 独处审核 → 原有记忆渠道；重复请求不再执行', async()=>{
 const {InnerLife}=await import('../lib/core.js');
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'agency-inner-')),dir=path.join(home,'censhu-inner-life');
 const now=Date.parse('2026-11-02T10:00:00+08:00'),sessionId='session-main',events=[{sequence:1,id:'ev1',kind:'event-start',at:now,data:{eventId:'book',name:'整理旧书',stageText:'翻开旧书找到一张票根'}}];
 const requests=[];let audits=0;
 try{
 const agency=path.join(home,'censhu-agency');fs.mkdirSync(agency);fs.writeFileSync(path.join(agency,'control.json'),JSON.stringify({version:2,sessionId}));fs.writeFileSync(path.join(agency,'owner.json'),JSON.stringify({until:now+60000,sessionId}));
 const life={contract:'censhu.life-integration',version:2,status:()=>({enabled:true,sessionIds:[sessionId],timezone:'Asia/Shanghai',life:{activity:'整理旧书'},mood:{ok:false}}),
 changesSince:cursor=>({contract:'censhu.life-changes',version:1,cursor:1,items:events.filter(e=>e.sequence>cursor)}),snapshot:()=>({context:'生活',memories:[{text:'曾经整理过旧书'}]}),
 judge:async(_p,_s,input)=>{assert.equal(input.candidate.reflection,'看到那张票根，有点怀念。');assert.equal(input.memories.length,1);assert.equal(input.observations[0].data.eventId,'book');audits++;return {timing:{validMinutes:12,nextReflectionMinutes:8,windowEndMinutes:14},valid:true,reason:'有原文依据',remember:true,memoryText:'在旧书里发现票根',evidence:'翻开旧书找到一张票根',importance:91,newFeeling:false};},
 submitInnerResult:async r=>{requests.push(r);return {memory:'queued'};}};
 const core=new InnerLife({dir,life,now:()=>now,reflect:()=>assert.fail('不应启动第二个独处执行者')});
 core.ingest();const tick=()=>tickWithAgency(core,core.tick.bind(core),{ingested:true});
 await tick();assert.equal(audits,0);
 const r={sessionId,run:'r1',reflection:'看到那张票根，有点怀念。',eventIds:['book']};
 const first=receiveDiary(core,r);assert.equal(first.status,'queued');assert.deepEqual(receiveDiary(core,r),first);
 core.record.queue=[]; // 审核前队列已清理，仍应使用提交当时的生活观察。
 await tick();await tick();
 assert.equal(audits,1);assert.equal(requests.length,1);assert.equal(requests[0].memory.quote,'翻开旧书找到一张票根');assert.equal(core.record.entries.length,1);
 assert.equal(receiveDiary(core,r).status,'reviewed');assert.ok(agencyDisplay(dir,sessionId).some(row=>row.displayText.includes('来源回合 r1')));
 }finally{fs.rmSync(home,{recursive:true,force:true});}
});
test('跨会话不可提交日记、未接手时恢复原处理',async()=>{
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'agency-owner-'));
 try{const core={dir:path.join(home,'inner'),now:()=>Date.now(),record:{},config:{enabled:true},statusSnapshot:{sessionIds:['main']}};
 assert.throws(()=>receiveDiary(core,{sessionId:'other'}));assert.equal(await tickWithAgency(core,()=>7,{}),7);
 }finally{fs.rmSync(home,{recursive:true,force:true});}
});
import {agencyPlans} from '../lib/agency-plans.js';
test('shared plans survive a missing heartbeat until their own expiry or explicit release',()=>{
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'agency-plan-')),dir=path.join(home,'inner'),folder=path.join(home,'censhu-agency');fs.mkdirSync(folder);
 try{fs.writeFileSync(path.join(folder,'control.json'),JSON.stringify({version:2,sessionId:'main'}));fs.writeFileSync(path.join(folder,'state.json'),JSON.stringify({notes:[{id:'plan',sessionId:'main',text:'下次画窗台时回看',shareUntil:200,expiresAt:200}]}));
 assert.equal(agencyPlans(dir,'main',100).length,1);assert.equal(agencyPlans(dir,'main',201).length,0);assert.equal(agencyPlans(dir,'other',100).length,0);
 fs.writeFileSync(path.join(folder,'control.json'),JSON.stringify({version:2,sessionId:'main',disabled:true}));assert.equal(agencyPlans(dir,'main',100).length,0);
 }finally{fs.rmSync(home,{recursive:true,force:true});}
});
