// 2026-12-10 (user: 没有梦是怎么判断的、梦的数量、中间变化、醒来后重新入睡会不会再做梦；有没有梦也加随机；一起做):
// a night is looked at one stretch of sleep at a time. The look gives the chance of a dream in the stretch and the
// program draws; a hit is written in a call of its own. When she has slept again after a waking, or when the look said
// to look once more later, the next stretch is looked at, so a night can hold several dreams; the later one is shown
// the earlier ones. Every dream stays on record; how much she remembers is the dream's own number.
// Stand-ins only; nothing here calls a model. random is .4 throughout.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {InnerLife} from '../lib/core.js';
import {dreamLookPrompt,dreamLookSchema,dreamPrompt,dreamSchema} from '../lib/dream.js';
import {stretchReply,isLook,isWrite} from './dream-reply.js';

const hour=3600000,min=60000;
const story='我在档案馆的扫描台前坐着，玻璃台面底下不是底片，是一整条河，水很浅，票根一张一张顺着水漂过去。我伸手去捞，捞上来的却是一袋热饵块，酸菜放得很多。窗外有人在收摊，卷帘门拉下来的声音很长，我想把票根按顺序排好，可它们一直往下游走。';
const dream=(over={})=>({title:'玻璃下的河',preview:'扫描台的玻璃下面是一条浅河，票根顺着水漂走。',text:story,images:[{label:'玻璃下的河',seedIds:['s1'],recurring:false}],seedIds:['s1','s2'],residue:{feeling:'有点怅然',influence:'上午说话可能慢半拍',validMinutes:120},awareness:'说不清',remembered:85,recalled:story,lucidity:.2,...over});

async function fixture(fn,{at='2026-11-10T02:00:00+08:00'}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inner-dream-stretches-'));let now=Date.parse(at);const calls=[];let reply=()=>({decision:'dream',reason:'白天的事还在心里',nextMinutes:0,dream:dream()}),stretches=null,asleep=null;
 const life={contract:'censhu.life-integration',version:2,status:()=>({enabled:true,sessionIds:['session-main'],timezone:'Asia/Shanghai',life:{activity:'睡觉'},activity:{at:0,recent:[]},mood:{ok:true,mood:70,dims:{happy:1},mixedMood:{label:'平稳',summary:'安稳'}},drawing:{items:[]}}),changesSince:()=>({contract:'censhu.life-changes',version:1,cursor:0,items:[]}),snapshot:()=>({context:'',memories:[]}),
  judge:async(prompt,_schema,input,options)=>{calls.push({prompt,input,options});return input.candidate?{valid:true,reason:'意象能在材料里找到'}:stretchReply(prompt,reply());},submitInnerResult:()=>({}),
  nightFacts:()=>({这一夜睡得怎样:'睡得浅'}),nightStretches:()=>stretches,asleepNow:()=>asleep,dreamWoke:()=>true,nightDream:()=>{}};
 const core=new InnerLife({dir,life,now:()=>now,random:()=>.4,reflect:async()=>{throw Error('not used');}});
 core.record.entries.push({id:'inner:glass',at:now-5*hour,reviewedAt:now-5*hour,expiresAt:now+hour,feeling:'擦过玻璃台面，心里清亮',reflection:'把手底下的乱先归拢回去',intention:'',effects:{applied:true},shareState:'private'},{id:'inner:ticket',at:now-4*hour,reviewedAt:now-4*hour,expiresAt:now+hour,feeling:'旧票根夹在书里',reflection:'看到它就想起旧书的味道',intention:'',effects:{applied:true},shareState:'private'});
 core.ingest();
 try{await fn({core,dreams:core.dreams,calls,now:()=>now,advance:ms=>{now+=ms;},setReply:f=>{reply=f;},setStretches:v=>{stretches=v;},setAsleep:v=>{asleep=v;}});}finally{fs.rmSync(dir,{recursive:true,force:true});}
}

test('the look asks for a chance and no longer lets the model choose dream or none; the write prompt only writes',()=>{
 assert.deepEqual(dreamLookSchema.properties.decision.enum,['asleep','later']);assert.deepEqual(dreamLookSchema.required,['decision','reason','nextMinutes','chance','again']);
 assert.match(dreamLookPrompt,/程序按 chance 抽签：抽中了，再另外写这一段的梦；没抽中，这一段就没有梦/);assert.match(dreamLookPrompt,/again 写这一夜之后要不要再看下一段/);assert.match(dreamLookPrompt,/earlier（如有）是这一夜前面几段已经做过的梦/);
 assert.deepEqual(dreamSchema.required,['dream']);assert.equal(dreamSchema.properties.decision,undefined);assert.equal(dreamSchema.properties.sorting,undefined);
 assert.match(dreamPrompt,/这一段的梦可以接着前面的做下去、变了样，或者换成别的/);assert.ok(!/uncertain/.test(dreamLookPrompt+dreamPrompt));
});

test('whether a stretch has a dream is the draw: below the chance it is written, at or above it nothing is written',()=>fixture(async({dreams,calls,setReply})=>{
 setReply(()=>({decision:'dream',lookChance:41,reason:'睡得浅',nextMinutes:0,dream:dream()}));
 await dreams.tick();
 let n=dreams.record.nights.at(-1);assert.equal(n.status,'dreamt');assert.equal(calls.filter(isWrite).length,1);assert.deepEqual(dreams.record.lastChoice.chance,41);assert.equal(dreams.record.lastChoice.drawn,true);assert.equal(dreams.record.lastChoice.decision,'dream');
}));
test('at or above the chance: no dream, no writing call',()=>fixture(async({dreams,calls,setReply})=>{
 setReply(()=>({decision:'dream',lookChance:40,reason:'睡得沉',nextMinutes:0,dream:dream()}));
 await dreams.tick();
 const n=dreams.record.nights.at(-1);assert.equal(n.status,'none');assert.equal(n.dream,undefined);assert.equal(calls.length,1,'only the look');assert.equal(dreams.record.lastChoice.decision,'none');assert.equal(dreams.record.lastChoice.drawn,false);
}));

test('a dream she will not remember is still kept: there is no second draw that throws it away',()=>fixture(async({dreams,setReply})=>{
 setReply(()=>({decision:'dream',reason:'睡得沉',nextMinutes:0,dream:dream({remembered:0,recalled:''})}));
 await dreams.tick();
 const n=dreams.record.nights.at(-1);assert.equal(n.status,'dreamt');assert.equal(n.dream.remembered,0);assert.equal(dreams.recall()[0].title,undefined,'she only has the feeling of it');assert.equal(dreams.recall()[0].residue,'有点怅然');
}));

test('asleep again after a waking: the next stretch is looked at, shown the earlier dream, and its dream is one more of the night',()=>fixture(async({dreams,calls,now,advance,setReply,setStretches})=>{
 await dreams.tick();
 const n=dreams.record.nights.at(-1),first=n.dream;assert.equal(n.status,'dreamt');assert.equal(first.stretch,1);
 advance(30*min);await dreams.tick();assert.equal(calls.length,3,'nothing new: the night rests');
 // she woke 20 minutes ago and was asleep again 5 minutes ago
 setStretches({up:false,backs:[{wokeAt:now()-20*min,backAt:now()-5*min,what:'楼上拖椅子'}]});
 setReply(()=>({decision:'dream',reason:'又睡着了',nextMinutes:0,dream:dream({title:'河到了楼上',preview:'河漫到楼上去了。'})}));
 await dreams.tick();
 const look=calls.filter(isLook)[1].input,write=calls.filter(isWrite)[1].input;
 assert.equal(look.stretch.index,2);assert.equal(look.stretch.minutes,5);assert.deepEqual(look.stretch.after,{minutesAgo:20,what:'楼上拖椅子'});assert.equal(look.sorted,true,'the day is gone over once a night');
 assert.equal(look.earlier.length,1);assert.equal(look.earlier[0].title,'玻璃下的河');assert.deepEqual(write.earlier,look.earlier);
 assert.equal(n.status,'dreamt');assert.equal(n.dream.title,'河到了楼上');assert.equal(n.dream.stretch,2);assert.deepEqual(n.earlier.map(d=>d.id),[first.id]);
 assert.deepEqual(dreams.recall().map(d=>d.title),['河到了楼上','玻璃下的河'],'she can look up both');
 assert.equal(dreams.view().tonight.dreams,2);assert.equal(dreams.view().tonight.stretch,2);
 // the same waking does not open the night a second time
 advance(10*min);await dreams.tick();assert.equal(calls.filter(isLook).length,2);
}));

test('while she is up nothing is looked at: neither by the night of the life plugin nor by the light run',()=>fixture(async({dreams,calls,now,advance,setStretches,setAsleep})=>{
 setStretches({up:true,backs:[]});await dreams.tick();assert.equal(calls.length,0,'lying awake: not yet');
 setStretches({up:false,backs:[]});setAsleep(false);advance(2*min);await dreams.tick();assert.equal(calls.length,0,'awake in the light run');
 setAsleep(true);advance(2*min);await dreams.tick();assert.equal(calls.filter(isLook).length,1);
 const n=dreams.record.nights.at(-1);assert.equal(n.status,'dreamt');
 // woke, slept again, but is up once more: the night stays as it is
 advance(40*min);setStretches({up:true,backs:[{wokeAt:now()-30*min,backAt:now()-10*min,what:''}]});await dreams.tick();assert.equal(calls.filter(isLook).length,1);
}));

test('without a waking the look can ask to look once more later; that later stretch is drawn again',()=>fixture(async({dreams,calls,advance,setReply})=>{
 setReply(()=>({decision:'none',again:90,reason:'前半夜睡得沉',nextMinutes:0}));
 await dreams.tick();
 const n=dreams.record.nights.at(-1);assert.equal(n.status,'none');assert.ok(n.againAt>0);
 advance(60*min);await dreams.tick();assert.equal(calls.length,1,'not yet');
 setReply(()=>({decision:'dream',again:0,reason:'后半夜睡得浅',nextMinutes:0,dream:dream()}));
 advance(31*min);await dreams.tick();
 assert.equal(calls.filter(isLook).length,2);assert.equal(calls.filter(isLook)[1].input.stretch.index,2);assert.equal(calls.filter(isLook)[1].input.stretch.after,undefined);
 assert.equal(n.status,'dreamt');assert.equal(n.againAt,undefined);assert.deepEqual(n.looks.map(x=>[x.stretch,x.drawn]),[[1,false],[2,true]]);
 advance(120*min);await dreams.tick();assert.equal(calls.filter(isLook).length,2,'again was 0: this night is done');
}));

test('the nightly limit also ends the opening of further stretches; the dreams already had stay',()=>fixture(async({core,dreams,calls,now,advance,setStretches})=>{
 core.config.maxDreamCallsNightly=3;await dreams.tick();
 const n=dreams.record.nights.at(-1);assert.equal(n.status,'dreamt');assert.equal(n.calls,3);
 advance(30*min);setStretches({up:false,backs:[{wokeAt:now()-20*min,backAt:now()-5*min,what:''}]});await dreams.tick();
 assert.equal(calls.length,3);assert.equal(n.status,'dreamt');assert.ok(n.dream);
}));

test('after she is up for the day a night that was looked at is not caught up a second time',()=>fixture(async({dreams,calls,advance,setReply})=>{
 setReply(()=>({decision:'none',again:400,reason:'睡得沉',nextMinutes:0}));
 await dreams.tick();advance(8*hour);await dreams.tick();
 assert.equal(calls.length,1);assert.equal(dreams.record.nights.at(-1).status,'none');
}));

// 2026-12-10 (user: 前面几场梦的余味也留着): each dream of the night keeps its own residue for its own minutes.
test('two dreams in one night: after she wakes both residues are carried, each for its own minutes; a faded one is gone',()=>fixture(async({core,dreams,now,advance,setReply,setStretches})=>{
 setReply(()=>({decision:'dream',reason:'睡得浅',nextMinutes:0,dream:dream({residue:{feeling:'心口发紧',influence:'上午容易走神',validMinutes:600}})}));
 await dreams.tick();
 const n=dreams.record.nights.at(-1),first=n.dream;
 advance(30*min);setStretches({up:false,backs:[{wokeAt:now()-20*min,backAt:now()-5*min,what:''}]});
 setReply(()=>({decision:'dream',reason:'又睡着了',nextMinutes:0,dream:dream({title:'河到了楼上',preview:'河漫到楼上去了。',residue:{feeling:'有点好笑',influence:'',validMinutes:60}})}));
 await dreams.tick();assert.equal(n.dream.title,'河到了楼上');assert.equal(dreams.residue(),null,'still asleep');
 // she wakes when the rest ends: both dreams wake with her
 advance(4*hour);dreams.wake();
 assert.equal(first.wokeAt,n.endAt);assert.equal(n.dream.wokeAt,n.endAt);assert.equal(first.expiresAt,n.endAt+600*min);assert.equal(n.dream.expiresAt,n.endAt+60*min);
 let r=dreams.residue();assert.equal(r.feeling,'有点好笑');assert.equal(r.title,'河到了楼上');assert.deepEqual(r.earlier.map(e=>[e.title,e.feeling]),[['玻璃下的河','心口发紧']]);
 assert.match(dreams.context(),/有点好笑/);assert.match(dreams.context(),/这一夜更早还做过一场梦（玻璃下的河），留下的感觉：心口发紧 上午容易走神/);
 const agency=dreams.forAgency();assert.equal(agency.梦.标题,'河到了楼上');assert.equal(agency.梦.这一夜更早的梦[0].余味,'心口发紧');
 // an hour and a half after waking the last dream has faded; the earlier one, which lasts longer, is what she still carries
 advance(Math.max(0,n.endAt-now())+90*min);
 r=dreams.residue();assert.equal(r.feeling,'心口发紧');assert.equal(r.title,'玻璃下的河');assert.equal(r.earlier,undefined);
 assert.match(dreams.context(),/玻璃下的河/);assert.ok(!/有点好笑/.test(dreams.context()));assert.equal(dreams.forAgency().梦.标题,'玻璃下的河');
 advance(600*min);assert.equal(dreams.residue(),null);assert.equal(dreams.context(),'');
}));

test('a dream that woke her runs from that waking; a later dream of the night runs from when she finally wakes',()=>fixture(async({dreams,now,advance,setReply,setStretches})=>{
 setReply(()=>({decision:'dream',reason:'睡得浅',nextMinutes:0,dream:dream({wakes:{chance:90,how:'一下子醒了'},residue:{feeling:'心口发紧',influence:'',validMinutes:30}})}));
 await dreams.tick();
 const n=dreams.record.nights.at(-1),first=n.dream,wokeAt=first.wokeAt;assert.equal(first.wokenBy,'梦');assert.equal(first.expiresAt,wokeAt+30*min);
 advance(40*min);setStretches({up:false,backs:[{wokeAt,backAt:now()-5*min,what:'梦见玻璃下的河'}]});
 setReply(()=>({decision:'dream',reason:'又睡着了',nextMinutes:0,dream:dream({title:'河到了楼上',preview:'河漫到楼上去了。'})}));
 await dreams.tick();assert.equal(n.dream.title,'河到了楼上');assert.equal(first.expiresAt,wokeAt+30*min,'unchanged by the later dream');
 advance(4*hour);dreams.wake();
 const r=dreams.residue();assert.equal(r.title,'河到了楼上');assert.equal(r.earlier,undefined,'the first one faded in the night');
}));

// 2026-12-10: on the first real night the light run looked once (00:28) and never again, though she woke and slept again
// three times: its dream job treated a finished night as done for good. It now asks whether a next stretch is due.
test('a finished night says when a next stretch is due, which the light run asks before it leaves the night alone',()=>fixture(async({core,dreams,now,advance,setReply,setStretches,setAsleep})=>{
 setReply(()=>({decision:'none',again:0,reason:'睡得沉',nextMinutes:0}));
 await dreams.tick();const n=dreams.record.nights.at(-1);assert.equal(n.status,'none');assert.equal(dreams.reopens(n),false);
 advance(40*min);setStretches({up:false,backs:[{wokeAt:now()-20*min,backAt:now()-5*min,what:''}]});assert.equal(dreams.reopens(n),true);
 setAsleep(false);assert.equal(dreams.reopens(n),false,'awake just now');setAsleep(null);
 core.config.maxDreamCallsNightly=n.calls;assert.equal(dreams.reopens(n),false,'the nightly limit');
 const host=fs.readFileSync(new URL('../lib/host.js',import.meta.url),'utf8');assert.match(host,/includes\(n\.status\)&&!d\.reopens\(n,now\)\)return false;/);
}));
