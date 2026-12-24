// Recover scheduling, not outcomes. In-flight action IDs and audited drafts stay intact.
export function recoverComponent(component,context,now,{agencyOwned=false}={}){
 const r=component?.record;if(!r||(!r.error&&!r.configurationError))return false;
 r.previousFailure={error:r.error||'配置错误',at:r.failedAt||r.lastAt||null,recoveredAt:now,recoveryId:context.id};
 r.error='';r.retryAt=0;r.configurationError=false;r.failures=0;
 r.status=agencyOwned&&!['audit','apply'].includes(r.attempt?.phase)?'waiting-choice':'waiting';
 r.recovery={id:context.id,at:now,state:'eligible',note:'接口恢复后重新考虑；原动作待核实，不表示已执行成功'};
 component.save?.();return true;
}
