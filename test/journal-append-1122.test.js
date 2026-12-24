// 2026-11-22 (user): the solitude process journal had grown to about 600 MiB and was rewritten whole on every change.
// It is now appended to and never trimmed (user: "最好不用限制大小"); each row keeps the text shown, and the one state
// copy needed for comparing is kept apart. An old journal is carried over once and renamed, not deleted.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {ProcessJournal,tailRows,eachOldRow,compactState} from '../lib/display-session.js';
const tmp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'journal-append-'));
const view=(n,extra={})=>({config:{enabled:true},status:'judging',pending:n,recorded:0,entries:[],checkpoint:{id:'run',phase:'attention'},thoughts:{status:'ready',big:'想'.repeat(2000)},...extra});
const lines=f=>fs.readFileSync(f,'utf8').split('\n').filter(Boolean).map(l=>JSON.parse(l));

test('every change adds one line; nothing written before is rewritten or dropped, and rows carry no copy of the state',()=>{
 const dir=tmp();try{
  const j=new ProcessJournal(dir),file=path.join(dir,'process-journal.jsonl');
  j.capture(view(1));const first=fs.readFileSync(file,'utf8');
  for(let i=2;i<=520;i++)j.capture(view(i));
  const text=fs.readFileSync(file,'utf8');
  assert.ok(text.startsWith(first),'the first line is still the first line, byte for byte');
  const all=lines(file);assert.equal(all.length,520,'all 520 rows are in the file: no cap');
  assert.deepEqual(Object.keys(all[0]).sort(),['at','displayText','hash','id','reviewedAt']);assert.equal(all.some(r=>'state' in r),false);
  assert.ok(text.length<520*1200,'a row is its text, not a copy of the thoughts record');
  assert.equal(j.rows.length,500,'only the list held in memory is kept to the newest rows');assert.equal(j.rows.at(-1).id,all.at(-1).id);
  const state=JSON.parse(fs.readFileSync(path.join(dir,'process-journal-state.json'),'utf8'));
  assert.equal(state.hash,all.at(-1).hash);assert.equal(state.mark.pending,520);assert.equal(state.state,undefined);
  assert.ok(fs.statSync(path.join(dir,'process-journal-state.json')).size<2000,'what is kept for comparing is a mark of the state, not a copy: the 2000-character thoughts field is one digest');
  assert.equal(fs.existsSync(path.join(dir,'process-journal.json')),false);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('after a restart the newest rows are read from the end of the file and the next change is compared with the saved state',()=>{
 const dir=tmp();try{
  const a=new ProcessJournal(dir);for(let i=1;i<=3;i++)a.capture(view(i));
  const b=new ProcessJournal(dir),file=path.join(dir,'process-journal.jsonl');
  assert.equal(b.rows.length,3);b.capture(view(3));assert.equal(lines(file).length,3,'the same state again adds nothing');
  b.capture(view(4));const last=lines(file).at(-1);
  assert.match(last.displayText,/待感知 4 项/);assert.doesNotMatch(last.displayText,/阶段：/,'only what changed, not everything again as on a first run');
  // the saved state is used only when it belongs to the newest row
  fs.writeFileSync(path.join(dir,'process-journal-state.json'),JSON.stringify({hash:'someone-else',state:{pending:99}}));
  const c=new ProcessJournal(dir);assert.equal(c.lastState,null);c.capture(view(5));assert.match(lines(file).at(-1).displayText,/阶段：/);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

const oldRow=(i,text)=>({id:'process:'+(1000+i)+':abc',hash:'h'+i,at:1000+i,reviewedAt:1000+i,state:{status:'judging',phase:'attention',pending:i,recorded:0,entries:[],thoughts:{big:'想'.repeat(300)}},displayText:text});
test('an old journal is carried over once with every row, its newest state kept, and the old file renamed, not deleted',()=>{
 for(const big of [undefined,1]){ // the small path parses the file whole; big:1 forces the row-by-row reader used for a huge file
  const dir=tmp();try{
   const rows=[oldRow(1,'## 第一条\n\n阶段：判断中'),oldRow(2,'带花括号的一行\n  }\n  },\n结尾 "引号" 和 \\ 反斜杠'),oldRow(3,'## 第三条 ✓ 石榴')];
   const old=path.join(dir,'process-journal.json'),raw=JSON.stringify(rows,null,2);fs.writeFileSync(old,raw);
   const logs=[],j=new ProcessJournal(dir,{log:m=>logs.push(m),...(big?{big}:{})}),file=path.join(dir,'process-journal.jsonl');
   assert.deepEqual(lines(file).map(r=>[r.id,r.displayText]),rows.map(r=>[r.id,r.displayText]),'text is carried over exactly');
   assert.equal(lines(file).some(r=>'state' in r),false);assert.equal(j.rows.length,3);assert.equal(j.lastState.pending,3);
   const kept=fs.readdirSync(dir).filter(n=>/^process-journal\.full-\d+\.json$/.test(n));
   assert.equal(kept.length,1);assert.equal(fs.readFileSync(path.join(dir,kept[0]),'utf8'),raw,'the old file is the same file under another name');
   assert.equal(fs.existsSync(old),false);assert.deepEqual([j.migration.rows,j.migration.bad],[3,0]);assert.match(logs[0],/旧进程记录已迁移：3 行；原文件 .* 改名保留为 process-journal\.full-/);
   // the next change is compared with the old newest state, and a second start changes nothing
   j.capture({config:{enabled:true},status:'judging',pending:4,recorded:0,entries:[],checkpoint:{id:'r',phase:'attention'},thoughts:{big:'想'.repeat(300)}});
   assert.equal(lines(file).length,4);
   const again=new ProcessJournal(dir);assert.equal(again.migration,null);assert.equal(lines(file).length,4);assert.equal(again.rows.length,4);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
 }
});

test('an old journal that cannot be read row by row is left exactly where it is',()=>{
 const dir=tmp();try{
  const old=path.join(dir,'process-journal.json');fs.writeFileSync(old,'[{"id":"x","hash":"h","at":1,"displayText":"单行排版"}');
  const logs=[],j=new ProcessJournal(dir,{log:m=>logs.push(m)});
  assert.equal(fs.existsSync(old),true);assert.match(logs[0],/旧进程记录未能迁移，原文件保持不动/);assert.equal(j.rows.length,0);
  assert.equal(fs.readdirSync(dir).some(n=>n.endsWith('.part')),false);
  j.capture(view(1));assert.equal(lines(path.join(dir,'process-journal.jsonl')).length,1,'new rows are still recorded');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('a line cut short by a crash is skipped and does not swallow the next row; a long file is read from its end',()=>{
 const dir=tmp();try{
  const file=path.join(dir,'process-journal.jsonl'),row=i=>JSON.stringify({id:'p'+i,hash:'h'+i,at:i,reviewedAt:i,displayText:'第 '+i+' 条 '+'字'.repeat(5000)});
  fs.writeFileSync(file,Array.from({length:700},(_,i)=>row(i+1)).join('\n')+'\n{"id":"torn","hash":"h","at":9,"displayTe');
  assert.ok(fs.statSync(file).size>9*1024*1024,'bigger than two read blocks');
  const j=new ProcessJournal(dir);
  assert.equal(j.rows.length,500);assert.deepEqual([j.rows[0].id,j.rows.at(-1).id],['p201','p700']);
  j.capture(view(1));const tail=tailRows(file,3);
  assert.deepEqual(tail.map(r=>r.id.slice(0,7)),['p699','p700','process'],'the torn line is not a row, and the new row is on a line of its own');
  assert.deepEqual(tailRows(path.join(dir,'none.jsonl')),[]);
  let n=0;const bad=eachOldRow(file,()=>n++);assert.deepEqual([n,bad],[0,0],'the row-by-row reader only takes rows of the old layout');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('the mark kept for comparing notices a change in any section and nothing else; a whole state saved by the first version is still accepted',()=>{
 const base={status:'judging',phase:'attention',pending:1,recorded:0,observations:[{id:'o1',name:'雨'}],entries:[{id:'e1',reviewedAt:1}],thoughts:{a:1},innerState:{x:1},interests:{items:[{topic:'修书'}],status:'ready'}};
 const a=compactState(base);
 assert.deepEqual(compactState(JSON.parse(JSON.stringify(base))),a,'the same state gives the same mark');
 assert.notEqual(compactState({...base,thoughts:{a:2}}).sig.thoughts,a.sig.thoughts);
 assert.equal(compactState({...base,thoughts:{a:2}}).sig.innerState,a.sig.innerState);
 assert.notEqual(compactState({...base,interests:{items:[{topic:'装订'}],status:'ready'}}).sig.interestsItems,a.sig.interestsItems);
 assert.equal(compactState({...base,interests:{items:[{topic:'修书'}],status:'busy'}}).sig.interestsItems,a.sig.interestsItems,'only the items of the interests are compared, as before');
 assert.notEqual(compactState({...base,entries:[{id:'e1',reviewedAt:2}]}).entries[0].d,a.entries[0].d);
 assert.equal(a.sig.dreams,'u','a section that is not there has the mark of nothing');assert.equal(compactState(null),null);
 const dir=tmp();try{
  const j=new ProcessJournal(dir);j.capture(view(1));j.capture(view(2));
  const file=path.join(dir,'process-journal.jsonl'),stateFile=path.join(dir,'process-journal-state.json'),hash=lines(file).at(-1).hash;
  fs.writeFileSync(stateFile,JSON.stringify({hash,state:{status:'judging',phase:'attention',pending:2,recorded:0,entries:[],thoughts:{status:'ready',big:'想'.repeat(2000)},enabled:true,runId:'run'}}));
  const k=new ProcessJournal(dir);assert.equal(k.lastState.pending,2);
  k.capture(view(3));const last=lines(file).at(-1).displayText;
  assert.match(last,/待感知 3 项/);assert.doesNotMatch(last,/阶段：|想法更新/,'compared with the saved whole state as if it had been a mark all along');
  assert.ok(JSON.parse(fs.readFileSync(stateFile,'utf8')).mark);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
