import {randomUUID} from 'node:crypto';

// Revocation is a read-model repair, not a new autonomous decision. It must
// run even while the model is paused, busy, out of credit, or in backoff.
export async function flushEvidenceProjections(core){
 if(core.disposed)return;
 for(const [kind,part] of [['growth',core.personalGrowth],['personality',core.personality]]){
  const r=part?.record;if(!r?.projectionDirty)continue;
  const revision=r.evidenceRevision||0;
  try{
   const settings=core.life.personalSettings();
   if(kind==='growth')r.sync={status:'ready',...await core.life.syncPersonalGrowth({sessionId:core.sourceId(),id:'growth:revoke:'+randomUUID(),items:r.items.filter(x=>!x.needsEvidenceReview),fingerprint:settings.fingerprint})};
   else await part.sync(r.items,settings,'personality:revoke:'+randomUUID());
   if(core.disposed)return;
   if(revision===(r.evidenceRevision||0)){delete r.projectionDirty;delete r.projectionError;r.projectionUpdatedAt=core.now();}
   part.save();
  }catch(error){if(core.disposed)return;r.projectionError=String(error.message).slice(0,240);part.save();}
 }
}
