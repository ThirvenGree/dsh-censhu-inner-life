import fs from 'node:fs';
import path from 'node:path';
import {lifeActionGate,guardContactMedia,ActionLedger} from '../lib/action-ledger.js';
import {verifySent} from '../../dsh-censhu-agency/verify-sent.js';
const [dir,base,kind,mode]=process.argv.slice(2);
process.env.QQ_BRIDGE_ROOT=dir;
let guard,post;
const ctx={cenShuLifeShared:{isReadOnlyTool:()=>false},tools:{guard(fn){guard=fn;return()=>{};}}};
const events=fs.existsSync(path.join(dir,'events.json'))?JSON.parse(fs.readFileSync(path.join(dir,'events.json'))):[];
const agent={status:'idle',session:{id:'life',snapshotEvents:()=>events},ctx:{on(_event,fn){post=fn;return()=>{};}}};
const service=lifeActionGate(ctx,dir,{claimLifeTurn:()=>()=>{}},()=>'life');
if(mode==='reconcile'){
 const report=await service.reconcile(agent,'stable',id=>verifySent('role',id,{root:dir}),()=>true,agent);
 console.log(JSON.stringify(report));service.dispose();
}else{
 if(mode==='execute'&&kind==='send')new ActionLedger(dir,'agency:stable').claim({name:'censhu_agency_contact',callId:'parent',arguments:{content:'isolated send'}});
 const release=kind==='file'?service.claim(agent,'stable',()=>true,()=>{}):guardContactMedia(ctx,dir,agent,'stable',()=>true);
 const exec={agent,name:kind==='file'?'write_file':kind==='image'?'qq_generate_image':'qq_send_message',callId:mode==='execute'?'original-call':'new-call',arguments:kind==='file'?{path:path.join(dir,'output.txt'),content:'测试产物，只写一次。'}:{key:'private:999001',token:mode==='execute'?'old-token':'rotated-token',prompt:'isolated drawing',text:'isolated send'}};
 const blocked=guard(exec);
 if(blocked){console.log(JSON.stringify({blocked}));release();service.dispose();}
 else{
   if(kind==='file')fs.writeFileSync(exec.arguments.path,exec.arguments.content);
   const response=await fetch(base+'/effect/'+kind,{method:'POST'}),result=await response.json();
   // Fault boundary: external effect exists; post-execute/ledger.settle has NOT run.
   if(mode==='execute'){process.send({effect:true});await new Promise(()=>{setInterval(()=>{},1000);});}
   else{await post(exec,result,async()=>({kind:'accept'}));release();service.dispose();console.log(JSON.stringify({unexpectedDispatch:true}));}
 }
}
