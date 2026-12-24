import test from 'node:test';
import assert from 'node:assert/strict';
import {Interests,applyInterestReview} from '../lib/interests.js';
test('a new self-directed clue may create an interest, repeated clues do not rejudge, later evidence may end it',async()=>{
 let now=Date.now(),count=0,subject='想去看画框',store;
 const c={dir:'Z:/synthetic/inner',now:()=>now,config:{enabled:true},read:(_f,d)=>store||d,write:(_f,r)=>{store=structuredClone(r)},record:{entries:[]},sourceId:()=>'main',life:{status:()=>({enabled:true,sessionIds:['main'],events:[{id:'event',name:subject}]}),judge:async(_p,_s,input)=>{count++;return {decision:'update',reason:'这次有新线索',nextMinutes:5,changes:[{id:input.existing[0]?.id||'',topic:'画框',state:count===1?'刚好奇':'已看够',archive:count===2,validDays:1,reason:'本次生活线索',evidence:[input.sources[0].id]}]}}}};
 const interest=new Interests(c);await interest.tick();assert.equal(interest.active().length,1);now+=864000;await new Interests(c).tick();assert.equal(count,1);subject='看过后想做别的';await interest.tick();assert.equal(count,2);assert.deepEqual(interest.active(),[]);assert.equal(interest.view().history[1].previous,'刚好奇');
});

test('more than 32 interests and 12 changes are not silently dropped',()=>{
 const now=Date.now(),old=Array.from({length:32},(_,i)=>({id:'old'+i,topic:'old'+i,expiresAt:now+86400000}));
 const changes=Array.from({length:14},(_,i)=>({id:'',topic:'new'+i,state:'好奇但矛盾',reason:'新的经历',evidence:['source'],validDays:1,archive:false}));
 const out=applyInterestReview(old,{decision:'update',reason:'不同主题',nextMinutes:120,changes},[{id:'source',body:'真实依据'}],now);
 assert.equal(out.items.length,46);assert.equal(out.history.length,14);assert.equal(out.items.at(-1).reason,'新的经历');
});

test('2026-11-21: clues cut by evidence selection are skipped, not judged; the model can revisit three without a new event',async()=>{
 let now=Date.now(),store,calls=[];const subjects=Array.from({length:40},(_,i)=>'线索'+i+'：'+'很长的生活细节'.repeat(80));
 const c={dir:'Z:/synthetic/inner',now:()=>now,random:()=>0.5,config:{enabled:true},read:(_f,d)=>store||d,write:(_f,r)=>{store=structuredClone(r)},record:{entries:[]},sourceId:()=>'main',
  life:{status:()=>({enabled:true,sessionIds:['main'],events:subjects.map((name,i)=>({id:'e'+i,name}))}),
   judge:async(p,_s,input)=>{if(input.candidates)return {ids:[input.candidates[0].id],reason:'只要第一段'};calls.push(input);
    const old=input.oldClues?.[0];return {revisitCount:3,decision:'update',reason:'新线索',nextMinutes:5,changes:old&&calls.length===3?[{id:'',topic:'旧线索连上了',state:'忽然想起',archive:false,validDays:1,reason:'和新经历有具体联系',evidence:[old.id]}]:[]};}}};
 const interest=new Interests(c);await interest.tick();
 assert.equal(store.seen.length,1,'only the judged clue counts as seen');
 assert.equal(store.skipped.length,39,'the rest wait as skipped');
 assert.deepEqual(calls[0].oldClues,[],'nothing was skipped before the first batch');
 now+=600000;await interest.tick();assert.equal(calls.length,2,'a requested revisit runs even without a new event');
 assert.equal(calls[1].oldClues.length,3);assert.match(calls[1].oldClues[0].kind,/偶然又想起/);
 assert.equal(store.skipped.length,39,'uncited old clues stay skipped');
 assert.equal(store.skipped.filter(x=>x.resurfaced===1).length,3);
 subjects.push('又一个新经历');now+=600000;await interest.tick();
 const cited=calls[2].oldClues[0].id;assert.ok(!calls[1].oldClues.some(x=>x.id===cited),'rarely-resurfaced clues come first');
 assert.ok(store.seen.includes(cited)&&!store.skipped.some(x=>x.id===cited),'a cited old clue becomes judged');
 assert.equal(interest.active().at(-1).topic,'旧线索连上了');
});

test('an approved question-only diary reaches the interest judgment with its verified quotation and source ID',async()=>{
 const at=Date.now(),got=[];
 const entry={id:'diary:q',at,reviewedAt:at,expiresAt:at+3600000,question:'那束光从哪里进来的？',questionQuote:'纸边上透了一线白',questionSource:{kind:'observation',id:'evt:2',quote:'纸边上透了一线白'}};
 const c={dir:'Z:/synthetic/inner',now:()=>at,config:{enabled:true},read:(_f,d)=>d,write:()=>{},record:{entries:[entry,{...entry,id:'no',rejected:true}]},sourceId:()=>'main',
 life:{status:()=>({enabled:true,sessionIds:['main']}),judge:async(_p,_s,input,opt)=>{got.push(input);assert.equal(opt.feature,'inner-interests');return {decision:'keep',reason:'只是当时的问题',nextMinutes:35,changes:[],revisitCount:0};}}};
 const interests=new Interests(c);await interests.tick();
 assert.equal(got.length,1);assert.equal(got[0].sources.length,1);
 const body=JSON.parse(got[0].sources[0].body);assert.equal(body[3].question,entry.question);assert.equal(body[3].questionSource.id,'evt:2');assert.equal(body[3].questionQuote,entry.questionQuote);assert.equal(interests.active().length,0);
});
