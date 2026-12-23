import {isTimestamp,version,sameVersion,validQty,makeCount,isCurrent} from './count-model.mjs';
export const MAX_BATCH=6;
const sid=x=>typeof x==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(x)&&x!=='.'&&x!=='..';
function check(x,m){if(!x)throw Error(m)}
function note(x){const s=String(x??'').trim();check(s.length&&s.length<=300,'اكتب سبب الجرد (300 حرف كحد اقصى).');return s;}
export function serialEligible(serial,device,product){
 return sid(serial)&&sid(device?.productId)&&product?.productId===device.productId&&product.trackSerial===true&&(product.active===undefined||product.active===true)&&typeof device.status==='string'&&device.status.length>0&&device.status.length<=50&&isTimestamp(version(device));
}
export function serialCurrent(row,device,product){
 return serialEligible(row.serial,device,product)&&row.sku===device.productId&&row.expectedState===device.status&&sameVersion(row.beforeVersion,version(device));
}
export function evidence({serial,device,product,observedPresent,reason,actor,at}){
 check(serialEligible(serial,device,product),'السيريال غير مؤهل للجرد او غير معروف لهذا المتجر.');
 check(typeof observedPresent==='boolean','حدد وجود الجهاز فعليا او عدم العثور عليه.');
 return {sku:device.productId,serial,expectedState:device.status,beforeVersion:version(device),observedPresent,reason:note(reason),actor,at,status:'pending',decidedBy:null,decidedAt:null,decisionReason:null};
}
export function evidenceDecision(row,actor,status,reason,at){
 check(row?.status==='pending'&&['approved','rejected','cancelled'].includes(status),'الطلب غير معلق او القرار غير معروف.');
 check(status==='cancelled'?row.actor===actor:row.actor!==actor,'يتطلب القرار مراجعا مستقلا.');
 return {status,decidedBy:actor,decidedAt:at,decisionReason:note(reason)};
}
export function evidenceSummary(row){
 if(row.expectedState==='متوفر')return row.observedPresent?'مطابق للمخزون المتاح':'غير موجود بحسب العد - يحتاج متابعة';
 return row.observedPresent?'موجود فعليا لكن خارج رصيد البيع - يحتاج مراجعة':'لم يعثر عليه؛ حالة النظام ليست متوفرة للبيع';
}
export function batchRows(rows,batchId,actor,reason,at){
 check(Array.isArray(rows)&&rows.length>0&&rows.length<=MAX_BATCH,'يجب ان تحتوي الدفعة على 1 الى 6 بنود.');
 check(sid(batchId)&&batchId.length<=32,'مرجع الدفعة غير صالح.');
 const keys=new Set();
 return rows.map((r,i)=>{
  check(r.kind==='qty'||r.kind==='serial','نوع بند غير صالح.');
  const key=r.kind+'|'+(r.kind==='qty'?r.sku:r.serial);check(!keys.has(key),'الصنف او السيريال مكرر في الدفعة.');keys.add(key);
  const data=r.kind==='qty'?makeCount({...r,reason,actor,at}):evidence({...r,reason,actor,at});
  const batchSlot=String(i+1);
  return {kind:r.kind,id:batchId+'-'+batchSlot,data:{...data,batchId,batchSlot}};
 });
}
export function sourceMatches(entry,source,product){
 return entry.kind==='qty'?isCurrent(entry.data,source,product):serialCurrent(entry.data,source,product);
}
