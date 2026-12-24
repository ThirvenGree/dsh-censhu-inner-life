import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {requiresReviewedCapture,isHerSession,identityOnlySnapshot} from '../lib/isolation.js';
// 2026-11-21 (user): every session is reviewed-only now; which sessions are hers is isHerSession (still fail-closed).
test('her role bindings are recognised; every session is reviewed-only for automatic capture',()=>{
 const previous=process.env.DSH_HOME,home=fs.mkdtempSync(path.join(os.tmpdir(),'capture-surfaces-'));process.env.DSH_HOME=home;
 try{
  fs.mkdirSync(path.join(home,'characters/censhu'),{recursive:true});fs.mkdirSync(path.join(home,'cen-shu-life'));
  fs.writeFileSync(path.join(home,'characters/censhu/integration.json'),JSON.stringify({sessionId:'session-qq'}));
  const file=path.join(home,'cen-shu-life/config.json');fs.writeFileSync(file,JSON.stringify({sessionIds:['session-qq','session-desktop']}));
  assert.equal(isHerSession('qq'),true);assert.equal(isHerSession('desktop'),true);assert.equal(isHerSession('other'),false);
  fs.writeFileSync(file,JSON.stringify({sessionIds:['session-qq']}));assert.equal(isHerSession('desktop'),false);
  for(const id of ['qq','desktop','other','dsh-automation-session-a21b','session-dev-1'])assert.equal(requiresReviewedCapture(id),true,id);
  assert.equal(requiresReviewedCapture(''),false,'no id, nothing to decide');
  // Memory Evolve: identity-only snapshot for hers and her work sessions; development sessions keep their notes.
  assert.equal(identityOnlySnapshot({session:{id:'session-qq'}}),true);assert.equal(identityOnlySnapshot('douyin-dm-1'),true);assert.equal(identityOnlySnapshot({session:{id:'session-dev-1'}}),false);
  fs.writeFileSync(file,'{broken');assert.throws(()=>isHerSession('desktop'));assert.equal(requiresReviewedCapture('desktop'),true,'damaged configuration still keeps capture off');
 }finally{if(previous===undefined)delete process.env.DSH_HOME;else process.env.DSH_HOME=previous;fs.rmSync(home,{recursive:true,force:true});}
});

import {InnerLife} from '../lib/core.js';
test('recent desktop activity cannot change the canonical agency owner',()=>{
 const snapshot={primarySessionId:'session-qq',sessionIds:['session-qq','session-desktop'],activity:{sessionId:'session-desktop'}};
 assert.equal(InnerLife.prototype.sourceId.call({statusSnapshot:snapshot}),'session-qq');
});

// 2026-11-21 (user): her work sessions are reviewed-only too, by name prefix or by the workspace registry.
test('work sessions require reviewed capture; look-alike names and other sessions do not',async()=>{
  const {requiresReviewedCapture,isWorkSession}=await import('../lib/isolation.js');
  for(const id of ['douyin-censhu','douyin-dm-202611131328','session-douyin-revisit-1','bili-whale','bili-watch-202611211200','bili-social-1','bili-revisit-1','browser-browse-202611211200','twitter-work-202611211200-ab12'])assert.equal(requiresReviewedCapture(id),true,id);
  for(const id of ['douyin-dmx','bili-whales','browser-other','session-0f19db9b'])assert.equal(isWorkSession(id),false,id);
  const key=Symbol.for('dsh.censhu.workspaces.v1'),before=globalThis[key];
  try{globalThis[key]=new Map([['custom',{ownsSession:id=>id==='session-custom-work'}]]);assert.equal(requiresReviewedCapture({session:{id:'session-custom-work'}}),true);}
  finally{if(before===undefined)delete globalThis[key];else globalThis[key]=before;}
});
