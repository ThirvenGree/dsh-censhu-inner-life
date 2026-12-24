import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
const fixture=fileURLToPath(new URL('../scripts/test-interrupted-action.mjs',import.meta.url));
const run=(args)=>new Promise((resolve,reject)=>{
 const child=spawn(process.execPath,[fixture,...args],{windowsHide:true,stdio:['ignore','pipe','pipe']});
 let out='',err='';child.stdout.on('data',x=>out+=x);child.stderr.on('data',x=>err+=x);child.on('error',reject);
 const timer=setTimeout(()=>{child.kill();reject(Error('child timeout'));},20000);
 child.on('exit',code=>{clearTimeout(timer);if(code!==0)reject(Error(err||String(code)));else try{resolve(JSON.parse(out));}catch(e){reject(Error(out+err+e.message));}});
});
test('hard-kill after actual effects, restart, reconcile, and retry never dispatch twice',async t=>{
 const reportBase=process.env.INTERRUPTION_REPORT_DIR&&path.resolve(process.env.INTERRUPTION_REPORT_DIR);
 if(reportBase)fs.mkdirSync(reportBase,{recursive:true});
 const root=fs.mkdtempSync(path.join(reportBase||os.tmpdir(),reportBase?'run-':'censhu-crash-'));
 fs.mkdirSync(root,{recursive:true});const report=[];
 try{for(const kind of ['file','image','send']){
   const dir=path.join(root,kind);fs.mkdirSync(path.join(dir,'state'),{recursive:true});
   let calls=0,result;const id=randomUUID();
   const server=http.createServer(async(req,res)=>{
     let body='';for await(const p of req)body+=p;
     let data;
     if(req.url==='/effect/'+kind){calls++;
       if(kind==='image'){
         const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
         fs.mkdirSync(path.join(dir,'state/generated-images'),{recursive:true});fs.writeFileSync(path.join(dir,'state/generated-images',id+'.image'),png);
         result={content:[{type:'text',text:`captureId=${id}; artifactHash=${createHash('sha256').update(png).digest('hex')}`} ]};
       }else result={content:[{type:'text',text:kind==='send'?JSON.stringify({ok:true,messageId:7001}):'written'}]};
       fs.writeFileSync(path.join(dir,'external-receipt.json'),JSON.stringify(result));data=result;
     }else if(req.url==='/get_login_info')data={status:'ok',retcode:0,data:{user_id:999002}};
     else if(req.url==='/get_msg')data={status:'ok',retcode:0,data:{message_type:'private',message_id:7001,sender:{user_id:999002},target_id:999001}};
     else{res.writeHead(404);res.end();return;}
     res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify(data));
   });
   await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
   fs.writeFileSync(path.join(dir,'config.json'),JSON.stringify({snowluma:{httpUrl:base,accessToken:'isolated'}}));
   fs.writeFileSync(path.join(dir,'state/sessions.json'),JSON.stringify({sessions:{'private:999001':'role'}}));
   let child;
   try{
     child=spawn(process.execPath,[fixture,dir,base,kind,'execute'],{windowsHide:true,stdio:['ignore','ignore','pipe','ipc']});
     let errors='';child.stderr.on('data',x=>errors+=x);
     await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('fault point not reached '+errors)),15000);child.once('message',m=>{clearTimeout(timer);m.effect?resolve():reject(Error('unexpected'));});child.once('exit',code=>{clearTimeout(timer);reject(Error('premature exit '+code+' '+errors));});});
     const before=JSON.parse(fs.readFileSync(path.join(dir,'action-ledger.json')));assert.equal(Object.values(before.actions)[0].state,'pending');assert.equal(calls,1);
     const exited=new Promise(resolve=>child.once('exit',(code,signal)=>resolve({code,signal})));child.kill('SIGKILL');const killed=await exited;
     const blocked=await run([dir,base,kind,'retry']);assert.ok(blocked.blocked);assert.equal(calls,1);
     const unknown=await run([dir,base,kind,'reconcile']);assert.equal(unknown.unknown,kind==='file'?0:kind==='send'?2:1);
     await run([dir,base,kind,'reconcile']);assert.equal(calls,1);
     // Recover the actual receipt from the isolated external side into the original call's history.
     fs.writeFileSync(path.join(dir,'events.json'),JSON.stringify([{type:'tool/result',data:{message:{...result,toolCallId:'original-call'}}}]));
     const verified=await run([dir,base,kind,'reconcile']);assert.equal(verified.unknown,0);
     const again=await run([dir,base,kind,'retry']);assert.ok(again.blocked);assert.equal(calls,1);
     report.push({kind,killed,externalExecutions:calls,beforeReceipt:'pending',firstReconcile:unknown,afterReceipt:verified,repeatedActionBlocked:true});
   }finally{child?.kill();await new Promise(resolve=>server.close(resolve));}
 }}finally{
   fs.writeFileSync(path.join(root,'result.json'),JSON.stringify({at:new Date().toISOString(),boundary:'real process termination; production gate and ledger; isolated HTTP image/send fixture',report},null,2));
   if(reportBase)t.diagnostic('Evidence: '+path.join(root,'result.json'));
   if(!process.env.INTERRUPTION_REPORT_DIR){assert.ok(root.startsWith(path.join(os.tmpdir(),'censhu-crash-')));fs.rmSync(root,{recursive:true,force:true});}
 }
});
