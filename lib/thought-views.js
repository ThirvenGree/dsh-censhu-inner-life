// 2026-11-24 (audit): an inner-life run was given her thoughts twice: `thoughts` (this plugin's own records) and
// `life.thoughts` (the same records as the life plugin last read them). Where both hold the same record, the copy
// under `life` becomes a pointer to the one in `thoughts`. Where the two differ (she changed her mind between the two
// readings), both stay and the copy under `life` says which one is earlier, with both times, so the change can be read.
// A record that is only under `life` stays as it is. Applying it again changes nothing.
const FIELDS=['subject','kind','summary','reason','certainty','salience','dimensions','links','updatedAt','expiresAt'];
const same=(a,b)=>FIELDS.every(k=>JSON.stringify(a?.[k]??null)===JSON.stringify(b?.[k]??null));
const when=at=>Number.isFinite(at)?new Date(at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):'时间未知';

export function mergeThoughtViews(input){
  const top=input?.thoughts,inLife=input?.life?.thoughts;
  if(!Array.isArray(top)||!Array.isArray(inLife)||!inLife.length)return input;
  const byId=new Map(top.filter(x=>x&&typeof x.id==='string').map(x=>[x.id,x]));
  let changed=false;
  const merged=inLife.map(x=>{
    if(!x||typeof x.id!=='string'||x.sameAs||x.versionOf)return x;
    const own=byId.get(x.id);
    if(!own)return x;
    changed=true;
    if(same(x,own))return {id:x.id,sameAs:'thoughts',updatedAt:x.updatedAt??null};
    const earlier=Number(x.updatedAt)<=Number(own.updatedAt);
    return {...x,versionOf:'thoughts',versionNote:'同一条想法的'+(earlier?'较早':'较新')+'版本，更新于 '+when(x.updatedAt)+'；thoughts 里那一版更新于 '+when(own.updatedAt)+'。'};
  });
  return changed?{...input,life:{...input.life,thoughts:merged}}:input;
}
