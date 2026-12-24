// 2026-11-22 (third document):
//  - an interest can say which point still pulls her (free text from the model, empty when the material shows none);
//  - a solitude round may leave only a question of her own, with the line that raised it; recalled later it stays a question.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {applyInterestReview,Interests} from '../lib/interests.js';
import {validateReflection} from '../lib/core.js';
import {questionSource} from '../lib/diary-question.js';
import {reflectionCatalog} from '../lib/reflections.js';
import {reflectionPrompt,auditPrompt} from '../lib/prompts.js';
import {QuestionRecall} from '../lib/question-recall.js';
const DAY=86400000;

test('an interest keeps the point that still pulls her, and loses it when a later judgment leaves it empty',()=>{
 const sources=[{id:'s1',kind:'watch',body:'看了修书的视频'}];
 const change=extra=>({decision:'update',reason:'看了修书',nextMinutes:60,changes:[{id:'',topic:'修旧书',state:'越看越想动手',reason:'她自己又找了两条来看',evidence:['s1'],validDays:30,archive:false,...extra}]});
 const first=applyInterestReview([],change({pull:' 认得这种缝法了，还没弄清最后一针怎么收 '}),sources,1000);
 assert.equal(first.items[0].pull,'认得这种缝法了，还没弄清最后一针怎么收');assert.equal(first.history[0].pull,first.items[0].pull);
 const id=first.items[0].id;
 const second=applyInterestReview(first.items,{...change({pull:''}),changes:[{...change({pull:''}).changes[0],id}]},sources,2000);
 assert.equal('pull' in second.items[0],false);
 assert.equal('pull' in applyInterestReview([],change({}),sources,1000).items[0],false,'an answer without the field is still valid');
 const core={config:{enabled:true},now:()=>1000,read:()=>({status:'',items:first.items,history:[]})};
 assert.deepEqual(new Interests(core).active(),[{id,topic:'修旧书',state:'越看越想动手',reason:'她自己又找了两条来看',pull:'认得这种缝法了，还没弄清最后一针怎么收'}]);
});

const base={feeling:'',reflection:'',intention:'',behaviorHint:'',memoryCandidate:'',shareDecision:'private',action:'none',validMinutes:60,nextReflectionMinutes:60,windowEndMinutes:120};
test('a solitude entry may be only a question of her own; the line that raised it must stand in the round\'s material',()=>{
 const v=validateReflection({...base,question:'为什么整封都叫小名，最后一行却写了全名？',questionQuote:'此致　林知遥'});
 assert.equal(v.question,'为什么整封都叫小名，最后一行却写了全名？');assert.equal(v.questionQuote,'此致　林知遥');
 assert.equal('question' in validateReflection(base),false);assert.doesNotThrow(()=>validateReflection({...base,question:null}));
 assert.throws(()=>validateReflection({...base,question:'长'.repeat(201)}),/独处内容无效：question/);
 assert.throws(()=>validateReflection({...base,questionQuote:7}),/独处内容无效：questionQuote/);
 const material={observations:[{id:'o1',data:{text:'阿遥：见字如面。……\n此致　林知遥'}}],questions:['上次留下的问题'],readingNotes:[{takeaway:'我以为的原句',title:'自拟标题'}]};
 assert.deepEqual(questionSource(material,'此致　林知遥'),{kind:'observation',id:'o1',field:'text',quote:'此致　林知遥'});
 for(const guess of ['此致 林知遥','上次留下的问题','我以为的原句','自拟标题','o1'])assert.equal(questionSource(material,guess),null);
 const memories=[{source:'书信摘录',text:'原文保留了敬称'}];
 assert.equal(questionSource(material,'保留了敬称',memories).kind,'memory-snapshot');
 assert.equal(questionSource(material,'书信摘录',memories),null);
 assert.match(reflectionPrompt,/只是自己注意到了一个问题[^。]*。这样可以只留下它：写进 question，引起它的原文抄进 questionQuote，其余文本字段可以空着。它是问题，不是结论/);
 assert.match(auditPrompt,/candidate\.question 是她自己留下的一个问题，不是结论；不要因为没有答案、没有打算或者别的字段空着而否决，也不要替她回答/);
 const cat=reflectionCatalog([{id:'e1',at:1,expiresAt:9e15,feeling:'',reflection:'',intention:'',question:'为什么改成了全名？',questionQuote:'此致　林知遥'},{id:'e2',at:2,expiresAt:9e15,feeling:'安静',reflection:'',intention:''}],5);
 assert.deepEqual([cat[0].question,cat[0].questionQuote,'question' in cat[1]],['为什么改成了全名？','此致　林知遥',false]);
});

test('recalled later, the question is offered as a question with its source line, not as something known',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'question-only-')),store=new Map();
 const c={dir,config:{enabled:true,maxDeliberationsDaily:96},now:()=>10000,date:()=>'2026-11-22',record:{entries:[{id:'e1',at:5000,reviewedAt:6000,expiresAt:9e15,feeling:'',reflection:'',intention:'',question:'为什么整封都叫小名，最后一行却写了全名？',questionQuote:'此致　林知遥'}]},read:(f,v)=>structuredClone(store.get(f)||v),write:(f,v)=>store.set(f,structuredClone(v)),save(){},sourceId:()=>'main',life:{status:()=>({life:{}})}};
 try{
  let seen=null;c.life.judge=async(_p,_s,input)=>{seen=input.candidates;return {decision:'proceed',reason:'r',selectedIds:['diary:e1'],sufficiency:'sufficient',leadId:'',leadQuote:''};};
  const q=new QuestionRecall(c),rows=await q.run({input:{questions:['那封旧信里有什么我没想明白的']}});
  assert.equal(rows[0].text,'当时自己留下的一个问题（只是问题，没有答案）：为什么整封都叫小名，最后一行却写了全名？　引起它的原文：“此致　林知遥”');
  assert.ok(seen.some(x=>x.id==='diary:e1'));
  assert.deepEqual(q.record.diaries[0].question,'为什么整封都叫小名，最后一行却写了全名？','kept with the retained diary row, so it is still there after the entry expires');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
