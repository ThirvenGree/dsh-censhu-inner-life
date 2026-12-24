// 2026-12-08 (外部审查：主动进行、QQ 回执 → 独处日记). The key of a diary request leaves the actions of the round out. A diary handed in again while it
// waits, or a later receipt of that round, replaces what was attached; a diary already audited keeps what it was audited with and the later rows are noted beside it.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {receiveDiary,refreshDiaryActions,tickWithAgency} from '../lib/inner-agency.js';

const sessionId='session-role',now=Date.parse('2026-12-08T15:00:00+08:00');
const missing={at:now-60000,type:'发送已调用 · 缺平台回执',detail:'qq_send'},confirmed={at:now-30000,type:'QQ 平台回查确认',detail:'消息编号 12345678 的发送账号和私聊对象均已核对'},other={at:now-50000,type:'工具返回',detail:'censhu_agency_activity'};
async function fixture(t){
 const {InnerLife}=await import('../lib/core.js');
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'diary-actions-')),dir=path.join(home,'inner');t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
 const agency=path.join(home,'censhu-agency');fs.mkdirSync(agency);fs.writeFileSync(path.join(agency,'control.json'),JSON.stringify({version:2,sessionId}));fs.writeFileSync(path.join(agency,'owner.json'),JSON.stringify({until:now+60000,sessionId}));
 const audited=[];
 const life={contract:'censhu.life-integration',version:2,status:()=>({enabled:true,sessionIds:[sessionId],timezone:'Asia/Shanghai',life:{},mood:{ok:false}}),
  changesSince:()=>({contract:'censhu.life-changes',version:1,cursor:0,items:[]}),snapshot:()=>({context:'生活',memories:[]}),
  judge:async(_p,_s,input)=>{audited.push(structuredClone(input.agencyToolReceipts));return {timing:{validMinutes:60,nextReflectionMinutes:30,windowEndMinutes:60},valid:true,reason:'可保留',remember:false,newFeeling:false};},
  submitInnerResult:async()=>({})};
 const core=new InnerLife({dir,life,now:()=>now,reflect:()=>assert.fail('主动已写好日记')});core.ingest();
 return {core,audited,tick:()=>tickWithAgency(core,core.tick.bind(core),{ingested:true})};
}
const diary={sessionId,run:'r1',reflection:'发出去了，不知道她看到没有。',eventIds:[]};

test('the same diary handed in again while it waits brings what is known of the round now',async t=>{
 const {core,audited,tick}=await fixture(t);
 const first=receiveDiary(core,{...diary,actions:[missing,other]});assert.equal(first.status,'queued');
 assert.deepEqual(receiveDiary(core,{...diary,actions:[missing,other]}),first,'nothing new: the receipt is the one given before');
 const again=receiveDiary(core,{...diary,actions:[missing,other,confirmed]});
 assert.deepEqual(again,{...first,actionsUpdated:true});assert.equal(core.record.agencyRequests.length,1);
 await tick();await tick();
 assert.equal(audited.length,1);assert.deepEqual(audited[0],[missing,other,confirmed],'the audit sees the receipt that came in');
 assert.equal(receiveDiary(core,{...diary,actions:[missing]}).status,'reviewed');
 assert.deepEqual(core.record.agencyRequests[0].actions,[missing,other,confirmed],'after the audit the diary is as it was audited');
});

test('a later receipt of the round reaches a diary that waits; an audited one keeps its own and notes the later rows',async t=>{
 const {core,audited,tick}=await fixture(t);
 receiveDiary(core,{...diary,actions:[missing]});
 assert.deepEqual(refreshDiaryActions(core,{sessionId:'role',run:'r1',actions:[missing,confirmed]}),{updated:1,later:0},'the session id with or without its prefix');
 assert.deepEqual(refreshDiaryActions(core,{sessionId,run:'r1',actions:[missing,confirmed]}),{updated:0,later:0});
 assert.deepEqual(refreshDiaryActions(core,{sessionId,run:'r2',actions:[missing,confirmed,other]}),{updated:0,later:0},'another round');
 assert.deepEqual(refreshDiaryActions(core,{sessionId:'session-else',run:'r1',actions:[missing,confirmed,other]}),{updated:0,later:0},'another session');
 await tick();await tick();
 assert.deepEqual(audited[0],[missing,confirmed]);
 const verified={at:now+1000,type:'中断动作核实',detail:'已核实原动作，按当前时间重新考虑余下打算'};
 assert.deepEqual(refreshDiaryActions(core,{sessionId,run:'r1',actions:[missing,confirmed,verified]}),{updated:0,later:1});
 const row=core.record.agencyRequests[0];
 assert.deepEqual(row.actions,[missing,confirmed]);assert.deepEqual(row.laterActions,[verified]);
 assert.deepEqual(refreshDiaryActions(core,{sessionId,run:'r1',actions:[missing,confirmed,verified]}),{updated:0,later:0},'noted once');
 assert.deepEqual(refreshDiaryActions(core,{sessionId,run:'r1'}),{updated:0,later:0});
});

test('the interface is offered to the agency',()=>{
 const host=fs.readFileSync(new URL('../lib/host.js',import.meta.url),'utf8');
 assert.match(host,/refreshAgencyDiaryActions:request=>refreshDiaryActions\(core,request\)/);
});
