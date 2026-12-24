import {flushEvidenceProjections} from './evidence-projections.js';
import {recoveryBlockers} from './recovery-busy.js';
import {MethodMemory} from './method-memory.js';
import {petRecall} from './pet-recall.js';
import {markDependencies} from './source-roots.js';
import {lifeActionGate,guardContactMedia} from './action-ledger.js';
import {registerPrivateSession} from './isolation.js';
import {watchDisplay,acknowledgeDisplay} from './timeline.js';
import {owner as agencyOwner,signal as agencySignal,current as agencyCurrent} from './censhu-control.mjs';
import {agencyDisplay,receiveDiary,refreshDiaryActions,tickWithAgency} from './inner-agency.js';
import {acknowledgeContext} from './assembly-receipt.js';
import {installPrivateArchive,PrivateArchive,retainPrivateEntries,retainDreams} from './private-archive.js';
import {isPrivateSession,isTestSession} from './isolation.js';
import {BrowseTimeline} from './browse-timeline.js';
import {ReadingEvidence} from './reading-evidence.js';
import {DisplaySession,installDisplayReadOnly,ProcessJournal} from './display-session.js';
import {installToolIsolation} from './tool-isolation.js';
import {planningContext} from './planning-context.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes,randomUUID,timingSafeEqual} from 'node:crypto';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {stageGate} from '../../dsh-cen-shu-life/lib/resume-stages.js';
import {isolationHealth} from './isolation-health.js';
import {InnerLife,validateReflection} from './core.js';
import {DshWorker} from './dsh-worker.js';
import {auditPrompt,auditSchema} from './prompts.js';
import {innerScheduleProvider} from './schedule-provider.js';
import {agencyLeftOpen} from './agency-open.js';
export const name='censhu-inner-life';
export const inject=['sessionController','agents','webServer','timer','tools','cenShuLifeShared','llm'];
const idOf=a=>a?.session?.id||a?.id;
const same=(a,b)=>String(a||'').replace(/^session-/,'')===String(b||'').replace(/^session-/,'');
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// 2026-11-11: collect raw bytes and decode once, so a character split across chunks is not turned into U+FFFD. 48000 bytes ≈ the old 16000 characters of Chinese.
export const body=req=>new Promise((resolve,reject)=>{const chunks=[];let size=0;req.on('data',c=>{const b=Buffer.isBuffer(c)?c:Buffer.from(String(c));size+=b.length;if(size>48000){reject(Error('请求过大'));return;}chunks.push(b);});req.on('end',()=>{try{resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}'));}catch{reject(Error('JSON无效'));}});req.on('error',reject);});
export function guard(req,token){
  let host;try{host=new URL('http://'+req.headers.host);}catch{throw Error('Host无效');}
  if(!['127.0.0.1','localhost','[::1]'].includes(host.hostname)||host.host!==req.headers.host||host.username||host.password||req.socket?.localPort&&Number(host.port||80)!==req.socket.localPort)throw Error('仅允许本机Host');
  if(req.socket?.remoteAddress&&!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress))throw Error('仅允许本机访问');
  if(req.headers.origin&&req.headers.origin!=='http://'+host.host)throw Error('拒绝跨来源请求');
  if(req.headers['sec-fetch-site']==='cross-site'&&!(req.method==='GET'&&req.headers['sec-fetch-mode']==='navigate'))throw Error('拒绝跨站请求');
  if(!['GET','HEAD'].includes(req.method)){const supplied=req.headers['x-inner-life-csrf'];if(typeof supplied!=='string'||supplied.length!==token.length||!timingSafeEqual(Buffer.from(supplied),Buffer.from(token)))throw Error('操作令牌无效');}
}
export function apply(ctx){
  let display;const originalLife=ctx.cenShuLifeShared,life=new Proxy(originalLife,{get(target,key){if(key==='judge')return (prompt,schema,input,options={})=>['inner-growth-review','inner-personality-review','inner-method-review'].includes(options.feature)?target.judge(prompt,schema,input,options):display.runGemini({feature:options.feature,input,signal:options.signal},()=>target.judge(prompt,schema,input,options));return Reflect.get(target,key);}}),dir=path.join(process.env.DSH_HOME||path.join(os.homedir(),'.dsh'),'censhu-inner-life');let worker;
  const core=new InnerLife({dir,life,reflect:request=>{const health=isolationHealth(dir);if(!health.ready)throw Error(health.message);return worker.run(request);}});worker=new DshWorker(ctx,core);ctx.effect(()=>installToolIsolation(ctx,()=>core.config.enabled&&core.config.autonomousTools,()=>core.read('display-session.json',{}).sessionId));const csrf=randomBytes(32).toString('hex');
  ctx.effect(()=>installPrivateArchive(ctx,core));
  display=new DisplaySession(ctx,dir);const journal=new ProcessJournal(dir,{log:m=>ctx.logger?.info?.(m)});core.browseTimeline=new BrowseTimeline(dir);
  let browser,replay;
  const connect=(name,set)=>ctx.inject?.([name],child=>{set(child.get(name));child.effect(()=>()=>set(null));});
  connect('censhuBrowserEvidence',s=>{browser=s;});connect('censhuReplay',s=>{replay=s;});
  const methods=new MethodMemory(core,{browser:()=>browser,replay:()=>replay});
  const actions=lifeActionGate(ctx,dir,display,()=>core.read('display-session.json',{}).sessionId);ctx.effect(()=>actions.dispose);
  const archive=new PrivateArchive(dir);retainPrivateEntries(archive,core.record.entries);
  const nativeTick=core.tick.bind(core);core.tick=(args)=>tickWithAgency(core,nativeTick,args);
  const originalSave=core.save.bind(core);core.save=()=>{originalSave();try{retainPrivateEntries(archive,core.record.entries);}catch(e){ctx.logger?.warn('私人收藏保存失败：'+e.message);}try{journal.capture(core.view());}catch(e){ctx.logger?.warn('进程记录写入失败：'+e.message);}};
  for(const part of [core.personalGrowth,core.personality,core.innerState,core.thoughts,core.questionRecall,core.dreams]){const save=part.save.bind(part);part.save=()=>{save();try{journal.capture(core.view());}catch(e){ctx.logger?.warn('进程记录写入失败：'+e.message);}};}
  {const save=core.dreams.save.bind(core.dreams);core.dreams.save=()=>{save();try{retainDreams(archive,core.dreams.record.nights,core.sourceId());}catch(e){ctx.logger?.warn('梦的收藏保存失败：'+e.message);}};}
  // 2026-12-09 (user: 轻量运行也在生活会话里展示，醒着的段在会话里做): while the background is paused the life session used to
  // stand still. With the light run on it is kept up again: her own rounds there are shown as in the main run, and the
  // stretches the light run itself wrote (while she sleeps) are shown as rows of their own. No model call is made for it.
  const lightShown=()=>{try{return life.lightSessionShow?.()===true?(life.lightDisplayRows?.()||[]):[];}catch{return [];}};
  let displaying=false;async function syncDisplay(){if(displaying||display.disposed||life.runtimeRecovery?.().pending&&life.lightSessionShow?.()!==true)return;displaying=true;try{journal.capture(core.view());await display.sync(core.record.entries,core.personality.view(),core.view(),[...journal.rows,...core.browseTimeline.rows,...methods.timeline(),...agencyDisplay(dir,core.sourceId()),...lightShown()].sort((a,b)=>a.at-b.at));if(display.health?.ready)acknowledgeDisplay(path.dirname(dir),display.health.entryId);}catch(e){display.health={ready:false,message:String(e.message).slice(0,250)};}finally{displaying=false;}}
  ctx.effect(()=>watchDisplay(path.dirname(dir),()=>void syncDisplay()));
  ctx.effect(()=>ctx.interval(()=>void syncDisplay(),2000));void syncDisplay();
  ctx.effect(()=>installDisplayReadOnly(ctx.get('sessionController'),()=>{try{return JSON.parse(fs.readFileSync(path.join(dir,'display-session.json'),'utf8')).sessionId;}catch{return null;}}));
  let initiativePolicy=null;
  (async()=>{try{const home=path.dirname(dir),require=createRequire(path.join(home,'profiles/desktop/package.json')),speakUp=require.resolve('dsh-speak-up'),module=createRequire(speakUp).resolve('dsh-censhu-policy'),policy=await import(pathToFileURL(module).href);if(typeof policy.gate!=='function'||typeof policy.bound!=='function')throw Error('主动机会接口不兼容');initiativePolicy=policy;core.record.initiativeHealth={ready:true,message:'已接入 bridge / 主动搭话共同冷却'};}catch(e){core.record.initiativeHealth={ready:false,message:'主动分享暂缓：'+e.message};}core.save();})();
  const off=life.setInnerLifeProvider(request=>core.context(request),request=>core.deliberation.prepare(request),request=>planningContext(core,request));ctx.effect(()=>off);
  const isRoleSession=id=>life.isRoleSession?.(id)??core.statusSnapshot?.sessionIds.some(x=>same(x,id));
  const list=()=>worker.list();let ticking=false,disposed=false,lastForced=0,diagnosing=false;
  ctx.effect(()=>ctx.on('session/event',(session,event)=>{
    const id=session?.id||session?.sessionId,message=event?.data;
    if(!core.config.enabled||event?.type!=='user/message'||message?.source?.kind!=='runtime-context'||!core.statusSnapshot?.sessionIds.some(x=>same(x,id)))return;
    acknowledgeContext(core,id,message.source.sections,error=>ctx.logger?.warn('独处已读回执保存失败：'+error.message));
  }));
  async function deliver(){
    if(!core.config.enabled||!core.config.shareEnabled||core.quiet()||core.chatting())return;
    for(const row of core.record.entries.filter(x=>x.shareState==='pending')){
      if(row.expiresAt<=core.now()){row.shareState='expired';core.save();continue;}
      if(core.statusSnapshot?.activity?.surface==='pet'){row.shareBlocked='当前在桌宠交流，临时状态由桌宠读取；不转投QQ';core.save();return;}
      if(fs.existsSync(path.join(dir,'display-session.json'))){row.shareState='agency-context';core.save();continue;}
      const target=core.sourceId()||row.sourceId;const agent=list().find(a=>same(idOf(a),target));if(!agent||agent.status!=='idle')return;
      const policy=initiativePolicy;if(!policy?.bound(target)){row.shareBlocked='共同主动机会接口未绑定；会在正常聊天中读取';core.save();return;}
      if(policy.agencyOwns?.(target)){row.shareState='agency-context';core.save();continue;}
      if(!await core.deliberation.share(row,target))continue;core.ingest();if(disposed||!core.config.enabled||!core.config.shareEnabled||core.quiet()||core.chatting()||row.expiresAt<=core.now()||row.supersededAt||agent.status!=='idle'||core.sourceId()!==target)return;
      const opportunity=policy.gate(target,{claim:true,source:'censhu-inner-life'});if(!opportunity.allowed){row.shareBlocked=opportunity.reason;core.save();return;}
      // Claim the durable delivery before enqueue. A doubtful crash is shown, never blindly resent.
      row.shareState='dispatching';row.noticeId=randomUUID();core.save();
      try{await agent.followup({id:row.noticeId,role:'user',source:{kind:'plugin:censhu-inner-life',entryId:row.id,eventIds:row.eventIds||[]},content:[{type:'text',text:'【你自己的独处记录，非青枔来信】你之前有一点愿意分享的想法：'+JSON.stringify({id:row.id,feeling:row.feeling,reflection:row.reflection,intention:row.intention,action:row.action,executedTools:row.actions||[]})+'。先看当前对话是否适合，可以准备图片、查资料、使用现有工具，也可以什么都不做。先看executedTools和原会话回执；已执行的事项不重复执行，只有未执行的打算才继续；若决定发QQ，沿用当前会话桥接工具并先预览，任意形式和条数，不必回应这条通知。'}]});row.shareState='delivered';core.record.deliveries.push({id:row.id,noticeId:row.noticeId,at:core.now(),state:'queued'});}catch(e){row.shareState='delivery_unknown';row.shareBlocked='投递结果未确认，不自动重发：'+String(e.message).slice(0,200);}core.save();return;
    }
  }
  let correctionsStamp='',correcting=false;
  async function refreshCorrections(){
    if(correcting)return false;correcting=true;
    try{
      const file=path.join(path.dirname(dir),'cen-shu-life/memory-corrections.json');
      if(fs.existsSync(file)){const st=fs.statSync(file),stamp=st.mtimeMs+':'+st.size;if(stamp!==correctionsStamp){markDependencies([core.thoughts,core.personalGrowth,core.personality],Object.values(JSON.parse(fs.readFileSync(file,'utf8'))));correctionsStamp=stamp;}}
      await flushEvidenceProjections(core);return true;
    }finally{correcting=false;}
  }
  // 2026-11-17: register with the life plugin's 节奏复核 once it is available (load order is not fixed).
  let scheduleUnregister=null;
  // 2026-11-24: after a resume (or a start) the background starts in batches (dsh-cen-shu-life/lib/resume-stages.js).
  const ready=stageGate(path.dirname(dir),{startedAt:core.now(),now:()=>core.now(),record:path.join(dir,'resume-stages.json')});
  // 2026-12-06: what the last run still owed (held back to its end, or let go just before it) goes first (life lib/resume-stages.js)
  if(ready.owed.length)ctx.logger?.info?.('上次运行没轮到的先做：'+ready.owed.join('、'));
  async function tick(){
    if(disposed)return;
    if(!scheduleUnregister&&typeof ctx.cenShuLifeShared?.registerSchedule==='function'){try{scheduleUnregister=ctx.cenShuLifeShared.registerSchedule(innerScheduleProvider(core));}catch{scheduleUnregister=null;}}
    // A model round may be awaiting a response for minutes. Receipt propagation
    // is independent of that lock and cancels stale evidence before it commits.
    try{if(!await refreshCorrections())return;}catch(e){core.record.health={ready:false,message:'证据更正同步：'+String(e.message).slice(0,260)};core.save();return;}
    if(disposed||diagnosing||life.runtimeRecovery?.().pending)return;
    if(ticking){try{if(core.config.enabled)core.ingest();}catch(e){ctx.logger?.warn('处境刷新暂不可用：'+e.message);}return;}
    ticking=true;try{
    if(!core.config.enabled){await core.personality.tick();return;}
    const isolation=isolationHealth(dir);core.record.isolation=isolation;if(!isolation.ready){core.record.health=isolation;core.save();return;}
    core.ingest();void methods.tick().catch(e=>ctx.logger?.warn('方法记忆检查：'+e.message));if(!agencyOwner(core.sourceId())||agencyLeftOpen(core.dir,'interests',core.now()))(ready('interests')?core.interests.tick():Promise.resolve()).catch(e=>ctx.logger?.warn(e.message));if(ready('inner-thoughts'))void core.thoughts.tick().catch(e=>ctx.logger?.warn(e.message));if(ready('inner-state'))void core.innerState.tick().catch(e=>ctx.logger?.warn(e.message));if(ready('dreams'))void core.dreams.tick().catch(e=>ctx.logger?.warn(e.message));core.record.health={ready:true,message:'生活接口 v2 已连接'};
    for(const entry of core.record.entries.filter(x=>!x.effects.applied&&!(x.effects.retryAt>core.now())).slice(0,2))await core.applyEffects(entry);
    const busy=list().some(a=>core.statusSnapshot.sessionIds.some(x=>same(x,idOf(a)))&&a.status!=='idle');
    // 2026-12-08 (外部分析：整理要等全部关联会话空闲、又一项接一项): the diary core, her own growth and her personality each
    // go when they have something due, also while she is talking, and one long one no longer holds up the others (each
    // keeps its own busy guard; their model calls still take turns in the background queue). Only handing a diary to the
    // display session waits for her sessions to be idle.
    const warn=e=>ctx.logger?.warn?.(e.message);
    if(ready('inner-core'))void core.tick({ingested:true}).catch(warn);if(ready('inner-growth'))void core.personalGrowth.tick().catch(warn);if(ready('inner-personality'))void core.personality.tick().catch(warn);
    if(!busy&&!disposed)await deliver();
  }catch(e){core.record.health={ready:false,message:String(e.message).slice(0,300)};core.save();}finally{ticking=false;}}
  // 2026-12-06 (user: 主运行还有没有大量的并行但是可以改成串行……→ 都改): this round runs only while her sessions are idle and
  // nobody waits for it, so its model calls take turns with the life plugin's background calls (one at a time, lib/background-pace.js
  // there). Without that entry (an older life plugin) it runs as before.
  const inBackground=fn=>{let wrap=null;try{wrap=ctx.cenShuLifeShared?.asBackground;}catch{wrap=null;}return typeof wrap==='function'?wrap(fn):fn();};
  let scheduler;
  function startScheduler(){
    clearInterval(scheduler);
    scheduler=setInterval(()=>void inBackground(tick),5000);
  }
  startScheduler();
  ctx.effect(()=>()=>clearInterval(scheduler));
  void inBackground(tick);
  ctx.provide('cenShuInnerLife',{version:1,/* 2026-12-01 light run, third round */lightInner:(()=>{const open=()=>{if(disposed||!core.config.enabled)return false;try{return isolationHealth(dir).ready;}catch{return false;}};return {thoughts:{waiting:now=>{const t=core.thoughts,r=t?.record;return !!r&&open()&&!t.busy&&core.config.thoughtsEnabled!==false&&!(r.retryAt>now||r.configurationError||r.nextAt>now||now-(r.lastAt||0)<60000)&&(r.daily?.[core.date()]||0)<(core.config.maxThoughtsDaily??48);},run:()=>core.thoughts.tick(true)},innerState:{waiting:now=>{const t=core.innerState,r=t?.record;return !!r&&open()&&!t.busy&&core.config.innerStateEnabled!==false&&!(r.retryAt>now||r.configurationError||r.current?.nextAt>now||now-(r.lastAttemptAt||0)<60000);},run:()=>core.innerState.tick(true)},interests:{waiting:now=>{const t=core.interests,r=t?.record;return !!r&&open()&&!t.busy&&now>=(r.retryAt||0)&&now-(r.attemptAt||0)>=30*60000;},run:()=>core.interests.tick()}};})(),/* 2026-12-01 light run (life plugin lib/light-run.js): a dream as a spare job while the background is paused */lightDream:{waiting:now=>{const d=core.dreams,r=d?.record;if(disposed||!d||!r||d.busy||!core.config.enabled||!d.enabled())return false;try{if(!isolationHealth(dir).ready)return false;}catch{return false;}const w=d.window(now);if(!w||!w.inside)return false;const n=d.nightFor(w);if(n&&['dreamt','none','rejected','skipped'].includes(n.status)&&!d.reopens(n,now))return false;return !(r.retryAt>now||r.configurationError||n?.nextAt>now||now-(r.lastAttemptAt||0)<60000);},run:()=>core.dreams.tick()},recallForPet:petRecall(core,originalLife),runtimeStatus:()=>{const blockers=recoveryBlockers({core,methods,display,agents:list(),ticking,diagnosing});return {busy:blockers.length>0,blockers};},acceptRecoveryDecision:review=>{if(disposed||review.recoveryId!==core.record.recovery?.id)throw Error('独处恢复批次已变化');core.record.recoveryReview=review;core.record.nextAt=review.reconsiderAt;core.save();return {plugin:'inner-life',status:'accepted',recoveryId:review.recoveryId,at:review.at};},recoverRuntime:context=>{const blockers=recoveryBlockers({core,methods,display,agents:list(),ticking,diagnosing});if(blockers.length)throw Error(blockers.join('；'));const result=core.recoverRuntime(context);startScheduler();return result;},methodStatus:()=>methods.view(),recallMethods:(role,goal,isCurrent)=>methods.recall(role,goal,isCurrent),chooseMethod:(...args)=>methods.decide(...args),requestAgencyReflection:request=>core.requestAgencyReflection(request),agencyProtocol:2,guardContactMedia:(agent,thread,current)=>guardContactMedia(ctx,dir,agent,thread,current),claimAgencyActionTurn:(agent,thread,tracking,notify)=>actions.claim(agent,thread,tracking,notify),wantAgencyTurn:sessionId=>display.wantLifeTurn(sessionId),reconcileAgencyActions:(agent,thread,verifyMessage,current,contactAgent,settle)=>actions.reconcile(agent,thread,verifyMessage,current,contactAgent,settle),registerAgencyWorker:registerPrivateSession,agencyReview:async(part)=>{if(part==='interests')await core.interests.tick();else if(part==='thoughts')await core.thoughts.tick(true);else throw Error('未知审核项');return part==='interests'?core.interests.view():core.thoughts.view();},createDiaryReadingEvidence:()=>new ReadingEvidence(),receiveAgencyDiary:request=>receiveDiary(core,request),/* 2026-12-08: later receipts of a round reach a diary of it that still waits */refreshAgencyDiaryActions:request=>refreshDiaryActions(core,request),agencyDevelop:async(part)=>{if(part==='inner-state'){await core.innerState.tick(true);return core.innerState.view();}if(part==='growth'){await core.personalGrowth.tick(true);return core.personalGrowth.view();}if(part==='personality'){await core.personality.tick(true);return core.personality.view();}throw Error('未知发展项');},context:request=>core.context(request),dreamState:()=>core.dreams.view(),agencyNight:()=>core.dreams.forAgency(),/* 2026-12-09: what she says aloud in her sleep comes from her dream; the desk pet asks here */sleepTalkLinked:()=>!disposed&&core.dreams.sleepTalkLinked(),sleepTalkDue:()=>disposed?null:core.dreams.sleepTalkDue(),/* 2026-12-09: her accumulated items, for the look at her card and the 人设 page of the life plugin */growthRecheck:request=>core.personalGrowth.requestRecheck(request),growthRemove:id=>core.personalGrowth.userRemove(String(id||'')),growthAllow:id=>core.personalGrowth.userAllow(String(id||'')),growthState:()=>{const v=core.personalGrowth.view();return {userRemoved:v.userRemoved,recheck:v.recheck,nextReviewAt:v.nextReviewAt,status:v.status};},view:()=>core.view()});
  ctx.effect(()=>ctx.tools.register({name:'censhu_question_recall',description:'自己决定回忆时，就一个具体问题检索已有资料。QQ和DSH桌面角色聊天查共享记忆；岑舒的生活会话还可查私人日记与收藏。先查看第一跳的证据。读原文或续页时，直接使用结果的 readRequest 或 nextReadRequest 参数，不改写 question 或丢掉 requestId/sourceVersion。模型判定不足且能在已选原文指出线索时，在相同权限与时间范围内另查一次，返回两跳引用，仍可不确定。问题不必是某个题材，也可以是眼前这件事的样子或关系：这样能想起别的地方见过的同一种东西；找到以后把两处原文放在一起看，像在哪里、不像在哪里、用不用得上，由你判断。',parameters:{type:'object',additionalProperties:false,required:['question'],properties:{question:{type:'string',minLength:1,maxLength:600},requestId:{type:'string'},sourceVersion:{type:'string'},sourceId:{type:'string'},offset:{type:'integer',minimum:0},from:{type:'integer'},to:{type:'integer'},fullScan:{type:'boolean'}}},output:{schema:{type:'string'},render:(_a,t)=>[{type:'text',text:t}]},async execute({question,...options},exec){
    const currentRole=()=>JSON.parse(fs.readFileSync(path.join(path.dirname(dir),'characters/censhu/integration.json'),'utf8')).sessionId;
    const id=idOf(exec.agent),role=currentRole(),privateScope=same(core.read('display-session.json',{}).sessionId,id);
    const authorize=()=>{
      const current=currentRole();
      if(!core.config.enabled||!id||!role||!same(role,current)||!core.statusSnapshot?.sessionIds?.some(s=>same(s,role)))throw Error('未绑定角色或绑定会话已变化');
      if(privateScope?!same(core.read('display-session.json',{}).sessionId,id):!(isRoleSession(id)||isTestSession(exec.agent)))throw Error('仅供绑定的聊天或生活会话');
    };
    authorize();
    try{return JSON.stringify(await core.questionRecall.lookup(question,{...options,privateScope,sessionId:role,authorize,judge:(...args)=>originalLife.judge(...args)}));}
    catch(error){if(!error.retryRequest)throw error;return JSON.stringify({status:'temporary-error',error:error.message,retryRequest:error.retryRequest,note:'本次未取得完整结果，不代表没有记忆。若继续回忆，沿用 retryRequest 保留已完成批次；仍会重新核对来源版本。不要立即反复重试。'});}
  }}));
  ctx.effect(()=>ctx.tools.register({name:'censhu_inner_life',description:'读取自己的独处感受、日记和尚未执行的打算。可选择某条记录留给自己；不自动发消息，不将主观反思冒充青枔事实。',parameters:{type:'object',additionalProperties:false,properties:{action:{type:'string',enum:['read','keep_private']},id:{type:'string'}}},output:{schema:{type:'string'},render:(_args,text)=>[{type:'text',text}]},execute(args,exec){if(!isPrivateSession(exec.agent)&&!isRoleSession(idOf(exec.agent)))throw Error('当前会话未绑定');if(args.action==='keep_private'){const row=core.record.entries.find(x=>x.id===args.id);if(!row)throw Error('独处记录不存在');row.shareState='private';core.save();}return JSON.stringify({context:core.context({sessionId:idOf(exec.agent)}),entries:core.view().entries.slice(0,5)});}}));
  ctx.effect(()=>ctx.tools.register({name:'censhu_personality',description:'读取自身性格发展，或提出希望保留、改变、观察的处事与表达倾向。由Gemini结合生活和记忆独立审核后同步到Cosplay及生活；不能直接改核心身份、关系或权限。',parameters:{type:'object',required:['action'],properties:{action:{type:'string',enum:['read','propose']},text:{type:'string'}}},output:{schema:{type:'string'},render:(_a,text)=>[{type:'text',text}]},execute(args,exec){if(!isPrivateSession(exec.agent)&&!isRoleSession(idOf(exec.agent)))throw Error('会话未绑定');if(args.action==='propose'){if(!core.config.personalityEnabled)throw Error('性格发展已关闭');core.personality.propose(args.text);}return JSON.stringify(core.personality.view(),core.view());}}));
  ctx.effect(()=>ctx.tools.register({name:'censhu_self_develop',description:'查看自己的跨日生活积累，或提交一个自身偏好、习惯、私人项目/物件想法供Gemini生成与独立审核。通过后自动同步到Cosplay和生活插件补充区；计划不能冒充已完成，不修改青枔事实或核心身份。',parameters:{type:'object',additionalProperties:false,required:['action'],properties:{action:{type:'string',enum:['read','propose']},text:{type:'string'}}},output:{schema:{type:'string'},render:(_a,text)=>[{type:'text',text}]},async execute(args,exec){const sessionId=idOf(exec.agent);if(!isPrivateSession(exec.agent)&&!isRoleSession(sessionId))throw Error('当前会话未绑定');if(args.action==='propose'){if(!core.config.personalGrowthEnabled)throw Error('自身积累已关闭');if(typeof args.text!=='string'||!args.text.trim()||args.text.length>500)throw Error('请用1至500字描述自己的想法');const r=core.personalGrowth.record;r.proposals||=[];r.proposals.push({id:'proposal:'+randomUUID(),text:args.text,at:core.now()});r.proposals=r.proposals.slice(-32);core.personalGrowth.save();await core.personalGrowth.tick();}return JSON.stringify(core.personalGrowth.view());}}));
  ctx.effect(()=>ctx.tools.register({name:'censhu_thoughts',description:'读取自己对人事物的多维想法，或提出想重新考虑的看法；Gemini可采纳、不采纳或保留不确定。主观看法不自动当作对方事实。',parameters:{type:'object',required:['action'],properties:{action:{type:'string',enum:['read','propose']},text:{type:'string'}}},output:{schema:{type:'string'},render:(_a,text)=>[{type:'text',text}]},execute(args,exec){if(!isPrivateSession(exec.agent)&&!isRoleSession(idOf(exec.agent)))throw Error('会话未绑定');if(args.action==='propose')core.thoughts.propose(args.text);return JSON.stringify(core.thoughts.view());}}));
  ctx.effect(()=>ctx.tools.register({name:'censhu_dreams',description:'翻看自己最近做过的梦：标题、记得的内容和醒来的感觉。醒来就想不起来的梦只看得到余味。梦不是现实里发生的事，梦里别人的言行也不是真的；只读，不写记忆。',parameters:{type:'object',additionalProperties:false,properties:{limit:{type:'integer',minimum:1,maximum:14}}},output:{schema:{type:'string'},render:(_a,text)=>[{type:'text',text}]},execute(args,exec){if(!isPrivateSession(exec.agent)&&!isRoleSession(idOf(exec.agent))&&!isTestSession(exec.agent))throw Error('会话未绑定');if(!core.config.enabled||core.config.dreamEnabled===false)throw Error('做梦已关闭');return JSON.stringify({note:'这些是梦，不是发生过的事。',dreams:core.dreams.recall(args?.limit||7)});}}));
  const send=(res,status,value)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(value));};
  for(const suffix of ['/diary-image','/overview','/display','/display-view','/state','/config','/retry','/restart','/consider','/diagnose','/settings','/personality/review','/personality/propose','/inner-state/review','/dream/review','/thoughts/review'])ctx.effect(()=>ctx.webServer.register({kind:'exact',path:'/dsh-censhu-inner-life'+suffix,handler:async(req,res)=>{try{
    guard(req,csrf);
    if(suffix==='/diary-image'){
      const hash=new URL(req.url,'http://localhost').searchParams.get('id');
      const image=req.method==='GET'&&/^[a-f0-9]{64}$/.test(hash||'')&&core.record.entries.filter(e=>e.reviewedAt).flatMap(e=>e.diaryImages||[]).find(p=>p.attachment.attachmentId==='sha256:'+hash);
      if(!image){send(res,404,{ok:false});return;}
      const bytes=fs.readFileSync(path.join(dir,'diary-images',hash));res.writeHead(200,{'content-type':image.attachment.mediaType,'cache-control':'private, no-store','x-content-type-options':'nosniff'});res.end(bytes);return;
    }
    if(suffix==='/overview'){if(req.method!=='GET')throw Error('只支持GET');res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});res.end(fs.readFileSync(path.join(root,'overview.html')));return;}
    if(suffix==='/display'){if(req.method!=='GET')throw Error('只支持GET');let display={};try{display=JSON.parse(fs.readFileSync(path.join(dir,'display-session.json'),'utf8'));}catch{}send(res,200,{ok:true,...display});return;}
    if(suffix==='/display-view'){if(req.method!=='GET')throw Error('只支持GET');res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});res.end(fs.readFileSync(path.join(root,'display.html')));return;}
    if(suffix==='/settings'){if(req.method!=='GET')throw Error('只支持GET');res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});res.end(fs.readFileSync(path.join(root,'settings.html')));return;}
    if(suffix==='/state'){if(req.method!=='GET')throw Error('只支持GET');send(res,200,{...core.view(),background:life.backgroundStatus?.()||null,contextBudgets:life.contextBudgetStatus?.()||[],methods:methods.view(),independentReview:life.independentReviewStatus?.()||{configured:false,message:'生活插件版本不兼容'},privateArchive:{folder:archive.dir,total:archive.list().total},display:display.health,toolIsolation:{ready:true,preExecute:true,monotonicGuard:true,mode:core.config.enabled&&core.config.autonomousTools?'autonomous':'diary-only'},csrfToken:csrf});return;}
    if(req.method!=='POST')throw Error('需要POST');
    if(suffix==='/config'){core.configure(await body(req));if(!core.config.enabled)worker.active?.cancel({kind:'user'});send(res,200,{ok:true,config:core.config});return;}
    if(suffix==='/thoughts/review'){if(!core.config.enabled||!core.config.thoughtsEnabled)throw Error('想法已关闭');core.thoughts.record.configurationError=false;core.thoughts.record.retryAt=0;void core.thoughts.tick(true).catch(e=>ctx.logger?.warn(e.message));send(res,200,{ok:true});return;}
    if(suffix==='/inner-state/review'){if(!core.config.enabled||!core.config.innerStateEnabled)throw Error('内在状态已关闭');core.innerState.record.configurationError=false;core.innerState.record.retryAt=0;void core.innerState.tick(true).catch(e=>ctx.logger?.warn(e.message));send(res,200,{ok:true});return;}
    if(suffix==='/dream/review'){if(!core.config.enabled||!core.config.dreamEnabled)throw Error('做梦已关闭');const w=core.dreams.window();if(!w)throw Error('今天没有安排休息，没有可以做梦的一觉');const n=core.dreams.nightFor(w);if(n&&['dreamt','none','rejected','skipped'].includes(n.status))throw Error('这一晚已经有结论，等下一次休息');if(core.dreams.busy)throw Error('正在处理，请稍后');core.dreams.record.configurationError=false;core.dreams.record.retryAt=0;void core.dreams.tick(true).catch(e=>ctx.logger?.warn(e.message));send(res,200,{ok:true});return;}
    if(suffix==='/personality/review'){if(!core.config.enabled||!core.config.personalityEnabled)throw Error('性格发展已关闭');if(core.personality.record.configurationError&&core.personality.record.attempt?.phase==='generate')delete core.personality.record.attempt;core.personality.record.nextAt=0;core.personality.record.retryAt=0;core.personality.record.configurationError=false;core.personality.save();void tick();send(res,200,{ok:true});return;}
    if(suffix==='/personality/propose'){const b=await body(req);if(!core.config.personalityEnabled)throw Error('性格发展已关闭');core.personality.propose(b.text);send(res,200,{ok:true});return;}
    if(suffix==='/restart'){
      if(!core.config.enabled)throw Error('请先开启独处生活');
      if(diagnosing||core.busy||ticking)throw Error('当前任务正在执行，请在结束后重启');
      core.retry();
      startScheduler();
      void inBackground(tick);
      send(res,200,{ok:true,message:'后台调度已重启，已保留进度并开始检查待办'});
      return;
    }
    if(suffix==='/retry'){await worker.retryIdentity();core.retry();send(res,200,{ok:true});return;}
    if(core.now()-lastForced<60000)throw Error('请至少间隔1分钟');lastForced=core.now();if(ticking||core.busy)throw Error('正在感知，请稍后');
    const isolation=isolationHealth(dir);if(!isolation.ready)throw Error(isolation.message);
    core.ingest();if(list().some(a=>core.statusSnapshot.sessionIds.some(x=>same(x,idOf(a)))&&a.status!=='idle'))throw Error('主会话正在回复，保留排队');
    if(suffix==='/diagnose'){
      if(!core.config.enabled)throw Error('独处插件已关闭');diagnosing=true;
      try{const sourceId=core.sourceId(),snapshot=life.snapshot({sessionId:sourceId}),input={observations:core.record.queue.filter(x=>x.state==='pending').slice(0,40),context:snapshot.context,memories:snapshot.memories,lifeIntentions:snapshot.lifeIntentions||[],now:core.now()};const value=validateReflection(await worker.run({runId:'diagnose:'+randomUUID(),sourceId,input,previous:[]}));const audit=await life.judge(auditPrompt,auditSchema,{...input,candidate:value},{feature:'inner-host',signal:AbortSignal.timeout(60000),temperature:0,maxOutputTokens:1800});send(res,200,{ok:true,audited:audit.valid===true,reason:audit.reason,model:core.record.worker.model,sessionIdentity:{requested:core.record.worker.requestedSessionId,returned:core.record.worker.sessionId,verified:core.record.worker.identityVerified===true},feeling:value.feeling,reflection:value.reflection,shareDecision:value.shareDecision,formalDiarySaved:false,moodSubmitted:false,memorySubmitted:false,intentionChangesProposed:value.intentionChanges||[],intentionChangesApplied:false,externalNoticeSent:false});}finally{diagnosing=false;}return;
    }
    void core.tick({force:true,ingested:true}).catch(e=>ctx.logger?.warn(e.message));send(res,200,{ok:true,message:'已请求考虑，仍遵守休息时间、间隔与调用上限'});
  }catch(e){send(res,400,{ok:false,error:String(e.message).slice(0,300)});}}}));
  ctx.effect(()=>()=>{disposed=true;try{scheduleUnregister?.();}catch{}display.dispose();core.innerState.controller?.abort();core.dreams.controller?.abort();core.thoughts.controller?.abort();core.disposed=true;worker.dispose();});
}
