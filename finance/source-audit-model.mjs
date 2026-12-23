import {dayOf,accounts} from './model.mjs?v=repairrefund1';
import {isRepairRefund} from './repair-finance-model.mjs?v=repairrefund1';
const good=n=>Number.isSafeInteger(n)&&n>=0;
const sum=(a,b)=>{const n=a+b;if(!Number.isSafeInteger(n))throw Error('مجموع مالي خارج النطاق');return n};
const amountOf=(r,k)=>good(r[k])?r[k]:null;
const safeDay=t=>{try{return dayOf(t)}catch{return null}};
const desc=(id,prefix,r,amount)=>({id,reference:prefix+'/'+id,date:safeDay(r.at),amount});
const cost=(line,costs)=>{
 const c=costs?.get(line.costVersion),n=c?.costFils*line.qty;
 return c&&c.productId===line.sku&&(!line.serial||c.serial===line.serial)&&good(c.costFils)&&good(line.qty)&&good(n)?n:null;
};
const list=(rows,mapper)=>rows===null?null:rows.map(mapper);
const simple=(rows,prefix,key='amount')=>list(rows,r=>desc(r.id,prefix,r,amountOf(r,key)));
function costLineRows(sales,costs){
 return sales.flatMap(s=>{
  const ls=s.format==='spark-v3'?[s.a,s.b,s.c]:s.format==='spark-v2'?[s.a,s.b]:['spark-v1','spark-credit-v1','spark-exchange-v1'].includes(s.format)?[s]:[];
  if(!ls.length)return [desc(s.id,'COGS',s,null)];
  return ls.map((l,i)=>desc(s.id+'/'+(l?.sku??'invalid-'+i),'COGS',s,l?cost(l,costs):null));
 });
}
export const exclusions=['دفتر استاذ فعلي غير مرحل: لا يوجد اعتماد قيد مستقل او اقفال فترة محاسبية','ارصدة افتتاحية للصندوق والبنك والذمم وحقوق الملكية وارصدة الحسابات التاريخية الكاملة غير متوفرة في هذا الكشف','مستندات الضريبة الفعلية والمساهمات القانونية لصاحب العمل وتحويل الضمان والضريبة غير مثبتة بهذه الحركات','استحقاقات الرواتب غير المدفوعة والاستهلاك والتسويات المحاسبية وتوزيع الشحن والتكاليف الرأسمالية لا تمثل قيودا مكتملة','المبالغ المقروءة ليست رصيد بنك او حساب ختامي؛ المطابقة البنكية الخارجية والمراجعة المحاسبية لازمة'];
export function expectedGroups(s){
 const group=(label,items)=>({label,items});
 const rows=(k)=>s[k]??null;
 const xr=rows('exchangeReversals'),xp=rows('exchangePayouts'),sales=rows('sales'),returns=rows('returns'),costs=s.costs;
 return [
 group('فواتير البيع',simple(sales,'SALE','total')),
 group('مردودات البيع',simple(returns,'RETURN','total')),
 group('الغاء الاستبدال',simple(xr,'EXCHANGE-REVERSAL','total')),
 group('صرف فرق الاستبدال',list(xp,r=>desc(r.saleId+'/'+r.method,'EXCHANGE-PAYOUT',r,amountOf(r,'amount')))),
 group('تكلفة سطور البيع',s.costAllowed&&sales?costLineRows(sales,costs):null),
 group('تكلفة المردود الصالح',s.costAllowed&&returns?list(returns.filter(r=>r.condition==='sellable'),r=>desc(r.id,'RET-COST',r,cost(r,costs))):null),
 group('تكلفة الاستبدال المسترجع',s.costAllowed&&xr?list(xr,r=>desc(r.id,'EXCHANGE-COST',r,cost({...r,qty:1},costs))):null),
 group('استلامات المشتريات',simple(rows('purchases'),'PUR','totalFils')),
 group('مردودات المشتريات',simple(rows('purchaseReturns'),'PUR-RETURN','totalFils')),
 group('مدفوعات الموردين',simple(rows('supplierPayments'),'SUP-PAY')),
 group('تكلفة قطع صيانة',list(rows('parts'),r=>desc(r.id,'PART',r,cost(r,costs)))),
 group('فتح مخزون موثق',list(rows('opened'),r=>desc(r.id,'OPEN',r,good(r.qty)&&good(r.costFils)&&good(r.qty*r.costFils)?r.qty*r.costFils:null))),
 group('تحصيل اقساط',simple(rows('collections'),'COLLECTION')),
 group('سندات الصرف والتحويل',list(rows('settlements'),r=>desc(r.id,r.kind==='transfer'?'TRANSFER':r.kind==='refund'||r.kind==='refund_mixed'?'REFUND-PAY':'INVALID',r,amountOf(r,'amount')))),
 group('مصروفات مدفوعة',simple(rows('expenses'),'EXPENSE')),
 group('مقابل الصيانة',simple(rows('repairCharges'),'REPAIR-CHARGE')),
 group('تحصيل الصيانة وبدل الكفالة',list(rows('repairPayments'),r=>desc(r.id,isRepairRefund(r)?'REPAIR-REFUND':'REPAIR-PAY',r,amountOf(r,'amount')))),
 group('صافي الرواتب المدفوعة',simple(rows('payrollPayments'),'PAYROLL'))];
}
function entryAmount(e){
 let d=0,c=0;
 if(!Array.isArray(e.rows)||!e.rows.length)return null;
 for(const r of e.rows){const a=r.debit??0,b=r.credit??0;if(!Object.hasOwn(accounts,r.account)||!good(a)||!good(b)||(a>0)===(b>0))return null;d=sum(d,a);c=sum(c,b);}
 return d===c?d:null;
}
export function sourceAudit(result,sources){
 const entries=new Map(),duplicates=new Set(),issues=[...result.issues],account=new Map();
 for(const e of result.entries){
  if(entries.has(e.source)){duplicates.add(e.source);continue;}entries.set(e.source,{e,n:entryAmount(e)});
 }
 for(const id of duplicates)issues.push(id+': قيد مستنتج مكرر؛ لا يجمع');
 for(const [id,{e,n}] of entries){
  if(n===null||duplicates.has(id)){issues.push(id+': قيد غير متوازن او مكرر');continue;}
  for(const row of e.rows){const x=account.get(row.account)??{account:row.account,debit:0,credit:0};x.debit=sum(x.debit,row.debit??0);x.credit=sum(x.credit,row.credit??0);account.set(row.account,x);}
 }
 const seen=new Set(),exceptions=[];
 const groups=expectedGroups(sources).map(g=>{
  if(g.items===null)return {label:g.label,status:'unavailable',read:null,represented:null,zero:null,unmatched:null,sourceAmount:null,representedAmount:null};
  let represented=0,zero=0,unmatched=0,sourceAmount=0,representedAmount=0,unknown=false;
  for(const x of g.items){
   const r=entries.get(x.reference),duplicate=seen.has(x.reference)||duplicates.has(x.reference);seen.add(x.reference);
   if(!good(x.amount))unknown=true;else sourceAmount=sum(sourceAmount,x.amount);
   if(duplicate||!good(x.amount)||!x.date||r&&(r.n!==x.amount||r.e.date!==x.date)||!r&&x.amount!==0){
    unmatched++;exceptions.push({group:g.label,...x,reason:duplicate?'مرجع مكرر':!good(x.amount)?'مبلغ المصدر او التكلفة غير متاح':!r?'لا يوجد اثر مستنتج مطابق':'اختلاف القيمة او التاريخ'});continue;
   }
   if(!r&&x.amount===0){zero++;continue;}
   represented++;representedAmount=sum(representedAmount,r.n);
  }
  return {label:g.label,status:unmatched?'partial':'represented',read:g.items.length,represented,zero,unmatched,sourceAmount:unknown?null:sourceAmount,representedAmount};
 });
 for(const id of entries.keys())if(!seen.has(id))exceptions.push({group:'اثر غير مرتبط',reference:id,date:entries.get(id).e.date,amount:entries.get(id).n,reason:'لا يوجد مصدر مقابل ضمن القراءة'});
 const rows=[...account.values()].sort((a,b)=>a.account.localeCompare(b.account)).map(x=>({...x,label:accounts[x.account],net:x.debit-x.credit}));
 const totals=rows.reduce((a,r)=>({debit:sum(a.debit,r.debit),credit:sum(a.credit,r.credit)}),{debit:0,credit:0});
 if(totals.debit!==totals.credit)throw Error('حركة غير متوازنة، لا يمكن عرض المجاميع');
 return {rows,totals,groups,issues,exceptions,partial:issues.length>0||exceptions.length>0||groups.some(g=>g.status==='unavailable')||!!result.summary.capitalizedCostUnreconciled,capitalizedCostUnreconciled:!!result.summary.capitalizedCostUnreconciled};
}
