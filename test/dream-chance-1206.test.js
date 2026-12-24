// 2026-12-06 (user: 程序抽签这套还能用在哪里): whether she wakes remembering a dream is a chance the model gives and the
// program draws (random is .4 here). An answer without chance is taken as before (dream.test.js).
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {stretchReply,isLook,isWrite} from './dream-reply.js';
import {InnerLife,validateConfig} from '../lib/core.js';
import {dreamPrompt,dreamSchema,dreamLookPrompt,dreamLookSchema} from '../lib/dream.js';

const hour=3600000,minute=60000;
const story='我在档案馆的扫描台前坐着，玻璃台面底下不是底片，是一整条河，水很浅，票根一张一张顺着水漂过去。我伸手去捞，捞上来的却是一袋热饵块，酸菜放得很多。窗外有人在收摊，卷帘门拉下来的声音很长，我想把票根按顺序排好，可它们一直往下游走。';
const dream=(over={})=>({title:'玻璃下的河',preview:'扫描台的玻璃下面是一条浅河，票根顺着水漂走。',text:story,images:[{label:'玻璃下的河',seedIds:['s1'],recurring:false},{label:'漂走的票根',seedIds:['s2','s404']}],seedIds:['s1','s2','s404'],residue:{feeling:'有点怅然，又莫名安稳',influence:'上午说话可能慢半拍',validMinutes:120},awareness:'大概和白天擦玻璃有关，说不清',remembered:85,recalled:story,lucidity:.2,...over});
const sorting={threads:[{summary:'擦玻璃和整理票根都是在把乱的东西归拢',seedIds:['s1','s2']},{summary:'凭空的联系',seedIds:['s1']}],unresolved:[{text:'票根夹回书里之后还没想好怎么处理',seedIds:['s2']}],fading:[{seedId:'s1',reason:'擦过就过去了'},{seedId:'s999',reason:'不存在的材料'}]};

async function fixture(fn,{at='2026-11-10T03:00:00+08:00'}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inner-dream-'));let now=Date.parse(at),chatAt=0;const calls=[];let reply=()=>({decision:'dream',reason:'白天的事还在心里',nextMinutes:60,dream:dream(),sorting}),audit=()=>({valid:true,reason:'意象能在材料里找到',approvedThreads:[0],approvedUnresolved:[0],approvedFading:[0]});
 const life={contract:'censhu.life-integration',version:2,status:()=>({enabled:true,sessionIds:['session-main'],timezone:'Asia/Shanghai',life:{activity:'睡觉'},activity:{at:chatAt,recent:[]},mood:{ok:true,mood:70,dims:{happy:1},mixedMood:{label:'平稳',summary:'安稳里有一点惦记'}},drawing:{items:[]}}),changesSince:()=>({contract:'censhu.life-changes',version:1,cursor:0,items:[]}),snapshot:()=>({context:'',memories:[]}),
  judge:async(prompt,_schema,input,options)=>{calls.push({prompt,input,options});if(options.feature!=='inner-dream')throw Error('unexpected feature '+options.feature);return input.candidate?audit():stretchReply(prompt,reply());},submitInnerResult:()=>({})};
 const core=new InnerLife({dir,life,now:()=>now,random:()=>.4,reflect:async()=>{throw Error('not used');}});
 core.record.entries.push({id:'inner:glass',at:now-5*hour,reviewedAt:now-5*hour,expiresAt:now+hour,feeling:'擦过玻璃台面，心里清亮',reflection:'把手底下的乱先归拢回去',intention:'傍晚买个热饵块',effects:{applied:true},shareState:'private'},{id:'inner:ticket',at:now-4*hour,reviewedAt:now-4*hour,expiresAt:now+hour,feeling:'旧票根夹在书里',reflection:'看到它就想起旧书的味道',intention:'',effects:{applied:true},shareState:'private'},{id:'inner:old',at:now-9*86400000,reviewedAt:now-9*86400000,expiresAt:now-8*86400000,feeling:'很久以前的一场雨',reflection:'伞忘在了公交上',intention:'',effects:{applied:true},shareState:'private'});
 core.ingest();
 try{await fn({core,dreams:core.dreams,dir,calls,advance:ms=>{now+=ms;},now:()=>now,chat:()=>{chatAt=now;core.ingest();},setReply:f=>{reply=f;},setAudit:f=>{audit=f;}});}finally{fs.rmSync(dir,{recursive:true,force:true});}
}


// 2026-12-10: the chance is now the chance of a dream in this stretch of sleep; the draw of remembering is gone.
test('the look gives the chance of a dream in this stretch; a miss is a stretch without a dream, the sorting still goes on',()=>fixture(async({dreams,calls,setReply})=>{
 assert.ok(dreamLookSchema.required.includes('chance'));assert.deepEqual(dreamLookSchema.properties.decision.enum,['asleep','later']);assert.match(dreamLookPrompt,/chance：这一段睡眠里她做梦的可能/);assert.deepEqual(dreamSchema.required,['dream']);assert.ok(!/醒来还记得做过梦的可能/.test(dreamPrompt+dreamLookPrompt));
 setReply(()=>({decision:'dream',reason:'白天的事还在心里',nextMinutes:60,lookChance:30,dream:dream(),sorting}));
 await dreams.tick();
 const night=dreams.record.nights.at(-1);assert.equal(night.status,'none','40 ≥ 30: not drawn');assert.equal(night.dream,undefined);
 assert.equal(dreams.record.lastChoice.chance,30);assert.equal(dreams.record.lastChoice.drawn,false);
 assert.equal(calls.length,2,'no dream is written; the sorting is still audited');assert.ok(!calls.some(isWrite));assert.equal(calls[1].input.candidate.dream,undefined);assert.ok(night.sorting,'the day is still gone over');
 assert.match(night.reason,/这一段没有梦（抽签，可能 30）/);assert.deepEqual(night.looks.map(x=>[x.stretch,x.chance,x.drawn]),[[1,30,false]]);
}));

test('a drawn chance keeps the dream',()=>fixture(async({dreams,setReply})=>{
 setReply(()=>({decision:'dream',reason:'白天的事还在心里',nextMinutes:60,lookChance:70,dream:dream(),sorting}));
 await dreams.tick();
 const night=dreams.record.nights.at(-1);assert.equal(night.status,'dreamt');assert.equal(dreams.record.lastChoice.drawn,true);
}));
