import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {receiveDiary,tickWithAgency} from '../lib/inner-agency.js';
import {auditPrompt} from '../lib/prompts.js';

// 2026-11-26: a diary written 11-24 21:56 was audited 11-26 13:21 against the audit time and refused for saying "今晚".
test('the audit is told when she wrote the diary, not only when it is being reviewed',async()=>{
 const {InnerLife}=await import('../lib/core.js');
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'agency-written-')),dir=path.join(home,'inner');
 const sessionId='session-role',written=Date.parse('2026-11-24T21:56:00+08:00'),reviewed=Date.parse('2026-11-26T13:21:00+08:00');
 let clock=written;
 try{
  fs.mkdirSync(path.join(home,'censhu-agency'));fs.writeFileSync(path.join(home,'censhu-agency/control.json'),JSON.stringify({version:2,sessionId}));
  const life={contract:'censhu.life-integration',version:2,status:()=>({enabled:true,sessionIds:[sessionId],timezone:'Asia/Shanghai',life:{}}),
   changesSince:()=>({contract:'censhu.life-changes',version:1,cursor:0,items:[]}),snapshot:()=>({memories:[]}),submitInnerResult:()=>({})};
  const inputs=[];life.judge=async(_p,_s,input)=>{inputs.push(input);return {timing:{validMinutes:120,nextReflectionMinutes:300,windowEndMinutes:400},valid:true,reason:'ok',remember:false,newFeeling:false};};
  const core=new InnerLife({dir,life,now:()=>clock,reflect:()=>assert.fail('主动已写好日记')});core.ingest();
  core.enqueue('o1','event-stage',{name:'旧方志',stageText:'翻到讲堤那一节'});
  receiveDiary(core,{sessionId,run:'run1',reflection:'今晚翻到讲堤那一节。',observationIds:['o1']});
  clock=reviewed;core.record.queue=[];
  const tick=()=>tickWithAgency(core,core.tick.bind(core),{ingested:true});await tick();await tick();
  assert.equal(inputs.length,1);
  assert.equal(inputs[0].candidateGeneratedAt,written);assert.equal(inputs[0].reviewedAt,reviewed);
  assert.match(inputs[0].candidateWritten,/11\/24.*21:56/);assert.match(inputs[0].reviewedTime,/11\/26.*13:21/);
  assert.match(auditPrompt,/candidateWritten是她写下这篇的时间/);
 }finally{fs.rmSync(home,{recursive:true,force:true});}
});
