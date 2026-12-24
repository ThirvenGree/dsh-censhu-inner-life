import {createHash} from 'node:crypto';
export const digest=v=>createHash('sha256').update(v).digest('hex');
// 2026-11-20 (audit): documents also index each Han character of longer words under its own key (CHAR + ch), so a
// one-character question (茶, 猫) can match inside words like 喝茶 at half weight; bigrams still dominate the ranking.
const CHAR='\u0001';
function terms(text,{chars=false}={}){
 const out=new Set();
 for(const word of String(text||'').toLowerCase().match(/[\p{Script=Han}]+|[\p{L}\p{N}_-]+/gu)||[]){
   if(/\p{Script=Han}/u.test(word)){if(word.length===1)out.add(word);for(let i=1;i<word.length;i++)out.add(word.slice(i-1,i+1));if(chars&&word.length>1)for(const ch of word)out.add(CHAR+ch);}
   else out.add(word);
 }
 return out;
}
export class RecallIndex{
 constructor(){this.index=new Map();this.docs=new Map();}
 rank(rows,questions){
   const live=new Set(rows.map(r=>r.id));
   for(const [id,d] of this.docs)if(!live.has(id))this.remove(id,d);
   for(const r of rows){
     const text=[r.title,r.project,r.text].filter(Boolean).join(' '),previous=this.docs.get(r.id);
     if(previous?.text===text)continue;if(previous)this.remove(r.id,previous);
     const tokens=terms(text,{chars:true});this.docs.set(r.id,{text,tokens});
     for(const t of tokens){if(!this.index.has(t))this.index.set(t,new Set());this.index.get(t).add(r.id);}
   }
   const scores=new Map(),add=(t,w)=>{const ids=this.index.get(t);if(ids)for(const id of ids)scores.set(id,(scores.get(id)||0)+w*Math.log1p(rows.length/ids.size));};
   for(const t of terms(questions.join(' '))){add(t,1);if(t.length===1&&/\p{Script=Han}/u.test(t))add(CHAR+t,.5);}
   return rows.filter(r=>scores.has(r.id)).sort((a,b)=>scores.get(b.id)-scores.get(a.id));
 }
 remove(id,d){this.docs.delete(id);for(const t of d.tokens){const ids=this.index.get(t);ids.delete(id);if(!ids.size)this.index.delete(t);}}
}
