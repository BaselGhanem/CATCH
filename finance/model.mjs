import {classifyExchangeSources,verifiedExchangeCost} from './exchange-reversal-model.mjs';
import {isCreditReturn,validCreditReturn} from '../payments/credit-refund-model.mjs';
import {allocatedTerms} from '../payments/installment-model.mjs?v=advanced1';
import {repairMoney,repairKey,validRepairPayment,isRepairRefund} from './repair-finance-model.mjs?v=repairrefund1';
import {validSettlement} from './settlements-model.mjs?v=basket3';
const money = n => Number.isSafeInteger(n) && n >= 0;
const dayFormatter = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Amman',year:'numeric',month:'2-digit',day:'2-digit'});
export const localDay = d => {const x=Object.fromEntries(dayFormatter.formatToParts(d).map(p=>[p.type,p.value]));return x.year+'-'+x.month+'-'+x.day;};
export const dayOf = x => localDay(x.toDate?.()??new Date(x));
export const accounts = {
 bank:'بنك (حركات موثقة)',cash:'نقد',card:'بطاقات قيد التسوية',cliq:'CliQ قيد التسوية',receivable:'ذمم عملاء',inventory:'المخزون',tax:'ضريبة مبيعات',revenue:'مبيعات',returns:'مردودات المبيعات',
 cogs:'تكلفة المبيعات',refund:'مردودات مستحقة التسوية',supplier:'مشتريات مستحقة المطابقة',wip:'قطع صيانة قيد التسوية',repairDue:'ذمم صيانة موثقة',repairBilled:'مقابل صيانة قبل فصل الضريبة',repairWarrantyRefund:'بدل كفالة صيانة مدفوع',opening:'ارصدة افتتاحية قيد المطابقة',expense:'مصاريف تشغيلية',payroll:'صافي رواتب مدفوعة (موثقة)'
};
export const methods=['cash','card','cliq'];
const supported=new Set(['spark-v1','spark-v2','spark-v3','spark-credit-v1','spark-exchange-v1']);
const linesOf=s=>s.format==='spark-v3'?[s.a,s.b,s.c]:s.format==='spark-v2'?[s.a,s.b]:[s];
const ident = x => typeof x==='string'&&x.length>0;
function purchaseCost(line,costs){
 const c=costs.get(line.costVersion);
 if(!c||!money(c.costFils)||c.productId!==line.sku||(line.serial&&c.serial!==line.serial))return null;
 const total=c.costFils*line.qty;return money(total)?total:null;
}
export function project({sales=[],returns=[],purchases=[],purchaseReturns=[],parts=[],opened=[],expenses=null,collections=null,supplierPayments=null,settlements=null,payrollPayments=null,repairCharges=null,repairPayments=null,costs=new Map(),originals=new Map(),costAllowed=false,exchangeReversals=[],exchangeParents=exchangeReversals,exchangePayouts=[],exchangeIssues=[]}){
 const summary={sales:0,returns:0,tax:0,returnTax:0,net:0,cash:0,card:0,cliq:0,credit:0,trade:0,cogs:0,returnedCost:0,purchase:0,purchaseReturns:0,repairParts:0,opening:0,invoiceCount:0,refundsToReconcile:0,expenses:expenses===null?null:0,collected:collections===null?null:0,supplierPaid:supplierPayments===null?null:0,refundPaid:settlements===null?null:0,transferred:settlements===null?null:0,payrollPaid:payrollPayments===null?null:0,repairBilled:repairCharges===null?null:0,repairCollected:repairPayments===null?null:0,repairRefunded:repairPayments===null?null:0};
 const entries=[],issues=[];
 summary.exchangeReversed=0;summary.exchangeRefundDue=0;summary.exchangeRefundPaid=0;summary.exchangeTradeReturned=0;let missingCosts=0,missingReturnTax=0,invalidSales=0,invalidReturns=0;
 const add=(source,date,desc,debits,credits)=>{
  const convert=(type,items)=>Object.entries(items).filter(([k,n])=>n>0).map(([account,n])=>({account,[type]:n}));
  const rows=[...convert('debit',debits),...convert('credit',credits)];
  if(!rows.length)return;
  if(rows.some(r=>!money(r.debit??r.credit))||rows.reduce((s,r)=>s+(r.debit??0)-(r.credit??0),0)!==0){issues.push(source+': قيد غير متوازن، لم يحتسب');return;}
  entries.push({source,date,desc,rows});
 };
 const bad=(id,reason)=>issues.push(id+': '+reason);
 for(const s of sales){
  const id=s.id,ls=linesOf(s),paid=s.paid??{},tenders=methods.reduce((n,k)=>n+(paid[k]??NaN),0);
  if(!supported.has(s.format)||!ls.every(l=>l&&ident(l.sku)&&money(l.qty)&&l.qty>0&&money(l.tax)&&money(l.total)&&money(l.unitPrice)&&l.qty*l.unitPrice+l.tax===l.total)||!methods.every(k=>money(paid[k]))||!money(s.total)||ls.reduce((n,l)=>n+l.total,0)!==s.total){invalidSales++;bad(id,'صيغة فاتورة غير مدعومة او غير مكتملة');continue;}
  const tax=ls.reduce((n,l)=>n+l.tax,0),trade=s.format==='spark-exchange-v1'?s.tradeCredit:0,credit=s.format==='spark-credit-v1'?s.total-tenders:0;
  if(!money(trade)||!money(credit)||tenders+trade+credit!==s.total){invalidSales++;bad(id,'عدم تطابق وسائل التسوية');continue;}
  summary.sales+=s.total;summary.tax+=tax;summary.credit+=credit;summary.trade+=trade;summary.invoiceCount++;
  methods.forEach(k=>summary[k]+=paid[k]);
  const date=dayOf(s.at);
  add('SALE/'+id,date,'فاتورة '+s.number,{...paid,receivable:credit,inventory:trade},{revenue:s.total-tax,tax});
  if(costAllowed){for(const l of ls){const c=purchaseCost(l,costs);if(c===null){missingCosts++;bad(id,'تكلفة سطر '+l.sku+' غير متاحة');continue;}summary.cogs+=c;add('COGS/'+id+'/'+l.sku,date,'تكلفة فاتورة '+s.number,{cogs:c},{inventory:c});}}
 }
 for(const r of returns){
  if(r.format!=='return-spark-v1'||!money(r.total)||!money(r.qty)||r.qty<1||!money(r.beforeQty)||!['sellable','damaged'].includes(r.condition)){invalidReturns++;bad(r.id,'مردود غير مكتمل');continue;}
  summary.returns+=r.total;
  const original=originals.get(r.saleId),line=original&&linesOf(original).find(l=>l?.sku===r.sku),date=dayOf(r.at);
  const credit=isCreditReturn(r);
  if(credit&&!validCreditReturn(r,original)){invalidReturns++;bad(r.id,'عكس ذمة غير مطابق');continue;}
  summary.refundsToReconcile+=credit?r.refundDue:r.total;
  if(!line||!money(line.qty)||line.qty<r.beforeQty+r.qty||!money(line.tax)||!money(line.total)||!money(line.unitPrice)||line.total!==line.qty*line.unitPrice+line.tax||Math.floor(line.total*(r.beforeQty+r.qty)/line.qty)-Math.floor(line.total*r.beforeQty/line.qty)!==r.total){missingReturnTax++;bad(r.id,'مرجع الفاتورة الاصلية غير متاح');}
  else {const tax=r.total-r.qty*line.unitPrice;summary.returnTax+=tax;add('RETURN/'+r.id,date,'مردود فاتورة '+r.saleNumber,{returns:r.total-tax,tax},credit?{refund:r.refundDue,receivable:r.cancelled}:{refund:r.total});}
  if(costAllowed&&r.condition==='sellable'){const c=purchaseCost(r,costs);if(c===null){missingCosts++;bad(r.id,'تكلفة المردود غير متاحة');}else{summary.returnedCost+=c;add('RET-COST/'+r.id,date,'استرجاع مخزون صالح',{inventory:c},{cogs:c});}}
 }
 const xr=classifyExchangeSources({reversals:exchangeParents??[],payouts:exchangePayouts??[],originals,costs});
 const xrPeriod=new Set((exchangeReversals??[]).map(r=>r.id));
 const exchangeIncomplete=exchangeReversals===null||exchangeParents===null||exchangePayouts===null||exchangeIssues.length>0||xr.issues.length>0;
 if(exchangeIncomplete){
  for(const issue of [...exchangeIssues,...xr.issues])bad('EXCHANGE',issue);
  if(exchangeReversals===null||exchangeParents===null||exchangePayouts===null)bad('EXCHANGE','مصدر الغاء الاستبدال او رد فرق السعر غير متاح');
  invalidReturns++;summary.exchangeReversed=null;summary.exchangeRefundDue=null;summary.exchangeRefundPaid=null;summary.exchangeTradeReturned=null;summary.refundPaid=null;
 }
 for(const r of xr.reversals.filter(v=>xrPeriod.has(v.id))){
  summary.returns+=r.total;summary.returnTax+=r.tax;summary.refundsToReconcile+=r.refundDue;
  if(summary.exchangeReversed!==null){summary.exchangeReversed+=r.total;summary.exchangeRefundDue+=r.refundDue;summary.exchangeTradeReturned+=r.tradeCredit;}
  add('EXCHANGE-REVERSAL/'+r.id,dayOf(r.at),'الغاء استبدال موثق',r.debit,r.credit);
  if(costAllowed){const c=verifiedExchangeCost(r,costs.get(r.costVersion));if(c===null){missingCosts++;bad(r.id,'تكلفة الجهاز المسترجع من الاستبدال غير متاحة');}else{summary.returnedCost+=c.amount;add('EXCHANGE-COST/'+r.id,dayOf(r.at),'استرجاع تكلفة الجهاز المباع',c.debit,c.credit);}}
 }
 for(const p of xr.payouts){if(summary.refundPaid!==null)summary.refundPaid+=p.amount;if(summary.exchangeRefundPaid!==null)summary.exchangeRefundPaid+=p.amount;add('EXCHANGE-PAYOUT/'+p.id,dayOf(p.at),'رد فرق استبدال موثق',p.debit,p.credit);}
 if(costAllowed){
  for(const [records,key,prefix,reverse] of [[purchases,'purchase','PUR',false],[purchaseReturns,'purchaseReturns','PUR-RETURN',true]])for(const p of records){
   if(!money(p.totalFils)||!money(p.qty)||!money(p.costFils)||p.qty*p.costFils!==p.totalFils){bad(p.id,'حركة توريد غير مكتملة');continue;}
   const n=p.totalFils;summary[key]+=n;const a={inventory:n},b={supplier:n};add(prefix+'/'+p.id,dayOf(p.at),'حركة المورد '+p.supplierId,reverse?b:a,reverse?a:b);
  }
  for(const p of parts){const c=purchaseCost(p,costs);if(c===null){bad(p.id,'تكلفة قطع الصيانة غير متاحة');continue;}summary.repairParts+=c;add('PART/'+p.id,dayOf(p.at),'صرف قطعة للصيانة '+p.intakeId,{wip:c},{inventory:c});}
  for(const p of opened){if(!money(p.qty)||!money(p.costFils)||!money(p.qty*p.costFils)){bad(p.id,'رصيد افتتاحي غير مكتمل');continue;}const n=p.qty*p.costFils;summary.opening+=n;add('OPEN/'+p.id,dayOf(p.at),'اثبات مخزون افتتاحي',{inventory:n},{opening:n});}
 }
 if(settlements!==null){
  for(const x of settlements){
   if(!validSettlement(x)){summary.refundPaid=null;summary.transferred=null;bad(x.id,'سند تسوية غير مكتمل');continue;}
   if(x.kind==='refund'||x.kind==='refund_mixed'){if(summary.refundPaid!==null)summary.refundPaid+=x.amount;add('REFUND-PAY/'+x.id,dayOf(x.at),'صرف مردود '+x.sourceId,{refund:x.amount},x.kind==='refund_mixed'?x.allocation:{[x.from]:x.amount});}
   else {if(summary.transferred!==null)summary.transferred+=x.amount;add('TRANSFER/'+x.id,dayOf(x.at),'تحويل موثق',{[x.to]:x.amount},{[x.from]:x.amount});}
  }
 }
 if(supplierPayments!==null){
  for(const p of supplierPayments){
   if(!ident(p.receiptId)||!ident(p.supplierId)||!ident(p.approvedBy)||p.approvedBy===p.actor||!methods.includes(p.method)||!money(p.amount)||p.amount<1){summary.supplierPaid=null;bad(p.id,'سند دفع مورد غير مكتمل');continue;}
   if(summary.supplierPaid!==null)summary.supplierPaid+=p.amount;
   add('SUP-PAY/'+p.id,dayOf(p.at),'دفع مورد '+p.supplierId+' / '+p.receiptId,{supplier:p.amount},{[p.method]:p.amount});
  }
 }
 if(collections!==null){
  for(const p of collections){
   if(!ident(p.planId)||!ident(p.actor)||!methods.includes(p.method)||!money(p.amount)||p.amount<1){summary.collected=null;bad(p.id,'سند تحصيل غير مكتمل');continue;}
   if(summary.collected!==null)summary.collected+=p.amount;
   add('COLLECTION/'+p.id,dayOf(p.at),'تحصيل خطة '+p.planId,{[p.method]:p.amount},{receivable:p.amount});
  }
 }
 if(expenses!==null){
  for(const e of expenses){
   if(!money(e.amount)||e.amount<1||!methods.includes(e.method)||!ident(e.reference)||!ident(e.category)||!ident(e.approvedBy)||e.approvedBy===e.actor){summary.expenses=null;bad(e.id,'مصروف غير مكتمل');continue;}
   if(summary.expenses!==null)summary.expenses+=e.amount;
   add('EXPENSE/'+e.id,dayOf(e.at),'مصروف '+e.reference+' / '+e.category,{expense:e.amount},{[e.method]:e.amount});
  }
 }
 if(repairCharges!==null){
  for(const d of repairCharges){
   if(!repairKey(d.id)||!repairKey(d.quoteId)||!repairKey(d.actor)||!repairMoney(d.amount)){summary.repairBilled=null;bad(d.id,'مقابل صيانة غير مكتمل');continue;}
   if(summary.repairBilled!==null)summary.repairBilled+=d.amount;
   add('REPAIR-CHARGE/'+d.id,dayOf(d.at),'مقابل صيانة موثق (لم تفصل الضريبة)',{repairDue:d.amount},{repairBilled:d.amount});
  }
 }
 if(repairPayments!==null){
  for(const d of repairPayments){
   if(!repairKey(d.id)||!validRepairPayment(d)){summary.repairCollected=null;summary.repairRefunded=null;bad(d.id,'حركة صيانة غير مكتملة');continue;}
   if(isRepairRefund(d)){if(summary.repairRefunded!==null)summary.repairRefunded+=d.amount;add('REPAIR-REFUND/'+d.id,dayOf(d.at),'بدل كفالة لسند '+d.refundOf,{repairWarrantyRefund:d.amount},{[d.method]:d.amount});}
   else {if(summary.repairCollected!==null)summary.repairCollected+=d.amount;add('REPAIR-PAY/'+d.id,dayOf(d.at),'قبض صيانة '+d.intakeId,{[d.method]:d.amount},{repairDue:d.amount});}
  }
 }
 if(payrollPayments!==null){
  for(const p of payrollPayments){
   if(!money(p.amount)||p.amount<1||![...methods,'bank'].includes(p.method)||!ident(p.actor)||!ident(p.approvedBy)){summary.payrollPaid=null;bad(p.id,'سند راتب غير مكتمل');continue;}
   if(summary.payrollPaid!==null)summary.payrollPaid+=p.amount;
   add('PAYROLL/'+p.id,dayOf(p.at),'صافي رواتب مدفوعة - حركة موثقة',{payroll:p.amount},{[p.method]:p.amount});
  }
 }
 if(exchangeIncomplete){summary.returns=null;summary.returnTax=null;summary.refundsToReconcile=null;}
 // Device cost includes a previously posted expense: no capitalisation GL yet.
 summary.capitalizedCostUnreconciled=costAllowed&&[...costs.values()].some(c=>c?.capitalizedExpense===true);
 summary.net=missingReturnTax||invalidSales||invalidReturns?null:summary.sales-summary.tax-summary.returns+summary.returnTax;
 summary.gross=costAllowed&&!missingCosts&&summary.net!==null?summary.net-summary.cogs+summary.returnedCost:null;
 const totals={};for(const e of entries)for(const r of e.rows){const a=totals[r.account]??={debit:0,credit:0};a.debit+=r.debit??0;a.credit+=r.credit??0;}
 return {summary,entries:entries.sort((a,b)=>b.date.localeCompare(a.date)||a.source.localeCompare(b.source)),totals,issues};
}
export function agePlan(p,paid,asOf){
 if(!money(p.principal)||!money(paid)||paid>p.principal||!Number.isInteger(p.months)||p.months<1||p.months>36||p.principal<p.months)throw Error('خطة غير سليمة');
 const buckets={current:0,days30:0,days60:0,days90:0,over90:0};
 for(const t of allocatedTerms(p,paid,asOf)){
  const age=Math.floor((Date.parse(asOf)-Date.parse(t.date))/86400000);
  const k=age<=0?'current':age<=30?'days30':age<=60?'days60':age<=90?'days90':'over90';buckets[k]+=t.remaining;
 }
 return {principal:p.principal,paid,outstanding:p.principal-paid,...buckets};
}
export const csvCell = v => '"'+String(v??'').replace(/^[=+@-]/,x=>"'"+x).replaceAll('"','""')+'"';
