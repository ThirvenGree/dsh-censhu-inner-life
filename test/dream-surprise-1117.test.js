// 2026-11-17: a surprise from the life plugin (意外) that woke her during the night: the dream is told about it, and an
// existing dream counts as woken at that moment.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {stretchReply,isLook,isWrite} from './dream-reply.js';
import {InnerLife} from '../lib/core.js';
import {dreamPrompt} from '../lib/dream.js';

const minute=60000;
const story='我在档案馆的扫描台前坐着，玻璃台面底下不是底片，是一整条河，水很浅，票根一张一张顺着水漂过去。我伸手去捞，捞上来的却是一袋热饵块，酸菜放得很多。窗外有人在收摊，卷帘门拉下来的声音很长，我想把票根按顺序排好，可它们一直往下游走。头顶忽然开始滴水。';
const dream={title:'玻璃下的河',preview:'扫描台的玻璃下面是一条浅河。',text:story,images:[{label:'玻璃下的河',seedIds:['s1'],recurring:false}],seedIds:['s1'],residue:{feeling:'有点怅然',influence:'上午慢半拍',validMinutes:120},awareness:'说不清',remembered:85,recalled:'梦里是一条浅河。',lucidity:.2};

async function fixture(fn){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inner-dream-surprise-'));let now=Date.parse('2026-11-10T03:00:00+08:00'),wake=null;const calls=[];
 const life={contract:'censhu.life-integration',version:2,status:()=>({enabled:true,sessionIds:['session-main'],timezone:'Asia/Shanghai',life:{activity:'睡觉'},activity:{at:0,recent:[]},mood:{ok:true,mood:70,dims:{happy:1},mixedMood:{label:'平稳',summary:'安稳'}},drawing:{items:[]},surpriseWake:wake}),
  changesSince:()=>({contract:'censhu.life-changes',version:1,cursor:0,items:[]}),snapshot:()=>({context:'',memories:[]}),
  judge:async(prompt,_schema,input,options)=>{calls.push({prompt,input,options});return input.candidate?{valid:true,reason:'有来源',approvedThreads:[],approvedUnresolved:[],approvedFading:[]}:stretchReply(prompt,{decision:'dream',reason:'r',nextMinutes:60,dream});},submitInnerResult:()=>({})};
 const core=new InnerLife({dir,life,now:()=>now,random:()=>.4,reflect:async()=>{throw Error('not used');}});
 core.record.entries.push({id:'inner:glass',at:now-5*3600000,reviewedAt:now-5*3600000,expiresAt:now+3600000,feeling:'擦过玻璃台面',reflection:'归拢',intention:'',effects:{applied:true},shareState:'private'});
 core.ingest();
 try{await fn({core,dreams:core.dreams,calls,setWake:w=>{wake=w;core.statusSnapshot=life.status();},advance:ms=>{now+=ms;},now:()=>now});}finally{fs.rmSync(dir,{recursive:true,force:true});}
}

test('the dream prompt explains an interruption',()=>{assert.match(dreamPrompt,/interruption 存在时/);});

test('woken by a surprise before the dream was decided: the dream call gets the interruption',()=>fixture(async({dreams,calls,setWake,now})=>{
 const w=dreams.window();setWake({id:'surprise:1',name:'楼上漏水',at:w.startAt+40*minute,what:'楼上漏水：凌晨天花板滴水'});
 await dreams.tick(true);
 const first=calls.find(c=>!c.input.candidate);assert.ok(first);
 assert.deepEqual(first.input.interruption,{what:'楼上漏水：凌晨天花板滴水',minutesAfterSleep:40});
 assert.ok(now()>=w.startAt);
}));

test('a dream already dreamt counts as woken when a later surprise woke her',()=>fixture(async({dreams,setWake,advance,now})=>{
 setWake(null);await dreams.tick(true);
 const night=dreams.record.nights.findLast(n=>n.dream);assert.ok(night,'dream stored');assert.ok(!night.dream.wokeAt);
 advance(10*minute);const at=now();advance(5*minute);
 setWake({id:'surprise:2',name:'猫打翻了杯子',at,what:'猫打翻了杯子'});
 dreams.wake(now());
 assert.equal(night.dream.wokeAt,at);assert.equal(night.dream.wokenBy,'猫打翻了杯子');assert.equal(night.dream.expiresAt,at+120*minute);
}));
