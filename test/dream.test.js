// 2026-11-10：梦。休息时段里由 Gemini 决定有没有梦、写梦，再经来源审核；梦只留下余味，不成为事实或以后做梦的材料。
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {stretchReply,isLook,isWrite} from './dream-reply.js';
import {InnerLife,validateConfig} from '../lib/core.js';
import {Dreams,validateDream,validateSorting,dreamPrompt,dreamLookPrompt,dreamAuditPrompt} from '../lib/dream.js';
import {PrivateArchive,retainDreams} from '../lib/private-archive.js';
import {testSessionWrite} from '../lib/tool-isolation.js';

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

test('config: dreaming is on by default and validated',()=>{const c=validateConfig({});assert.equal(c.dreamEnabled,true);assert.equal(c.maxDreamCallsNightly,12);assert.throws(()=>validateConfig({dreamEnabled:'yes'}));assert.throws(()=>validateConfig({maxDreamCallsNightly:0}));});

test('rest window: inside, across midnight, ended, or not planned',()=>fixture(async({core,dreams,now})=>{
 let w=dreams.window();assert.equal(w.inside,true);assert.equal(w.startAt,Date.parse('2026-11-10T02:00:00+08:00'));assert.equal(w.endAt,Date.parse('2026-11-10T06:00:00+08:00'));
 core.life.timing=key=>({innerQuietStartHour:23,innerQuietEndHour:6.5})[key];w=dreams.window();assert.equal(w.inside,true);assert.equal(w.startAt,Date.parse('2026-11-09T23:00:00+08:00'));assert.equal(w.endAt,Date.parse('2026-11-10T06:30:00+08:00'));assert.equal(dreams.key(w.startAt),'2026-11-09');
 w=dreams.window(Date.parse('2026-11-10T09:15:00+08:00'));assert.equal(w.inside,false);assert.equal(w.endAt,Date.parse('2026-11-10T06:30:00+08:00'));
 core.life.timing=()=>5;assert.equal(dreams.window(now()),null);
}));

test('a dream is decided in the rest window, audited, stored as a dream, and only its residue reaches the day',()=>fixture(async({core,dreams,calls,advance,now})=>{
 await dreams.tick();assert.equal(calls.length,3,'the look at this stretch, the writing of the dream and one source audit');assert.ok(isLook(calls[0])&&isWrite(calls[1]));
 const input=calls[0].input;assert.equal(input.catchUp,false);assert.equal(input.rest.minutesAsleep,60);
 assert.ok(input.seeds.some(x=>x.kind==='diary'&&x.depth==='recent'&&/玻璃/.test(x.text)));assert.ok(input.seeds.some(x=>x.depth==='distant'&&/雨/.test(x.text)),'an older diary is drawn by the program');assert.ok(input.seeds.every(x=>!('ref' in x)));
 assert.equal(calls[0].options.feature,'inner-dream');assert.equal(calls[2].options.temperature,0);assert.ok(calls[2].input.candidate.dream);
 const night=dreams.record.nights.at(-1);assert.equal(night.status,'dreamt');assert.equal(night.night,'2026-11-10');
 const d=night.dream;assert.equal(d.source,'dream');assert.deepEqual(d.seedRefs,[{kind:'diary',ref:'inner:glass'},{kind:'diary',ref:'inner:ticket'}],'unknown seed ids are dropped');assert.deepEqual(d.images[1].sources,[{kind:'diary',ref:'inner:ticket'}]);
 // 还在睡：余味不进任何判断；有会话来组装上下文时说明她醒了。
 assert.equal(d.wokeAt,null);assert.equal(dreams.residue(),null);assert.equal(dreams.view().residue,null);
 assert.match(core.context({sessionId:'session-main'}).context,/昨晚的梦·余味/);
 advance(3*hour+minute);dreams.wake();assert.equal(d.wokeAt,Date.parse('2026-11-10T06:00:00+08:00'),'woke when the rest window ended');assert.equal(d.expiresAt,d.wokeAt+120*minute);
 const context=core.context({sessionId:'session-main'});assert.match(context.context,/玻璃下的河/);assert.match(context.context,/不是现实里发生的事/);assert.match(context.context,/不能当作青枔或别人的真实言行/);assert.ok(context.parts.some(p=>p.key==='inner:dream'));
 assert.equal(core.context({sessionId:'session-other'}).context,'','unbound sessions see nothing');
 assert.equal(dreams.residue().feeling,'有点怅然，又莫名安稳');
 advance(2*hour);assert.equal(dreams.residue(),null,'the residue fades');assert.doesNotMatch(core.context({sessionId:'session-main'}).context,/昨晚的梦/);
 await dreams.tick();assert.equal(calls.length,3,'one stretch, looked at once');
}));

test('night sorting keeps only audited items and is handed on as sorting, not evidence',()=>fixture(async({core,dreams,calls,advance})=>{
 await dreams.tick();const s=dreams.record.nights.at(-1).sorting;
 assert.deepEqual(s.threads.map(x=>x.summary),['擦玻璃和整理票根都是在把乱的东西归拢']);assert.equal(s.unresolved.length,1);assert.equal(s.fading.length,1,'a fading item pointing at an unknown seed never reaches the audit');assert.deepEqual(s.fading[0].source,{kind:'diary',ref:'inner:glass'});
 const carry=dreams.carry();assert.deepEqual(carry.unresolved,['票根夹回书里之后还没想好怎么处理']);assert.match(JSON.stringify(dreams.night()),/sorting/);
 // 整理和梦都没有写进日记或长期回忆档案。
 assert.equal(core.record.entries.length,3);assert.ok(!JSON.stringify(core.questionRecall.record).includes('玻璃下的河'));
 advance(25*hour);assert.equal(dreams.carry(),null);
}));

test('the inner-state judgment receives the residue and the sorting with a note that they are not facts',()=>fixture(async({core,dreams,calls,advance})=>{
 await dreams.tick();advance(3*hour+2*minute);dreams.wake();
 const seen=[];core.life.judge=async(prompt,_s,input,options)=>{seen.push({prompt,input,options});return {decision:'skip',reason:'没有变化',nextMinutes:30};};
 await core.innerState.tick();assert.equal(seen.length,1);assert.equal(seen[0].input.night.residue.source,'dream');assert.match(seen[0].prompt,/来自梦，不是现实里发生的事/);assert.ok(seen[0].input.night.sorting.unresolved.length);
}));

test('agency rounds get the residue and the sorting as labelled material, by how much she remembers',()=>fixture(async({core,dreams,advance})=>{
 assert.equal(dreams.forAgency(),null);await dreams.tick();
 // 主动回合在跑说明她醒着，哪怕还在休息时段里。
 let v=dreams.forAgency();assert.equal(v.梦.记得多少,'记得 85/100');assert.match(v.梦.记得的,/饵块/);assert.equal(v.梦.余味,'有点怅然，又莫名安稳');assert.deepEqual(v.夜间整理.还没解决,['票根夹回书里之后还没想好怎么处理']);assert.match(v.说明,/不是发生过的事/);
 dreams.record.nights.at(-1).dream.remembered='vague';v=dreams.forAgency();assert.equal(v.梦.内容,undefined);assert.match(v.梦.片段,/票根/);
 dreams.record.nights.at(-1).dream.remembered='forgotten';v=dreams.forAgency();assert.deepEqual(Object.keys(v.梦).sort(),['余味','余味散掉于','带到白天','记得多少']);
 advance(3*hour+minute);dreams.wake();advance(3*hour);v=dreams.forAgency();assert.equal(v.梦,undefined,'the residue has faded');assert.ok(v.夜间整理,'the sorting lasts a day');
 advance(24*hour);assert.equal(dreams.forAgency(),null);
 core.config.dreamEnabled=false;assert.equal(dreams.forAgency(),null);
}));

test('a rejected dream is rewritten once; a second rejection means no dream that night',()=>fixture(async({dreams,calls,advance,setAudit})=>{
 setAudit(()=>({valid:false,reason:'余味把梦里的事写成了真的',approvedThreads:[],approvedUnresolved:[],approvedFading:[]}));
 await dreams.tick();let night=dreams.record.nights.at(-1);assert.equal(night.status,'writing','only the dream is written again; whether there is one is not drawn again');assert.equal(night.dream,undefined);
 await dreams.tick();assert.equal(calls.length,3,'at least a minute between attempts');
 advance(2*minute);await dreams.tick();assert.equal(calls.length,5);assert.ok(isWrite(calls[3]));assert.equal(calls[3].input.rejected,'余味把梦里的事写成了真的');assert.equal(calls.filter(isLook).length,1);
 night=dreams.record.nights.at(-1);assert.equal(night.status,'rejected');assert.equal(night.dream,undefined);assert.equal(dreams.context(),'');
 advance(2*minute);await dreams.tick();assert.equal(calls.length,5);
}));

test('an audit that fails for network reasons retries the audit only',()=>fixture(async({dreams,calls,advance,setAudit})=>{
 setAudit(()=>{throw Error('fetch failed');});await dreams.tick();
 assert.equal(dreams.record.status,'degraded');assert.equal(dreams.record.nights.at(-1).status,'audit');assert.ok(dreams.record.retryAt>0);
 setAudit(()=>({valid:true,reason:'可以',approvedThreads:[],approvedUnresolved:[],approvedFading:[]}));advance(6*minute);await dreams.tick();
 assert.equal(calls.filter(isLook).length,1);assert.equal(calls.filter(isWrite).length,1,'the dream was not generated again');assert.equal(dreams.record.nights.at(-1).status,'dreamt');assert.equal(dreams.record.error,'');
}));

test('the model may wait, or decide there is no dream',()=>fixture(async({dreams,calls,advance,setReply})=>{
 setReply(()=>({decision:'later',reason:'刚睡下',nextMinutes:45}));await dreams.tick();
 assert.equal(dreams.record.nights.at(-1).status,'later');advance(30*minute);await dreams.tick();assert.equal(calls.length,1);
 setReply(()=>({decision:'none',reason:'睡得沉',nextMinutes:60}));advance(20*minute);await dreams.tick();assert.equal(calls.length,2);
 assert.equal(dreams.record.nights.at(-1).status,'none');assert.equal(dreams.latest(),null);
 advance(30*minute);await dreams.tick();assert.equal(calls.length,2);
}));

test('chatting during the rest window means she is awake; nothing is decided',()=>fixture(async({dreams,calls,chat})=>{chat();await dreams.tick();assert.equal(calls.length,0);}));

test('no rest planned means no sleep and no dream',()=>fixture(async({core,dreams,calls})=>{core.life.timing=()=>4;await dreams.tick();assert.equal(calls.length,0);assert.equal(dreams.record.status,'no-rest');assert.equal(dreams.view().window,null);}));

test('a night that was missed is caught up once after waking',()=>fixture(async({dreams,calls,advance,setReply})=>{
 setReply(()=>({decision:'later',reason:'想再等等',nextMinutes:30}));await dreams.tick();
 assert.equal(calls.length,1);assert.equal(calls[0].input.catchUp,true);assert.equal(calls[0].input.rest.minutesSinceWake,180);
 const night=dreams.record.nights.at(-1);assert.equal(night.night,'2026-11-10');assert.equal(night.status,'none','catch-up never postpones');
 advance(2*minute);await dreams.tick();assert.equal(calls.length,1);
},{at:'2026-11-10T09:00:00+08:00'}));

test('a dream caught up after waking leaves its residue from that moment',()=>fixture(async({dreams,now})=>{
 await dreams.tick();const d=dreams.record.nights.at(-1).dream;assert.equal(d.caughtUp,true);assert.equal(d.wokeAt,now());assert.ok(dreams.residue());
},{at:'2026-11-10T07:30:00+08:00'}));

test('a forgotten dream leaves only a feeling; a vague one only fragments',()=>fixture(async({core,dreams,advance,setReply})=>{
 setReply(()=>({decision:'dream',reason:'r',nextMinutes:60,dream:dream({remembered:0,recalled:''})}));await dreams.tick();advance(3*hour+minute);dreams.wake();
 const text=dreams.context();assert.match(text,/想不起梦见了什么/);assert.match(text,/有点怅然/);assert.doesNotMatch(text,/饵块/);assert.doesNotMatch(text,/玻璃下的河/);
 assert.deepEqual(Object.keys(dreams.recall()[0]).sort(),['night','remembered','residue','source']);assert.equal(dreams.residue().title,undefined);
 dreams.record.nights.at(-1).dream.remembered='vague';assert.match(dreams.context(),/零碎的片段/);assert.doesNotMatch(dreams.context(),/饵块/);assert.equal(dreams.recall()[0].text,undefined);
}));

test('dreams never become material for later dreams; recently dreamt sources are marked',()=>fixture(async({dreams,calls,advance})=>{
 await dreams.tick();advance(24*hour);await dreams.tick();
 const second=calls.filter(isLook)[1].input;
 assert.ok(second.seeds.every(x=>x.kind!=='dream'&&!/玻璃下的河/.test(x.text)));assert.ok(second.seeds.some(x=>x.usedRecently===true));
 assert.deepEqual(second.previousDreams,[{night:'2026-11-10',title:'玻璃下的河',images:['玻璃下的河','漂走的票根']}]);
 assert.equal(dreams.record.nights.length,2);
}));

test('a rest plan that shifts mid-sleep still counts as the same night',()=>fixture(async({core,dreams,calls,advance})=>{
 await dreams.tick();core.life.timing=key=>({innerQuietStartHour:1,innerQuietEndHour:7})[key];advance(2*minute);await dreams.tick();
 assert.equal(dreams.record.nights.length,1);assert.equal(calls.length,3);
}));

test('the nightly call limit ends the night quietly',()=>fixture(async({core,dreams,calls,advance,setReply})=>{
 core.config.maxDreamCallsNightly=2;setReply(()=>({decision:'uncertain',reason:'拿不准',nextMinutes:1}));
 await dreams.tick();advance(2*minute);await dreams.tick();advance(2*minute);await dreams.tick();advance(2*minute);await dreams.tick();
 assert.equal(calls.length,2);assert.equal(dreams.record.nights.at(-1).status,'skipped');
}));

test('disabled dreaming does nothing and shows nothing',()=>fixture(async({core,dreams,calls})=>{core.config.dreamEnabled=false;await dreams.tick();assert.equal(calls.length,0);assert.equal(dreams.context(),'');assert.equal(dreams.night(),null);}));

test('validation: field limits, secrets and seed references',()=>{
 const known=new Set(['s1','s2']);
 assert.equal(validateDream(dream(),known).seedIds.length,2);assert.equal(validateDream(dream({lucidity:7}),known).lucidity,1);
 assert.throws(()=>validateDream(dream({text:'太短'}),known));assert.throws(()=>validateDream(dream({seedIds:['s9']}),known),/有效材料/);
 assert.throws(()=>validateDream(dream({remembered:'maybe'}),known));assert.throws(()=>validateDream(dream({residue:{feeling:'x',influence:'',validMinutes:0}}),known));
 assert.throws(()=>validateDream(dream({text:story+'sk-abcdefghijklmnop'}),known));
 assert.equal(validateDream(dream({seedIds:[]}),new Set()).seedIds.length,0,'with no material at all a dream may still happen');
 assert.equal(validateSorting({threads:[{summary:'x',seedIds:['s9']}]},known),null);assert.equal(validateSorting(null,known),null);
 assert.match(dreamLookPrompt,/不是新证据/);assert.match(dreamPrompt,/这一段有梦已经由程序抽签定了/);assert.match(dreamAuditPrompt,/没有把梦里的事写成现实里发生过的事/);
});

test('remembered dreams are kept in the private archive labelled as dreams; forgotten ones are not',()=>fixture(async({dreams,dir})=>{
 await dreams.tick();const archive=new PrivateArchive(dir);retainDreams(archive,dreams.record.nights,'session-main');retainDreams(archive,dreams.record.nights,'session-main');
 const list=archive.list();assert.equal(list.total,1);assert.match(archive.read(list.items[0].id).text,/不是现实里发生的事/);
 dreams.record.nights.at(-1).dream.remembered='forgotten';dreams.record.nights.at(-1).dream.id='dream:other';retainDreams(archive,dreams.record.nights,'session-main');assert.equal(archive.list().total,1);
}));

test('the dream tool counts as a read in test sessions',()=>{const agent={session:{id:'dream-probe',cwd:path.join(os.tmpdir(),'qq-bridge-self-test')}};assert.equal(testSessionWrite({name:'censhu_thoughts',agent,arguments:{action:'propose'}}),true,'the probe session is recognised');assert.equal(testSessionWrite({name:'censhu_dreams',agent,arguments:{}}),false);});

// 2026-11-10: times handed to the model / derived from facts instead of fixed windows.
test('night sorting is carried for the model\'s validMinutes, not a fixed 24 hours',()=>fixture(async({dreams,advance,setReply})=>{
 setReply(()=>({decision:'dream',reason:'白天的事还在心里',nextMinutes:60,dream:dream(),sorting:{...sorting,validMinutes:600}}));
 await dreams.tick();assert.equal(dreams.record.nights.at(-1).sorting.expiresAt-dreams.record.nights.at(-1).sorting.at,600*minute);
 advance(9*hour);assert.ok(dreams.carry(),'still within the model\'s 10 hours');
 advance(1*hour+minute);assert.equal(dreams.carry(),null,'gone after the model\'s 10 hours');
}));
test('the latest dream lasts as long as its own residue, not a fixed 48 hours',()=>fixture(async({dreams,advance,setReply})=>{
 setReply(()=>({decision:'dream',reason:'梦很长',nextMinutes:60,dream:dream({residue:{feeling:'一整天都有点恍惚',influence:'说话慢半拍',validMinutes:120}}),sorting}));
 await dreams.tick();assert.ok(dreams.latest());
 advance(3*hour+2*minute);dreams.wake();assert.ok(dreams.latest(),'woken at the end of rest; residue still on');
 advance(2*hour);assert.equal(dreams.latest(),null,'residue faded, even though it is far less than 48 hours');
}));
test('“this day” material starts when the previous rest ended, not a fixed 24 hours back',()=>fixture(async({core,dreams,now})=>{
 const t=now();dreams.record.nights.push({night:'2026-11-09',startAt:t-25*hour,endAt:t-21*hour,status:'none',calls:1,createdAt:t-25*hour});
 core.record.entries.push({id:'inner:before-wake',at:t-22*hour,reviewedAt:t-22*hour,expiresAt:t+hour,feeling:'醒来以前的事',reflection:'前一晚睡前想的',intention:'',effects:{applied:true},shareState:'private'});
 const recent=dreams.seeds(t).filter(x=>x.depth==='recent').map(x=>x.ref);
 assert.ok(recent.includes('inner:glass'));assert.ok(!recent.includes('inner:before-wake'),'before she last woke up, so not part of this day');
}));

// 2026-11-11 review fixes: calls are charged only when made; the limit is checked before the audit too.
test('a paused model gives the dream call back instead of using up the night',()=>fixture(async({core,dreams,setReply})=>{
 setReply(()=>{throw Object.assign(Error('Gemini 已暂停'),{code:'GEMINI_PAUSED'});});
 await dreams.tick();const n=dreams.record.nights.at(-1);
 assert.equal(n.calls,0,'nothing was sent, nothing charged');assert.equal(dreams.record.status,'degraded');
 setReply(()=>{throw Error('网络中断');});dreams.record.retryAt=0;dreams.record.lastAttemptAt=0;await dreams.tick();
 assert.equal(dreams.record.nights.at(-1).calls,1,'a real failure still counts');
}));
test('with a nightly limit of 1, generating uses it and the audit is not called',()=>fixture(async({core,dreams,calls})=>{
 core.config.maxDreamCallsNightly=1;await dreams.tick();
 const n=dreams.record.nights.at(-1);assert.equal(calls.length,1,'only the generation call');assert.equal(n.calls,1);assert.equal(n.status,'skipped');assert.equal(n.dream,undefined,'an unaudited dream is never kept');
}));
