// 2026-12-09 (user: 梦话跟着梦走，交给桌宠念出来；说几句也是抽，数量也是): what she says aloud in her sleep comes from the
// dream of that night. The model writes the pieces and a chance for each; the program draws each piece and a moment in
// what is left of the sleep. The desk pet asks for a piece whose moment has come. She does not see any of it and nothing
// enters a memory. Stand-ins only; nothing here calls a model.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {stretchReply,isLook,isWrite} from './dream-reply.js';
import {InnerLife} from '../lib/core.js';
import {dreamPrompt,dreamSchema,validateDream} from '../lib/dream.js';

const hour=3600000,min=60000;
const story='我在档案馆的扫描台前坐着，玻璃台面底下不是底片，是一整条河，水很浅，票根一张一张顺着水漂过去。我伸手去捞，捞上来的却是一袋热饵块，酸菜放得很多。窗外有人在收摊，卷帘门拉下来的声音很长，我想把票根按顺序排好，可它们一直往下游走。';
const dream=(over={})=>({title:'玻璃下的河',preview:'扫描台的玻璃下面是一条浅河，票根顺着水漂走。',text:story,images:[{label:'玻璃下的河',seedIds:['s1'],recurring:false}],seedIds:['s1','s2'],residue:{feeling:'有点怅然',influence:'上午说话可能慢半拍',validMinutes:120},awareness:'说不清',remembered:85,recalled:story,lucidity:.2,...over});

async function fixture(fn,{at='2026-11-10T03:00:00+08:00',rolls=[.4]}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inner-dream-talks-'));let now=Date.parse(at),k=0,active=0;const woke=[];let reply=()=>({decision:'dream',reason:'白天的事还在心里',nextMinutes:60,chance:100,dream:dream()});
 const life={contract:'censhu.life-integration',version:2,status:()=>({enabled:true,sessionIds:['session-main'],timezone:'Asia/Shanghai',life:{activity:'睡觉'},activity:{at:active,recent:[]},mood:{ok:true,mood:70,dims:{happy:1},mixedMood:{label:'平稳',summary:'安稳'}},drawing:{items:[]}}),changesSince:()=>({contract:'censhu.life-changes',version:1,cursor:0,items:[]}),snapshot:()=>({context:'',memories:[]}),
  judge:async(prompt,_s,input)=>input.candidate?{valid:true,reason:'意象能在材料里找到'}:stretchReply(prompt,reply()),submitInnerResult:()=>({}),nightFacts:()=>({这一夜睡得怎样:'睡得浅'}),dreamWoke:x=>{woke.push(x);return true;},nightDream:()=>{}};
 const core=new InnerLife({dir,life,now:()=>now,random:()=>rolls[Math.min(k++,rolls.length-1)],reflect:async()=>{throw Error('not used');}});
 core.record.entries.push({id:'inner:glass',at:now-5*hour,reviewedAt:now-5*hour,expiresAt:now+hour,feeling:'擦过玻璃台面，心里清亮',reflection:'把手底下的乱先归拢回去',intention:'',effects:{applied:true},shareState:'private'},{id:'inner:ticket',at:now-4*hour,reviewedAt:now-4*hour,expiresAt:now+hour,feeling:'旧票根夹在书里',reflection:'看到它就想起旧书的味道',intention:'',effects:{applied:true},shareState:'private'});
 core.ingest();
 try{await fn({core,dreams:core.dreams,woke,start:now,at:v=>{now=v;},chat:v=>{active=v;core.statusSnapshot=life.status();},setReply:f=>{reply=f;},setRolls:r=>{rolls=r;k=0;}});}finally{fs.rmSync(dir,{recursive:true,force:true});}
}

test('the prompt asks for pieces with a chance each and gives no figure or sample to lean on',()=>{
 assert.ok(dreamSchema.properties.dream.properties.talks);assert.match(dreamPrompt,/dream\.talks 写这场梦里漏到嘴边、说出了声的话/);assert.match(dreamPrompt,/程序逐截按 chance 抽签/);
 const line=dreamPrompt.split('\n').find(l=>l.startsWith('dream.talks'));for(const word of ['不要','禁止','比如','例如'])assert.ok(!line.includes(word),word);
 const known=new Set(['s1','s2']);
 assert.deepEqual(validateDream(dream({talks:[{chance:250,words:'票……别漂走'},{chance:0,words:'不算'},{chance:30,words:''},{chance:20,words:'酸菜'}]}),known).talks,[{chance:100,words:'票……别漂走'},{chance:20,words:'酸菜'}]);
 assert.equal(validateDream(dream({talks:[]}),known).talks,undefined);assert.equal(validateDream(dream(),known).talks,undefined);
});

test('each piece is drawn by its own chance, so how many she says comes out of the draws; a drawn piece gets a moment in what is left of the sleep',()=>fixture(async({dreams,start,setReply,setRolls})=>{
 setReply(()=>({decision:'dream',reason:'睡得浅',nextMinutes:60,chance:100,dream:dream({talks:[{chance:70,words:'票……别漂走'},{chance:30,words:'酸菜放多了'},{chance:90,words:'等一下'}]})}));
 // every roll is .5: 50 < 70 and 50 < 90 are said, 50 < 30 is not; each said piece lands at the middle of what is left
 setRolls([.5]);
 await dreams.tick();
 const n=dreams.record.nights.at(-1),t=n.dream.talks,left=n.endAt-start;
 assert.deepEqual(t.map(x=>x.drawn),[true,false,true]);assert.equal(t[1].at,undefined);
 assert.equal(t[0].at,start+Math.floor(.5*left));assert.equal(t[2].at,start+Math.floor(.5*left));assert.ok(left>0);
}));

test('no piece drawn: she says nothing that night',()=>fixture(async({dreams,setReply,setRolls})=>{
 setReply(()=>({decision:'dream',reason:'睡得沉',nextMinutes:60,chance:100,dream:dream({talks:[{chance:30,words:'票……别漂走'},{chance:10,words:'等一下'}]})}));
 setRolls([.5]);
 await dreams.tick();
 const d=dreams.record.nights.at(-1).dream;assert.deepEqual(d.talks.map(x=>x.drawn),[false,false]);
 assert.equal(dreams.sleepTalkDue(d.at+3*hour),null);
}));

test('the desk pet is handed one piece when its moment has come, once, while she is still asleep',()=>fixture(async({dreams,at,chat,setReply,setRolls})=>{
 setReply(()=>({decision:'dream',reason:'睡得浅',nextMinutes:60,chance:100,dream:dream({talks:[{chance:70,words:'票……别漂走'},{chance:90,words:'等一下'}]})}));
 setRolls([.5]);
 await dreams.tick();
 const n=dreams.record.nights.at(-1),[a,b]=n.dream.talks;assert.equal(a.drawn&&b.drawn,true);
 assert.equal(dreams.sleepTalkLinked(),true);assert.equal(dreams.sleepTalkDue(),null,'not yet');
 // someone is talking with her: she is awake, nothing is said
 at(a.at+min);chat(a.at);assert.equal(dreams.sleepTalkDue(),null);
 chat(0);assert.deepEqual(dreams.sleepTalkDue(),{text:'票……别漂走',dreamId:n.dream.id});assert.equal(a.saidAt,a.at+min);assert.equal(b.saidAt,undefined,'one piece at a time');
 n.dream.wokeAt=a.at+min;assert.equal(dreams.sleepTalkDue(),null,'after she has woken nothing more is said');
}));

test('a dream that woke her says nothing after it; what she can look up of her dreams never shows the pieces',()=>fixture(async({dreams,woke,setReply,setRolls})=>{
 setReply(()=>({decision:'dream',reason:'睡得浅',nextMinutes:60,chance:100,dream:dream({wakes:{chance:90,how:'一下子醒了'},talks:[{chance:100,words:'等一下'}]})}));
 setRolls([.1]);
 await dreams.tick();
 const d=dreams.record.nights.at(-1).dream;assert.equal(woke.length,1);assert.equal(d.talks,undefined);
 assert.ok(!JSON.stringify(dreams.recall()).includes('等一下'));assert.ok(!JSON.stringify(dreams.forAgency()||{}).includes('等一下'));
}));

test('her dreams as she looks them up never show what she said, also on a night she did speak',()=>fixture(async({dreams,setReply,setRolls})=>{
 setReply(()=>({decision:'dream',reason:'睡得浅',nextMinutes:60,chance:100,dream:dream({talks:[{chance:100,words:'等一下'}]})}));
 setRolls([.5]);
 await dreams.tick();
 assert.equal(dreams.record.nights.at(-1).dream.talks[0].drawn,true);
 assert.ok(!JSON.stringify(dreams.recall()).includes('等一下'));assert.ok(!JSON.stringify(dreams.forAgency()||{}).includes('等一下'));
}));

test('with dreams switched off nothing is linked and nothing is handed out',()=>fixture(async({core,dreams})=>{
 core.config.dreamEnabled=false;assert.equal(dreams.sleepTalkLinked(),false);assert.equal(dreams.sleepTalkDue(),null);
}));

// 2026-12-09 (user: “她还睡着”也跟轻量运行里真的睡着对齐): while the light run is on, asleep is what it last wrote of her.
test('asleep follows the light run when it knows: awake there says nothing, asleep there speaks; unknown falls back to the rest hours',()=>fixture(async({core,dreams,at,setReply,setRolls})=>{
 setReply(()=>({decision:'dream',reason:'睡得浅',nextMinutes:60,chance:100,dream:dream({talks:[{chance:70,words:'票……别漂走'},{chance:90,words:'等一下'},{chance:20,words:'酸菜'}]})}));
 setRolls([.5]);
 await dreams.tick();
 const n=dreams.record.nights.at(-1),said=n.dream.talks.filter(x=>x.drawn);assert.equal(said.length,2);
 at(said[0].at+min);
 core.life.asleepNow=()=>false;assert.equal(dreams.sleepTalkDue(),null,'awake in the light run, though inside the rest hours');
 core.life.asleepNow=()=>true;assert.ok(dreams.sleepTalkDue()?.text);
 // past the planned end of the rest she is still asleep in the light run: the piece that is left is still said
 at(n.endAt+30*min);assert.ok(dreams.sleepTalkDue()?.text,'asleep past the planned end');
}));

test('without word from the light run the planned rest hours stand in',()=>fixture(async({core,dreams,at,setReply,setRolls})=>{
 setReply(()=>({decision:'dream',reason:'睡得浅',nextMinutes:60,chance:100,dream:dream({talks:[{chance:70,words:'票……别漂走'}]})}));
 setRolls([.5]);
 await dreams.tick();
 const n=dreams.record.nights.at(-1);core.life.asleepNow=()=>null;
 at(n.endAt+30*min);assert.equal(dreams.sleepTalkDue(),null,'past the rest hours and nothing known');
 at(n.dream.talks[0].at+min);assert.ok(dreams.sleepTalkDue()?.text);
}));
