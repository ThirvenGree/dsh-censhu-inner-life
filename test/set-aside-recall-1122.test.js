// 2026-11-22 (second pass): follow-up threads of her life that were set aside are offered nowhere on their own any more;
// a question of hers can still find them. The row says it was only a possibility left then, and that nothing came of it.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {QuestionRecall} from '../lib/question-recall.js';
async function fixture(fn){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'set-aside-recall-')),store=new Map();
 const c={dir,config:{enabled:true,maxDeliberationsDaily:96},now:()=>10000,date:()=>'2026-11-22',record:{entries:[]},read:(f,v)=>structuredClone(store.get(f)||v),write:(f,v)=>store.set(f,structuredClone(v)),save(){},sourceId:()=>'main',life:{status:()=>({life:{}})}};
 try{await fn(c);}finally{fs.rmSync(dir,{recursive:true,force:true});}}
const row={id:'thread:t1',at:9000,plannedAt:1000,text:'意外“颜料打翻”留下的后续线索：那张合照的右下角等干了再看还能不能救。原定 11月3日 周二 15:00（19 天前）；等了两周（只算软件开着的时间）没有下文，11月17日 周二 15:00（5 天前） 搁下了。这只是当时留下的可能，后来没有发生。'};

test('a set-aside thread is a candidate for her own recall, with its wording intact',()=>fixture(async c=>{
 let seen=null;
 c.life.setAsideThreads=()=>[row,{id:7,text:'坏的一行'},null];
 c.life.judge=async(_p,_s,input)=>{seen=input.candidates;return {decision:'proceed',reason:'就是这条',selectedIds:['set-aside:thread:t1'],sufficiency:'sufficient',leadId:'',leadQuote:''};};
 const rows=await new QuestionRecall(c).run({input:{questions:['那张合照当时卡在哪']}});
 assert.deepEqual(seen.filter(x=>String(x.id).startsWith('set-aside:')).map(x=>x.id),['set-aside:thread:t1'],'malformed rows are left out');
 assert.equal(rows.length,1);assert.equal(rows[0].kind,'set-aside-thread');assert.equal(rows[0].text,row.text);
 assert.match(rows[0].text,/这只是当时留下的可能，后来没有发生。$/);
}));

test('a life plugin without the list, or one that fails, does not stop the recall',()=>fixture(async c=>{
 c.record.entries=[{id:'d',reflection:'旧感受',reviewedAt:1}];
 c.life.judge=async()=>({decision:'proceed',reason:'r',selectedIds:['diary:d'],sufficiency:'sufficient',leadId:'',leadQuote:''});
 assert.equal((await new QuestionRecall(c).run({input:{questions:['q']}})).length,1);
 c.life.setAsideThreads=()=>{throw Error('boom');};
 const q=new QuestionRecall(c);assert.equal((await q.run({input:{questions:['q2']}})).length,1);
 assert.ok(q.view().last.errors.includes('搁下的线索暂时读不到'));
}));
