// 2026-11-16: the ledger accepts caller-supplied proof that an action did nothing, and reports the outcome.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {ActionLedger} from '../lib/action-ledger.js';
test('settle evidence completes the row with its outcome; no or failing evidence keeps it unknown',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ledger-1116-'));
 try{
  const seed=()=>new ActionLedger(dir,'agency:r1',()=>false);
  const l=seed();l.claim({name:'censhu_agency_contact',callId:'c1',arguments:{content:'在吗'}});
  let r=await l.reconcile({events:[]});assert.equal(r.unknown,1);
  r=await l.reconcile({events:[],settle:()=>{throw Error('x');}});assert.equal(r.unknown,1);
  r=await l.reconcile({events:[],settle:()=>null});assert.equal(r.unknown,1);
  r=await l.reconcile({events:[{type:'tool/result',data:{message:{toolCallId:'c1',isError:true,content:[{type:'text',text:'Error: 主会话正忙'}]}}}],
   settle:(row,result)=>row.name==='censhu_agency_contact'&&result?.isError?{verification:'contact-not-sent',receipt:{outcome:'没有发出',reason:'交接前就停下'}}:null});
  assert.equal(r.unknown,0);assert.deepEqual({...r.actions[0],checkedAt:0,verifiedAt:0,actionId:0},{actionId:0,name:'censhu_agency_contact',state:'completed',verification:'contact-not-sent',checkedAt:0,verifiedAt:0,outcome:'没有发出',reason:'交接前就停下'});
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
