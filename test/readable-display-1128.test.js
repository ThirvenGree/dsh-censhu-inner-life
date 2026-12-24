// 2026-11-28 (user: "让她的生活会话更易读"): the display session shows her own words first, short plain lines for the rest,
// no ids or JSON, an error once rather than on every change; the agency's working steps are not posted.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {agencyLine,agencyDisplay,AGENCY_QUIET} from '../lib/inner-agency.js';
import {plainFields,choiceLine,featureName,compactState} from '../lib/display-session.js';

const at=Date.parse('2026-11-26T13:39:00+08:00');
test('agency rows: her words lead, working steps are not posted, failures are one line, no ids or JSON',()=>{
 assert.equal(agencyLine({type:'岑舒的选择或总结',at,detail:'橘子吃完了，皮收进袋里。'}),'**岑舒** · 13:39\n\n橘子吃完了，皮收进袋里。');
 for(const type of ['调用工具','工具返回','Gemini 开始','Gemini 已返回','机会等待','整理机会尚未决定','回合结束','本次处境与结果'])assert.equal(agencyLine({type,at,detail:'x'}),null,type);
 assert.ok(AGENCY_QUIET.has('调用工具'));
 assert.equal(agencyLine({type:'Gemini 失败',at,detail:'上下文与表达筛选 · The operation\nwas aborted'}),'⚠️ Gemini 失败 · 13:39：上下文与表达筛选 · The operation was aborted');
 const start=agencyLine({type:'开始',at,detail:'心情、兴趣或打算发生变化 处境整理：她在廊下剥蜜橘歇神。 本轮读取记忆背景 12 条'});
 assert.equal(start,'**主动进行** · 13:39\n\n她在廊下剥蜜橘歇神。');
 assert.equal(agencyLine({type:'开始',at,detail:'生活有变化\n午饭吃完\n自主行动经历 · {"source":"self-agency"}'}),'**主动进行** · 13:39\n\n生活有变化 午饭吃完 自主行动经历');
 const plain=agencyLine({type:'自主活动',at,detail:'去小资料室拔电源',thread:'ddfb8acc',eventIds:['social:1'],run:'r1'});
 assert.equal(plain,'**自主活动** · 13:39\n\n去小资料室拔电源');
});

test('the agency display posts only what is shown and clears the pending files of the rest',()=>{
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'readable-')),dir=path.join(home,'censhu-inner-life'),ag=path.join(home,'censhu-agency');
 try{
  fs.mkdirSync(dir,{recursive:true});fs.mkdirSync(path.join(ag,'display-outbox'),{recursive:true});
  const id=n=>String(n).repeat(24).slice(0,24);
  const rows=[{timelineId:id('a'),at,sessionId:'s1',type:'调用工具',detail:'censhu_agency_activity'},{timelineId:id('b'),at:at+1,sessionId:'s1',type:'岑舒的选择或总结',detail:'插头拔了。'}];
  fs.writeFileSync(path.join(ag,'state.json'),JSON.stringify({history:[]}));
  fs.writeFileSync(path.join(ag,'control.json'),JSON.stringify({version:2,sessionId:'s1'}));
  for(const r of rows)fs.writeFileSync(path.join(ag,'display-outbox',r.timelineId+'.json'),JSON.stringify(r));
  const shown=agencyDisplay(dir,'s1');
  assert.deepEqual(shown.map(x=>x.displayText),['**岑舒** · 13:39\n\n插头拔了。']);
  assert.ok(!fs.existsSync(path.join(ag,'display-outbox',id('a')+'.json')),'the working step is cleared without a post');
  assert.ok(fs.existsSync(path.join(ag,'display-outbox',id('b')+'.json')),'what is shown waits for its post as before');
  // her rounds run in the display session itself: her reply is already there, so it is not posted a second time
  fs.writeFileSync(path.join(dir,'display-session.json'),JSON.stringify({sessionId:'session-disp'}));
  fs.writeFileSync(path.join(ag,'state.json'),JSON.stringify({history:[],mainModelSession:'session-disp'}));
  assert.deepEqual(agencyDisplay(dir,'s1'),[]);
  assert.ok(!fs.existsSync(path.join(ag,'display-outbox',id('b')+'.json')));
  assert.equal(agencyLine({type:'岑舒的选择或总结',at,detail:'x'},{repliesShown:true}),null);
 }finally{fs.rmSync(home,{recursive:true,force:true});}
});

test('plain lines instead of JSON in the journal and the overview; an error is written when it changes',()=>{
 assert.equal(plainFields({chatQuietMinutes:20,quiet:{start:22.5},limits:{a:1},list:[1,2],empty:''}),'chatQuietMinutes：20；quiet：（略）；limits：（略）；list：2 项');
 assert.equal(plainFields(null),'暂无');
 assert.match(choiceLine({feature:'mood-blend',state:'skip',reason:'距上次判断仅过去二十七分钟'}),/：不进行 \/ 暂缓（距上次判断仅过去二十七分钟）$/);
 assert.equal(featureName('no-such-feature'),'no-such-feature');
 const a=compactState({error:'独处记录未通过来源核验'}),b=compactState({error:'独处记录未通过来源核验'}),c=compactState({error:'别的错误'});
 assert.equal(a.errorDigest,b.errorDigest);assert.notEqual(a.errorDigest,c.errorDigest);assert.equal(compactState({}).errorDigest,'');
 const src=fs.readFileSync(new URL('../lib/display-session.js',import.meta.url),'utf8');
 assert.ok(src.includes("if(state.error){if(!old||old.errorDigest!==digestOf(state.error))notes.push('错误：'"));
 assert.ok(!/JSON\.stringify\(v\.(interests|questionRecall|innerState)/.test(src),'no JSON dumps in the overview');
 assert.ok(src.includes("'**运行记录** · '+when(at)"));assert.ok(src.includes("'（插件记录，非青枔来信）'"));
});
