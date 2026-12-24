// Only original text fields from this round may support a quotation. Plans,
// model reasons, reading takeaways, receipt descriptions and identifiers are not source text.
export function questionSource(input,quote,memories=[]){
 if(typeof quote!=='string'||quote.trim().length<2||quote.length>160)return null;
 const page=input?.questionReadingEvidence;
 if(page?.kind==='page'&&typeof page.id==='string'&&page.id&&page.quote===quote)return {kind:'page',id:page.id,quote};
 for(const row of input?.observations||[]){
  if(!row?.id)continue;
  for(const field of ['text','stageText','name']){
   const text=row.data?.[field];
   if(typeof text==='string'&&text.includes(quote))return {kind:'observation',id:row.id,field,quote};
  }
 }
 for(const row of input?.recalledSources||[]){
  if((row?.kind==='private-archive'||row?.kind==='memory')&&row.id&&typeof row.text==='string'&&row.text.includes(quote))
   return {kind:row.kind,id:row.id,quote};
 }
 for(const [index,row] of (memories||[]).entries()){
  if(typeof row?.source==='string'&&row.source&&typeof row.text==='string'&&row.text.includes(quote))
   return {kind:'memory-snapshot',id:row.id||'snapshot:'+index,source:row.source,quote};
 }
 return null;
}
export function diaryQuestionFields(entry){
 if(!entry?.question)return {};
 const result={question:entry.question};
 if(entry.questionSource?.id&&entry.questionSource.quote===entry.questionQuote&&entry.questionQuote){
  result.questionSource={kind:entry.questionSource.kind,id:entry.questionSource.id};
  result.questionQuote=entry.questionQuote;
 }
 return result;
}
export function diaryQuestionText(entry){
 if(!entry?.question)return '';
 return '当时留下的问题：'+entry.question+(entry.questionQuote?'\n引起它的原文：“'+entry.questionQuote+'”':'');
}
