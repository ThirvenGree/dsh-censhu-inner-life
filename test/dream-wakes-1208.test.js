// 2026-12-08 (user: 深化她的梦，影响夜晚的现实，而不再只是一段描述，都可能影响她的睡眠): the dream reads how she is
// sleeping tonight (life plugin lib/night.js) and may wake her. The chance is the model's, the draw the program's
// (random is .4 here); a dream that wakes her is one more waking of that night. The dream itself still enters no memory.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {stretchReply,isLook,isWrite} from './dream-reply.js';
import {InnerLife} from '../lib/core.js';
import {dreamPrompt,dreamSchema,validateDream} from '../lib/dream.js';

const hour=3600000;
const story='我在档案馆的扫描台前坐着，玻璃台面底下不是底片，是一整条河，水很浅，票根一张一张顺着水漂过去。我伸手去捞，捞上来的却是一袋热饵块，酸菜放得很多。窗外有人在收摊，卷帘门拉下来的声音很长，我想把票根按顺序排好，可它们一直往下游走。';
const dream=(over={})=>({title:'玻璃下的河',preview:'扫描台的玻璃下面是一条浅河，票根顺着水漂走。',text:story,images:[{label:'玻璃下的河',seedIds:['s1'],recurring:false}],seedIds:['s1','s2'],residue:{feeling:'有点怅然',influence:'上午说话可能慢半拍',validMinutes:120},awareness:'说不清',remembered:85,recalled:story,lucidity:.2,...over});

async function fixture(fn,{at='2026-11-10T03:00:00+08:00',night={这一夜睡得怎样:'睡得浅',梦多不多:'80/100',外面有过的动静:['楼上拖椅子：半夜一阵响']}}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inner-dream-wakes-'));const now=Date.parse(at),calls=[],woke=[],noted=[];let reply=()=>({decision:'dream',reason:'白天的事还在心里',nextMinutes:60,dream:dream()});
 const life={contract:'censhu.life-integration',version:2,status:()=>({enabled:true,sessionIds:['session-main'],timezone:'Asia/Shanghai',life:{activity:'睡觉'},activity:{at:0,recent:[]},mood:{ok:true,mood:70,dims:{happy:1},mixedMood:{label:'平稳',summary:'安稳'}},drawing:{items:[]}}),changesSince:()=>({contract:'censhu.life-changes',version:1,cursor:0,items:[]}),snapshot:()=>({context:'',memories:[]}),
  judge:async(prompt,_schema,input,options)=>{calls.push({prompt,input,options});return input.candidate?{valid:true,reason:'意象能在材料里找到'}:stretchReply(prompt,reply());},submitInnerResult:()=>({}),
  ...(night?{nightFacts:()=>night,dreamWoke:x=>{woke.push(x);return true;},nightDream:x=>{noted.push(x);}}:{})};
 const core=new InnerLife({dir,life,now:()=>now,random:()=>.4,reflect:async()=>{throw Error('not used');}});
 core.record.entries.push({id:'inner:glass',at:now-5*hour,reviewedAt:now-5*hour,expiresAt:now+hour,feeling:'擦过玻璃台面，心里清亮',reflection:'把手底下的乱先归拢回去',intention:'',effects:{applied:true},shareState:'private'},{id:'inner:ticket',at:now-4*hour,reviewedAt:now-4*hour,expiresAt:now+hour,feeling:'旧票根夹在书里',reflection:'看到它就想起旧书的味道',intention:'',effects:{applied:true},shareState:'private'});
 core.ingest();
 try{await fn({dreams:core.dreams,calls,woke,noted,now,setReply:f=>{reply=f;}});}finally{fs.rmSync(dir,{recursive:true,force:true});}
}

test('the prompt asks for the chance and gives no figure to lean on',()=>{
 assert.ok(dreamSchema.properties.dream.properties.wakes);assert.match(dreamPrompt,/dream\.wakes 写这场梦会不会把她弄醒/);assert.match(dreamPrompt,/外面有过的动静可以变了样混进梦里/);
 const known=new Set(['s1','s2']);
 assert.deepEqual(validateDream(dream({wakes:{chance:250,how:'一下子坐起来'}}),known).wakes,{chance:100,how:'一下子坐起来'});
 assert.equal(validateDream(dream({wakes:{chance:0,how:''}}),known).wakes,undefined);assert.equal(validateDream(dream(),known).wakes,undefined);
});

test('the dream judgment is given how she sleeps tonight; a drawn chance wakes her and the night is told',()=>fixture(async({dreams,calls,woke,noted,now,setReply})=>{
 setReply(()=>({decision:'dream',reason:'睡得浅',nextMinutes:60,dream:dream({wakes:{chance:70,how:'心口一紧，睁开了眼'}})}));
 await dreams.tick();
 assert.equal(calls[0].input.night.梦多不多,'80/100');assert.ok(calls[0].input.night.外面有过的动静[0].includes('拖椅子'));
 const d=dreams.record.nights.at(-1).dream;assert.ok(d);assert.deepEqual(d.wakes,{chance:70,how:'心口一紧，睁开了眼',drawn:true,told:true});
 assert.equal(woke.length,1);assert.equal(woke[0].title,'玻璃下的河');assert.equal(woke[0].how,'心口一紧，睁开了眼');assert.equal(noted.length,0);
 assert.equal(d.wokeAt,now,'awake from the dream: its residue runs from now');assert.equal(d.wokenBy,'梦');assert.equal(d.expiresAt,now+120*60000);
}));

test('a chance that is not drawn leaves her asleep: the night only notes that she dreamt',()=>fixture(async({dreams,woke,noted,setReply})=>{
 setReply(()=>({decision:'dream',reason:'睡得浅',nextMinutes:60,dream:dream({wakes:{chance:30,how:'翻了个身'}})}));
 await dreams.tick();
 const d=dreams.record.nights.at(-1).dream;assert.equal(d.wakes.drawn,false);assert.equal(d.wokeAt,null);assert.equal(woke.length,0);assert.equal(noted.length,1);
}));

test('without the night of the life plugin everything is as before',()=>fixture(async({dreams,calls,setReply})=>{
 setReply(()=>({decision:'dream',reason:'x',nextMinutes:60,dream:dream({wakes:{chance:100,how:'惊醒'}})}));
 await dreams.tick();
 assert.equal(calls[0].input.night,undefined);const d=dreams.record.nights.at(-1).dream;assert.equal(d.wakes.drawn,true);assert.equal(d.wakes.told,false);assert.equal(d.wokeAt,null,'nobody to tell: she sleeps on, as before');
},{night:null}));
