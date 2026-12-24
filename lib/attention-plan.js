// Validate model decisions; do not classify observation text in local rules.
import {uniformIndex} from './entropy-link.js';
export function attentionPlan(value,allowed){
 if(value===undefined)return null; // Compatibility with checkpoints from previous versions.
 if(!Array.isArray(value)||value.length>80)throw Error('逐项注意判断格式无效');
 const seen=new Set();
 return value.map(item=>{
  if(!item||!allowed.has(item.id)||seen.has(item.id)||!['attend','later','record','uncertain'].includes(item.decision)||typeof item.reason!=='string'||!item.reason.trim()||item.reason.length>200||!Number.isInteger(item.revisitMinutes)||item.revisitMinutes<1||item.revisitMinutes>1440)throw Error('逐项注意判断编号、理由或复看时间无效');
  const ch=item.chances;if(ch!==undefined&&(!ch||typeof ch!=='object'||['attend','later','record'].some(k=>!Number.isInteger(ch[k])||ch[k]<0||ch[k]>100)))throw Error('逐项注意判断的可能无效');
  seen.add(item.id);return {id:item.id,decision:item.decision,reason:item.reason,revisitMinutes:item.revisitMinutes,...(ch?{chances:{attend:ch.attend,later:ch.later,record:ch.record}}:{})};
 });
}
export function applyAttentionPlan(queue,plan,now){
 for(const item of plan){
  const row=queue.find(x=>x.id===item.id&&x.state==='pending');if(!row)continue;
  row.attention={...item,at:now};
  if(item.decision==='record')Object.assign(row,{state:'recorded',processedAt:now,reason:item.reason});
  else row.revisitAt=['later','uncertain'].includes(item.decision)?now+item.revisitMinutes*60000:0;
  if(item.decision==='later'&&item.also?.includes('record'))row.noted=now;   // left for later, and noted down already
 }
}

// 2026-12-07 (用户：改 1 到 5): in the last batch on record 23 of 25 things were "record" and none "attend"; one pick per item
// goes to the model's favourite. Each item now carries how likely attend / later / record are (0–100, independent), and the
// program draws each item in proportion with the shared randomness source. The model's own pick stays as "leaning".
// Items without chances (older checkpoints) keep the model's pick.
export function drawAttentionPlan(plan,random){
 if(!plan)return plan;
 return plan.map(item=>{
  const ch=item.chances,total=ch?ch.attend+ch.later+ch.record:0;
  if(!total)return item;
  // 2026-12-12 (user: 全部处理): each way on its own chance: attending now comes first, else later, else only recorded; what else
  // came out is kept (also). None drawn: one in proportion, as before.
  const ways=['attend','later','record'],got=ways.filter(k=>ch[k]>0&&uniformIndex(100,random)<ch[k]);let drawn=got[0];
  if(!drawn){let at=uniformIndex(total,random);drawn=ways[2];for(const k of ways){if(at<ch[k]){drawn=k;break;}at-=ch[k];}}
  const also=got.filter(k=>k!==drawn);
  return {...item,leaning:item.decision,decision:drawn,...(also.length?{also}:{}),drawn:true};
 });
}
/** The overall decision after the draw: any item drawn attend makes it attend; an attend that only came from items drawn
 *  away falls back to later (something is still waiting) or record; an attend with no item of its own (thinking over old
 *  things) and the model's later/record/uncertain stand. */
export function overallAfterDraw(decision,before,after){
 if(!after||!after.some(x=>x.drawn))return decision;
 if(after.some(x=>x.decision==='attend'))return 'attend';
 if(decision==='attend'&&before.some(x=>x.decision==='attend'))return after.some(x=>['later','uncertain'].includes(x.decision))?'later':'record';
 return decision;
}
