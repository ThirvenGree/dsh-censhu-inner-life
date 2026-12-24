import {displayId,pendingDisplay,acknowledgeSeenAgency} from './timeline.js';
// 2026-11-28 (user: "让她的生活会话更易读"): every agency row used to be its own post, tool step by tool step, with thread,
// event and round ids under it. Now her own words lead, what she does and hands over stays, failures are one line, and
// the working steps are not posted (their pending display files are still cleared). The agency's records are unchanged.
export const AGENCY_QUIET=new Set(['调用工具','工具返回','Gemini 开始','Gemini 已返回','机会等待','整理机会尚未决定','回合结束','本次处境与结果','恢复判断已交回插件','按当前时间恢复','处境摘要未取得，使用原始记录']);
const hhmm=t=>Number.isFinite(t)?new Date(t).toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}):'';
const clip=(s,n)=>{s=String(s??'').trim();return s.length>n?s.slice(0,n)+'…':s;};
const noJson=s=>String(s??'').replace(/\s*\{"[\s\S]*$/,'').replace(/[\s·：:]+$/,'').trim();
export function agencyLine(r,{repliesShown=false}={}){
 const type=String(r?.type||''),detail=String(r?.detail||'').trim(),t=hhmm(r?.at);
 if(AGENCY_QUIET.has(type))return null;
 // when her rounds run in this very session, her reply is already there as the round's own answer
 if(type==='岑舒的选择或总结')return detail&&!repliesShown?'**岑舒** · '+t+'\n\n'+detail:null;
 if(type==='工具报错'||/失败/.test(type))return '⚠️ '+type+' · '+t+'：'+clip(detail.replace(/\s+/g,' '),160);
 if(type==='开始'){const m=/处境整理：([\s\S]*?)(?:\s*本轮读取记忆背景[\s\S]*)?$/.exec(detail);return '**主动进行** · '+t+'\n\n'+clip(noJson(m?m[1]:detail).replace(/\s+/g,' '),260);}
 return '**'+type+'** · '+t+(detail?'\n\n'+clip(noJson(detail)||detail,400):'');
}
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {agencyLeftOpen} from './agency-open.js';
import {diaryQuestionText} from './diary-question.js';

function data(dir,name,fallback){
 try{return JSON.parse(fs.readFileSync(path.join(path.dirname(dir),'censhu-agency',name+'.json'),'utf8'));}
 catch(e){if(e.code==='ENOENT')return fallback;throw e;}
}
export function ownsInner(core){
 const control=data(core.dir,'control',{});
 if(control.version!==2||control.disabled===true||!control.sessionId)return false;
 const normalize=id=>String(id||'').replace(/^session-/,'');
 return !!core.statusSnapshot?.sessionIds?.some(id=>normalize(id)===normalize(control.sessionId));
}
export function agencyDisplay(dir,sessionId){
 const state=data(dir,'state',{}), control=data(dir,'control',{}),owner=control.sessionId?control:data(dir,'owner',{});
 if(!sessionId||owner.sessionId!==sessionId)return [];
 const home=path.dirname(dir);
 const records=[...(state.history||[]).filter(r=>r.sessionId===sessionId||(!r.sessionId&&r.run)),...pendingDisplay(home,sessionId)];
 const target=path.join(dir,'display-session.json');
 const destination=fs.existsSync(target)?JSON.parse(fs.readFileSync(target,'utf8')).sessionId:null;
 const routed=records.filter(row=>!row.displaySessionId||row.displaySessionId===destination);
 const unique=new Map(routed.map(r=>[displayId(r),r]));
 const plainId=x=>String(x||'').replace(/^session-/,''),repliesShown=!!destination&&plainId(state.mainModelSession)===plainId(destination);
 const outcomes=[],quiet=new Set();for(const [id,r] of unique){const text=agencyLine(r,{repliesShown});if(text)outcomes.push({id,at:r.at,reviewedAt:r.at,displayText:text});else quiet.add(id);}
 if(quiet.size)try{acknowledgeSeenAgency(home,quiet);}catch{/* the pending files are cleared on a later pass */}
 const inner=fs.existsSync(path.join(dir,'state.json'))?JSON.parse(fs.readFileSync(path.join(dir,'state.json'),'utf8')):{};
 for(const r of inner.agencyRequests||[]){
   if(r.sourceId!==sessionId||!r.updatedAt)continue;
   const entry=inner.entries?.find(e=>e.id===r.id);
   const content=[entry?.reflection,diaryQuestionText(entry)].filter(Boolean).join('\n\n');
   outcomes.push({id:'process:agency:review:'+r.id+':'+r.status,at:r.updatedAt,reviewedAt:r.updatedAt,displayText:'**独处日记审核 · '+r.status+'**\n\n'+(content||'本次未生成已审核日记。')+'\n\n来源回合 '+r.run});
 }
 return outcomes;
}
export const diaryTimingSchema={type:'object',required:['validMinutes','nextReflectionMinutes','windowEndMinutes'],properties:{
 validMinutes:{type:'integer',minimum:1,maximum:43200},nextReflectionMinutes:{type:'integer',minimum:1,maximum:1435},windowEndMinutes:{type:'integer',minimum:6,maximum:1440}
}};
export function validDiaryTiming(t){
 return t&&Number.isInteger(t.validMinutes)&&t.validMinutes>=1&&t.validMinutes<=43200&&Number.isInteger(t.nextReflectionMinutes)&&t.nextReflectionMinutes>=1&&t.nextReflectionMinutes<=1435&&Number.isInteger(t.windowEndMinutes)&&t.windowEndMinutes>=t.nextReflectionMinutes+5&&t.windowEndMinutes<=1440;
}
export function receiveDiary(core,request){
 const {run,sessionId,reflection='',question='',questionQuote='',eventIds=[],observationIds=[]}=request;
 if(!core.config.enabled||!ownsInner(core)||!core.statusSnapshot.sessionIds.includes(sessionId))throw Error('独处未接入当前角色');
 if(typeof reflection!=='string'||reflection.length>1000||typeof question!=='string'||question.length>200||(!reflection.trim()&&!question.trim()))throw Error('请留下本次感受或自己想弄清的问题');
 if(typeof questionQuote!=='string'||questionQuote.length>160||questionQuote&&(!question.trim()||questionQuote.trim().length<2))throw Error('引文需要对应问题，长度为 2 至 160 字');
 if(!Array.isArray(eventIds)||eventIds.length>8)throw Error('最多可引用八个相关事件编号');
 if(!Array.isArray(observationIds)||observationIds.length>8||[...eventIds,...observationIds].some(id=>typeof id!=='string'||!id||id.length>250))throw Error('来源编号无效');
 if(request.timing!==undefined&&!validDiaryTiming(request.timing))throw Error('日记时长无效，复看窗口需比起点至少晚五分钟');
 const identity=[sessionId,run,reflection,eventIds,...(observationIds.length?[observationIds]:[])];
 if(question.trim())identity.push({question:question.trim(),questionQuote});
 const key='inner:'+createHash('sha256').update(JSON.stringify(identity)).digest('hex').slice(0,32);
 core.record.agencyRequests||=[];
 const previous=core.record.agencyRequests.find(x=>x.id===key);
 // 2026-12-08 (外部审查：接收端去重): the key does not hold the actions of the round. The same diary handed in again while it still waits brings what is known of them now
 // (a receipt that has come in since); that replaces what was attached. Once the audit has it, the diary is as it was handed in.
 if(previous){if(previous.status==='queued'&&Array.isArray(request.actions)&&JSON.stringify(request.actions)!==JSON.stringify(previous.actions||[])){previous.actions=request.actions;previous.actionsUpdatedAt=core.now();core.save();return {id:key,status:previous.status,actionsUpdated:true};}return {id:key,status:previous.status};}
 if(core.record.agencyRequests.filter(x=>x.status==='queued').length>=12)throw Error('独处积压，请稍后再处理');
 const observations=structuredClone(core.diaryEvidence(core.record.queue||[],eventIds,observationIds).observations);
 const row={observationIds,observations,id:key,sourceId:sessionId,run,workerId:request.workerId,thread:request.thread,reflection:reflection.trim(),actions:request.actions||[],eventIds:[...new Set(eventIds)],at:core.now(),status:'queued'};
 if(request.timing)row.timing=Object.fromEntries(Object.keys(diaryTimingSchema.properties).map(k=>[k,request.timing[k]]));
 if(question.trim())row.question=question.trim();
 if(questionQuote)row.questionQuote=questionQuote;
 if(request.questionReadingEvidence)row.questionReadingEvidence=request.questionReadingEvidence;
 core.record.agencyRequests=[...core.record.agencyRequests.filter(x=>x.status!=='queued'&&x.status!=='auditing').slice(-75),...core.record.agencyRequests.filter(x=>['queued','auditing'].includes(x.status)),row];
 core.save();return {id:key,status:row.status};
}
// 2026-12-08 (外部审查：主动进行、QQ 回执 → 独处日记): what the agency found out later about the sendings of a round (a platform receipt, a check of an interrupted action).
// A diary of that round that still waits for its audit is audited with the newer list; so is one whose audit is waiting to be tried again. A diary already audited keeps
// what it was audited with: the later rows are only noted beside it (laterActions). Nothing is sent and no model is called here.
export function refreshDiaryActions(core,{sessionId,run,actions}={}){
 if(!core.config.enabled||!ownsInner(core)||!run||!Array.isArray(actions))return {updated:0,later:0};
 const clean=actions.filter(a=>a&&Number.isFinite(a.at)&&typeof a.type==='string').slice(0,200).map(({at,type,detail})=>({at,type,detail:String(detail??'').slice(0,1800)}));
 const key=a=>a.at+'|'+a.type+'|'+a.detail,plain=x=>String(x||'').replace(/^session-/,'');let updated=0,later=0;
 for(const row of core.record.agencyRequests||[]){
  if(row.run!==run||plain(row.sourceId)!==plain(sessionId))continue;
  const had=new Set((row.actions||[]).map(key)),fresh=clean.filter(a=>!had.has(key(a)));if(!fresh.length)continue;
  const attempt=core.record.attempt,retrying=row.status==='auditing'&&attempt?.id===row.id&&attempt.phase==='audit'&&!core.busy&&attempt.input;
  if(row.status==='queued'||retrying){row.actions=clean;row.actionsUpdatedAt=core.now();if(retrying)attempt.input.agencyToolReceipts=clean;updated++;}
  else{const seen=new Set((row.laterActions||[]).map(key)),add=fresh.filter(a=>!seen.has(key(a)));if(add.length){row.laterActions=[...(row.laterActions||[]),...add];row.actionsUpdatedAt=core.now();later++;}}
 }
 if(updated||later)core.save();return {updated,later};
}
export async function tickWithAgency(core,tick,args){
 for(const row of core.record.agencyRequests||[]){
   if(row.status!=='auditing')continue;
   const entry=core.record.entries.find(e=>e.id===row.id),reject=core.record.rejected?.find(e=>e.id===row.id);
   if(entry||reject||core.record.attempt?.id!==row.id){row.status=entry?'reviewed':reject?'rejected':'unconfirmed';row.updatedAt=core.now();delete row.observations;core.save();}
 }
 if(!ownsInner(core))return tick(args);
 if(core.busy)return;
 // Preserve the checkpoint. The core holds unchosen work and resumes only an
 // explicit agency request; existing audit/apply work remains passive processing.
 if(!core.record.attempt&&core.record.configurationError&&String(core.record.error).startsWith('独处模型未完成：')){
   core.record.previousWorkerError=core.record.error;core.record.configurationError=false;core.record.retryAt=0;core.record.error='';core.record.status='waiting';core.save();
 }
 if(core.record.attempt||core.record.agencyReflectionRequested)return tick(args);
 const row=core.record.agencyRequests?.find(x=>x.status==='queued'&&x.sourceId===core.sourceId());
 // 2026-11-19: no diary of hers is waiting and she left reflection without a decision: the background reflects as before.
 if(!row&&agencyLeftOpen(core.dir,'reflection',core.now()))return tick(args);
 if(!row||core.quiet()||core.chatting()||core.record.configurationError||core.record.retryAt>core.now())return;
 if(core.count().reflections>=(core.limits?.().reflections??core.config.maxReflectionsDaily))return;
 // Ingestion can lag behind submission. Fill missing events only from observations
 // already dated at submission; later stages cannot support an earlier diary.
 const byId=new Map(core.record.queue.map(r=>[r.id,r]));
 for(const r of row.observations||[])byId.set(r.id,r);
 const {observations,missingEvents,missingObservations}=core.diaryEvidence([...byId.values()],row.eventIds,row.observationIds||[],row.at);
 const snapshot=core.life.snapshot({sessionId:row.sourceId,purpose:'reflection'});
 const now=core.now();
 // The character already chose and wrote this reflection. The existing audit alone decides effects.
 // 2026-11-26: writtenAt is when she submitted it. A diary written 11-24 21:56 waited until 11-26 13:21 for its audit,
 // which took the audit time as the writing time and refused her "今晚" as a time mismatch.
 core.record.attempt={id:row.id,agencyRun:row.run,phase:'audit',sourceId:row.sourceId,signature:core.signature(),startedAt:now,generatedAt:now,writtenAt:Number.isFinite(row.at)?row.at:now,snapshot,ids:observations.map(x=>x.id),
 input:{observations,missingEvents,missingObservations,previous:[],life:core.statusSnapshot.life,agencyRun:row.run,agencyToolReceipts:row.actions||[],...(row.questionReadingEvidence?{questionReadingEvidence:row.questionReadingEvidence}:{})},
 candidate:{reflection:row.reflection,...(row.question?{question:row.question}:{}),...(row.questionQuote?{questionQuote:row.questionQuote}:{}),feeling:'',intention:'',behaviorHint:'',memoryCandidate:'',shareDecision:'private',action:'none',intentionChanges:[],supersedesIds:[],readingNotes:[],diaryImages:[],...(row.timing||{})}};
 row.status='auditing';core.count().reflections++;core.save();return tick(args);
}
