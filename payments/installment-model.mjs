/** Deterministic FIFO installment allocation in integer fils; no interest or fees. */
const assert=(ok,message)=>{if(!ok)throw Error(message);};
const money=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e9;
const stamp=x=>x?.toDate?.()??(x instanceof Date?x:new Date(x));
export function isoDate(v){const d=stamp(v);assert(Number.isFinite(d.getTime()),'تاريخ استحقاق غير صالح.');return d.toISOString().slice(0,10);}
export function dueDate(day){
 assert(typeof day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(day),'حدد تاريخ الاستحقاق.');
 const date=new Date(day+'T09:00:00Z');assert(Number.isFinite(date.getTime())&&isoDate(date)===day,'تاريخ غير صالح.');return date;
}
export function termsOf(p){
 const {principal,months}=p;
 assert(money(principal)&&Number.isInteger(months)&&months>=1&&months<=36&&principal>=months,'قيمة خطة الاقساط غير صالحة.');
 const first=stamp(p.firstDue),firstDay=isoDate(first);
 if(Object.hasOwn(p,'custom')){
  assert(Array.isArray(p.custom)&&p.custom.length===months&&months<=6,'تعريف الاقساط المخصصة غير صالح.');
  let previous='',sum=0;
  const terms=p.custom.map(x=>{
   const date=isoDate(x.due),d=stamp(x.due);
   assert(money(x.amount)&&x.amount>0&&date>previous&&d>=first&&d<=new Date(first.getTime()+1096*86400000),'راجع ترتيب وتواريخ ومبالغ الاقساط المخصصة.');
   previous=date;sum+=x.amount;return {date,amount:x.amount};
  });
  assert(terms[0].date===firstDay&&stamp(p.custom[0].due).getTime()===first.getTime()&&sum===principal,'مجموع الاقساط او اول استحقاق لا يطابق الذمة.');
  return terms;
 }
 const regular=Math.floor(principal/months);
 return Array.from({length:months},(_,i)=>{
  const month=first.getUTCMonth()+i,y=first.getUTCFullYear(),d=Math.min(first.getUTCDate(),new Date(Date.UTC(y,month+1,0)).getUTCDate());
  return {date:isoDate(new Date(Date.UTC(y,month,d))),amount:regular+(i===months-1?principal%months:0)};
 });
}
export function allocatedTerms(p,paid,asOf){
 assert(money(paid)&&paid<=p.principal,'الرصيد المدفوع غير صالح.');
 let left=paid;
 return termsOf(p).map(t=>{const applied=Math.min(left,t.amount);left-=applied;const remaining=t.amount-applied;return {...t,paid:applied,remaining,status:remaining===0?'paid':t.date<asOf?'overdue':t.date===asOf?'today':'upcoming'};});
}
export function allocationDelta(p,before,amount,asOf){
 assert(money(amount)&&amount>0&&money(before)&&before+amount<=p.principal,'الدفعة تتجاوز الرصيد.');
 const old=allocatedTerms(p,before,asOf),next=allocatedTerms(p,before+amount,asOf);
 return next.map((x,i)=>({...x,applied:x.paid-old[i].paid})).filter(t=>t.applied>0);
}
