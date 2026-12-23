import {classifyExchangeSources} from './exchange-reversal-model.mjs';
import {isCreditReturn} from '../payments/credit-refund-model.mjs';
import {validRepairPayment,isRepairRefund} from './repair-finance-model.mjs?v=repairrefund1';
import {validSettlement} from './settlements-model.mjs?v=basket3';
const channels=['cash','card','cliq'];
const valid=n=>Number.isSafeInteger(n)&&n>=0&&n<=Number.MAX_SAFE_INTEGER;
export function fils(value){
 const s=String(value);
 if(!/^\d{1,7}(\.\d{1,3})?$/.test(s))throw Error('ادخل قيمة غير سالبة حتى ثلاث منازل عشرية.');
 const [a,b='']=s.split('.'),n=Number(a)*1000+Number(b.padEnd(3,'0'));
 if(n>1000000000)throw Error('المبلغ خارج النطاق.');
 return n;
}
export function reconcile(session,{sales=[],collections=[],expenses=[],returns=[],supplierPayments=[],settlements=[],payrollPayments=[],repairPayments=[],exchangeReversals=[],exchangeParents=exchangeReversals,exchangePayouts=[],exchangeOriginals=new Map(),exchangeIssues=[]}){
 if(!valid(session.openingCash))throw Error('رصيد افتتاحي غير صالح.');
 const inflows={cash:0,card:0,cliq:0},outflows={cash:0,card:0,cliq:0},invoice={cash:0,card:0,cliq:0},payment={cash:0,card:0,cliq:0};
 const scoped=rows=>rows.filter(r=>r.actor===session.actor);
 const safeAdd=(o,k,n)=>{if(!channels.includes(k)||!valid(n)||!valid(o[k]+n))throw Error('سجل تسوية غير صالح.');o[k]+=n;};
 const repairIn={cash:0,card:0,cliq:0},repairOut={cash:0,card:0,cliq:0};let refundReview=0;const supplierOut={cash:0,card:0,cliq:0},refundOut={cash:0,card:0,cliq:0},transferOut={cash:0,card:0,cliq:0},transferIn={cash:0,card:0,cliq:0},payrollOut={cash:0,card:0,cliq:0};
 for(const s of scoped(sales)){
  if(!['spark-v1','spark-v2','spark-v3','spark-credit-v1','spark-exchange-v1'].includes(s.format)||!s.paid||!channels.every(k=>valid(s.paid[k]))||!valid(s.total))throw Error('فاتورة غير مدعومة ضمن الجلسة.');
  const tender=channels.reduce((n,k)=>n+s.paid[k],0);
  if(tender>s.total||(s.format==='spark-exchange-v1'&&(!valid(s.tradeCredit)||tender+s.tradeCredit!==s.total))||(['spark-v1','spark-v2','spark-v3'].includes(s.format)&&tender!==s.total))throw Error('دفعات فاتورة غير متطابقة.');
  for(const k of channels)safeAdd(invoice,k,s.paid[k]);
 }
 for(const p of scoped(collections)){if(!valid(p.amount)||p.amount<=0)throw Error('سند تحصيل غير صالح.');safeAdd(payment,p.method,p.amount);}
 for(const p of scoped(repairPayments)){if(!validRepairPayment(p))throw Error('سند قبض صيانة غير صالح.');if(isRepairRefund(p)){safeAdd(repairOut,p.method,p.amount);safeAdd(outflows,p.method,p.amount);}else {safeAdd(repairIn,p.method,p.amount);safeAdd(inflows,p.method,p.amount);}}
 for(const p of scoped(expenses)){if(!valid(p.amount)||p.amount<=0)throw Error('سند صرف غير صالح.');safeAdd(outflows,p.method,p.amount);}
 for(const p of scoped(supplierPayments)){if(!valid(p.amount)||p.amount<=0)throw Error('سند دفع مورد غير صالح.');safeAdd(supplierOut,p.method,p.amount);safeAdd(outflows,p.method,p.amount);}
 for(const p of scoped(payrollPayments)){if(!valid(p.amount)||p.amount<=0||![...channels,'bank'].includes(p.method))throw Error('سند راتب غير صالح.');if(p.method!=='bank'){safeAdd(payrollOut,p.method,p.amount);safeAdd(outflows,p.method,p.amount);}}
 for(const x of scoped(settlements)){
  if(!validSettlement(x))throw Error('سند تسوية غير صالح.');
  if(x.kind==='refund'){safeAdd(refundOut,x.from,x.amount);safeAdd(outflows,x.from,x.amount);}
  else if(x.kind==='refund_mixed'){for(const k of channels){safeAdd(refundOut,k,x.allocation[k]);safeAdd(outflows,k,x.allocation[k]);}}
  else {if(channels.includes(x.from)){safeAdd(transferOut,x.from,x.amount);safeAdd(outflows,x.from,x.amount);}if(channels.includes(x.to)){safeAdd(transferIn,x.to,x.amount);safeAdd(inflows,x.to,x.amount);}}
 }
 const xr=classifyExchangeSources({reversals:exchangeParents??[],payouts:exchangePayouts??[],originals:exchangeOriginals});
 if(exchangeReversals===null||exchangeParents===null||exchangePayouts===null||exchangeIssues.length||xr.issues.length)throw Error('مصادر الغاء الاستبدال ورد الفرق غير مكتملة.');
 const current=new Set(exchangeReversals.map(r=>r.id));
 for(const r of scoped(xr.reversals.filter(r=>current.has(r.id)))){if(!valid(refundReview+r.refundDue))throw Error('قيمة رد فرق الاستبدال غير صالحة.');refundReview+=r.refundDue;}
 for(const p of scoped(xr.payouts)){safeAdd(refundOut,p.method,p.amount);safeAdd(outflows,p.method,p.amount);}
 for(const r of scoped(returns)){const amount=isCreditReturn(r)?r.refundDue:r.total;if(!valid(amount)||!valid(refundReview+amount))throw Error('سجل مردود غير صالح.');refundReview+=amount;}
 for(const k of channels){safeAdd(inflows,k,invoice[k]);safeAdd(inflows,k,payment[k]);}
 const expected=Object.fromEntries(channels.map(k=>[k,(k==='cash'?session.openingCash:0)+inflows[k]-outflows[k]]));
 if(!Object.values(expected).every(Number.isSafeInteger))throw Error('اجمالي خارج النطاق.');
 const observed=session.state==='closed'?session.counted:null;
 if(observed&&!channels.every(k=>valid(observed[k])))throw Error('قيم جرد غير صالحة.');
 const variance=observed?Object.fromEntries(channels.map(k=>[k,observed[k]-expected[k]])):null;
 return {invoice,payment,inflows,outflows,supplierOut,refundOut,transferOut,transferIn,payrollOut,repairIn,repairOut,expected,observed,variance,refundReview,counts:{sales:scoped(sales).length,collections:scoped(collections).length,repairPayments:scoped(repairPayments).filter(x=>!isRepairRefund(x)).length,repairRefunds:scoped(repairPayments).filter(isRepairRefund).length,expenses:scoped(expenses).length,supplierPayments:scoped(supplierPayments).length,returns:scoped(returns).length}};
}
