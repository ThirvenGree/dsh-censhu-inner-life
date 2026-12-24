import {imageArtifact,verifyImageArtifact} from './image-artifact.js';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
// Keep classification in the life shared service. A missing or failed policy
// must never exempt an unknown operation from durable action tracking.
const sharedReadPolicy=ctx=>exec=>ctx.cenShuLifeShared?.isReadOnlyTool?.(exec)===true;
const lifeRepeatablePolicy=ctx=>exec=>sharedReadPolicy(ctx)(exec)||ctx.cenShuLifeShared?.isRepeatableControlTool?.(exec)===true;
function fileExpectation(exec){
 if(!['write','write_file'].includes(exec.name))return;
 const args=exec.arguments||{},file=args.file_path??args.path;
 if(typeof file!=='string'||!path.isAbsolute(file)||typeof args.content!=='string')return;
 return {path:file,bytes:Buffer.byteLength(args.content),hash:createHash('sha256').update(args.content).digest('hex')};
}
export function verifyFile(row){
 if(!row.expectedFile)return false;
 const expected=row.expectedFile;
 try{
   const stat=fs.lstatSync(expected.path);
   if(!stat.isFile()||stat.size!==expected.bytes||stat.size>16*1024*1024)return false;
   return createHash('sha256').update(fs.readFileSync(expected.path)).digest('hex')===expected.hash;
 }catch{return false;}
}
// A claim precedes dispatch: a crash without a result remains uncertain, never retryable automatically.
export class ActionLedger {
 constructor(dir,runId,isReadOnlyTool){this.file=path.join(dir,'action-ledger.json');this.runId=runId;this.isReadOnlyTool=isReadOnlyTool;}
 readOnly(exec){try{return this.isReadOnlyTool?.(exec)===true;}catch{return false;}}
 read(){try{return JSON.parse(fs.readFileSync(this.file,'utf8'));}catch(e){if(e.code==='ENOENT')return {version:1,actions:{}};throw e;}}
 save(data){fs.mkdirSync(path.dirname(this.file),{recursive:true});const temp=this.file+'.tmp';fs.writeFileSync(temp,JSON.stringify(data));fs.renameSync(temp,this.file);}
 key(exec,legacy=false){
   let args=exec.arguments;
   if(!legacy&&/(?:^|__)qq_/.test(exec.name)&&args){const {token,...intent}=args;args=intent;}
   return createHash('sha256').update(JSON.stringify([this.runId,exec.name,canonical(args)])).digest('hex');
 }
 claim(exec){if(this.readOnly(exec))return;const data=this.read(),key=this.key(exec),old=data.actions[key]||data.actions[this.key(exec,true)];if(old&&old.expectedFile&&!old.verifiedAt&&verifyFile(old)){old.verifiedAt=Date.now();old.verification="file-content-matched";old.state="completed";this.save(data);}if(old)return `同一独处任务的相同动作已登记（${old.state}，行动编号 ${old.actionId||key}${old.imageArtifact&&verifyImageArtifact(old.imageArtifact)?'，已核对原图 '+old.imageArtifact.id:''}），禁止重复执行。已有结果请查看原会话；结果不确定先核实，不能通过改写参数绕过。`;
 data.actions[key]={actionId:key,runId:this.runId,name:exec.name,callId:exec.callId,state:'pending',expectedFile:fileExpectation(exec),at:Date.now()};this.save(data);}
 settle(exec,result){if(this.readOnly(exec))return;const data=this.read(),key=this.key(exec),row=data.actions[key];if(!row||row.callId!==exec.callId||row.state!=='pending')return;row.state=result.isError?'uncertain':'completed';const ids={};for(const field of ['messageId','message_id','requestId','id']){const value=result[field]??result.structuredContent?.[field];if(typeof value==='number'||typeof value==='string'&&value.length<=200)ids[field]=value;}row.receipt={...ids,resultHash:createHash('sha256').update(JSON.stringify(result.content??result.structuredContent??null)).digest('hex')};row.finishedAt=Date.now();row.imageArtifact=imageArtifact(exec,result);if(!row.imageArtifact&&/(?:^|__)qq_generate_image$/.test(exec.name))row.state='uncertain';if(row.imageArtifact){if(verifyImageArtifact(row.imageArtifact)){row.verifiedAt=row.finishedAt;row.verification='image-content-matched';}else{row.state='uncertain';}}if(verifyFile(row)){row.verifiedAt=row.finishedAt;row.verification='file-content-matched';}this.save(data);}
 view(){
   return Object.values(this.read().actions).filter(x=>x.runId===this.runId&&!(this.runId.startsWith('agency:')&&x.name==='censhu_agency_recovery'&&this.readOnly({name:x.name,arguments:{}}))).map(row=>
     row.imageArtifact?{...row,currentArtifact:verifyImageArtifact(row.imageArtifact)?'matched':'missing-or-changed'}:row);
 }
 // Reconciliation is read-only externally. Absence is NOT proof of non-execution.
 // Match the original call id, never a similar prompt or a nearby message.
 // 2026-11-16: settle(row,result) lets the caller supply definitive evidence that an action did nothing
 // (e.g. a contact that never sent); it returns {verification,receipt} or null, and null keeps it unknown.
 async reconcile({events=[],verifyMessage=async()=>false,isCurrent=()=>true,settle=null}={}){
   const rows=this.view();
   for(const original of rows){
     if(!isCurrent())throw Error('核实期间任务已变化');
     const sendAction=/(?:^|__)qq_(?:send_\w+|reply|speak)$/.test(original.name);
     if(original.state==='completed'&&(!sendAction||original.verification==='platform-message-matched'))continue;
     const result=events.find(e=>e.type==='tool/result'&&e.data?.message?.toolCallId===original.callId)?.data?.message;
     let verification,artifact=original.imageArtifact,receipt=original.receipt;
     if(verifyFile(original))verification='file-content-matched';
     if(/(?:^|__)qq_generate_image$/.test(original.name)){
       artifact ||= result&&imageArtifact({name:original.name},result);
       if(artifact&&verifyImageArtifact(artifact))verification='image-content-matched';
     }
     if(sendAction&&result&&!result.isError){
       const ids=[];
       for(const part of result.content||[]){
         if(part.type!=='text')continue;
         let value;try{value=JSON.parse(part.text);}catch{continue;}
         if(value.ok===false||value.verified===false)continue;
         const batch=value.receipts;
         if(value.ok===true&&Array.isArray(batch)&&batch.length===value.sent&&!value.failed)
           ids.push(...batch.map(x=>x.messageId));
         else if(value.ok===true||value.verified===true)ids.push(value.messageId??value.message_id);
       }
       if(ids.length&&ids.every(id=>/^-?[1-9]\d*$/.test(String(id)))){
         let verified=true;
         for(const id of ids){if(!isCurrent())throw Error('核实期间任务已变化');try{if(!await verifyMessage(String(id)))verified=false;}catch{verified=false;}}
         if(verified){verification='platform-message-matched';receipt={messageIds:ids.map(String)};}
       }
     }
     if(!verification&&typeof settle==='function'){let s=null;try{s=settle(original,result);}catch{s=null;}if(s?.verification){verification=s.verification;if(s.receipt)receipt=s.receipt;}}
     if(!isCurrent())throw Error('核实期间任务已变化');
     // Reload after awaits; never overwrite a concurrent completion or a newer claim.
     const data=this.read(),row=data.actions[original.actionId];
     if(!row||row.runId!==this.runId||row.callId!==original.callId||row.state==='completed'&&original.state!=='completed')continue;
     row.checkedAt=Date.now();
     if(verification){row.state='completed';row.verifiedAt=row.checkedAt;row.verification=verification;if(artifact)row.imageArtifact=artifact;if(receipt)row.receipt=receipt;}
     else{row.state='uncertain';row.verification='unknown-no-replay';}
     this.save(data);
   }
   const actions=this.view().map(({actionId,name,state,verification,checkedAt,verifiedAt,receipt})=>({actionId,name,state,verification,checkedAt,verifiedAt,...(receipt?.outcome?{outcome:receipt.outcome,reason:receipt.reason}:{})}));
   return {actions,unknown:actions.filter(a=>a.state!=='completed').length,at:Date.now()};
 }
}

// Keep the final gate installed between turns. After a restart there is no
// owner until agency reacquires the same opportunity; a late call fails closed.
export function lifeActionGate(ctx,dir,display,getSessionId){
 let owner;
 const agentId=agent=>agent?.session?.id||agent?.session?.sessionId||agent?.id;
 const same=(a,b)=>Boolean(a&&b)&&String(a).replace(/^session-/,'')===String(b).replace(/^session-/,'');
 const dispose=ctx.tools.guard(exec=>{
   const id=agentId(exec.agent);
   if(!same(id,getSessionId()))return;
   if(!owner||!same(owner.id,id)||!owner.tracking())return '生活会话没有已接管的主动执行回合，工具未派发';
   return owner.ledger.claim(exec);
 });
 let disposed=false;
 return {dispose(){disposed=true;dispose();},async reconcile(agent,thread,verifyMessage,isCurrent=()=>true,contactAgent,settle=null){
   if(disposed||owner||agent.status!=='idle'||!same(agentId(agent),getSessionId()))throw Error('等待原生活会话空闲后核实');
   const current=()=>!disposed&&!owner&&agent.status==='idle'&&(!contactAgent||contactAgent.status==='idle')&&isCurrent();
   const events=agent.session?.snapshotEvents?.();if(!Array.isArray(events))throw Error('原会话记录不可读，保留未知结果');
   const ledger=new ActionLedger(dir,'agency:'+thread,lifeRepeatablePolicy(ctx));
   let report=await ledger.reconcile({events,verifyMessage,isCurrent:current,settle});
   const contactLedger=new ActionLedger(dir,'contact-media:'+thread,sharedReadPolicy(ctx));
   if(contactLedger.view().length){
     const contactEvents=contactAgent?.session?.snapshotEvents?.();
     const contact=await contactLedger.reconcile({events:Array.isArray(contactEvents)?contactEvents:[],verifyMessage,isCurrent:current});
     // A confirmed child send settles only its parent contact handoff, never another action.
     if(contact.actions.length&&!contact.unknown&&contact.actions.some(a=>a.verification==='platform-message-matched')&&current()){
       const data=ledger.read();
       for(const row of Object.values(data.actions))if(row.runId===ledger.runId&&row.name==='censhu_agency_contact'&&row.state!=='completed'){
         row.state='completed';row.verifiedAt=Date.now();row.verification='contact-actions-matched';row.receipt={actionIds:contact.actions.map(a=>a.actionId)};
       }
       ledger.save(data);report=await ledger.reconcile({events,verifyMessage,isCurrent:current,settle});
     }
     report={actions:[...report.actions,...contact.actions],unknown:report.unknown+contact.unknown,at:Date.now()};
   }
   return report;
 },claim(agent,thread,tracking,notify){
   const id=agentId(agent);
   if(!same(id,getSessionId())||typeof thread!=='string'||!thread.trim()||typeof tracking!=='function')throw Error('生活动作登记缺少有效的会话或任务编号');
   const release=display.claimLifeTurn(id,notify);if(!release)return null;
   const ledger=new ActionLedger(dir,'agency:'+thread,lifeRepeatablePolicy(ctx));
   let off;
   try{
     off=agent.ctx.on('tools/post-execute',async(exec,result,next)=>{
       const decision=await next();
       if(same(agentId(exec.agent),id))ledger.settle(exec,{...result,isError:!result||result.isError===true||decision?.kind!=='accept'});
       return decision;
     },{prepend:true});
     owner={id,ledger,tracking};
   }catch(e){release();throw e;}
   let released=false;return ()=>{if(released)return;released=true;owner=undefined;try{off();}finally{release();}};
 }};
}

export function guardContactMedia(ctx,dir,agent,thread,isCurrent){
 const ledger=new ActionLedger(dir,'contact-media:'+thread,sharedReadPolicy(ctx));
 const matches=exec=>exec.agent?.session?.id===agent.session.id&&/(?:^|__)qq_(?:generate_image|send_\w+|reply|speak)$/.test(exec.name);
 const guard=ctx.tools.guard(exec=>{
   if(matches(exec))return isCurrent()?ledger.claim(exec):'主动联系已变化，暂缓生成';
 });
 let off;
 try{off=agent.ctx.on('tools/post-execute',async(exec,result,next)=>{
   const decision=await next();
   if(matches(exec))ledger.settle(exec,{...result,isError:!result||result.isError||decision?.kind!=='accept'});
   return decision;
 },{prepend:true});}catch(error){guard();throw error;}
 return ()=>{off();guard();};
}
