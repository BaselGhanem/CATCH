export const repairMethods=['cash','card','cliq'];
export const repairMoney=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000000;
export const repairKey=s=>typeof s==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(s)&&s!=='.'&&s!=='..';
export function remainingRepair(charge,balance){
 if(!charge||!repairKey(charge.quoteId)||!repairMoney(charge.amount))throw Error('المقابل المالي غير متاح او غير صالح.');
 const paid=balance===undefined?0:balance.paid;
 if(!repairMoney(paid)||paid>charge.amount)throw Error('رصيد الصيانة غير صالح.');
 return {amount:charge.amount,paid,remaining:charge.amount-paid};
}
export const isRepairRefund=p=>!!p&&Object.hasOwn(p,'refundOf');
export function validRepairPayment(p){
 return p&&repairKey(p.intakeId)&&repairMoney(p.amount)&&p.amount>0&&repairMethods.includes(p.method)&&repairKey(p.actor)&&repairKey(p.approvedBy)&&p.actor!==p.approvedBy&&(!isRepairRefund(p)||(repairKey(p.refundOf)&&p.refundOf.length<=125&&repairKey(p.intentId)&&(!p.id||p.id==='rr-'+p.refundOf)));
}
export function refundRepairTerms(charge,balance,source,sourceId){
 const state=remainingRepair(charge,balance);
 if(state.remaining!==0||!repairKey(sourceId)||sourceId.length>125||!validRepairPayment(source)||isRepairRefund(source))throw Error('الصرف يقتصر على سند قبض فعلي لصيانة مدفوعة بالكامل ومطالبة كفالة معتمدة.');
 return {intakeId:source.intakeId,amount:source.amount,method:source.method,refundOf:sourceId};
}
export function repairBalanceAfter(charge,balance,amount){
 const r=remainingRepair(charge,balance);
 if(!repairMoney(amount)||amount<=0||amount>r.remaining)throw Error('المبلغ يتجاوز المتبقي للصيانة.');
 return r.paid+amount;
}
// Separate service balances by job through a historical closing date;
// an accepted quote is not a contractual due date.
export function repairReceivablesAsOf(charges,payments,asOf,dayOf){
 const rows=new Map(),seen=new Set(),check=(x,m)=>{if(!x)throw Error(m);};
 for(const d of charges){
  const date=dayOf(d.at);
  check(repairKey(d.id)&&!rows.has(d.id)&&repairKey(d.quoteId)&&repairMoney(d.amount)&&date<=asOf,'مقابل صيانة غير مطابق');
  rows.set(d.id,{id:d.id,date,amount:d.amount,paid:0,refunded:0,remaining:d.amount});
 }
 const collected=new Map();
 for(const p of payments.filter(p=>!isRepairRefund(p))){
  const r=rows.get(p.intakeId),date=dayOf(p.at);
  check(repairKey(p.id)&&!seen.has(p.id)&&validRepairPayment(p)&&r&&date>=r.date&&date<=asOf,'قبض صيانة غير مرتبط بمقابل موثق');
  seen.add(p.id);collected.set(p.id,p);r.paid+=p.amount;r.remaining-=p.amount;
  check(r.remaining>=0,'تجاوز المقبوض قيمة الصيانة');
 }
 for(const p of payments.filter(isRepairRefund)){
  const r=rows.get(p.intakeId),source=collected.get(p.refundOf),date=dayOf(p.at);
  check(repairKey(p.id)&&!seen.has(p.id)&&validRepairPayment(p)&&r&&source&&source.intakeId===p.intakeId&&source.amount===p.amount&&source.method===p.method&&p.id==='rr-'+p.refundOf&&date>=dayOf(source.at)&&date<=asOf&&r.remaining===0,'صرف صيانة غير مطابق لسند القبض');
  seen.add(p.id);r.refunded+=p.amount;check(r.refunded<=r.paid,'تجاوز المبلغ المقبوض');
 }
 const out=[...rows.values()].sort((a,b)=>b.remaining-a.remaining||a.date.localeCompare(b.date));
 return {rows:out,totals:out.reduce((a,r)=>({amount:a.amount+r.amount,paid:a.paid+r.paid,refunded:a.refunded+r.refunded,remaining:a.remaining+r.remaining}),{amount:0,paid:0,refunded:0,remaining:0})};
}
