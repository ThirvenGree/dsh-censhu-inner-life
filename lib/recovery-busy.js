const idOf=a=>a?.session?.id||a?.id;
const key=id=>String(id||'').replace(/^session-/,'');
/** Recovery protects shared role state, not unrelated tasks or local display replay. */
export function recoveryBlockers({core,methods,display,agents=[],ticking=false,diagnosing=false}){
 const blocked=[];
 if(ticking)blocked.push('独处调度正在收尾');
 if(diagnosing)blocked.push('独处诊断正在运行');
 for(const [name,part] of [['独处回合',core],['方法审核',methods],['兴趣',core.interests],['想法',core.thoughts],['内在状态',core.innerState],['梦',core.dreams],['自身积累',core.personalGrowth],['性格',core.personality]])if(part?.busy)blocked.push(name+'正在运行');
 if(display?.lifeTurn)blocked.push('主动生活回合正在运行');
 if(display?.pendingRuns||[...(display?.active?.values?.()||[])].some(x=>typeof x.run==='function'))blocked.push('独处模型请求正在运行');
 const ids=new Set([...(core.statusSnapshot?.sessionIds||[]),core.sourceId?.(),core.record?.worker?.sessionId,...(core.record?.workers||[]).filter(x=>!x.archivedAt).map(x=>x.sessionId),core.read?.('display-session.json',{})?.sessionId].filter(Boolean).map(key));
 for(const agent of agents){
  const id=idOf(agent);if(agent.status==='idle'||!ids.has(key(id)))continue;
  const local=[...(display?.active?.entries?.()||[])].some(([sid,job])=>key(sid)===key(id)&&job.messageId?.startsWith('inner-display:')&&typeof job.run!=='function');
  if(!local)blocked.push('角色会话正在运行：'+id);
 }
 return [...new Set(blocked)];
}
