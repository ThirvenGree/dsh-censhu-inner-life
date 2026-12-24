// 2026-12-08 (user: 独处插件的注意判断没有接到世界图上，这个处理).
// What has changed where she is and she has not noticed is put to the attention judgment as a chance to perceive.
//   attend / record   she comes to know it (the life plugin marks it), and it becomes an observation of this round
//   later / uncertain she missed it: nothing reaches her, the life plugin is not told, and it is offered again later
// It never sits in her queue as an unseen thing, and it takes no call of its own. No network, no model.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {chanceInput,settleChances} from '../lib/world-chances.js';
import {attentionPrompt,reflectionPrompt} from '../lib/prompts.js';
import {InnerLife} from '../lib/core.js';

const MIN=60000,T=Date.parse('2026-12-08T20:00:00+08:00');
const chance=(thing,more={})=>({id:'world-chance:'+thing+':1',thing,at:T-10*MIN,data:{是什么:thing,变化:['现在“开了一条缝”']},...more});
const item=(id,decision,more={})=>({id,decision,reason:'理由',revisitMinutes:45,...more});

test('only well-formed chances that are not waiting for their time are put to the judgment',()=>{
 const list=[chance('window'),chance('window'),{id:'',thing:'x',data:{}},{id:'a',thing:'',data:{}},{id:'b',thing:'lamp'},null,chance('note'),chance('cup')];
 const out=chanceInput(list,{'world-chance:note:1':T+MIN,'world-chance:cup:1':T-MIN},T);
 assert.deepEqual(out.map(x=>x.thing),['window','cup'],'a repeat, the malformed ones and the one still waiting are left out; one whose time has come is back');
 assert.equal(chanceInput(Array.from({length:30},(_,i)=>chance('t'+i)),{},T).length,12);
 assert.deepEqual(chanceInput(undefined,undefined,T),[]);
});

test('attended or only seen, she knows it from now; missed, nothing reaches her',()=>{
 const asked=[],life={worldNotice:r=>{asked.push(r);return r.things[0]==='gone'?[]:[{id:r.things[0],name:'窗',what:'窗：关着 → 开了一条缝'}];}};
 const chances=[chance('window'),chance('note'),chance('gone'),chance('cup'),chance('lamp')];
 const plan=[item('life:1','record'),item('world-chance:window:1','attend'),item('world-chance:note:1','record'),item('world-chance:gone:1','attend'),item('world-chance:cup:1','later'),item('world-chance:lamp:1','uncertain',{revisitMinutes:120})];
 const done=settleChances({plan,chances,life,sessionId:'s',now:T,revisit:{'world-chance:window:1':T-1,'old':T-MIN,'kept':T+MIN}});
 assert.deepEqual(asked.map(r=>[r.sessionId,r.things,r.how]),[['s',['window'],'独处的时候留意到的'],['s',['note'],'看见了，没往心里去'],['s',['gone'],'独处的时候留意到的']],'the life plugin is told only of what she came to see');
 assert.deepEqual(done.plan.map(x=>x.id),['life:1','world-chance:window:1','world-chance:note:1'],'her own observations pass through; a chance that is no longer in front of her and the missed ones are taken out');
 assert.deepEqual(done.rows.map(r=>[r.id,r.kind,r.state,r.data.name,r.data.how]),[['world-chance:window:1','world-noticed','pending','窗','独处的时候留意到的'],['world-chance:note:1','world-noticed','pending','窗','看见了，没往心里去']]);
 assert.equal(done.rows[0].data.stageText,'窗：关着 → 开了一条缝');
 assert.equal(done.missed,2);
 assert.deepEqual(done.revisit,{kept:T+MIN,'world-chance:cup:1':T+45*MIN,'world-chance:lamp:1':T+120*MIN},'missed ones wait as long as the judgment said; times that have passed are dropped');
});

test('a life plugin that cannot mark it known leaves the chance unseen',()=>{
 for(const life of [{},{worldNotice(){throw Error('down');}},{worldNotice:()=>'nonsense'}]){
  const done=settleChances({plan:[item('world-chance:window:1','attend')],chances:[chance('window')],life,sessionId:'s',now:T});
  assert.deepEqual(done.plan,[]);assert.deepEqual(done.rows,[]);assert.equal(done.missed,0);
 }
});

test('the prompts say what a chance is and what a noticed change is',()=>{
 assert.match(attentionPrompt,/worldChances（如有）是她此刻所在的地方已经变了、而她还没察觉的东西/);
 assert.match(attentionPrompt,/她没注意到的不算她知道的事/);
 assert.match(reflectionPrompt,/kind为world-noticed的，是你刚才在身边留意到的变化/);
});

// ---- through the core ----
const diary={feeling:'有点凉',reflection:'窗开了一条缝，风从那儿进来',intention:'',behaviorHint:'',validMinutes:90,nextReflectionMinutes:60,windowEndMinutes:120,shareDecision:'private',action:'none',memoryCandidate:''};
const attention={decision:'attend',reason:'停下来想一会',delayMinutes:60,windowEndMinutes:120};
const audit={valid:true,reason:'属于自身反思',remember:false,memoryText:'',evidence:'',importance:0,newFeeling:false,moodDelta:0,dims:{happy:0,calm:0,sad:0},confidence:95};
async function fixture(fn){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inner-chances-'));let now=Date.parse('2026-10-30T09:00:00+08:00');
 const rows=[{sequence:1,id:'life:1',kind:'event-stage',at:now,data:{eventId:'desk',name:'收拾桌子',stageText:'把桌上的照片归了类'}}],noticed=[],reflected=[];let offered=[chance('window',{at:now-5*MIN})];
 const life={contract:'censhu.life-integration',version:2,status:()=>({enabled:true,sessionIds:['session-main'],timezone:'Asia/Shanghai',life:{activity:'休息'},mood:{ok:true,mood:70,dims:{happy:1}},drawing:{items:[]}}),
  changesSince:cursor=>({contract:'censhu.life-changes',version:1,cursor:rows.at(-1)?.sequence||0,items:rows.filter(x=>x.sequence>cursor)}),snapshot:()=>({context:'人设与生活',memories:[]}),
  judge:async(_p,_s,input)=>input.candidate?audit:attention,submitInnerResult:()=>({memory:'none',mood:'none'}),
  worldChances:()=>offered,worldNotice:r=>{noticed.push(r);return [{id:r.things[0],name:'窗',what:'窗：关着 → 开了一条缝'}];}};
 const core=new InnerLife({dir,life,now:()=>now,random:()=>.4,reflect:async call=>{reflected.push(call);return diary;}});
 try{await fn({core,life,rows,noticed,reflected,advance:ms=>now+=ms,now:()=>now,offer:list=>offered=list});}finally{fs.rmSync(dir,{recursive:true,force:true});}}
const ID='world-chance:window:1';

test('her attention comes to rest on a change around her: the judge alone saw the chance, the round is about what she noticed',()=>fixture(async({core,life,noticed,reflected,now})=>{
 let seen;life.judge=async(_p,_s,input)=>{if(input.candidate)return audit;seen=structuredClone(input);return {...attention,observationDecisions:[item('life:1','record'),item(ID,'attend')]};};
 await core.tick({force:true});
 assert.deepEqual(seen.worldChances,[{id:ID,at:now()-5*MIN,data:{是什么:'window',变化:['现在“开了一条缝”']}}],'the judge gets how it looks, not which thing of the record it is');
 assert.ok(!seen.observations.some(x=>x.id===ID),'it is not among what has reached her');
 assert.deepEqual(noticed.map(r=>[r.sessionId,r.things,r.how]),[['session-main',['window'],'独处的时候留意到的']]);
 const row=core.record.queue.find(x=>x.id===ID);assert.equal(row.kind,'world-noticed');assert.equal(row.state,'done');assert.equal(row.data.stageText,'窗：关着 → 开了一条缝');
 assert.equal(core.record.queue.find(x=>x.id==='life:1').state,'recorded');
 assert.equal(reflected.length,1);assert.deepEqual(reflected[0].input.observations.map(x=>[x.id,x.kind]),[[ID,'world-noticed']]);
 assert.equal(reflected[0].input.worldChances,undefined,'her own model is never handed the unseen list');
 assert.deepEqual(core.record.entries[0].evidenceIds,[ID]);assert.deepEqual(core.record.lastDecision.worldChances,{noticed:['窗'],missed:0});
 assert.equal(core.record.attempt,undefined);
}));

test('she saw it and thought nothing of it: known and noted, no diary',()=>fixture(async({core,life,noticed,reflected})=>{
 life.judge=async(_p,_s,input)=>input.candidate?audit:{...attention,decision:'record',observationDecisions:[item('life:1','record'),item(ID,'record')]};
 await core.tick({force:true});
 assert.equal(noticed[0].how,'看见了，没往心里去');assert.equal(core.record.queue.find(x=>x.id===ID).state,'recorded');assert.equal(reflected.length,0);
}));

test('she missed it: nothing enters her queue, the life plugin is not told, and it is not offered again before its time',()=>fixture(async({core,life,rows,noticed,reflected,advance,now})=>{
 const inputs=[];life.judge=async(_p,_s,input)=>{if(input.candidate)return audit;inputs.push(structuredClone(input));return {...attention,decision:'record',observationDecisions:[...input.observations.map(x=>item(x.id,'record')),...(input.worldChances||[]).map(x=>item(x.id,'later',{revisitMinutes:90}))]};};
 await core.tick({force:true});
 assert.equal(inputs[0].worldChances.length,1);assert.deepEqual(noticed,[]);assert.ok(!core.record.queue.some(x=>x.id===ID));assert.equal(reflected.length,0);
 assert.equal(core.record.chanceRevisit[ID],now()+90*MIN);assert.deepEqual(core.record.lastDecision.worldChances,{noticed:[],missed:1});
 advance(30*MIN);rows.push({sequence:2,id:'life:2',kind:'event-stage',at:now(),data:{eventId:'tea',name:'泡茶',stageText:'水开了'}});await core.tick({force:true});
 assert.equal(inputs.length,2);assert.equal(inputs[1].worldChances,undefined,'still waiting');
 advance(61*MIN);rows.push({sequence:3,id:'life:3',kind:'event-stage',at:now(),data:{eventId:'tea',name:'泡茶',stageText:'茶凉了'}});await core.tick({force:true});
 assert.equal(inputs.length,3);assert.equal(inputs[2].worldChances?.length,1,'its time has come: she gets the chance again');
}));

test('a judgment that names a thing which was not offered is refused, and nothing is marked known',()=>fixture(async({core,life,noticed})=>{
 life.judge=async(_p,_s,input)=>input.candidate?audit:{...attention,observationDecisions:[item('life:1','record'),item('world-chance:lamp:9','attend')]};
 await core.tick({force:true});assert.match(core.record.error,/逐项注意/);assert.deepEqual(noticed,[]);assert.equal(core.record.queue[0].state,'pending');
}));

test('what she would have attended is no longer there to see: the round does not go on because of it',()=>fixture(async({core,life,noticed,reflected})=>{
 life.worldNotice=r=>{noticed.push(r);return [];};
 life.judge=async(_p,_s,input)=>input.candidate?audit:{...attention,observationDecisions:[item('life:1','record'),item(ID,'attend')]};
 await core.tick({force:true});
 assert.equal(noticed.length,1);assert.ok(!core.record.queue.some(x=>x.id===ID));assert.equal(core.record.lastDecision.decision,'record');assert.equal(reflected.length,0);
 assert.equal(core.record.queue.find(x=>x.id==='life:1').state,'recorded');assert.equal(core.record.attempt,undefined);assert.equal(core.record.lastDecision.worldChances,undefined);
}));
test('but a round she meant to spend on something of her own goes on without it',()=>fixture(async({core,life,reflected})=>{
 life.worldNotice=()=>[];
 life.judge=async(_p,_s,input)=>input.candidate?audit:{...attention,observationDecisions:[item('life:1','attend'),item(ID,'attend')]};
 await core.tick({force:true});assert.equal(reflected.length,1);assert.deepEqual(core.record.entries[0].evidenceIds,['life:1']);
}));

test('a life plugin without the world, or one that fails, changes nothing',()=>fixture(async({core,life,reflected})=>{
 let seen;life.worldChances=()=>{throw Error('down');};life.judge=async(_p,_s,input)=>{if(input.candidate)return audit;seen=input;return {...attention,observationDecisions:[item('life:1','attend')]};};
 await core.tick({force:true});assert.equal(seen.worldChances,undefined);assert.equal(reflected.length,1);assert.deepEqual(core.record.entries[0].evidenceIds,['life:1']);
}));
