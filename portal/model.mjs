export const validBranch=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,40}$/.test(v);
export const validReference=v=>typeof v==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(v)&&v!=='.'&&v!=='..';
export const kinds=Object.freeze({appointment:'طلب موعد',feedback:'تقييم الخدمة',message:'رسالة للفرع'});
export const states=Object.freeze({received:'مستلم',diagnosing:'قيد الفحص',awaiting_quote:'بانتظار الموافقة',awaiting_parts:'بانتظار القطع',repairing:'قيد الصيانة',quality:'فحص الجودة',ready:'جاهز للتسليم',delivered:'تم التسليم',cancelled:'ملغى',unrepairable:'غير قابل للاصلاح',pending:'قيد المراجعة',approved:'معتمد',rejected:'مرفوض'});
export function intent(kind,reference,comment){
 reference=String(reference??'').trim();comment=String(comment??'').trim();
 if(!Object.hasOwn(kinds,kind)||reference.length>128||!comment||comment.length>300)throw Error('راجع نوع الطلب والمرجع والتفاصيل.');
 return {kind,reference,comment};
}
export function quoteState(q,a,now=Date.now()){
 if(a?.decision==='accept')return 'accepted';
 if(a?.decision==='decline')return 'declined';
 if(q?.kind!=='repair_quote'||q.status!=='pending'||!Number.isSafeInteger(q.totalMills)||q.totalMills<0||typeof q.expiresAt?.toMillis!=='function'||!Number.isFinite(q.expiresAt.toMillis())||q.expiresAt.toMillis()<=now)return 'unavailable';
 return 'pending';
}
export function sameIntent(a,b){return Object.keys(b).every(k=>a?.[k]===b[k]);}
