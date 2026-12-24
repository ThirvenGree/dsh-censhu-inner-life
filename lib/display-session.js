import {acknowledgeSeenAgency} from './timeline.js';
import {createHash,randomUUID} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {StringDecoder} from 'node:string_decoder';
import {registerPrivateSession, isPrivateSession} from './isolation.js';
import {diaryQuestionText} from './diary-question.js';
import {sureText} from './thoughts.js';

export function diaryText(entry) {
  if(entry.displayText)return entry.displayText;
  const at = new Date(entry.at).toLocaleString('zh-CN', {timeZone:'Asia/Shanghai'});
  return [`独处记录 · ${at}（已审核）`, entry.feeling,
    entry.reflection, diaryQuestionText(entry), ...(entry.diaryImages||[]).map((p,i)=>`配图 ${i+1} · ${p.caption}`), ...(entry.readingNotes||[]).map(n=>'读到《'+n.title+'》：'+n.quote+'\n自己的理解：'+n.takeaway+'\n阅读者标注来源：'+n.source), entry.intention ? `接下来的打算：${entry.intention}` : '']
    .filter(Boolean).join('\n\n');
}

export function personalitySnapshot(p){
  if(!p)return null;
  const rows=(p.activeItems||[]).map(x=>({id:x.id,text:x.text,status:x.status,updatedAt:x.updatedAt,expiresAt:x.expiresAt,reason:x.reason})).sort((a,b)=>a.id.localeCompare(b.id));
  const hash=createHash('sha256').update(JSON.stringify({enabled:p.enabled,rows})).digest('hex');
  const date=t=>new Date(t).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'});
  const text=['当前性格 · 已审核的动态倾向','这是同步时仍生效的性格概览；后续以最新概览为准，原有人设继续保留。',
    !p.enabled?'性格发展已关闭，动态倾向当前不生效。':!rows.length?'尚未形成审核通过且当前生效的新性格倾向。':rows.map(x=>`• ${x.text}\n${x.status==='established'?'已形成':'正在形成'} · 更新于 ${date(x.updatedAt)} · 有效至 ${date(x.expiresAt)}${x.reason?'\n形成或更新原因：'+x.reason:''}`).join('\n\n')].join('\n\n');
  return {hash,text};
}

export function installDisplayReadOnly(controller,getId){
 const original=controller.prompt;
 if(typeof original!=='function')throw Error('会话只读接口不可用');
 const wrapped=function(request,...args){if(request.sessionId&&request.sessionId===getId())throw Error('独处展示会话只读，请在正常聊天会话中交流');return original.call(this,request,...args);};
 controller.prompt=wrapped;return()=>{if(controller.prompt===wrapped)controller.prompt=original;};
}
const phaseNames={research:'围绕问题检索经历',researching:'Gemini 正在检索和筛选旧经历',waiting:'等待变化',judging:'Gemini 正在判断是否关注',reflecting:'DSH 正在生成独处记录',auditing:'Gemini 正在审核记录',degraded:'等待恢复',attention:'感知判断',reflect:'独处生成',audit:'来源审核',ready:'已就绪',private:'留给自己',pending:'等待处理',delivered:'已投递分享机会',dispatching:'正在投递',expired:'已过期',uncertain:'不确定',attend:'现在关注',record:'只记下',later:'稍后考虑'};
const label=x=>phaseNames[x]||x||'暂无';
const when=x=>x?new Date(x).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'}):'尚未安排';
// 2026-11-28 (user: "让她的生活会话更易读"): what this session shows is for the person reading it. JSON dumps, ids, the same
// error repeated on every change and one-line-per-tool-step logs made her own words hard to find (one dynamic overview
// was 531k characters). These helpers turn records into short plain lines; what is stored is not changed.
let featureNames={};import('../../dsh-cen-shu-life/lib/gemini-telemetry.js').then(m=>{featureNames=m.features||{};}).catch(()=>{});
export function featureName(f){const p=String(featureNames[f]||f||'').split(' · ');return /^(主动进行|独处|三插件|生活|抖音|B站)$/.test(p[0])&&p[1]?p[0]+' · '+p[1]:p[0];}
export const clipText=(s,n)=>{s=String(s??'').replace(/\s+/g,' ').trim();return s.length>n?s.slice(0,n)+'…':s;};
/** Plain fields as 名：值 (nested values only counted), never raw JSON. */
export function plainFields(o,n=200){if(o==null||o==='')return '暂无';if(typeof o!=='object')return clipText(o,n);const parts=[];for(const [k,v] of Object.entries(o)){if(v==null||v===''||typeof v==='object'&&!Array.isArray(v)&&!Object.keys(v).length)continue;parts.push(k+'：'+(Array.isArray(v)?v.length+' 项':typeof v==='object'?'（略）':clipText(v,60)));}return clipText(parts.join('；'),n)||'暂无';}
export const choiceLine=x=>featureName(x?.feature)+'：'+({proceed:'进行',skip:'不进行 / 暂缓',uncertain:'不确定'}[x?.state]||x?.state||x?.raw||'')+(x?.reason?'（'+clipText(x.reason,70)+'）':'');
const interestLines=i=>[...(i?.items||[]).map(x=>'- '+x.topic+' · '+x.state+(x.pull?'（'+clipText(x.pull,50)+'）':'')),i?.reason?'最近判断：'+clipText(i.reason,120):''].filter(Boolean);
const innerStateLines=s=>{const c=s?.current||s||{};return [c.summary?clipText(c.summary,200):'',(c.states||[]).length?'当下：'+c.states.map(x=>x?.label).filter(Boolean).join('、'):''].filter(Boolean);};
const orNone=list=>list.length?list:['暂无'];
// 梦只按标记展示：这一晚的决定、标题、记得多少、余味和夜间整理，不把梦当成已发生的事。
export function dreamLines(d){if(!d)return '尚无记录';const t=d.tonight,l=d.latest,s=d.sorting;return [(d.enabled?'开启':'关闭')+' · '+({waiting:'等待','no-rest':'今天没有安排休息',deciding:'Gemini 正在决定这一觉有没有梦',auditing:'正在审核梦的来源',degraded:'等待恢复'}[d.status]||d.status)+(d.error?'；'+d.error:''),t?'这一晚（'+t.night+'）：'+({pending:'还没决定',later:'晚些再看',audit:'等待来源审核',dreamt:'做了梦',none:'没有梦',rejected:'梦未通过来源审核',skipped:'已跳过'}[t.status]||t.status)+(t.reason?' — '+t.reason:'')+' · 调用 '+t.calls+' 次 · 材料 '+t.seeds+' 条':'',l?'最近的梦（'+l.night+'，'+({clear:'记得清楚',vague:'只剩片段',forgotten:'醒来想不起来'}[l.remembered]||(typeof l.remembered==='number'?'记得 '+l.remembered+'/100':l.remembered))+(l.caughtUp?'，醒后补记':'')+'）：'+l.title+' — '+l.preview+'\n余味：'+l.residue.feeling+(l.wokeAt?' · 醒于 '+when(l.wokeAt)+' · 余味到 '+when(l.expiresAt):' · 还没醒'):'',s?'夜间整理（'+when(s.at)+'）：连着的 '+s.threads.length+' 项 · 没解决的 '+s.unresolved.length+' 项 · 可以放下的 '+s.fading.length+' 项':'',d.notice||''].filter(Boolean).join('\n');}
export function dynamicSnapshot(v){
 if(!v)return null;
 const data={interests:v.interests,questionRecall:v.questionRecall,thoughts:v.thoughts,modelChoices:v.modelChoices,schedule:v.schedule,innerState:v.innerState,dreams:v.dreams,timing:v.timing,enabled:v.config?.enabled,status:v.status,checkpoint:v.checkpoint,pending:v.pending,recorded:v.recorded,nextAt:v.nextAt,decision:v.lastDecision,attention:v.attentionItems,observations:v.observations,growth:v.personalGrowth,personality:v.personality,deliberation:v.deliberation,entries:v.entries,deliveries:v.deliveries,health:v.health,isolation:v.isolation,initiative:v.initiativeHealth,error:v.error,warning:v.warning,retryAt:v.retryAt,daily:v.daily,recollections:v.recollections,recollectionPlan:v.recollectionPlan,actions:v.actions,worker:v.worker};
 // Polling heartbeat and display health are intentionally excluded.
 const hash=createHash('sha256').update(JSON.stringify(data)).digest('hex');
 const g=v.personalGrowth||{},p=v.personality||{};
 const lines=['## 独处动态概览',`实际运行状态：${v.config?.enabled?'开启':'暂停'} · ${label(v.status)}`,
 `当前阶段：${label(v.checkpoint?.phase)} · 待感知 ${v.pending||0} 项 · 已记下 ${v.recorded||0} 项`,
 v.worker?.model?'独处模型：'+v.worker.model.provider+' / '+v.worker.model.model:'',
 v.lastDecision?'最近关注判断：'+label(v.lastDecision.decision)+' — '+v.lastDecision.reason:'',
 ...((v.attentionItems||[]).map(x=>`- ${x.name}：${label(x.decision)}；${x.reason||''}`)),
 '当前模型节奏：'+plainFields(v.timing),'### 收到的生活变化',...(v.observations||[]).slice(-20).map(x=>`- ${when(x.at)} · ${x.name}${x.stage?'：'+x.stage:''} · ${label(x.state)}${x.reason?'；'+clipText(x.reason,80):''}`),'### 审核与实际联动',...(v.entries||[]).slice(0,15).map(x=>`${when(x.at)} · ${x.feeling||''}\n审核：${x.auditReason||'已通过'}\n${x.intention?'打算：'+x.intention+'\n':''}联动：${x.effects?.applied?'已处理':'待处理'}${x.effects?.error?'；错误：'+x.effects.error:''}\n${x.effects?.result?JSON.stringify(x.effects.result):'无新增联动回执'}\n分享：${label(x.shareState)}${x.shareBlocked?'；'+x.shareBlocked:''}`),
 '### 兴趣变化',...orNone(interestLines(v.interests)),'### 带着问题回忆',plainFields(v.questionRecall),'### 想法范围与变化脉络',...orNone((v.thoughts?.history||[]).slice(-3).map(h=>'- '+when(h.at)+' · '+plainFields(h.choice,80))),'### 对人、事、物的想法',v.thoughts?.lastChoice?'最近选择：'+v.thoughts.lastChoice.decision+' · '+v.thoughts.lastChoice.reason:'尚未形成想法',...(v.thoughts?.active||[]).map(x=>'#### '+x.subject+' · '+x.kind+'（'+sureText(x.certainty)+'）\n'+x.summary+'\n'+x.dimensions.map(d=>'- '+d.label+'：'+d.view+'；影响：'+d.influence).join('\n')+'\n'+x.links.map(l=>'关联 '+l.targetId+'：'+l.relation+'；'+l.influence).join('\n')+'\n来源：'+((x.provenance||[]).map(p=>p.kind+' · '+p.id).join('；')||'主观联想或未标注')),'想法联动：'+plainFields(v.thoughts?.receipt),'### 全插件主动选择', '进行只表示愿意，不代表已执行；不进行/暂缓与不确定保留原结果，工具回执另列。',...(v.modelChoices||[]).slice(0,12).map(x=>'- '+when(x.at)+' · '+choiceLine(x)+(x.category==='review'?'（技术审核，并非角色意愿）':'')+(x.nextMinutes?' · '+x.nextMinutes+' 分钟后再看':'')),'### 想回忆一下',v.lastDecision?.activity==='recall'?'Gemini最近选择回忆：'+(v.lastDecision.recallTopic||'随意回顾')+'；选择不等于已经读完':'目前没有专门选择回忆',...(v.entries||[]).filter(x=>x.recollectionPlan?.activity==='recall').slice(0,5).map(x=>when(x.at)+' · 回忆主题：'+x.recollectionPlan.topic+' · 提供旧日记 '+(x.recallIds?.length||0)+' 条'),...(v.recollections||[]).slice(-15).map(x=>when(x.at)+' · '+(x.status==='read'?'已读取收藏原文':'已查找收藏目录')+' · '+(x.title||x.query||'全部收藏')+' · '+x.count+' 项'),'### 自主行动工具记录',...(v.actions||[]).slice(-10).map(x=>when(x.at)+' · '+x.type+' · '+(x.name||x.callId)+' · '+(x.type==='tool/result'?(x.isError?'工具报告错误':'已收到工具回执，成功与否以原回执为准'):'已请求，尚不代表成功')),'### 动态内在状态',...orNone(innerStateLines(v.innerState)),'### 梦',dreamLines(v.dreams),'### 生活积累',`状态：${label(g.status)}${g.error?'；'+g.error:''}`,...(g.items||[]).map(x=>'- '+x.text+(x.reason?'；'+x.reason:'')),
 '### 当前性格',`状态：${label(p.status)}${p.error?'；'+p.error:''}`,...(p.activeItems||[]).map(x=>'- '+x.text+(x.reason?'；'+x.reason:'')),
 '### 同步回执','生活积累：'+plainFields(g.sync),'性格：'+plainFields(p.sync),
 ...[v.health?.message,v.isolation?.message,v.initiativeHealth?.message].filter(Boolean),
 ...(v.deliveries||[]).slice(-5).map(x=>`分享投递 ${when(x.at)}：${label(x.state)}`),
 v.error?'**运行错误：'+v.error+'**':'',v.warning?'提示：'+v.warning:'',
 `独处调度：${v.schedule?.nextAt?when(v.schedule.nextAt):v.schedule?.label||when(v.nextAt)}${v.schedule?.reason?'；'+v.schedule.reason:''}${v.configurationError?'；需处理账户或配置后手动重试':v.retryAt?'；重试：'+when(v.retryAt):''}`,
 '以上来自插件真实状态及回执；计划、候选和待处理不代表已经执行。'];
 return{hash,text:lines.filter(Boolean).join('\n\n')};
}
// Persist every meaningful transition at the write boundary, including short stages
// that would disappear between UI polls. This is operational telemetry, not model reasoning.
//
// 2026-11-22 (user): the journal had grown to about 600 MiB and every change rewrote all of it. Each of its 500 rows
// carried a whole copy of the state (about 1.5 MB, most of it the thoughts record) that was only ever used to compare
// the newest row with the next change; the text shown on the page was a few kilobytes of each row.
// Now (user: "最好不用限制大小", so nothing is trimmed):
//  - process-journal.jsonl: one line per row (id, hash, time, the text shown), only ever appended to. It keeps every
//    row; there is no cap on rows or on size.
//  - process-journal-state.json: what is needed for comparing with the next change. Since the second pass this is a
//    mark of the newest state (digests per section, ids, a few plain values), not a copy of it.
//  - in memory only the newest rows are held (the display works from those, as before); the file keeps them all, and
//    starting up reads only its tail.
//  - an old process-journal.json is carried over once: all its rows go into the new file, then it is renamed
//    (process-journal.full-<time>.json), not deleted.
const WINDOW=500,BIG=64*1024*1024;
const slimRow=r=>({id:r.id,hash:r.hash,at:r.at,reviewedAt:r.reviewedAt??r.at,displayText:r.displayText});
// What is kept of a state for comparing with the next one (second pass the same day): after the first fix each change
// still wrote the whole state again, about 2 MiB a time. The notes only ask "did this section change" and read a few
// plain values, so a digest per section, the ids and those values are enough: a few kilobytes.
const digestOf=v=>v===undefined?'u':createHash('sha1').update(JSON.stringify(v)).digest('hex').slice(0,16);
const SECTIONS=['decision','dreams','innerState','growth','personality','thoughts','questionRecall','modelChoices','recollections','actions','worker','deliveries'];
export function compactState(s){
 if(!s||typeof s!=='object')return null;
 return {status:s.status,phase:s.phase,pending:s.pending,recorded:s.recorded,error:!!s.error,errorDigest:s.error?digestOf(s.error):'',observations:(s.observations||[]).map(x=>({id:x.id})),entries:(s.entries||[]).map(x=>({id:x.id,d:digestOf(x)})),
  sig:{...Object.fromEntries(SECTIONS.map(k=>[k,digestOf(s[k])])),interestsItems:digestOf(s.interests?.items)}};
}
const usable=r=>r&&typeof r.id==='string'&&typeof r.hash==='string'&&Number.isFinite(r.at)&&typeof r.displayText==='string';
/** The newest `count` rows of a line file, reading backwards from its end. A line that is not valid JSON is skipped. */
export function tailRows(file,count=WINDOW){
 let size;try{size=fs.statSync(file).size;}catch(e){if(e.code==='ENOENT')return [];throw e;}
 if(!size)return [];
 const fd=fs.openSync(file,'r'),chunks=[];let pos=size,lines=0;
 try{while(pos>0&&lines<=count){const n=Math.min(4<<20,pos);pos-=n;const b=Buffer.allocUnsafe(n);fs.readSync(fd,b,0,n,pos);chunks.unshift(b);for(const c of b)if(c===10)lines++;}}finally{fs.closeSync(fd);}
 const parts=Buffer.concat(chunks).toString('utf8').split('\n');if(pos>0)parts.shift();
 const rows=[];for(const p of parts){if(!p.trim())continue;try{const r=JSON.parse(p);if(usable(r))rows.push(r);}catch{/* a torn line */}}
 return rows.slice(-count);
}
/** Reads an old journal (a pretty-printed array, one row over many lines) row by row without ever holding the file as one
 * string, handing each row to `each`. Returns how many rows could not be read. */
export function eachOldRow(file,each){
 const fd=fs.openSync(file,'r'),buf=Buffer.allocUnsafe(8<<20),dec=new StringDecoder('utf8');let rest='',cur=null,bad=0;
 const line=l=>{if(cur===null){if(l==='  {')cur=['{'];return;}if(l==='  },'||l==='  }'){cur.push('}');try{each(JSON.parse(cur.join('\n')));}catch{bad++;}cur=null;return;}cur.push(l);};
 try{for(;;){const n=fs.readSync(fd,buf,0,buf.length,null);if(!n)break;const parts=(rest+dec.write(buf.subarray(0,n))).split('\n');rest=parts.pop();if(rest.length>BIG)throw Error('旧进程记录不是逐行排版的，无法分段读取');for(const p of parts)line(p.endsWith('\r')?p.slice(0,-1):p);}
  rest+=dec.end();if(rest)line(rest.endsWith('\r')?rest.slice(0,-1):rest);}finally{fs.closeSync(fd);}
 return bad;
}
export class ProcessJournal {
 constructor(dir,{log=()=>{},big=BIG}={}){
  this.dir=dir;this.file=path.join(dir,'process-journal.jsonl');this.stateFile=path.join(dir,'process-journal-state.json');this.oldFile=path.join(dir,'process-journal.json');
  this.rows=[];this.lastState=null;this.log=log;this.big=big;this.migration=null;
  try{this.carryOver();}catch(e){this.migration={error:String(e.message).slice(0,200)};try{log('旧进程记录未能迁移，原文件保持不动：'+this.migration.error);}catch{}}
  try{this.endLine();this.rows=tailRows(this.file,WINDOW).map(slimRow);}catch(e){this.rows=[];try{log('进程记录读取失败：'+String(e.message).slice(0,200));}catch{}}
  // the saved state belongs to the newest row; if it does not (a write was cut short) the next change is compared with nothing
  if(!this.lastState)try{const saved=JSON.parse(fs.readFileSync(this.stateFile,'utf8'));if(saved&&saved.hash===this.rows.at(-1)?.hash)this.lastState=saved.mark??compactState(saved.state)??null; /* saved.state: the whole copy written by the first version of this fix */}catch{/* none yet */}
  this.last=this.rows.at(-1)?.hash;
 }
 /** A line cut short by a crash must not swallow the next row: make sure the file ends with a line break. */
 endLine(){let size;try{size=fs.statSync(this.file).size;}catch{return;}if(!size)return;const fd=fs.openSync(this.file,'r'),b=Buffer.alloc(1);try{fs.readSync(fd,b,0,1,size-1);}finally{fs.closeSync(fd);}if(b[0]!==10)fs.appendFileSync(this.file,'\n');}
 /** Once: every row of an old process-journal.json goes into the new file (text and all), the newest state is kept, and the
  * old file is renamed, not deleted. Nothing is done while the new file already has rows, so a second start changes nothing. */
 carryOver(){
  let size;try{size=fs.statSync(this.oldFile).size;}catch(e){if(e.code==='ENOENT')return;throw e;}
  let started=false;try{started=fs.statSync(this.file).size>0;}catch{/* no new file yet */}
  let rows=0,bad=0,lastState=null,lastHash='';
  if(!started){
   const part=this.file+'.'+process.pid+'.part';fs.mkdirSync(this.dir,{recursive:true});const out=fs.openSync(part,'w');
   const take=r=>{if(!usable(r)){bad++;return;}fs.writeSync(out,JSON.stringify(slimRow(r))+'\n');rows++;lastState=r.state??null;lastHash=r.hash;};
   try{if(size>this.big)bad+=eachOldRow(this.oldFile,take);else{const all=JSON.parse(fs.readFileSync(this.oldFile,'utf8'));if(!Array.isArray(all))throw Error('旧进程记录不是列表');all.forEach(take);}}
   catch(e){fs.closeSync(out);fs.rmSync(part,{force:true});throw e;}
   fs.closeSync(out);fs.renameSync(part,this.file);
   if(lastState!==null&&lastHash){this.lastState=compactState(lastState);this.saveState(lastHash,this.lastState);}
  }
  const kept=path.join(this.dir,'process-journal.full-'+Date.now()+'.json');fs.renameSync(this.oldFile,kept);
  this.migration={rows,bad,from:size,kept:path.basename(kept),skipped:started};
  try{this.log('旧进程记录已迁移：'+rows+' 行'+(bad?'（另有 '+bad+' 行读不出）':'')+'；原文件 '+Math.round(size/1048576)+' MiB 改名保留为 '+path.basename(kept));}catch{}
 }
 saveState(hash,mark){const tmp=this.stateFile+'.'+process.pid+'.tmp';fs.writeFileSync(tmp,JSON.stringify({hash,mark}));fs.renameSync(tmp,this.stateFile);}
 capture(v){
 const state=JSON.parse(JSON.stringify({interests:v.interests,questionRecall:v.questionRecall,thoughts:v.thoughts,modelChoices:v.modelChoices,innerState:v.innerState,dreams:v.dreams?{status:v.dreams.status,error:v.dreams.error,tonight:v.dreams.tonight,latest:v.dreams.latest?{id:v.dreams.latest.id,title:v.dreams.latest.title,remembered:v.dreams.latest.remembered,wokeAt:v.dreams.latest.wokeAt}:null,sortingAt:v.dreams.sorting?.at||0}:null,enabled:v.config?.enabled,status:v.status,phase:v.checkpoint?.phase,runId:v.checkpoint?.id,pending:v.pending,recorded:v.recorded,observations:v.observations,decision:v.lastDecision,recollections:v.recollections,recollectionPlan:v.recollectionPlan,actions:v.actions,worker:v.worker,entries:(v.entries||[]).map(x=>({id:x.id,reviewedAt:x.reviewedAt,effects:x.effects,shareState:x.shareState,shareBlocked:x.shareBlocked})),growth:{status:v.personalGrowth?.status,error:v.personalGrowth?.error,sync:v.personalGrowth?.sync,items:v.personalGrowth?.items},personality:{status:v.personality?.status,error:v.personality?.error,sync:v.personality?.sync,items:v.personality?.activeItems},error:v.error,retryAt:v.retryAt,configurationError:v.configurationError,deliveries:v.deliveries}));
 const hash=createHash('sha256').update(JSON.stringify(state)).digest('hex');if(hash===this.last)return;
 const old=this.lastState,cur=compactState(state),changed=k=>(old?old.sig?.[k]:'u')!==cur.sig[k],at=Date.now(),notes=[];
 if(!old||old.status!==state.status||old.phase!==state.phase)notes.push(`阶段：${label(state.status)} / ${label(state.phase)}`);
 if(!old||old.pending!==state.pending||old.recorded!==state.recorded)notes.push(`待感知 ${state.pending||0} 项；已记下 ${state.recorded||0} 项`);
 for(const x of state.observations||[])if(!old?.observations?.some(y=>y.id===x.id))notes.push('收到变化：'+x.name+(x.stage?'；'+x.stage:''));
 if(state.decision&&changed('decision'))notes.push('关注判断：'+label(state.decision.decision)+'；'+state.decision.reason);
 for(const x of state.entries){const prev=old?.entries?.find(y=>y.id===x.id);if(prev?.d!==digestOf(x))notes.push(`记录：审核${x.reviewedAt?'已通过':'未确认'}；联动${x.effects?.applied?'已处理':'待处理'}${x.effects?.error?'；'+x.effects.error:''}；分享${label(x.shareState)}${x.shareBlocked?'；'+x.shareBlocked:''}${x.effects?.result?'\n实际回执：'+JSON.stringify(x.effects.result):''}`);}
 if(changed('dreams'))notes.push('梦：'+dreamLines(v.dreams));
 if(changed('innerState'))notes.push('动态内在状态：'+(innerStateLines(state.innerState).join('；')||'暂无'));
 for(const [key,title]of [['growth','生活积累'],['personality','性格发展']])if(changed(key))notes.push(title+'：'+label(state[key].status)+(state[key].error?'；'+state[key].error:'')+'；当前 '+(state[key].items?.length||0)+' 项；同步回执 '+plainFields(state[key].sync,100));
 if(changed('interestsItems'))notes.push('兴趣更新：'+(state.interests?.items||[]).map(x=>x.topic+' · '+x.state).join('、'));
 if(changed('thoughts'))notes.push('想法更新：'+(state.thoughts?.lastChoice?.decision||state.thoughts?.status)+' · '+(state.thoughts?.lastChoice?.reason||state.thoughts?.error||''));
 if(changed('questionRecall'))notes.push('问题回忆：'+plainFields(state.questionRecall?.last,120));
 if(changed('modelChoices'))notes.push('跨插件主动选择：'+((state.modelChoices||[]).slice(0,5).map(choiceLine).join('；')||'暂无'));
 if(changed('recollections'))notes.push('私人收藏回顾：'+((state.recollections||[]).slice(-4).map(x=>clipText((x.title||x.query||'全部收藏')+' · '+(x.status==='read'?'已读取':'已查找')+' '+(x.count??''),60)).join('；')||'暂无'));
 if(changed('actions'))notes.push('自主工具记录：'+((state.actions||[]).slice(-6).map(x=>(x.name||'工具')+(x.type==='tool/result'?(x.isError?' 报错':' 有回执'):' 已请求')).join('；')||'暂无'));
 if(state.worker&&changed('worker'))notes.push('独处执行：'+(state.worker.model?.provider||'')+' / '+(state.worker.model?.model||'')+'；'+(state.worker.failed?'本次失败':state.worker.turns?'已返回正文':'等待正文'));
 if(state.error){if(!old||old.errorDigest!==digestOf(state.error))notes.push('错误：'+state.error+(state.configurationError?'；账户或配置问题，处理后点击重试':state.retryAt?'；重试时间 '+when(state.retryAt):''));}else if(old?.error)notes.push('旧错误已清除，等待后续执行结果确认恢复。');
 if(changed('deliveries'))for(const d of (state.deliveries||[]).slice(-3))notes.push('分享投递：'+when(d.at)+' · '+label(d.state));
 if(!notes.length){this.last=hash;return;}
 const row={id:'process:'+at+':'+hash.slice(0,12),hash,at,reviewedAt:at,displayText:'**运行记录** · '+when(at)+'\n\n'+notes.join('\n\n')};
 // one line added to the end of the file; nothing already written is touched or dropped. Only the list held in memory
 // is kept to the newest rows.
 fs.mkdirSync(path.dirname(this.file),{recursive:true});fs.appendFileSync(this.file,JSON.stringify(row)+'\n');
 this.rows.push(row);if(this.rows.length>WINDOW)this.rows=this.rows.slice(-WINDOW);this.lastState=cur;this.last=hash;
 this.saveState(hash,cur);
 }
}


const safeError=e=>String(e?.message||e).replace(/AIza[\w-]+|sk-[\w-]+/g,'[已隐藏凭据]').slice(0,500);
export function geminiPurpose(feature,input={}){const audit=Object.hasOwn(input||{},'candidate');return ({'inner-state':'内在状态、复杂度与矛盾感判断','inner-dream':audit?'梦与夜间整理的来源审核':'这一觉有没有梦、梦见什么','inner-core':audit?'独处日记来源审核':'生活变化关注判断','inner-deliberation':input?.purpose==='share'?'是否分享的判断':'上下文与表达筛选','inner-personal-growth':audit?'生活积累审核':'生活积累生成','inner-personality':audit?'性格变化审核':'性格发展判断','inner-host':'独处诊断审核'})[feature]||'独处辅助判断';}
export function geminiInputSummary(input={}){return Object.entries(input||{}).map(([k,v])=>k+': '+(Array.isArray(v)?v.length+' 项':v&&typeof v==='object'?Object.keys(v).length+' 个字段':typeof v==='string'?v.length+' 字':'已提供')).join('；');}
export function geminiResultSummary(v){if(!v||typeof v!=='object')return '已返回结果，等待原插件校验。';const out=[];for(const k of ['decision','valid','reason','confidence','importance','remember','newFeeling'])if(v[k]!==undefined)out.push(k+'：'+String(v[k]).slice(0,500));for(const k of ['approvedIndices','changes','observationDecisions','selectedIds','focusIds'])if(Array.isArray(v[k]))out.push(k+'：'+v[k].length+' 项');return out.join('\n\n')||'结构化结果已返回（'+Object.keys(v).join('、')+'），等待原插件校验。';}

// Use the native agent loop; replay reviewed text locally without a provider call.
// Global delivery crosses isolated LLM scopes; the exact active session AND message
// capability are still required, so ordinary dialogue always follows next().
export function completedDisplaySources(events){
  const completed=[];let sources=[],answered=false;
  for(const event of events){
    if(event.type==='turn/start'){sources=[];answered=false;}
    if(event.type==='user/message'&&event.data?.source?.displayEntryId)sources.push(event.data.source);
    if(event.type==='assistant/message')answered=true;
    if(event.type==='turn/end'){
      if(answered&&event.data?.reason?.kind==='completed')completed.push(...sources);
      sources=[];answered=false;
    }
  }
  return completed;
}
export class DisplaySession {
  constructor(ctx,dir){this.ctx=ctx;this.dir=dir;this.health={ready:false,message:'尚未同步'};this.active=new Map();this.serial=Promise.resolve();this.pendingRuns=0;
    ctx.effect(()=>ctx.on('llm/stream',(options,next)=>{
      const row=this.active.get(options.sessionId);
      if(!row){
        const last=(options.messages||[]).findLast(m=>m.role==='user'&&m.source?.kind!=='runtime-context');
        if(last&&/^(inner-display:|inner-gemini:)/.test(last.id||'')){
          let id;try{id=JSON.parse(fs.readFileSync(path.join(this.dir,'display-session.json'),'utf8')).sessionId;}catch{}
          if(id===options.sessionId)throw Error('本地展示请求的执行实例已失效，拒绝转交外部模型；将由新实例重新同步');
        }
        return next();
      }
      const marker=options.messages?.some(m=>m.id===row.messageId);
      if(!marker)throw Error('独处展示请求缺少来源标记，拒绝调用外部模型');
      row.intercepted=true;this.lastIntercept={at:Date.now(),sessionId:options.sessionId,messageId:row.messageId,kind:row.run?'plugin-model':'local-replay'};
      return (async function*(){
        yield {type:'block-start',index:0,blockType:'text'};
        let text=row.text;yield {type:'text-delta',index:0,text};
        if(row.run){const started=Date.now();let tail;
          try{row.result=await row.run();row.completed=true;tail='\n\n**Gemini 请求已返回** · '+((Date.now()-started)/1000).toFixed(1)+' 秒\n\n'+geminiResultSummary(row.result)+'\n\n返回值已交回原插件流程，是否采用及后续联动以审核和写回回执为准。';}
          catch(e){row.error=e;tail='\n\n**Gemini 请求失败** · '+((Date.now()-started)/1000).toFixed(1)+' 秒\n\n'+safeError(e);}
          text+=tail;yield {type:'text-delta',index:0,text:tail};
        }
        yield {type:'block-end',index:0,block:{type:'text',text}};yield {type:'finish',reason:{kind:'stop'}};
      })();
    },{prepend:true,global:true}));
  }
  localAssembly(agent,sessionId,job){
    // This is an authenticated local replay, not a role/model turn. Running the
    // role enrichment chain here can request another display turn and deadlock
    // behind itself. The existing registrations/permissions remain untouched.
    return agent.ctx?.on('system-prompt/assemble',(assembly,_context,next)=>{
      if(this.active.get(sessionId)!==job)return next();
      return Promise.resolve({...assembly,sections:[],contexts:[],tools:[]});
    },{prepend:true})||(()=>{});
  }
  // 2026-11-19: the agency plugin's rounds run in this same session. Every inner-life Gemini call used to take the
  // session for a whole display turn, queued one after another, so once background upkeep was busy the agency found
  // the session busy (or the display queue non-empty) on every 20-second check: on 11-19 its retry waited 4 minutes.
  // Now the agency says it wants the session (wantLifeTurn); for the next minute the display yields: queued Gemini
  // calls still run, just without a display turn (as they already did during an agency turn), and snapshot syncs wait.
  // A display turn already in the session is never cut off; the claim only waits for that one to finish.
  wantLifeTurn(sessionId,now=Date.now()){
    let meta;try{meta=JSON.parse(fs.readFileSync(path.join(this.dir,'display-session.json'),'utf8'));}catch{return null;}
    const bare=x=>String(x||'').replace(/^session-/,'');
    if(!sessionId||!meta.sessionId||bare(sessionId)!==bare(meta.sessionId))return null;
    this.agencyWantsUntil=now+60000;
    // busy: a display turn (or another life turn) is in the session right now; it finishes on its own.
    return {busy:this.active.size>0||!!this.lifeTurn};
  }
  yielding(now=Date.now()){return !!this.lifeTurn||this.agencyWantsUntil>now;}
  claimLifeTurn(sessionId,notify){
    const meta=JSON.parse(fs.readFileSync(path.join(this.dir,'display-session.json'),'utf8'));
    // Queued Gemini calls re-check yielding() before taking the session, so only a display turn already in it blocks.
    if(!sessionId||sessionId!==meta.sessionId||this.lifeTurn||this.active.size)return null;
    const token={notify};this.lifeTurn=token;this.agencyWantsUntil=0;
    return ()=>{if(this.lifeTurn===token)this.lifeTurn=null;};
  }
  assertCurrent(){if(this.disposed)throw Error('独处展示实例已卸载，旧任务不会重新发起回合');}
  dispose(){this.disposed=true;}
  enqueue(fn){this.assertCurrent();this.queued=(this.queued||0)+1;const task=this.serial.catch(()=>{}).then(()=>{this.assertCurrent();return fn();}).finally(()=>this.queued--);this.serial=task.catch(()=>{});return task;}
  sync(...args){if(this.disposed||this.pendingRuns||this.yielding())return Promise.resolve();return this.enqueue(()=>this.yielding()?undefined:this.syncSnapshot(...args));}
  /** The call itself, without a display turn: reported to the agency round when one is running. */
  async runDirect(feature,input,signal,run){
    const notify=this.lifeTurn?.notify,purpose=geminiPurpose(feature,input);
    signal?.throwIfAborted();notify?.('Gemini 开始',purpose);
    try{const result=await run();notify?.('Gemini 已返回',purpose+' · '+geminiResultSummary(result));return result;}
    catch(e){notify?.('Gemini 失败',purpose+' · '+safeError(e));throw e;}
  }
  async runGemini({feature,input,signal},run){
    this.assertCurrent();
    // A nested model call must not wait for the very agent turn that requested it.
    if(this.yielding())return this.runDirect(feature,input,signal,run);
    this.pendingRuns++;
    try{return await this.enqueue(async()=>{
      if(this.yielding())return this.runDirect(feature,input,signal,run);
      signal?.throwIfAborted();
      const meta=JSON.parse(fs.readFileSync(path.join(this.dir,'display-session.json'),'utf8')),sessionId=meta.sessionId;
      if(!sessionId)throw Error('独处执行会话未设置');if(!isPrivateSession(sessionId))registerPrivateSession(sessionId);
      const resolved=await this.ctx.get('sessionController').resolveAgent(sessionId);if(resolved?.error)throw Error('独处执行会话无法恢复');const agent=resolved.agent||resolved;
      await agent.whenIdle();this.assertCurrent();signal?.throwIfAborted();
      if(this.yielding())return this.runDirect(feature,input,signal,run);
      const requestId=randomUUID(),messageId='inner-gemini:'+requestId,purpose=geminiPurpose(feature,input),startedAt=Date.now();
      const info={requestId,feature,purpose,startedAt,status:'running',inputs:geminiInputSummary(input)};
      const persist=()=>{const file=path.join(this.dir,'gemini-executions.json');let rows=[];try{rows=JSON.parse(fs.readFileSync(file,'utf8'));}catch{}rows=rows.filter(x=>x.requestId!==requestId);rows.push(info);fs.mkdirSync(this.dir,{recursive:true});fs.writeFileSync(file,JSON.stringify(rows.slice(-300),null,2));};
      const job={messageId,intercepted:false,text:'## Gemini · '+purpose+'\n\n请求编号：'+requestId+'\n\n开始时间：'+when(startedAt)+'\n\n输入范围：'+info.inputs+'\n\n**正在执行插件内的真实请求…**',run:async()=>{persist();try{const result=await run();Object.assign(info,{status:'success',endedAt:Date.now(),summary:geminiResultSummary(result)});persist();return result;}catch(e){Object.assign(info,{status:'error',endedAt:Date.now(),error:safeError(e),httpStatus:e.httpStatus||e.status||null});persist();throw e;}}};
      this.active.set(sessionId,job);const offAssembly=this.localAssembly(agent,sessionId,job);
      try{
        await agent.followup({id:messageId,role:'user',source:{kind:'censhu-inner-life',executionRequestId:requestId,feature},content:[{type:'text',text:'插件实际执行请求：'+purpose+'；请求编号 '+requestId+'。由原插件发起，在本轮执行真实 Gemini 调用；不是青枔来信，也不是历史结果同步。'}]});
        await agent.whenIdle();if(!job.intercepted)throw Error('执行会话未接管请求，未自动补发');if(job.error)throw job.error;if(!job.completed)throw Error('Gemini执行未完成');return job.result;
      }finally{offAssembly();this.active.delete(sessionId);}
    });}finally{this.pendingRuns--;}
  }
  async syncSnapshot(entries,personality,view,progress=[]) {
    this.assertCurrent();
    const file=path.join(this.dir,'display-session.json');if(!fs.existsSync(file))return;
    const {sessionId}=JSON.parse(fs.readFileSync(file,'utf8'));if(!sessionId)return;
    if(!isPrivateSession(sessionId))registerPrivateSession(sessionId);
    const resolved=await this.ctx.get('sessionController').resolveAgent(sessionId);if(resolved?.error)throw Error('展示会话无法恢复');const agent=resolved.agent||resolved;
    this.assertCurrent();if(agent.status!=='idle'||this.yielding())return;
    const events=agent.session.snapshotEvents();
    const completed=completedDisplaySources(events);
    const seen=new Set(completed.map(source=>source.displayEntryId));
    acknowledgeSeenAgency(path.dirname(this.dir),seen);
    let row=[...progress,...entries].filter(e=>e.id&&e.reviewedAt&&Number.isFinite(e.at)&&!seen.has(e.id)).sort((a,b)=>(a.reviewedAt-b.reviewedAt)||(a.at-b.at))[0];
    const snapshot=personalitySnapshot(personality);
    const last=completed.filter(source=>source.personalityHash).at(-1)?.personalityHash;
    if(!row&&snapshot&&snapshot.hash!==last)row={id:'personality:'+snapshot.hash+':'+events.length,at:Date.now(),reviewedAt:Date.now(),displayText:snapshot.text,personalityHash:snapshot.hash};
    const dynamic=dynamicSnapshot(view);
    const previous=completed.filter(source=>source.dynamicHash).at(-1);
    if(!row&&dynamic&&dynamic.hash!==previous?.dynamicHash&&(!previous?.dynamicAt||Date.now()-previous.dynamicAt>=60000))row={id:'dynamic:'+dynamic.hash+':'+events.length,at:Date.now(),reviewedAt:Date.now(),displayText:dynamic.text,dynamicHash:dynamic.hash};
    if(!row){this.health={ready:true,message:'原生会话已同步',sessionId,at:Date.now()};return;}
    const messageId='inner-display:'+row.id,job={messageId,text:diaryText(row),intercepted:false};this.active.set(sessionId,job);const offAssembly=this.localAssembly(agent,sessionId,job);
    try{
      await agent.followup({id:messageId,role:'user',source:{kind:'censhu-inner-life',displayEntryId:row.id,...(row.dynamicHash?{dynamicHash:row.dynamicHash,dynamicAt:row.at}:{}),...(row.personalityHash?{personalityHash:row.personalityHash}:{})},content:[{type:'text',text:(row.id.startsWith('process:agency:')?'主动进行 · ':row.id.startsWith('process:')?'运行记录 · ':row.dynamicHash?'动态概览 · ':row.personalityHash?'性格概览 · ':'独处记录 · ')+new Date(row.at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})+(row.id.startsWith('process:')||row.dynamicHash?'（插件记录）':'（插件记录，非青枔来信）')},...(row.processImages||row.diaryImages||[]).map(p=>({type:'image',attachment:p.attachment}))]});
      await agent.whenIdle();if(!job.intercepted)throw Error('记录同步未经过本地回放，请检查会话运行状态');
      this.health={ready:true,message:'已通过原生会话流程同步，无额外模型调用',sessionId,entryId:row.id,at:Date.now()};
    }finally{offAssembly();this.active.delete(sessionId);}
  }
}
