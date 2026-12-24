import test from 'node:test';
import assert from 'node:assert/strict';
import {DisplaySession,diaryText} from '../lib/display-session.js';
test('local replay only intercepts the exact display session and preserves approved text',async()=>{
 let hook;const ctx={effect:f=>f(),on:(name,f)=>{assert.equal(name,'llm/stream');hook=f;return()=>{};}};
 const d=new DisplaySession(ctx,'unused');let remote=0;const next=()=>{remote++;return 'remote';};
 assert.equal(hook({sessionId:'ordinary'},next),'remote');
 d.active.set('display',{messageId:'m',text:'已审核的原文',intercepted:false});
 assert.throws(()=>hook({sessionId:'display',messages:[]},next),/来源标记/);
 const out=[];for await(const x of hook({sessionId:'display',messages:[{id:'m'}]},next))out.push(x);
 assert.equal(out.find(x=>x.type==='text-delta').text,'已审核的原文');assert.equal(out.at(-1).reason.kind,'stop');assert.equal(remote,1);assert.equal(d.active.get('display').intercepted,true);
});
test('diary rendering retains original feelings and distinguishes future intention',()=>{
 const text=diaryText({at:1,feeling:'轻松',reflection:'记下一件小事',intention:'明天再看'});assert.match(text,/轻松/);assert.match(text,/接下来的打算：明天再看/);
});
import {personalitySnapshot} from '../lib/display-session.js';
test('personality display uses effective traits only and changes on updates or expiry',()=>{
 const trait={id:'a',text:'更愿意表达感受',status:'established',updatedAt:1000,expiresAt:9000,reason:'经历带来的变化'};
 const p={enabled:true,activeItems:[trait],items:[trait,{id:'b',text:'未审核',status:'observing'}]};
 const s=personalitySnapshot(p);assert.match(s.text,/更愿意表达感受/);assert.doesNotMatch(s.text,/未审核/);assert.equal(s.hash,personalitySnapshot({...p,status:'reading'}).hash);
 assert.notEqual(s.hash,personalitySnapshot({...p,activeItems:[{...trait,text:'更新后的倾向'}]}).hash);
 assert.notEqual(s.hash,personalitySnapshot({...p,activeItems:[]}).hash);assert.match(personalitySnapshot({...p,activeItems:[]}).text,/尚未形成/);
});
import {installDisplayReadOnly,dynamicSnapshot} from '../lib/display-session.js';
test('display rejects manual prompts before admission but keeps ordinary conversations usable',()=>{let called=0;const controller={prompt(r){called++;return r.sessionId;}};const before=controller.prompt;const off=installDisplayReadOnly(controller,()=> 'display');assert.throws(()=>controller.prompt({sessionId:'display'}),/只读/);assert.equal(called,0);assert.equal(controller.prompt({sessionId:'normal'}),'normal');off();assert.equal(controller.prompt,before);});
test('dynamic overview tracks effects and growth while ignoring display heartbeat',()=>{const state={config:{enabled:true},entries:[],personalGrowth:{items:[]},personality:{activeItems:[]}};const a=dynamicSnapshot(state);assert.equal(a.hash,dynamicSnapshot({...state,display:{at:123}}).hash);assert.notEqual(a.hash,dynamicSnapshot({...state,personalGrowth:{items:[{text:'新的生活积累'}]}}).hash);assert.match(a.text,/独处动态概览/);});
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {ProcessJournal} from '../lib/display-session.js';
test('durable journal retains intermediate real stages and deduplicates polling',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inner-process-'));try{
 const j=new ProcessJournal(dir),v={config:{enabled:true},status:'judging',pending:2,entries:[],checkpoint:{id:'run',phase:'attention'}};
 j.capture(v);j.capture(v);assert.equal(j.rows.length,1);
 j.capture({...v,status:'reflecting',checkpoint:{id:'run',phase:'reflect'}});
 j.capture({...v,status:'degraded',error:'Insufficient Balance',checkpoint:{id:'run',phase:'reflect'}});
 const restored=new ProcessJournal(dir);assert.equal(restored.rows.length,3);assert.match(restored.rows[1].displayText,/DSH 正在生成/);assert.match(restored.rows[2].displayText,/Insufficient Balance/);assert.doesNotMatch(restored.rows[2].displayText,/已恢复/);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('live Gemini execution starts inside native turn exactly once and returns original result',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inner-live-'));let hook,admitted=false,calls=0,current,promise;const outputs=[];
 const agent={status:'idle',followup(message){admitted=true;current=message;this.status='running';promise=(async()=>{for await(const chunk of hook({sessionId:'display',messages:[message]},()=>assert.fail('no extra provider call')))outputs.push(chunk);this.status='idle';})();},whenIdle(){return promise||Promise.resolve();}};
 const ctx={effect:f=>f(),on:(_,fn)=>{hook=fn;return()=>{};},get:()=>({resolveAgent:async()=>({agent})})};
 try{fs.writeFileSync(path.join(dir,'display-session.json'),JSON.stringify({sessionId:'display'}));const display=new DisplaySession(ctx,dir),result={decision:'later',reason:'暂不分享'};
 assert.equal(await display.runGemini({feature:'inner-deliberation',input:{purpose:'share'}},async()=>{assert.equal(admitted,true);calls++;return result;}),result);
 assert.equal(calls,1);assert.ok(current.source.executionRequestId);assert.match(outputs.filter(x=>x.type==='text-delta').map(x=>x.text).join(''),/正在执行插件内的真实请求/);assert.match(outputs.at(-2).block.text,/Gemini 请求已返回/);assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'gemini-executions.json')))[0].status,'success');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('live Gemini failure is displayed and propagated without retrying the request',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inner-live-error-'));let hook,promise,calls=0;const chunks=[];
 const agent={followup(m){promise=(async()=>{for await(const x of hook({sessionId:'display',messages:[m]},()=>assert.fail()))chunks.push(x);})();},whenIdle(){return promise||Promise.resolve();}};
 const ctx={effect:f=>f(),on:(_,fn)=>{hook=fn;return()=>{};},get:()=>({resolveAgent:async()=>({agent})})};
 try{fs.writeFileSync(path.join(dir,'display-session.json'),JSON.stringify({sessionId:'display'}));const display=new DisplaySession(ctx,dir),error=Object.assign(Error('test timeout'),{httpStatus:503});await assert.rejects(()=>display.runGemini({feature:'inner-core',input:{}},async()=>{calls++;throw error;}),e=>e===error);assert.equal(calls,1);assert.match(chunks.at(-2).block.text,/请求失败/);assert.equal(display.active.size,0);assert.equal(display.pendingRuns,0);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('life turn owns the visible session while nested Gemini executes without waiting on itself',async()=>{
 const fs=await import('node:fs'),os=await import('node:os'),path=await import('node:path');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'life-turn-'));
 try{
  fs.writeFileSync(path.join(dir,'display-session.json'),JSON.stringify({sessionId:'life'}));
  const d=new DisplaySession({effect:f=>f(),on:()=>()=>{}},dir),events=[];
  assert.equal(d.claimLifeTurn('qq',()=>{}),null);
  const release=d.claimLifeTurn('life',type=>events.push(type));assert.ok(release);
  assert.equal(d.claimLifeTurn('life',()=>{}),null);
  assert.deepEqual(await d.runGemini({feature:'inner-core'},async()=>({decision:'skip'})),{decision:'skip'});
  assert.deepEqual(events,['Gemini 开始','Gemini 已返回']);release();
  // 2026-11-19: queued work re-checks before taking the session, so only a display turn already in it blocks the claim.
  const queued=d.enqueue(async()=>{});const second=d.claimLifeTurn('life',()=>{});assert.ok(second);second();await queued;
  d.active.set('life',{messageId:'x'});assert.equal(d.claimLifeTurn('life',()=>{}),null);d.active.delete('life');
  assert.ok(d.claimLifeTurn('life',()=>{}));
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('local replay hook crosses isolated LLM scopes but requires exact active session and message',async()=>{
 let hook,registration,remote=0;const d=new DisplaySession({effect:f=>f(),on:(_name,fn,options)=>{hook=fn;registration=options;return()=>{};}},'.');
 assert.equal(registration.global,true);assert.equal(registration.prepend,true);
 const next=()=>{remote++;return 'normal';};assert.equal(hook({sessionId:'other',messages:[]},next),'normal');
 d.active.set('display',{messageId:'internal',text:'状态同步',intercepted:false});
 assert.throws(()=>hook({sessionId:'display',messages:[{id:'wrong'}]},next),/来源标记/);
 for await(const _ of hook({sessionId:'display',messages:[{id:'internal'}]},next)){}
 assert.equal(remote,1);assert.equal(d.lastIntercept.kind,'local-replay');
});

test('local display assembly cannot recursively enqueue role enrichment and restores normal assembly',async()=>{
 const d=new DisplaySession({effect:f=>f(),on:()=>()=>{}},'.');let callback,disposed=0,nextCalls=0;
 const agent={ctx:{on:(name,fn)=>{assert.equal(name,'system-prompt/assemble');callback=fn;return()=>disposed++;}}};
 const job={messageId:'display-m'};d.active.set('sid',job);const off=d.localAssembly(agent,'sid',job);
 const original={sections:[{text:'role'}],contexts:[{text:'memory'}],tools:[{name:'write'}],variables:{identity:'kept'}};
 const next=()=>{nextCalls++;return original;};const local=await callback(original,{},next);
 assert.equal(nextCalls,0);assert.deepEqual(local.contexts,[]);assert.equal(original.tools.length,1);
 d.active.delete('sid');assert.equal(await callback(original,{},next),original);assert.equal(nextCalls,1);off();assert.equal(disposed,1);
});

import {completedDisplaySources} from '../lib/display-session.js';
test('unload cancels queued replay and a model request waiting for idle',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inner-dispose-'));let idle,called=0;
 const agent={whenIdle:()=>new Promise(r=>{idle=r;}),followup:()=>called++};
 const ctx={effect:f=>f(),on:()=>()=>{},get:()=>({resolveAgent:async()=>agent})};
 try{
  fs.writeFileSync(path.join(dir,'display-session.json'),JSON.stringify({sessionId:'display'}));
  const d=new DisplaySession(ctx,dir),request=d.runGemini({feature:'inner-core'},async()=>called++);
  const queued=d.enqueue(()=>called++);
  await new Promise(r=>setImmediate(r));d.dispose();idle();
  await assert.rejects(request,/已卸载/);await assert.rejects(queued,/已卸载/);
  assert.equal(called,0);assert.equal(d.pendingRuns,0);assert.equal(d.queued,0);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('a reloaded instance refuses orphan replay but lets a later real turn proceed',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inner-orphan-'));let hook,remote=0;
 try{
  fs.writeFileSync(path.join(dir,'display-session.json'),JSON.stringify({sessionId:'display'}));
  new DisplaySession({effect:f=>f(),on:(_,fn)=>{hook=fn;return()=>{};}},dir);
  const old={id:'inner-display:old',role:'user',source:{kind:'censhu-inner-life'}};const next=()=>++remote;
  assert.throws(()=>hook({sessionId:'display',messages:[old,{role:'user',source:{kind:'runtime-context'}}]},next),/拒绝转交/);
  assert.equal(hook({sessionId:'display',messages:[old,{id:'new',role:'user',source:{kind:'plugin:dsh-censhu-agency'}}]},next),1);
  assert.equal(remote,1);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('aborted or interrupted display turns stay pending until a completed local replay',()=>{
 const turn=(id,reason,answer=true)=>[{type:'turn/start'},{type:'user/message',data:{source:{displayEntryId:id}}},...(answer?[{type:'assistant/message'}]:[]),{type:'turn/end',data:{reason:{kind:reason}}}];
 const rows=[...turn('failed','error'),...turn('aborted','aborted'),...turn('interrupted','interrupted',false),...turn('ok','completed')];
 assert.deepEqual(completedDisplaySources(rows).map(x=>x.displayEntryId),['ok']);
 assert.deepEqual(completedDisplaySources([...rows,...turn('failed','completed')]).map(x=>x.displayEntryId),['ok','failed']);
});

// 2026-11-19: the agency round shares this session; when it wants the session, queued Gemini calls run without a display turn.
test('agency wanting the session makes the display yield; calls still run and an active display turn is reported busy',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inner-yield-'));let followups=0,idle=Promise.resolve();
 const agent={status:'idle',followup(){followups++;},whenIdle:()=>idle};
 const ctx={effect:f=>f(),on:()=>()=>{},get:()=>({resolveAgent:async()=>({agent})})};
 try{
  fs.writeFileSync(path.join(dir,'display-session.json'),JSON.stringify({sessionId:'session-life'}));
  const d=new DisplaySession(ctx,dir);
  assert.equal(d.wantLifeTurn('other'),null,'only its own session');
  assert.deepEqual(d.wantLifeTurn('life'),{busy:false},'session- prefix does not matter');
  let calls=0;assert.equal(await d.runGemini({feature:'inner-state',input:{}},async()=>{calls++;return 'r';}),'r');
  assert.equal(calls,1);assert.equal(followups,0,'no display turn while the agency waits');
  await d.sync([],null,{},[]);assert.equal(followups,0,'snapshots wait too');
  // A call queued before the agency asked: it re-checks when its turn comes.
  d.agencyWantsUntil=0;let release;idle=new Promise(r=>{release=r;});
  const queued=d.runGemini({feature:'inner-thoughts',input:{}},async()=>{calls++;return 'q';});
  await new Promise(r=>setImmediate(r));d.wantLifeTurn('session-life');release();
  assert.equal(await queued,'q');assert.equal(followups,0);assert.equal(d.pendingRuns,0);
  d.active.set('session-life',{messageId:'m'});assert.deepEqual(d.wantLifeTurn('session-life'),{busy:true});d.active.delete('session-life');
  const free=d.claimLifeTurn('session-life',()=>{});assert.ok(free);assert.equal(d.agencyWantsUntil,0,'claimed: the request is used up');free();
  assert.equal(d.yielding(),false,'after the agency round the display works as before');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
