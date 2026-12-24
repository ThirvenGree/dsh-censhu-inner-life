import {roots} from './source-roots.js';
// 2026-11-26: the audit is told, in local words, when the diary was written and when it is being reviewed.
const localTime=ms=>new Date(ms).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',weekday:'short',hour:'2-digit',minute:'2-digit',hour12:false});
import {recoverComponent} from './component-recovery.js';
import {owner as agencyOwner} from './censhu-control.mjs';
import {QuestionRecall} from './question-recall.js';
import {choiceFeed} from './choice-feed.js';
import {Thoughts} from './thoughts.js';
import {mergeThoughtViews} from './thought-views.js';
import {InnerState} from './inner-state.js';
import {Dreams,nightNote} from './dream.js';
import {Personality} from './personality.js';
import {PersonalGrowth} from './personal-growth.js';
import {InnerDeliberation} from './deliberation.js';
import {attentionPlan,applyAttentionPlan} from './attention-plan.js';
import {chanceInput,settleChances} from './world-chances.js';   // 2026-12-08: what changed around her unseen, as a chance to perceive
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {observationBatch,episodes,reflectionCatalog,selectedIds} from './reflections.js';
import {attentionPrompt,attentionSchema,auditPrompt,auditSchema} from './prompts.js';
import {agencyLeftOpen} from './agency-open.js';
export const defaults={enabled:true,autonomousTools:true,thoughtsEnabled:true,maxThoughtsDaily:48,mergeSeconds:120,minimumMinutes:20,maxJudgmentsDaily:12,maxReflectionsDaily:6,maxDeliberationsDaily:96,queueLimit:500,queueHours:48,chatQuietMinutes:10,moodDailyLimit:6,dimensionDailyLimit:12,quietStart:2,quietEnd:6,shareEnabled:true,memoryEnabled:true,moodEnabled:true,personalGrowthEnabled:true,personalityEnabled:true,innerStateEnabled:true,maxInnerStatesDaily:96,dreamEnabled:true,maxDreamCallsNightly:12};
const clean=(text,max)=>typeof text==='string'&&text.length<=max&&!/AIza[\w-]{12}|sk-[\w-]{12}|gh[pous]_[\w]{12}/.test(text);
// Per-event receipts are carried by selected observations; omit unrelated history from model input.
const modelMood=mood=>mood?{qualitative:true,mixedMood:mood.mixedMood,reason:mood.reason,updatedAt:mood.updatedAt}:null;
const same=(a,b)=>String(a||'').replace(/^session-/,'')===String(b||'').replace(/^session-/,'');
const gapWarning='生活变化记录存在缺口，请检查停机期间记录；已保留可恢复部分';
export function validateConfig(value){const c={...defaults,...value};for(const k of ['enabled','thoughtsEnabled','autonomousTools','shareEnabled','memoryEnabled','moodEnabled','personalGrowthEnabled','personalityEnabled','innerStateEnabled','dreamEnabled'])if(typeof c[k]!=='boolean')throw Error(k+'须为布尔值');for(const[k,min,max]of [['maxThoughtsDaily',1,500],['maxInnerStatesDaily',1,500],['maxDreamCallsNightly',1,24],['mergeSeconds',10,1800],['minimumMinutes',5,1440],['maxJudgmentsDaily',1,48],['maxReflectionsDaily',1,24],['maxDeliberationsDaily',1,500],['queueLimit',50,2000],['queueHours',1,168],['chatQuietMinutes',1,120],['moodDailyLimit',0,6],['dimensionDailyLimit',0,12],['quietStart',0,23],['quietEnd',0,23]])if(!Number.isInteger(c[k])||c[k]<min||c[k]>max)throw Error(k+'超出范围');return c;}
// 2026-11-09: only these diary fields may reach the stored record; anything else the model writes is dropped.
const reflectionFields=['feeling','reflection','intention','question','questionQuote','behaviorHint','memoryCandidate','shareDecision','action','validMinutes','nextReflectionMinutes','windowEndMinutes','supersedesIds','diaryImages','readingNotes'];
export function validateReflection(value){if(!value||typeof value!=='object')throw Error('独处记录须为JSON');for(const[k,max]of [['feeling',200],['reflection',300],['intention',200],['behaviorHint',200],['memoryCandidate',200]])if(!clean(value[k],max))throw Error('独处内容无效：'+k);/* 2026-11-22: a round may leave only a question of her own, with the line that raised it */for(const[k,max]of [['question',200],['questionQuote',160]])if(value[k]!=null&&!clean(value[k],max))throw Error('独处内容无效：'+k);if(!['private','later','offer','uncertain'].includes(value.shareDecision)||!['none','draw','read','remember','recall'].includes(value.action))throw Error('独处决定无效');if(!Number.isInteger(value.validMinutes)||value.validMinutes<1||value.validMinutes>1440)throw Error('独处有效期无效');validateTiming({delayMinutes:value.nextReflectionMinutes,windowEndMinutes:value.windowEndMinutes});if(value.supersedesIds!==undefined&&(!Array.isArray(value.supersedesIds)||value.supersedesIds.length>10||value.supersedesIds.some(x=>typeof x!=='string')))throw Error('替代记录编号无效');const changes=[],errors=value.intentionChanges!==undefined&&!Array.isArray(value.intentionChanges)?['意向调整不是数组']:[],seen=new Set();for(const change of (Array.isArray(value.intentionChanges)?value.intentionChanges:[]).slice(0,6)){if(!change||typeof change.id!=='string'||!/^intention:[a-z0-9-]{1,80}$/i.test(change.id)||seen.has(change.id)||!['lower','raise','cancel'].includes(change.action)||!Number.isFinite(change.priority)||change.priority<0||change.priority>2||change.action==='cancel'&&change.priority!==0||!clean(change.reason,160)||!change.reason.trim()){errors.push('意向调整格式无效或重复');continue;}seen.add(change.id);changes.push({id:change.id,action:change.action,priority:change.priority,reason:change.reason});}return structuredClone({...Object.fromEntries(reflectionFields.filter(k=>value[k]!==undefined).map(k=>[k,value[k]])),intentionChanges:changes,intentionChangeErrors:errors});}
import {diaryTimingSchema,validDiaryTiming} from './inner-agency.js';
import {diaryQuestionFields,questionSource} from './diary-question.js';
export function validateTiming(value){if(!Number.isInteger(value.delayMinutes)||value.delayMinutes<1||value.delayMinutes>1435||!Number.isInteger(value.windowEndMinutes)||value.windowEndMinutes<value.delayMinutes+5||value.windowEndMinutes>1440)throw Error('思考时间窗口无效');return value;}
import {preserveDiaryImages} from './diary-images.js';
import {Interests} from './interests.js';
import {entropyRandom, uniformIndex} from './entropy-link.js';
import {drawAttentionPlan, overallAfterDraw} from './attention-plan.js';   // 2026-12-07: per-item attention drawn from the model's chances
import {drawActivity, validActivityChances} from './activity-draw.js';   // 2026-12-07: chances from the model, the draw from the shared source   // 2026-12-06: quantum ⊕ OS → BLAKE3 → ChaCha20, unbiased draws
export class InnerLife {
  diaryEvidence(rows,eventIds,observationIds=[],at=this.now()){
    const events=new Set(eventIds),exact=new Set(observationIds);
    const eligible=rows.filter(r=>r.at<=at&&(events.has(r.data?.eventId)||exact.has(r.id))).sort((a,b)=>b.at-a.at);
    const chosen=new Map();
    for(const r of eligible)if(exact.has(r.id))chosen.set(r.id,r);
    for(const id of events){const row=eligible.find(r=>r.data?.eventId===id);if(row)chosen.set(row.id,row);}
    for(const row of eligible){if(chosen.size>=16)break;chosen.set(row.id,row);}
    const observations=[...chosen.values()].sort((a,b)=>a.at-b.at);
    return {observations,missingEvents:[...events].filter(id=>!observations.some(r=>r.data?.eventId===id)),missingObservations:[...exact].filter(id=>!chosen.has(id))};
  }
  constructor({dir,life,reflect,now=Date.now,random=entropyRandom}){
    this.dir=dir;this.life=life;this.reflect=reflect;this.now=now;this.random=random;fs.mkdirSync(dir,{recursive:true});this.config=validateConfig(this.read('config.json',defaults));
    this.record=this.read('state.json',{version:1,cursor:0,queue:[],entries:[],daily:{},lastJudgmentAt:0,nextAt:now()+30*60000,receipts:{},deliveries:[]});
    if(this.record.version!==1||!Array.isArray(this.record.queue)||!Array.isArray(this.record.entries))throw Error('独处状态协议不兼容');
    // Reconstruct legacy links only when the original observation is still identifiable.
    const originals=new Map(this.record.queue.map(row=>[row.id,row]));
    let migrated=false;
    for(const entry of this.record.entries){
      if(entry.sourceGroups?.length||!entry.evidenceIds?.length)continue;
      const sources=entry.evidenceIds.map(id=>originals.get(id));
      if(sources.some(row=>!row))continue;
      entry.sourceGroups=[...new Set(sources.flatMap(row=>roots(row,'observation')))];migrated=true;
    }
    if(migrated)this.write('state.json',this.record);
    // A persisted in-flight lease is retried from its observations; no side effect has been acknowledged yet.
    this.record.status=this.record.configurationError?'degraded':this.record.attempt?.phase?'recovering':'waiting';this.deliberation=new InnerDeliberation(this);this.personalGrowth=new PersonalGrowth(this);this.personality=new Personality(this);this.innerState=new InnerState(this);this.thoughts=new Thoughts(this);this.dreams=new Dreams(this);this.interests=new Interests(this);this.questionRecall=new QuestionRecall(this);this.questionRecall.retain(this.record.entries);this.save();
  }
  read(name,fallback){const file=path.join(this.dir,name);try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch(e){if(e.code==='ENOENT')return structuredClone(fallback);throw Error('独处文件无法读取：'+name);}}
  write(name,value){const file=path.join(this.dir,name),tmp=file+'.tmp';fs.writeFileSync(tmp,JSON.stringify(value,null,2));fs.renameSync(tmp,file);}
  save(){const fingerprint=JSON.stringify(this.record);if(fingerprint===this.lastSaved)return;this.write('state.json',this.record);this.lastSaved=fingerprint;}
  configure(value){this.config=validateConfig({...this.config,...value});this.write('config.json',this.config);return this.config;}
  date(){return new Intl.DateTimeFormat('en-CA',{timeZone:this.statusSnapshot?.timezone||'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(this.now());}
  // 2026-11-09: rest window and daily counts come from the life plugin's Gemini rhythm plan; config values only apply when no valid plan exists.
  timed(key,fallback){const v=this.life.timing?.(key,fallback);return typeof v==='number'&&Number.isFinite(v)?v:fallback;}
  quietWindow(){return {start:this.timed('innerQuietStartHour',this.config.quietStart),end:this.timed('innerQuietEndHour',this.config.quietEnd)};}
  quiet(){const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:this.statusSnapshot?.timezone||'Asia/Shanghai',hour:'numeric',minute:'numeric',hourCycle:'h23'}).formatToParts(this.now()).map(x=>[x.type,x.value])),h=Number(p.hour)+Number(p.minute)/60,{start:a,end:b}=this.quietWindow();return a===b?false:a<b?h>=a&&h<b:h>=a||h<b;}
  limits(){const n=v=>Math.max(0,Math.floor(v));return {judgments:n(this.timed('innerJudgmentsDaily',this.config.maxJudgmentsDaily)),reflections:n(this.timed('innerReflectionsDaily',this.config.maxReflectionsDaily))};}
  count(){const day=this.date();this.record.daily[day]||={judgments:0,reflections:0};this.record.daily=Object.fromEntries(Object.entries(this.record.daily).slice(-14));return this.record.daily[day];}
  signature(){return JSON.stringify({memoryEnabled:this.config.memoryEnabled,moodEnabled:this.config.moodEnabled});}
  sourceId(){const primary=this.statusSnapshot?.primarySessionId;if(primary&&this.statusSnapshot.sessionIds.some(x=>same(x,primary)))return primary;const recent=this.statusSnapshot?.activity?.sessionId;return this.statusSnapshot?.sessionIds.find(x=>same(x,recent))||this.statusSnapshot?.sessionIds[0];}
  expireQueue(){if(this.record.attempt?.startedAt+this.config.queueHours*3600000<=this.now()){delete this.record.attempt;this.record.warning='过期的独处候选已清理';}for(const row of this.record.queue){if(row.state==='pending'&&(row.kind==='conversation'||row.at+this.config.queueHours*3600000<=this.now()))Object.assign(row,{state:'recorded',processedAt:this.now(),reason:row.kind==='conversation'?'聊天改用近期快照':'待感知记录已过期'});}}
  chatting(){return this.now()-(this.statusSnapshot?.activity?.at||0)<(this.life.timing?.('innerChatQuietMinutes',this.config.chatQuietMinutes)??this.config.chatQuietMinutes)*60000;}
  ingest(){
    this.expireQueue();
    if(this.life.contract!=='censhu.life-integration'||this.life.version!==2)throw Error('生活接口需要升级至v2');
    const status=this.life.status();this.statusSnapshot=status;if(!status.enabled||!status.sessionIds?.length)throw Error('岑舒生活未启用或未绑定会话');
    let source=this.life.changesSince(this.record.cursor);if(source.contract!=='censhu.life-changes'||source.version!==1||!Array.isArray(source.items))throw Error('生活变化协议不兼容');
    if(this.record.cursor>source.cursor||this.record.sourceGeneration&&source.generation&&this.record.sourceGeneration!==source.generation){this.record.warning='生活变化流已重建，重新读取可用记录；旧待感知项仍保留';this.record.cursor=0;source=this.life.changesSince(0);}if(source.generation)this.record.sourceGeneration=source.generation;
    // 2026-11-09: a real gap stays visible for a day, then the notice clears itself.
    if(source.gap){this.record.warning=gapWarning;this.record.gapWarningAt=this.now();}else if(this.record.warning===gapWarning&&this.now()-(this.record.gapWarningAt||0)>=86400000){delete this.record.warning;delete this.record.gapWarningAt;}
    let count=0;for(const row of source.items){if(row.kind==='conversation'||(row.kind==='world-offscreen'&&row.data?.herKnows!==true)||row.at+this.config.queueHours*3600000<=this.now()){this.record.cursor=row.sequence;continue;}const prior=this.record.queue.find(x=>x.id===row.id);
      if(prior&&['douyin-watch','bili-watch'].includes(row.kind)&&row.sequence>prior.sequence){if(this.record.attempt?.ids?.includes(row.id))break;Object.assign(prior,row,{state:'pending',receivedAt:this.now()});this.record.cursor=row.sequence;continue;}
      if(this.record.queue.filter(x=>!['done','recorded'].includes(x.state)).length>=this.config.queueLimit){this.record.warning='待感知队列已满，暂缓接收；游标保留在未读取位置';break;}
      if(!this.record.queue.some(x=>x.id===row.id)){this.record.queue.push({...row,state:'pending',receivedAt:this.now()});count++;}this.record.cursor=row.sequence;
    }
    if(!source.items.length)this.record.cursor=source.cursor;
    // The bridge interface stays encapsulated in the life plugin. Snapshots supplement, not replace, the durable event stream.
    const mood=status.mood?.ok?{mood:status.mood.mood,dims:status.mood.dims,mixedMood:status.mood.mixedMood||null,at:status.mood.updatedAt}:null,prior=this.record.moodBaseline;
    if(mood){const delta=prior?mood.mood-prior.mood:0,dims=Object.fromEntries(Object.entries(mood.dims||{}).map(([k,v])=>[k,v-(prior?.dims?.[k]||0)]));
      if(prior&&!(status.mood.lastLifeInfluence?.at>=prior.at&&status.mood.lastLifeInfluence?.ids?.some(x=>(String(x).startsWith('inner:')||status.innerMoodIds?.includes(x))))&&!this.chatting()&&(delta!==0||Object.values(dims).some(v=>v!==0)||mixedMoodSignature(mood.mixedMood)!==mixedMoodSignature(prior.mixedMood))){const pending=this.record.queue.find(x=>x.kind==='mood'&&x.state==='pending'&&!this.record.attempt?.ids.includes(x.id));if(pending){const before=pending.data.before;pending.data={before,after:mood,delta:mood.mood-before.mood,dims:Object.fromEntries(Object.entries(mood.dims||{}).map(([k,v])=>[k,v-(before.dims?.[k]||0)])),alreadyApplied:true};}else this.enqueue('mood:'+mood.at+':'+mixedMoodSignature(mood.mixedMood),'mood',{before:prior,after:mood,delta,dims,alreadyApplied:true});this.record.moodBaseline=mood;}else this.record.moodBaseline=mood;
    }
    for(const row of status.drawing?.items||[]){if(!['ready','prepared'].includes(row.status)||row.eventExpiresAt<=this.now())continue;this.enqueue('drawing:'+row.eventId+':'+row.status,'inspiration',{eventId:row.eventId,idea:row.idea,status:row.status,sharingOwner:'drawing-inspiration',alreadyShared:false});}
    const drawingIds=new Set([...(status.drawing?.items||[]).map(x=>x.eventId),...(status.events||[]).filter(x=>x.templateId==='drawing-inspiration').map(x=>x.id)]);for(const item of this.record.queue)if(drawingIds.has(item.data?.eventId))item.data.sharingOwner='drawing-inspiration';
    const pending=this.record.queue.filter(x=>!['done','recorded'].includes(x.state)),completed=this.record.queue.filter(x=>['done','recorded'].includes(x.state)&&this.now()-(x.processedAt||x.at)<7*86400000).slice(-500);this.record.queue=[...pending,...completed].sort((a,b)=>a.at-b.at);this.save();return count;
  }
  worldChances(sessionId){try{return this.life.worldChances?.({sessionId})||[];}catch{return [];}}
  enqueue(id,kind,data){if(this.record.queue.some(x=>x.id===id))return false;if(this.record.queue.filter(x=>!['done','recorded'].includes(x.state)).length>=this.config.queueLimit)return false;this.record.queue.push({id,kind,data,at:this.now(),receivedAt:this.now(),state:'pending'});return true;}
  due(force=false){if(!this.config.enabled||this.disposed||this.busy||this.quiet()||this.chatting()||this.record.configurationError)return false;if(this.now()<(this.record.retryAt||0))return false;if(this.record.attempt?.phase)return true;const c=this.count(),limit=this.limits();if(c.judgments>=limit.judgments||c.reflections>=limit.reflections)return false;if(this.now()-this.record.lastJudgmentAt<(this.life.timing?.('innerMinimumMinutes',this.config.minimumMinutes)??this.config.minimumMinutes)*60000)return false;
    const queue=this.record.queue.filter(x=>x.state==='pending');if(force)return true;const eligible=queue.filter(x=>!(x.revisitAt>this.now()));if(this.record.deferredUntil>this.now()&&!eligible.some(x=>x.receivedAt>this.record.lastJudgmentAt))return false;if(eligible.some(x=>this.now()-x.receivedAt>=(this.life.timing?.('innerMergeSeconds',this.config.mergeSeconds)??this.config.mergeSeconds)*1000))return true;return this.now()>=this.record.nextAt;
  }
  // 2026-11-17: a focus left by the life plugin's 节奏复核 (real time + her day) goes into the next attention round once.
  takeScheduleFocus(){const f=this.record.scheduleFocus;if(!f)return {};delete this.record.scheduleFocus;return {scheduleFocus:{text:f.text,note:'节奏复核看了真实时间和她这一天的情况后留下的提示，可参考也可不用'}};}
  schedule(value){validateTiming(value);const lo=Math.max((this.life.timing?.('innerMinimumMinutes',this.config.minimumMinutes)??this.config.minimumMinutes),value.delayMinutes),hi=Math.max(lo+5,value.windowEndMinutes),at=this.now()+Math.floor((lo+(hi-lo)*Math.max(0,Math.min(.999999,this.random())))*60000);this.record.nextAt=at;return at;}
  requestAgencyReflection(request){
    if(this.disposed||!this.config.enabled)throw Error('独处不可用');
    const attempt=this.record.attempt;
    if(attempt){
      if(['audit','apply'].includes(attempt.phase))return {status:'已有审核任务'};
      attempt.agencyRequest=request;
    }else if(!this.record.agencyReflectionRequested)this.record.agencyReflectionRequested=request;
    this.save();return {status:attempt?'queued-resume':'queued'};
  }
  async tick({force=false,ingested=false}={}){
    if(this.busy)return this.busy;if(this.disposed||!this.config.enabled)return;
    try{if(!ingested)this.ingest();this.record.health={ready:true,message:'生活接口 v2 已连接'};}catch(error){this.record.health={ready:false,message:error.message};this.save();return;}
    // Perception and existing review/apply work continue, but a new voluntary
    // reflection must be chosen by agency. Do not start a competing actor.
    if(agencyOwner(this.sourceId())&&!this.record.agencyReflectionRequested&&!this.record.attempt?.agencyRequest&&!['audit','apply'].includes(this.record.attempt?.phase)&&!force&&!agencyLeftOpen(this.dir,'reflection',this.now()))return;
    if(!this.due(force||!!this.record.agencyReflectionRequested))return;
    this.busy=this.process().finally(()=>{this.busy=null;});return this.busy;
  }
  async process(){
    const signature=this.signature(),sourceId=this.sourceId();
    if(this.record.attempt&&(!this.record.attempt.phase||this.record.attempt.signature!==signature||this.record.attempt.sourceId!==sourceId)){delete this.record.attempt;this.record.warning='设定或绑定已变化，旧候选未采用，原始变化仍保留';}
    let attempt=this.record.attempt;
    // 2026-11-24 (audit): a saved task from before the change is checked the same way when it is picked up again.
    if(attempt?.input){const merged=mergeThoughtViews(attempt.input);if(merged!==attempt.input){attempt.input=merged;this.save();}}
    if(!attempt){
      const queue=observationBatch(this.record.queue,80,this.now()),catalog=reflectionCatalog(this.record.entries,this.now());
      attempt={id:'inner:'+randomUUID(),phase:'attention',ids:queue.map(x=>x.id),sourceId,signature,startedAt:this.now(),input:{...this.takeScheduleFocus(),autonomousTools:this.config.autonomousTools,interests:this.interests?.active()||[],thoughts:this.thoughts?.active()||[],innerState:this.innerState?.active(),night:this.dreams?.night()||undefined,observations:queue.map(({id,at,kind,data})=>({id,at,kind,data})),episodes:episodes(queue),recentConversation:this.statusSnapshot.activity?.recent||[],life:this.statusSnapshot.life,weather:this.statusSnapshot.weather,eventContext:this.life.attentionContext?.({sessionId:sourceId,eventIds:[...new Set(queue.map(x=>x.data?.eventId).filter(Boolean))]})||null,mood:modelMood(this.statusSnapshot.mood),lifeIntentions:this.statusSnapshot.intentions||[],previous:catalog.slice(-4),reflectionCatalog:catalog,now:this.now()}};
      attempt.input=mergeThoughtViews(attempt.input); // her thoughts once: lib/thought-views.js
      // 2026-12-08: what has changed where she is and she has not noticed goes to the judge only, beside the observations (lib/world-chances.js)
      {const chances=chanceInput(this.worldChances(sourceId),this.record.chanceRevisit,this.now());if(chances.length){attempt.chances=chances;attempt.input.worldChances=chances.map(({id,at,data})=>({id,at,data}));}}
      // 2026-12-03: an older page of her diary comes to mind by lot, beside what is new
      {const old=(this.record.entries||[]).filter(x=>x.at<this.now()-7*86400000&&(x.feeling||x.reflection));if(old.length>2){const x=old[uniformIndex(old.length,()=>(this.random||entropyRandom)())];attempt.input.drawn={说明:'程序抽到、她这会儿正好想起的一篇旧日记；想顺着它想、拿它和现在比，或者放过，都可以。',日期:new Date(x.at+8*3600000).toISOString().slice(0,10),内容:[x.feeling,x.reflection].filter(Boolean).join(' ').slice(0,400)};}}
      if(this.record.agencyReflectionRequested){attempt.agencyRequest=this.record.agencyReflectionRequested;delete this.record.agencyReflectionRequested;}
      this.record.attempt=attempt;this.save();
    }
    const active=()=>!this.disposed&&this.config.enabled&&signature===this.signature()&&this.life.status().sessionIds?.some(x=>same(x,sourceId));
    try{
      if(attempt.phase==='attention'){
        if(this.count().judgments>=this.limits().judgments)return;
        if(this.life.attentionContext)attempt.input.eventContext=this.life.attentionContext({sessionId:sourceId,eventIds:[...new Set(attempt.input.observations.map(x=>x.data?.eventId).filter(Boolean))]});
        this.record.status='judging';this.record.lastJudgmentAt=this.now();this.count().judgments++;this.save();
        const decision=await this.life.judge(attentionPrompt+(attempt.input.night?nightNote:''),attentionSchema,attempt.input,{feature:'inner-core',callTimeoutMs:180000/* 2026-11-24 (user: 放宽): the limit starts when its turn in the queue comes, 180 s like the other inner-life calls; it was 60 s counted from joining the queue */,temperature:.8,maxOutputTokens:16000});if(!active())return;
        if(!['attend','later','record','uncertain'].includes(decision?.decision)||!clean(decision.reason,200))throw Error('注意判断格式无效');if(decision.activity!==undefined&&!['experience','recall','browse','uncertain'].includes(decision.activity)||decision.recallTopic!==undefined&&!clean(decision.recallTopic,160)||!validActivityChances(decision.activityChances))throw Error('回忆选择格式无效');const proposed=attentionPlan(decision.observationDecisions,new Set([...attempt.ids,...(attempt.chances||[]).map(x=>x.id)]));if(proposed?.some(x=>x.decision==='attend')&&decision.decision!=='attend')throw Error('逐项关注与总决定不一致');let plan=drawAttentionPlan(proposed,this.random);/* 2026-12-07: each item drawn from the model's chances (lib/attention-plan.js) */if(plan?.some(x=>x.drawn)){const overall=overallAfterDraw(decision.decision,proposed,plan);decision.attentionDraw={leaning:decision.decision,decision:overall,items:plan.filter(x=>x.drawn).map(x=>({id:x.id,leaning:x.leaning,chances:x.chances,drawn:x.decision}))};decision.decision=overall;}this.schedule(decision);/* 2026-12-08: a chance drawn attend or record is known to her from now and becomes an observation; one she missed stays as it was */if(attempt.chances){if(plan){const done=settleChances({plan,chances:attempt.chances,life:this.life,sessionId:sourceId,now:this.now(),revisit:this.record.chanceRevisit||{}});const had=plan.some(x=>x.decision==='attend');plan=done.plan;this.record.chanceRevisit=done.revisit;if(had&&decision.decision==='attend'&&!plan.some(x=>x.decision==='attend')&&proposed.some(x=>x.decision==='attend')){/* what she would have attended is no longer there to see */decision.decision=done.missed||plan.some(x=>['later','uncertain'].includes(x.decision))?'later':'record';if(decision.attentionDraw)decision.attentionDraw.decision=decision.decision;}for(const row of done.rows)if(!this.record.queue.some(x=>x.id===row.id)){this.record.queue.push(row);attempt.ids.push(row.id);attempt.input.observations.push({id:row.id,at:row.at,kind:row.kind,data:row.data});}if(done.rows.length||done.missed)decision.worldChances={noticed:done.rows.map(r=>r.data.name),missed:done.missed};}delete attempt.chances;delete attempt.input.worldChances;}if(plan)applyAttentionPlan(this.record.queue,plan,this.now());this.record.lastDecision={...decision,at:this.now()};
        if(decision.decision==='record'){if(!plan)for(const row of this.record.queue.filter(x=>attempt.ids.includes(x.id)))Object.assign(row,{state:'recorded',processedAt:this.now(),reason:decision.reason});delete this.record.attempt;}
        else if(decision.decision==='later'||decision.decision==='uncertain'){this.record.deferredUntil=plan?0:this.record.nextAt;delete this.record.attempt;}
        else {
          const drawn=drawActivity(decision,{autonomousTools:this.config.autonomousTools,random:this.random});if(drawn.chances)this.record.lastDecision.activityDraw={leaning:decision.activity||'',chances:drawn.chances,activity:drawn.activity,...(drawn.also?{also:drawn.also}:{}),drawn:drawn.drawn};
          const focus=selectedIds(plan?plan.filter(x=>x.decision==='attend').map(x=>x.id):decision.focusIds,new Set(attempt.ids),{fallback:attempt.ids,label:'反思焦点'}),recall=selectedIds(decision.recallIds,new Set(attempt.input.reflectionCatalog.map(x=>x.id)),{fallback:[drawn.activity,...(drawn.also||[])].includes('recall')?attempt.input.previous.map(x=>x.id):[],limit:8,label:'回忆'});
          // 2026-12-06 (an outside review, checked; user: 按核对后的改): with nothing chosen to recall, the last four diaries went in whole
          // and the next one was written over them (the same seven characters in four entries). Now only what she felt and meant then.
          attempt.input.recentBriefly=attempt.input.reflectionCatalog.slice(-4).map(x=>({id:x.id,at:x.at,feeling:x.feeling,intention:x.intention}));
          attempt.input.recollectionPlan={activity:drawn.activity,...(drawn.also?{also:drawn.also}:{}),topic:decision.recallTopic||'',reason:decision.reason,selectedDiaryIds:recall};attempt.ids=focus;attempt.input.observations=attempt.input.observations.filter(x=>focus.includes(x.id));attempt.input.episodes=episodes(attempt.input.observations);attempt.input.previous=attempt.input.reflectionCatalog.filter(x=>recall.includes(x.id));delete attempt.input.reflectionCatalog;attempt.input.questions=decision.questions||[];if(!Array.isArray(attempt.input.questions)||attempt.input.questions.length>3||attempt.input.questions.some(q=>!clean(q,160)))throw Error('回忆问题格式无效');attempt.decision=decision;attempt.phase=attempt.input.questions.length?'research':'reflect';
        }this.save();
      }
      if(this.record.attempt&&attempt.phase==='research'){this.record.status='researching';this.save();attempt.input.recalledSources=await this.questionRecall.run(attempt);if(!active())return;attempt.phase='reflect';this.save();}
      if(this.record.attempt&&attempt.phase==='reflect'){
        this.statusSnapshot=this.life.status();if(this.chatting()){this.record.status='waiting';this.save();return;}
        if(this.count().reflections>=this.limits().reflections)return;
        this.record.status='reflecting';attempt.reflectionDay=this.date();this.count().reflections++;this.save();
        attempt.snapshot ||= this.life.snapshot({sessionId:sourceId,purpose:'reflection'});this.save();
        const proposed=await this.reflect({runId:attempt.id,sourceId,input:{...attempt.input,context:attempt.snapshot.context,memories:attempt.snapshot.memories,lifeIntentions:attempt.snapshot.lifeIntentions||[]},previous:attempt.input.previous});if(!active())return;try{attempt.candidate=validateReflection(proposed);
          if(proposed.questionReadingEvidence)attempt.input.questionReadingEvidence=proposed.questionReadingEvidence;
          const allowed=new Set(attempt.input.previous.filter(x=>x.active).map(x=>x.id));const skipped=(attempt.candidate.supersedesIds||[]).filter(id=>!allowed.has(id));attempt.candidate.supersedesIds=(attempt.candidate.supersedesIds||[]).filter(id=>allowed.has(id));if(skipped.length){attempt.candidate.supersedesErrors=skipped.map(id=>'跳过已过期或不在本轮有效记录中的替代编号：'+id);this.record.warning='已跳过 '+skipped.length+' 个无效替代编号，独处内容继续审核';}}catch(error){delete this.record.attempt;throw error;}attempt.generatedAt=this.now();
        const value=attempt.candidate;
        if(['feeling','reflection','intention','behaviorHint','memoryCandidate'].every(k=>!value[k].trim())&&!String(value.question||'').trim()&&value.action==='none'&&value.shareDecision==='private'&&!value.intentionChanges.length&&!value.diaryImages?.length){
          for(const item of this.record.queue.filter(x=>attempt.ids.includes(x.id)))Object.assign(item,{state:'done',processedAt:this.now(),quiet:true});
          this.record.lastQuiet={at:this.now(),evidenceIds:attempt.ids};this.schedule({delayMinutes:value.nextReflectionMinutes,windowEndMinutes:value.windowEndMinutes});delete this.record.attempt;
        }else attempt.phase='audit';this.save();
      }
      if(this.record.attempt&&attempt.phase==='audit'){
        this.statusSnapshot=this.life.status();if(this.chatting()){this.record.status='waiting';this.save();return;}
        this.record.status='auditing';this.save();const input=attempt.input,value=attempt.candidate,snapshot=attempt.snapshot;
        // Agency submits its diary before the audit-time memory snapshot exists.
        const source=value.question?.trim()?questionSource(input,value.questionQuote,attempt.agencyRun?[]:snapshot.memories):null;
        if(source)value.questionSource=source;
        else {delete value.questionQuote;delete value.questionSource;}
        const current=this.life.status();input.observations=input.observations.map(x=>({...x,data:{...x.data,...(current.moodAccounting?.[x.data?.eventId]||{})}}));input.mood=modelMood(current.mood);
        const needsTiming=attempt.agencyRun&&!validDiaryTiming(value);
        const reviewSchema=needsTiming?{...auditSchema,required:[...auditSchema.required,'timing'],properties:{...auditSchema.properties,timing:diaryTimingSchema}}:auditSchema;
        const reviewPrompt=needsTiming?auditPrompt+' 主动提交时没有指定时间。按日记内容、状态和她营造的空当决定 timing：这篇记录保持当前意义的 validMinutes（1至43200），下次独处考虑的起点 nextReflectionMinutes（1至1435）和至少晚五分钟的窗口末尾 windowEndMinutes（不超过1440）。仅决定再考虑的时机。':auditPrompt;
        const audit=await this.life.judge(reviewPrompt,reviewSchema,{...input,memories:snapshot.memories,lifeIntentions:snapshot.lifeIntentions||[],currentLifeIntentions:current.intentions||[],actions:(this.record.actions||[]).filter(x=>x.runId===attempt.id),candidate:value,candidateGeneratedAt:attempt.writtenAt||attempt.generatedAt||attempt.startedAt,candidateWritten:localTime(attempt.writtenAt||attempt.generatedAt||attempt.startedAt),reviewedAt:this.now(),reviewedTime:localTime(this.now())},{feature:'inner-core',callTimeoutMs:180000/* 2026-11-24 (user: 放宽): see the attention call above; the diary audit timed out in a busy queue on 11-21, 11-22 and 11-24 */,temperature:0,maxOutputTokens:1800});if(!active())return;
        if(audit?.valid!==true){this.record.rejected||=[];this.record.rejected.push({id:attempt.id,at:this.now(),reason:String(audit?.reason||'不确定').slice(0,200)});this.record.rejected=this.record.rejected.slice(-20);delete this.record.attempt;throw Error('独处记录未通过来源核验：'+String(audit?.reason||'不确定').slice(0,200));}
        const supersedes=selectedIds(value.supersedesIds,new Set(input.previous.filter(x=>x.active).map(x=>x.id)),{limit:10,label:'替代记录'});
        if(needsTiming){
          if(!validDiaryTiming(audit.timing))throw Error('独处日记时间判断未完成，等待重试');
          for(const k of Object.keys(diaryTimingSchema.properties))value[k]=audit.timing[k];
        }
        const generatedAt=attempt.generatedAt||attempt.startedAt,expiresAt=generatedAt+value.validMinutes*60000;const row={id:attempt.id,recollectionPlan:input.recollectionPlan||null,actions:(this.record.actions||[]).filter(x=>x.runId===attempt.id),...value,diaryImages:preserveDiaryImages(this.dir,value.diaryImages),supersedesIds:expiresAt>this.now()?supersedes:[],at:generatedAt,reviewedAt:this.now(),expiresAt,sourceGroups:[...new Set(input.observations.flatMap(r=>roots(r,'observation')))],evidenceIds:attempt.ids,recallIds:input.previous.map(x=>x.id),sourceId,importance:Number.isInteger(audit.importance)?Math.max(0,Math.min(100,audit.importance)):0,auditReason:String(audit.reason||'').slice(0,200),effects:{},shareState:value.shareDecision==='offer'?(expiresAt>this.now()?'pending':'expired'):'private'};
        const permitted=new Set(Array.isArray(audit.approvedIntentionIds)?audit.approvedIntentionIds:[]),known=new Map((snapshot.lifeIntentions||[]).map(item=>[item.id,item]));
        row.intentionChanges=expiresAt>this.now()?(value.intentionChanges||[]).filter(change=>permitted.has(change.id)&&known.has(change.id)).map(change=>({...change,generatedAt:known.get(change.id).generatedAt,expectedRevision:known.get(change.id).revision||0})):[];
        row.intentionChangeErrors=[...(value.intentionChangeErrors||[]),...(value.intentionChanges||[]).filter(change=>!permitted.has(change.id)||!known.has(change.id)).map(change=>'未通过审核或不在本轮意向快照：'+change.id)];
        const lifeSources=input.observations.filter(x=>/^event-(start|stage|end)$/.test(x.kind)&&x.data?.eventId);
        row.eventIds=[...new Set(lifeSources.map(x=>x.data.eventId))];
        const evidenceText=lifeSources.flatMap(x=>[x.data.name,x.data.stageText]).filter(x=>typeof x==='string').join('\n');
        if(this.config.memoryEnabled&&audit.remember===true&&Number.isInteger(audit.importance)&&audit.importance>=0&&audit.importance<=100&&clean(audit.memoryText,200)&&audit.memoryText.trim()&&clean(audit.evidence,1000)&&audit.evidence.length>=4&&evidenceText.includes(audit.evidence))row.memory={text:audit.memoryText,quote:audit.evidence,importance:audit.importance,eventIds:lifeSources.map(x=>x.data.eventId)};
        // Drawing has one sharing owner. Reflection can enrich feelings, never offer the same picture again.
        if(input.observations.some(x=>x.data?.sharingOwner==='drawing-inspiration'||x.data?.templateId==='drawing-inspiration')){row.shareState='private';row.shareDecision='private';row.shareBlocked='画画灵感由原分享通道负责';}
        const used=new Set(this.record.moodEventIds||[]),origins=[...new Set(lifeSources.filter(x=>x.data.moodAdmission==='admitted').map(x=>x.data.eventId))],origin=audit.eventId||(origins.length===1?origins[0]:null);
        if(expiresAt>this.now()&&this.config.moodEnabled&&audit.newFeeling===true&&clean(audit.reason,200)&&origins.includes(origin)&&!used.has(origin)&&clean(audit.reflectionEvidence,300)&&audit.reflectionEvidence.trim().length>=4&&[value.feeling,value.reflection].some(text=>text.includes(audit.reflectionEvidence))&&clean(audit.distinctReason,200)&&audit.distinctReason.trim()){
          row.mood={qualitative:true,confidence:audit.confidence,reason:audit.distinctReason,eventId:origin,reflectionEvidence:audit.reflectionEvidence,distinctReason:audit.distinctReason};
          this.record.moodEventIds=[...used,origin].slice(-5000);
        }
        if(row.actions.some(x=>x.type==='tool/call'&&/qq_(?:send|reply)|qzone.*(?:publish|post)|publish.*qzone/.test(x.name||''))){row.shareState='private';row.shareBlocked='本轮已直接尝试对外分享，不再自动投递第二次；结果以原工具回执为准';}
        row.moodAudit={newFeeling:audit.newFeeling===true,eventId:origin||null,reflectionEvidence:audit.reflectionEvidence||'',distinctReason:audit.distinctReason||'',decision:row.mood?'proposed':(audit.newFeeling!==true?'no-new-feeling':!origins.includes(origin)?'source-not-admitted':'evidence-or-budget-rejected')};
        // 2026-11-08: a diary that passed review reaches the mood once, even when it is not tied to one life event.
        // Excluded: diaries caused only by a mood change (feedback loop), recollections of old diaries, and events refused by the daily mood limit.
        // 2026-11-09: diaries written by agency carry only a reflection and may have no observation of their own.
        // 2026-12-07 (用户：处理新感受的问题): two diaries since 11-08 never reached the mood — one whose review finished after its window,
        // one written while just thinking with nothing new observed. What she felt was still felt: the window only says how long the diary
        // stays current. Only a diary caused by nothing but a mood change stays out (feedback loop). It now says when it was written and
        // which events it is about, so the mood judgment can tell an old matter from a new feeling about it.
        if(!row.mood&&this.config.moodEnabled&&(value.feeling.trim()||value.reflection.trim())&&(attempt.agencyRun||!input.observations.length||input.observations.some(x=>x.kind!=='mood'))&&!lifeSources.some(x=>x.data.moodAdmission==='daily-limit'))row.mood={qualitative:true,diary:true,feeling:(value.feeling.trim()?value.feeling:value.reflection).slice(0,600),writtenAt:generatedAt,about:[...new Set(lifeSources.map(x=>String(x.data.name||'').slice(0,40)).filter(Boolean))].slice(0,3)};
        for(const prior of this.record.entries.filter(x=>row.supersedesIds.includes(x.id))){prior.supersededAt=this.now();prior.supersededBy=row.id;if(prior.shareState==='pending')prior.shareState='superseded';}
        this.record.entries.push(row);this.questionRecall.retain(this.record.entries);this.record.entries=this.record.entries.slice(-200);for(const item of this.record.queue.filter(x=>attempt.ids.includes(x.id)))Object.assign(item,{state:'done',processedAt:this.now(),entryId:row.id});
        this.schedule({delayMinutes:value.nextReflectionMinutes,windowEndMinutes:value.windowEndMinutes});this.record.deferredUntil=0;delete this.record.attempt;this.save();await this.applyEffects(row);
      }
      this.record.status='waiting';this.record.failures=0;this.record.retryAt=0;this.record.error='';this.save();
    }catch(error){if(this.disposed)return;if(error.code==='INNER_BUSY'){const day=this.record.daily[attempt.reflectionDay];if(day)day.reflections=Math.max(0,day.reflections-1);this.record.retryAt=this.now()+30000;this.record.status='waiting';this.save();return;}if(error.code==='INNER_SESSION_IDENTITY'){const day=this.record.daily[attempt.reflectionDay];if(day)day.reflections=Math.max(0,day.reflections-1);this.record.configurationError=true;this.record.status='degraded';this.record.error=error.message;this.save();return;}if(error.code==='INNER_OUTPUT_FORMAT')delete this.record.attempt;this.record.failures=(this.record.failures||0)+(error.paused?0:1);const status=Number(error.httpStatus||error.status);this.record.configurationError=!error.paused&&status>=400&&status<500&&![408,429].includes(status);this.record.retryAt=Number(error.retryAt)||this.now()+[15,60,360][Math.min(2,this.record.failures-1)]*60000;this.record.status='degraded';this.record.error=String(error.message).slice(0,400);this.save();}finally{if(!this.disposed&&!active()){this.record.status='waiting';delete this.record.attempt;this.save();}}
  }
  async applyEffects(row){
    if(row.effects.applied)return;
    if(!row.memory&&!row.mood&&!row.intentionChanges?.length){row.effects.applied=true;this.save();return;}
    try{
      // Freeze the delivery payload so retries cannot change an already accepted operation.
      row.effects.request||={sessionId:row.sourceId,id:row.id,
        ...(this.life.capabilities?.independentEffects===1?{effectsProtocol:1,expiresAt:row.expiresAt}:{}),
        ...(row.intentionChanges?.length?{intentionChanges:row.intentionChanges}:{}),
        ...(row.memory&&this.config.memoryEnabled?{memory:row.memory}:{}),
        ...(row.mood&&this.config.moodEnabled?{mood:row.mood}:{})};
      this.save();
      row.effects.result=await this.life.submitInnerResult(row.effects.request);
      const result=row.effects.result;
      if(row.effects.request.effectsProtocol===1){
        if(result?.effectsProtocol!==1)throw Error('生活插件未确认分项联动协议，请检查版本');
        if(!result.complete)throw Error(Object.entries(result.channels||{}).filter(([,v])=>!v.done).map(([k,v])=>k+'：'+v.error).join('；')||'联动尚未完成');
      }
      if(row.intentionChanges?.length&&(!Array.isArray(result?.intentions?.accepted)||!Array.isArray(result?.intentions?.rejected)))throw Error('生活插件未确认意向调整，请升级生活插件');
      row.effects.applied=true;delete row.effects.error;delete row.effects.retryAt;
    }catch(e){row.effects.error=String(e.message).slice(0,200);row.effects.retryAt=Number(e.retryAt)||this.now()+5*60000;}
    this.save();
  }
  recoverRuntime(context){
    if(this.disposed||this.busy)throw Error('独处正在运行或停止，稍后重试');
    if(!this.config.enabled)return {status:'disabled',reason:'保留用户关闭的独处开关'};
    this.ingest();const now=this.now(),a=this.record.attempt;
    if(a){
      a.input={...a.input,recovery:context,now,life:this.statusSnapshot.life,weather:this.statusSnapshot.weather,mood:modelMood(this.statusSnapshot.mood),lifeIntentions:this.statusSnapshot.intentions||[]};
      // Same run ID retains the action ledger. Generated diaries remain historical candidates.
      if(a.phase!=='audit'){delete a.snapshot;if(['attention','research'].includes(a.phase))a.phase='attention';}
    }
    for(const entry of this.record.entries)if(entry.expiresAt<=now&&entry.shareState==='pending')entry.shareState='expired';
    this.record.recovery=context;
    for(const component of [this.thoughts,this.innerState,this.personality,this.personalGrowth,this.interests,this.dreams])recoverComponent(component,context,now,{agencyOwned:!!agencyOwner(this.sourceId())});
    this.retry();return {status:'scheduled',checkpoint:a?.phase||null,reason:'保留原动作编号和审核候选，按当前时间重新理解；过期分享不补发'};
  }
  retry(){this.record.retryAt=0;this.record.configurationError=false;this.record.error='';this.record.failures=0;this.record.status='waiting';this.save();}
  context({sessionId,now=this.now()}={}){
    if(!this.config.enabled||!(this.life.isRoleSession?.(sessionId)??this.statusSnapshot?.sessionIds.some(x=>same(x,sessionId))))return {context:''};
    const selection=this.deliberation.selected(sessionId),rows=this.record.entries.filter(x=>!x.supersededAt&&x.expiresAt>now&&selection.has(x.id));
    const parts=[{key:'inner:state',text:this.innerState?.context(),priority:80},{key:'inner:dream',text:this.dreams?.context(now),priority:60},{key:'inner:thoughts',text:this.thoughts?.context(sessionId),priority:51},{key:'inner:interests',text:this.interests?.context(),priority:50}].filter(p=>p.text);
    const records=rows.map(x=>({id:x.id,source:'character-life',at:x.at,expiresAt:x.expiresAt,feeling:x.feeling,reflection:x.reflection,intention:x.intention,...(x.shareDecision==='private'?{...(x.question?{question:x.question}:{})}:diaryQuestionFields(x)),intentionChanges:x.effects?.result?.intentions||null,behaviorHint:x.behaviorHint,action:x.action,shareDecision:x.shareDecision}));
    const diaryText=records=>'【岑舒独处后的临时状态】'+JSON.stringify(records)+'。这是你自己的生活感受与打算，不是青枔发来的话；打算还没有执行。涉及生活意向时以生活插件当前状态为准；调整回执未确认时不能声称已修改安排，近期已提及的意向也不主动重述。可以自然影响表达，也可以不提，不逐条汇报、不把思考当外部事实，不因此强制回复或发送。';
    const context=parts.map(p=>p.text).join('')+(records.length?'\n'+diaryText(records):'');
    for(const record of records)parts.push({key:'diary:'+record.id,priority:70,text:diaryText([record])});
    return {context,parts,ids:records.map(r=>r.id),records};
  }

  seen(sessionId,ids){this.record.receipts[sessionId]={ids:[...new Set([...(this.record.receipts[sessionId]?.ids||[]),...ids])].slice(-200),at:this.now()};this.save();}
  scheduleView(){
    const now=this.now(),plannedAt=this.record.nextAt||null,day=this.record.daily[this.date()]||{judgments:0,reflections:0};
    const result=(state,label,reason,nextAt=null)=>({state,label,reason,nextAt,plannedAt});
    if(!this.config.enabled)return result('disabled','独处已关闭','开启后继续评估');
    if(this.record.configurationError)return result('configuration-error','等待修复配置',this.record.error||'修复后重试');
    if(this.record.retryAt>now)return result('retry','等待重试','到时重试未完成的处理',this.record.retryAt);
    if(this.busy)return result('running','正在处理','本轮完成后按模型决定更新安排');
    if(this.quiet())return result('quiet','休息时段，暂缓考虑','休息结束后重新检查待处理记录');
    if(this.chatting())return result('chatting','近期正在聊天，暂缓独处','安静窗口结束后重新检查');
    if(this.record.attempt?.phase)return result('resume','等待继续未完成的处理','保留已有进度，满足运行条件后继续');
    const limit=this.limits();
    if(day.reflections>=limit.reflections)return result('reflection-limit','今日独处回合已达上限',`独处回合 ${day.reflections}/${limit.reflections}（节奏判断给出，无安排时按设置）；按当地日期跨日重置后恢复检查，实际执行仍受休息、聊天和模型安排影响`);
    if(day.judgments>=limit.judgments)return result('judgment-limit','今日注意判断已达上限',`注意判断 ${day.judgments}/${limit.judgments}（节奏判断给出，无安排时按设置）；按当地日期跨日重置后恢复检查`);
    if(this.record.health?.ready===false||this.record.isolation?.ready===false)return result('unavailable','等待接口恢复',this.record.health?.ready===false?this.record.health.message:this.record.isolation.message);
    if(plannedAt&&plannedAt<=now)return result('due','计划窗口已到，等待后台检查','是否执行还取决于合并窗口、最短间隔及待感知记录');
    return result('scheduled','下一次考虑窗口','具体间隔由 Gemini 决定，窗口内随机安排；新变化可能提前进入判断',plannedAt);
  }
  view(){return {ok:true,questionRecall:this.questionRecall?.view(),interests:this.interests.view(),thoughts:this.thoughts.view(),modelChoices:choiceFeed(path.dirname(this.dir),this.now()),schedule:this.scheduleView(),innerState:this.innerState?.view(),dreams:this.dreams?.view(),timing:{chatQuietMinutes:this.life.timing?.('innerChatQuietMinutes',this.config.chatQuietMinutes)??this.config.chatQuietMinutes,minimumMinutes:this.life.timing?.('innerMinimumMinutes',this.config.minimumMinutes)??this.config.minimumMinutes,mergeSeconds:this.life.timing?.('innerMergeSeconds',this.config.mergeSeconds)??this.config.mergeSeconds,quiet:this.quietWindow(),limits:this.limits()},personality:this.personality.view(),personalGrowth:this.personalGrowth.view(),deliberation:this.record.deliberation,config:this.config,status:this.record.status,isolation:this.record.isolation,health:this.record.health||{ready:false,message:'等待生活接口'},initiativeHealth:this.record.initiativeHealth,warning:this.record.warning||'',error:this.record.error||'',configurationError:!!this.record.configurationError,retryAt:this.record.retryAt||null,cursor:this.record.cursor,pending:this.record.queue.filter(x=>x.state==='pending').length,observations:this.record.queue.slice(-80).map(x=>({id:x.id,at:x.at,kind:x.kind,state:x.state,name:x.data?.name||x.kind,stage:x.data?.stageText||'',decision:x.attention?.decision,reason:x.attention?.reason})),attentionItems:this.record.queue.filter(x=>x.state==='pending'&&x.attention).slice(-20).map(x=>({id:x.id,name:x.data?.name||x.kind,...x.attention,revisitAt:x.revisitAt||null})),recorded:this.record.queue.filter(x=>x.state==='recorded').length,nextAt:this.record.nextAt,lastDecision:this.record.lastDecision||null,daily:this.record.daily[this.date()]||{judgments:0,reflections:0},busy:!!this.busy,recollections:(this.record.recollections||[]).slice(-40),recollectionPlan:this.record.attempt?.input?.recollectionPlan||null,actions:(this.record.actions||[]).slice(-80),worker:this.record.worker||null,creationFailure:this.record.creationFailure||null,workerHistory:(this.record.workers||[]).slice(-10),checkpoint:this.record.attempt?{id:this.record.attempt.id,phase:this.record.attempt.phase,startedAt:this.record.attempt.startedAt}:null,rejected:this.record.rejected||[],entries:this.record.entries.slice(-15).reverse(),receipts:this.record.receipts,deliveries:this.record.deliveries.slice(-20)};}
}

// Semantic changes, not timestamps or repeated assessments, wake downstream observers.
export function mixedMoodSignature(value){
 const v=value?{label:value.label,summary:value.summary,speech:value.speech,action:value.action,tensions:value.tensions,components:(value.components||[]).map(({id,name,strength,target,cause,certainty})=>({id,name,strength,target,cause,certainty})).sort((a,b)=>String(a.id).localeCompare(String(b.id)))}:null;
 return createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0,16);
}
