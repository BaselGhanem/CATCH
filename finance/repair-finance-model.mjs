export const repairMethods=['cash','card','cliq'];
export const repairMoney=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000000;
export const repairKey=s=>typeof s==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(s)&&s!=='.'&&s!=='..';
export function remainingRepair(charge,balance){
 if(!charge||!repairKey(charge.quoteId)||!repairMoney(charge.amount))throw Error('المقابل المالي غير متاح او غير صالح.');
 const paid=balance===undefined?0:balance.paid;
 if(!repairMoney(paid)||paid>charge.amount)throw Error('رصيد الصيانة غير صالح.');
 return {amount:charge.amount,paid,remaining:charge.amount-paid};
}
export function validRepairPayment(p){
 return p&&repairKey(p.intakeId)&&repairMoney(p.amount)&&p.amount>0&&repairMethods.includes(p.method)&&repairKey(p.actor)&&repairKey(p.approvedBy)&&p.actor!==p.approvedBy;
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
  rows.set(d.id,{id:d.id,date,amount:d.amount,paid:0,remaining:d.amount});
 }
 for(const p of payments){
  const r=rows.get(p.intakeId),date=dayOf(p.at);
  check(repairKey(p.id)&&!seen.has(p.id)&&validRepairPayment(p)&&r&&date>=r.date&&date<=asOf,'قبض صيانة غير مرتبط بمقابل موثق');
  seen.add(p.id);r.paid+=p.amount;r.remaining-=p.amount;
  check(r.remaining>=0,'تجاوز المقبوض قيمة الصيانة');
 }
 const out=[...rows.values()].sort((a,b)=>b.remaining-a.remaining||a.date.localeCompare(b.date));
 return {rows:out,totals:out.reduce((a,r)=>({amount:a.amount+r.amount,paid:a.paid+r.paid,remaining:a.remaining+r.remaining}),{amount:0,paid:0,remaining:0})};
}
