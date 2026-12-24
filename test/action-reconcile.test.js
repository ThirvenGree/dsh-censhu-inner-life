import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {ActionLedger,lifeActionGate} from '../lib/action-ledger.js';
const message=(id,callId='call')=>({type:'tool/result',data:{message:{toolCallId:callId,content:[{type:'text',text:JSON.stringify({ok:true,messageId:id})}]}}});
test('missing, mismatched and rejected receipts remain unknown; repeated reconciliation does not dispatch',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'action-reconcile-'));
 try{
  const ledger=new ActionLedger(dir,'agency:original');ledger.claim({name:'qq_send_message',callId:'call',arguments:{text:'once'}});
  let queries=0;
  assert.equal((await ledger.reconcile({events:[message(123,'other-call')],verifyMessage:async()=>{queries++;return true;}})).unknown,1);assert.equal(queries,0);
  assert.equal((await ledger.reconcile({events:[message(123)],verifyMessage:async()=>{queries++;return false;}})).unknown,1);
  assert.equal((await ledger.reconcile({events:[message(123)],verifyMessage:async()=>{throw Error('offline');}})).unknown,1);
  assert.equal((await ledger.reconcile({events:[message(123)],verifyMessage:async()=>true})).unknown,0);
  assert.match(ledger.claim({name:'qq_send_message',callId:'new',arguments:{text:'once',token:'new-credential'}}),/completed/);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('unload during verification never saves a late receipt',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'action-unload-'));
 try{
  const ledger=new ActionLedger(dir,'agency:stable');ledger.claim({name:'qq_send_message',callId:'call',arguments:{}});
  const before=fs.readFileSync(ledger.file,'utf8');let resolve,entered;
  const ready=new Promise(r=>entered=r);
  const ctx={tools:{guard:()=>()=>{}}},agent={status:'idle',session:{id:'life',snapshotEvents:()=>[message(123)]}};
  const service=lifeActionGate(ctx,dir,{},()=>'life');
  const work=service.reconcile(agent,'stable',async()=>{entered();return await new Promise(r=>resolve=r);});
  await ready;service.dispose();resolve(true);await assert.rejects(work,/任务已变化/);
  assert.equal(fs.readFileSync(ledger.file,'utf8'),before);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('changed files and unmatched image hashes are not considered complete',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'action-changed-'));
 try{
  const ledger=new ActionLedger(dir,'t'),file=path.join(dir,'file.txt');
  ledger.claim({name:'write_file',arguments:{path:file,content:'old'},callId:'file'});fs.writeFileSync(file,'new');
  ledger.claim({name:'qq_generate_image',arguments:{prompt:'one'},callId:'pic'});
  const events=[{type:'tool/result',data:{message:{toolCallId:'pic',content:[{type:'text',text:'captureId=00000000-0000-0000-0000-000000000000; artifactHash='+ 'a'.repeat(64)}]}}}];
  assert.equal((await ledger.reconcile({events})).unknown,2);assert.equal(fs.readFileSync(file,'utf8'),'new');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
