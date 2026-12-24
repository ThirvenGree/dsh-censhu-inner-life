import {QuestionRecall} from './question-recall.js';

// Use the existing two-hop, source-version checked retrieval without saving
// Pet input, lookup receipts, diary acknowledgments or any global role state.
export function petRecall(core,life){
 return async({sessionId,question,options={},signal})=>{
  const authorize=()=>{signal.throwIfAborted();if(core.disposed||!core.config.enabled||!life.isRoleSession(sessionId))throw Error('Pet 回忆绑定已失效');};
  authorize();
  const reader=Object.create(core);
  reader.write=()=>{};reader.save=()=>{};
  reader.life=Object.create(life);
  reader.life.personalitySources=request=>{
   authorize();
   if(typeof life.petMemorySources!=='function')throw Error('Pet 只读记忆适配尚未就绪');
   return life.petMemorySources({...request,sessionId,signal});
  };
  const recall=new QuestionRecall(reader);
  // Some test/in-memory backends return references. Detach before lookup updates counters/checkpoints.
  recall.record=structuredClone(recall.record);
  const {requestId,sourceVersion,sourceId,offset,from,to}=options;
  const result=await recall.lookup(question,{requestId,sourceVersion,sourceId,offset,from,to,sessionId,privateScope:false,authorize,
   judge:(prompt,schema,input,opts)=>life.judge(prompt,schema,input,{...opts,feature:'pet-question-recall',signal:AbortSignal.any([signal,opts.signal])})});
  authorize();return result;
 };
}
