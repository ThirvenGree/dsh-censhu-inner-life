// 2026-11-28 (user: "再继续去研究还有没有增强随机性，变化，连续性。并且完善"): dreams also take what happened five to seven days
// before (the dream-lag effect) and her own past; interests and thoughts can be reached by things from outside her routine.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {InnerLife} from '../lib/core.js';
import {dreamPrompt} from '../lib/dream.js';
import {Interests} from '../lib/interests.js';
import {thoughtSources,thoughtsPrompt} from '../lib/thoughts.js';

const hour=3600000,day=86400000;
const past=[{id:'past:a',title:'外婆的蒸笼',text:'小学时每到冬至，外婆在灶上叠三层蒸笼，她蹲在灶口添柴，脸烤得通红。',feeling:'想起来心里一暖',lastAt:0,surfacedCount:1},{id:'past:b',title:'初中的自行车',text:'初二那年她骑车摔进田埂，车篮里的书全湿了。',feeling:'有点好笑',lastAt:0,surfacedCount:2}];

test('dream seeds: two from five to seven days ago, three from further back, and her own past',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inner-lag-'));const now=Date.parse('2026-11-28T03:00:00+08:00');
 try{
  past[0].lastAt=now-2*day;past[1].lastAt=now-40*day;
  const life={contract:'censhu.life-integration',version:2,status:()=>({enabled:true,sessionIds:['session-main'],timezone:'Asia/Shanghai',life:{activity:'睡觉'},activity:{at:0,recent:[]},mood:{ok:true,mood:70,dims:{happy:1}},drawing:{items:[]},herPast:{people:[],recent:[],all:past}}),changesSince:()=>({contract:'censhu.life-changes',version:1,cursor:0,items:[]}),snapshot:()=>({context:'',memories:[]}),judge:async()=>{throw Error('not used');},submitInnerResult:()=>({})};
  const core=new InnerLife({dir,life,now:()=>now,random:()=>.4,reflect:async()=>{throw Error('not used');}});
  const entry=(id,at,feeling)=>({id,at,reviewedAt:at,expiresAt:now+hour,feeling,reflection:'',effects:{applied:true},shareState:'private'});
  core.record.entries.push(entry('inner:today',now-5*hour,'今天擦了玻璃'),entry('inner:six',now-6*day,'六天前在雨里等车'),entry('inner:old1',now-12*day,'很早以前晒被子'),entry('inner:old2',now-15*day,'更早的一次泡脚'));
  core.ingest();
  const seeds=core.dreams.seeds(now,{startAt:now-hour,endAt:now+3*hour,inside:true,start:2,end:6});
  const by=d=>seeds.filter(x=>x.depth===d);
  assert.deepEqual(by('lag').map(x=>x.text),['六天前在雨里等车']);
  assert.equal(by('distant').length,2);assert.ok(by('distant').every(x=>!/六天前/.test(x.text)));
  assert.equal(by('past').length,2);assert.ok(by('past').every(x=>x.kind==='past'));assert.match(by('past')[0].text,/外婆的蒸笼/,'the one recalled lately is likelier (weight 3 against 1; random 0.4 of 4)');
  assert.match(dreamPrompt,/lag 的是程序从五到七天前/);assert.match(dreamPrompt,/past 的是她自己过去的往事/);assert.match(dreamPrompt,/previousDreams 列最近一个月/);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('dream seeds: with no diary from those days, the days on her time line are drawn instead',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inner-lag2-'));const now=Date.parse('2026-11-28T03:00:00+08:00');
 try{
  const asked=[];
  const life={contract:'censhu.life-integration',version:2,status:()=>({enabled:true,sessionIds:['session-main'],timezone:'Asia/Shanghai',life:{activity:'睡觉'},activity:{at:0,recent:[]},mood:{ok:true,mood:70,dims:{happy:1}},drawing:{items:[]}}),changesSince:()=>({contract:'censhu.life-changes',version:1,cursor:0,items:[]}),snapshot:()=>({context:'',memories:[]}),judge:async()=>{throw Error('not used');},submitInnerResult:()=>({}),
   timelineDay:day=>{asked.push(day);return day==='2026-11-22'?{date:day,weekday:'周日',dayKind:'休息日',story:'周日去菜场买了豆腐，下午在阳台晒被子。',evening:['19:00 煮了一锅汤']}:null;}};
  const core=new InnerLife({dir,life,now:()=>now,random:()=>.4,reflect:async()=>{throw Error('not used');}});
  core.ingest();
  const seeds=core.dreams.seeds(now,{startAt:now-hour,endAt:now+3*hour,inside:true,start:2,end:6});
  assert.deepEqual(asked,['2026-11-23','2026-11-22','2026-11-21']);
  const lag=seeds.filter(x=>x.depth==='lag');assert.equal(lag.length,2);assert.ok(lag.every(x=>x.kind==='day'&&x.text.startsWith('2026-11-22：')));
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('interests: Bilibili, recalled memories and the real city come in; each interest carries its age',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inner-int-'));const now=Date.parse('2026-11-28T10:00:00+08:00');
 try{
  const record={status:'已评估',items:[{id:'i1',topic:'夜读旧方志',state:'慢读',reason:'睡前读',updatedAt:now-day,expiresAt:now+day}],history:[{id:'i1',topic:'夜读旧方志',state:'新奇',updatedAt:now-26*day},{id:'i1',topic:'夜读旧方志',state:'慢读',updatedAt:now-day}]};
  const core={dir,config:{enabled:true},now:()=>now,read:(_f,_d)=>structuredClone(record),record:{entries:[]},statusSnapshot:{timezone:'Asia/Shanghai'}};
  const x=new Interests(core);
  const kinds=x.sources({sessionIds:['s'],timezone:'Asia/Shanghai',biliWatches:[{id:'b1',data:{reflection:'看了一段修复古籍的视频',intent:'yes',complete:true}}],herPast:{recent:[{id:'past:a',title:'外婆的蒸笼',text:past[0].text,feeling:'暖'}]},realWorld:{summary:'大理今天有冬樱花'}}).map(s=>s.kind);
  for(const k of ['B站观看反思（岑舒本人）','想起的往事（她自己的过去）','真实世界（她所在的城市，今天）'])assert.ok(kinds.includes(k),k);
  const ages=x.ages(now);assert.equal(ages.existing[0].since,'2026-11-02');assert.equal(ages.existing[0].revisions,2);assert.equal(ages.daysSinceNewTopic,26);
  const once=x.sources({sessionIds:['s'],realWorld:{summary:'午后转晴'}}).find(s=>s.kind.startsWith('真实世界')),again=x.sources({sessionIds:['s'],realWorld:{summary:'傍晚起风'}}).find(s=>s.kind.startsWith('真实世界'));
  assert.equal(once.id,again.id,'the real city counts once a day');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('thoughts: a recalled memory is a source the thoughts can cite',()=>{
 const rows=thoughtSources({pastRecalled:[{id:'past:a',title:'外婆的蒸笼',text:past[0].text,feeling:'暖'}]});
 assert.equal(rows.length,1);assert.ok(rows[0].id.startsWith('past-memory:'));assert.deepEqual(rows[0].sourceGroups,['past-memory:past:a']);
 assert.match(thoughtsPrompt,/past-memory 的是她最近想起的往事/);
 const src=fs.readFileSync(new URL('../lib/thoughts.js',import.meta.url),'utf8');assert.ok(src.includes('pastRecalled:(s.herPast?.recent||[])'));
});

test('inner state: momentary states that ran unchanged for several versions are named to the model',async()=>{
 const {stateStreaks}=await import('../lib/inner-state.js');
 const v=(at,...labels)=>({at,rejected:[],states:labels.map(label=>({label}))});
 const t=Date.parse('2026-11-21T21:04:00+08:00'),h=[v(t-hour,'别的'),v(t,'淡然留白','安稳定力'),v(t+hour,'淡然留白'),v(t+2*hour,'淡然留白','安稳定力'),v(t+3*hour,'淡然留白','安稳定力','新的'),{...v(t+4*hour,'不算'),rejected:true}];
 assert.deepEqual(stateStreaks(h),[{label:'淡然留白',versions:4,since:'11/21 21:04'}],'a rejected version is skipped; an empty rejected list is not a rejection; fewer than three is not a streak');
 const src=fs.readFileSync(new URL('../lib/inner-state.js',import.meta.url),'utf8');
 assert.ok(src.includes('stateStreaks:stateStreaks(r.history)'));assert.ok(src.includes('stateStreaks 是最近几版里一直出现的当下状态'));
});

test('test sessions may read her time line and her past',async()=>{
 const {testSessionWrite}=await import('../lib/tool-isolation.js');
 const agent={session:{id:'probe-1128',cwd:path.join(os.tmpdir(),'qq-bridge-self-test')}};
 for(const name of ['censhu_timeline','censhu_her_past'])assert.equal(testSessionWrite({name,agent,arguments:{}}),false,name);
 assert.equal(testSessionWrite({name:'censhu_agency_activity',agent,arguments:{}}),true,'a write still counts as one');
});
