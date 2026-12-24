import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {pathToFileURL} from 'node:url';
import {registerHooks} from 'node:module';
import {affected,fixAdapter} from '../scripts/memory-isolation-fixes.mjs';

const profile=process.env.AGENCY_PROFILE||path.join(os.homedir(),'.dsh','profiles','desktop');
const installed=path.join(profile,'node_modules');
test('installed memory boundaries: raw queue, shutdown, historical facts and damaged role bindings', {
  skip: !affected.every(rel=>fs.existsSync(path.join(installed,rel)))&&'requires the desktop profile adapters'
},async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'memory-review-boundaries-'));
  const oldHome=process.env.DSH_HOME,oldQueue=process.env.OPENVIKING_PENDING_DIR;
  process.env.DSH_HOME=root;process.env.OPENVIKING_PENDING_DIR=path.join(root,'outbox');
  const url=rel=>pathToFileURL(path.join(installed,rel)).href;
  const engramUrl=url(affected[2]);
  const loader=registerHooks({
    resolve(s,c,next){
      const stubs={'@deepseek-ai/dsh-llm':'export class BlockAssembler{};export const boundContextSummary=x=>x,createUserMessage=x=>x',
        '@deepseek-ai/dsh-tools':'export const defineTool=x=>x','@deepseek-ai/dsh-mcp-client':'export const name="offline"','@deepseek-ai/dsh-skill-filesystem':'export const name="offline"'};
      return stubs[s]?{url:'data:text/javascript,'+stubs[s],shortCircuit:true}:next(s,c);
    },
    load(u,c,next){
      const result=next(u,c),rel=affected.find(rel=>u===url(rel));
      if(!rel)return result;
      const patched=fixAdapter(rel,Buffer.from(result.source).toString().replace(/\r\n/g,'\n'),new URL('../lib/isolation.js',import.meta.url).href);
      return {...result,source:patched+(u===engramUrl?'\nexport {openEngramStore};':'')};
    }
  });
  let db;
  try{
    const queue=await import(url(affected[0]));
    for(const type of ['addMessage','commitSession'])await queue.enqueue(type,'fixture',{content:'合成内部通知'});
    await queue.replayPending(()=>assert.fail('unexpected unreviewed network write'),()=>{});
    assert.equal((await queue.listPending()).length,0);
    assert.equal(fs.readdirSync(process.env.OPENVIKING_PENDING_DIR).filter(f=>f.endsWith('.unreviewed')).length,2);
    const {OpenVikingRuntime}=await import(url(affected[1]));
    const ov=new OpenVikingRuntime({commitSession:()=>assert.fail('unexpected shutdown commit')},{enabled:true},null,()=>({peerId:'fixture'}));
    const session={id:'fixture',header:{cwd:root}};ov.stateFor(session).ready=true;await ov.dispose(session);assert.ok(!ov.states.has(session.id));
    const {openEngramStore}=await import(engramUrl);db=await openEngramStore(path.join(root,'facts.db'));
    const ids=[];for(const content of ['证据一','证据二'])ids.push((await db.write({scope:'user',kind:'fact',content})).id);
    await db.writeFacts(ids.map(sourceNodeId=>({entityId:'example',content:'相同结论',sourceNodeId})));
    const query=async asOf=>(await db.factsOfEntity({entityId:'example',limit:10,offset:0,asOf})).total;
    const before=Date.now();await new Promise(r=>setTimeout(r,15));
    await db.forgetWithTombstone(ids[0],{reason:'错记',affects:'来源一',stillUseful:'独立来源二'});
    const during=Date.now();await db.clearLog([]);
    assert.equal(await query(before),2);assert.equal(await query(during),1);assert.equal(await query(),1);
    await new Promise(r=>setTimeout(r,15));await db.restore(ids[0]);
    assert.equal(await query(during),1);assert.equal(await query(Date.now()),2);
    const {renderSnapshot}=await import(url(affected[3])), binding=path.join(root,'characters','censhu','integration.json');
    fs.mkdirSync(path.dirname(binding),{recursive:true});fs.mkdirSync(path.join(root,'cen-shu-life'));
    fs.writeFileSync(path.join(root,'cen-shu-life','config.json'),JSON.stringify({sessionIds:[session.id]}));
    fs.writeFileSync(binding,JSON.stringify({sessionId:session.id}));
    const snapshot=id=>renderSnapshot({memoryDir:root,keyBranchFilter:false},{entriesOf:k=>k==='key'?['PROJECT_FIXTURE']:[]},{session:{...session,id}});
    assert.ok(!snapshot(session.id).includes('PROJECT_FIXTURE'));assert.ok(snapshot('ordinary-dev').includes('PROJECT_FIXTURE'));
    fs.writeFileSync(binding,'{');assert.ok(!snapshot(session.id).includes('PROJECT_FIXTURE'));
    fs.unlinkSync(binding);assert.ok(!snapshot(session.id).includes('PROJECT_FIXTURE'));
  }finally{
    if(db)await db.close();loader.deregister();
    if(oldHome===undefined)delete process.env.DSH_HOME;else process.env.DSH_HOME=oldHome;
    if(oldQueue===undefined)delete process.env.OPENVIKING_PENDING_DIR;else process.env.OPENVIKING_PENDING_DIR=oldQueue;
    fs.rmSync(root,{recursive:true,force:true});
  }
});

