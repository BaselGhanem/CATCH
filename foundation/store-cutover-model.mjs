import {digest,normalize} from './model.mjs';
import {currentStoreReport} from '../analytics/current-store-model.mjs';
const fils=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&Number.isSafeInteger(Math.round(v*1000))&&Math.abs(v*1000-Math.round(v*1000))<.0001?Math.round(v*1000):null;
const skuOk=v=>typeof v==='string'&&/^[A-Z0-9_-]{1,70}$/.test(v);
export async function inspectSingleStore(state,{taxBySku={}}={}){
 const mapped=normalize(state,'main'),sourceHash=await digest(state),report=currentStoreReport(state,{from:'2000-01-01',to:'2099-12-31'});
 const blockers=[],opening=[],seen=new Set();const totals={units:null,stockValue:null,sales:null,returns:null,gross:null,cogs:null};
 if(!report.valid||!report.stock)blockers.push('سجل المبيعات او المخزون غير مطابق؛ راجع المستندات قبل التفعيل.');
 else {totals.sales=report.total.sales;totals.returns=report.total.returns;totals.gross=report.total.profit;totals.cogs=report.total.cogs;totals.units=report.stock.qty;totals.stockValue=report.stock.value;if(totals.stockValue!==Math.round(mapped.totals.inventoryValue*1000)||totals.units!==mapped.totals.inventoryUnits)blockers.push('فرق بين رصيد المصدر وتقرير الجرد.');}
 // The legacy app keeps movements newest-first. Every product must reconcile to its exact
 // current closing quantity. A missing history is not treated as proof of an opening balance.
 for(const p of state.products){
  const sku=String(p.sku??'').trim().toUpperCase(),cost=fils(p.cost),sale=fils(p.sell),history=state.movements.filter(m=>m.productId===p.id).slice().reverse();let qty=0,valid=true;
  for(const m of history){if(!Number.isSafeInteger(m.change)||!Number.isSafeInteger(m.balance)||m.balance<0||qty+m.change!==m.balance){valid=false;break;}qty=m.balance;}
  if(!valid||qty!==p.qty)blockers.push('حركات المخزون لا تطابق رصيد '+p.name);
  if(!skuOk(sku)||seen.has(sku)||cost===null||sale===null||sale<1||cost>sale||p.qty>99999)blockers.push('كود او سعر او تكلفة تحتاج مراجعة: '+p.name);
  seen.add(sku);
  if(p.trackSerial)blockers.push('رصيد IMEI يتطلب مسار افتتاح مسلسل موثق: '+p.name);
  const rate=Object.hasOwn(taxBySku,sku)?taxBySku[sku]:p.taxBps;const taxBps=Number.isInteger(rate)&&rate>=0&&rate<=10000?rate:null;
  if(taxBps===null)blockers.push('نسبة الضريبة للعمليات الجديدة غير مسجلة: '+p.name);
  opening.push({id:p.id,sku,name:p.name,qty:p.qty,costFils:cost,sellFils:sale,taxBps,trackSerial:!!p.trackSerial});
 }
 // Preserve all historical documents in the verified import. Existing open liabilities
 // require explicit balanced opening rather than fabricating operational receipts.
 const due=(x)=>{const total=fils(x.total),paid=fils(x.paid);return total===null||paid===null||paid>total?null:total-paid;};
 const receivables=state.sales.map(due),payables=state.purchases.map(due);
 if(receivables.some(x=>x===null||x>0))blockers.push('ذمم عملاء تحتاج افتتاحا مطابقا او مراجعة.');
 if(payables.some(x=>x===null||x>0))blockers.push('ذمم موردين تحتاج افتتاحا مطابقا او مراجعة.');
 if(state.repairs.some(x=>!['تم التسليم','ملغي','غير قابل للاصلاح'].includes(x.status)))blockers.push('طلبات صيانة مفتوحة تحتاج نقل حالة موثق.');
 if(state.customers.length||state.suppliers.length||state.repairs.length||state.warranties.length||state.purchases.length||state.expenses.length)blockers.push('سجلات اضافية تتطلب مسار افتتاح متخصص قبل التفعيل.');
 if(opening.length!==1)blockers.push('مسار التفعيل الحالي محدد لصنف افتتاح واحد مطابق؛ لا يتجاهل اصنافا اخرى.');
 const cash=state.payments.reduce((n,x)=>{const v=fils(x.amount);return n===null||v===null||!['قبض','صرف'].includes(x.kind)?null:n+(x.kind==='قبض'?v:-v);},0);
 if(cash===null)blockers.push('حركة مقبوضات او مدفوعات غير مكتملة.');
 return {sourceHash,archiveId:'store-'+sourceHash,counts:mapped.sourceCounts,totals:{...totals,recordedTenderMovement:cash,receivables:receivables.some(x=>x===null)?null:receivables.reduce((a,b)=>a+b,0),payables:payables.some(x=>x===null)?null:payables.reduce((a,b)=>a+b,0)},opening,blockers,readyForOpening:blockers.length===0};
}
