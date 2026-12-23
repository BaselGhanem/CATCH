import {isCreditReturn} from '../payments/credit-refund-model.mjs';
import {agePlan,dayOf,methods} from './model.mjs?v=repairrefund1';
const num=n=>Number.isSafeInteger(n)&&n>=0;
const id=s=>typeof s==='string'&&s.length>0;
const date=(v,asOf)=>{const d=dayOf(v);if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||d>asOf)throw Error('تاريخ مستند غير مطابق للفترة');return d;};
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const unique=(rows,key)=>{const map=new Map();for(const d of rows){check(id(d.id)&&!map.has(d.id),'معرف مستند غير صالح او مكرر');map.set(d.id,key(d));}return map;};
const bands=['current','days30','days60','days90','over90'];
const zero=()=>Object.fromEntries(bands.map(k=>[k,0]));
export function receivableAsOf(plans,payments,asOf,returns=[]){
 const m=unique(plans,p=>{check(p.receiptId===p.id&&id(p.customerId)&&p.state==='open'&&date(p.at,asOf),'خطة ذمة غير مكتملة');return {p,paid:0};});
 unique(payments,p=>{const x=m.get(p.planId);check(x&&num(p.amount)&&p.amount>0&&methods.includes(p.method)&&date(p.at,asOf)>=dayOf(x.p.at),'سند تحصيل غير مرتبط بخطة سليمة');x.paid+=p.amount;});
 const reversed=unique(returns.filter(isCreditReturn),r=>{const x=m.get(r.saleId);check(x&&r.id===r.saleId&&num(r.cancelled)&&r.paid===x.paid&&r.cancelled===x.p.principal-x.paid&&date(r.at,asOf)>=dayOf(x.p.at),'عكس ذمة غير مطابق للرصيد التاريخي');return r.cancelled;});
 const rows=[];for(const [id,{p,paid}] of m){const a=agePlan(p,paid,asOf),cancelled=reversed.get(id)??0;rows.push({id,customer:p.customerId,date:dayOf(p.at),...a,...(reversed.has(id)?{...zero(),outstanding:0}:{}),cancelled});}
 const groups=new Map();for(const r of rows){const g=groups.get(r.customer)??{customer:r.customer,principal:0,paid:0,outstanding:0,cancelled:0,...zero()};for(const k of ['principal','paid','outstanding','cancelled',...bands])g[k]+=r[k];groups.set(r.customer,g);}
 return {rows:rows.sort((a,b)=>b.outstanding-a.outstanding),groups:[...groups.values()].sort((a,b)=>b.outstanding-a.outstanding),totals:rows.reduce((a,r)=>{for(const k of ['principal','paid','outstanding','cancelled',...bands])a[k]+=r[k];return a;},{principal:0,paid:0,outstanding:0,cancelled:0,...zero()})};
}
export function payableAsOf(receipts,returns,payments,asOf,terms=[]){
 const m=unique(receipts,r=>{check(id(r.supplierId)&&num(r.qty)&&r.qty>0&&num(r.costFils)&&num(r.totalFils)&&r.totalFils===r.qty*r.costFils&&date(r.at,asOf),'سند استلام غير مكتمل');return {r,returned:0,paid:0};});
 unique(returns,x=>{const a=m.get(x.receiptId);check(a&&x.supplierId===a.r.supplierId&&x.sku===a.r.sku&&x.costFils===a.r.costFils&&num(x.qty)&&x.qty>0&&num(x.totalFils)&&x.totalFils===x.qty*x.costFils&&date(x.at,asOf)>=dayOf(a.r.at),'مردود مشتريات غير مطابق');a.returned+=x.totalFils;});
 unique(payments,x=>{const a=m.get(x.receiptId);check(a&&x.supplierId===a.r.supplierId&&num(x.amount)&&x.amount>0&&methods.includes(x.method)&&id(x.approvedBy)&&x.actor!==x.approvedBy&&date(x.at,asOf)>=dayOf(a.r.at),'دفعة مورد غير مطابقة');a.paid+=x.amount;});
 const documented=unique(terms,t=>{
  const r=m.get(t.id)?.r, raw=t.dueAt?.toDate?.()??(t.dueAt instanceof Date?t.dueAt:null);
  check(r&&t.supplierId===r.supplierId&&id(t.actor)&&id(t.evidence)&&t.evidence.length<=300&&date(t.at,asOf)>=dayOf(r.at)&&raw&&Number.isFinite(raw.getTime())&&raw.toISOString().endsWith('T00:00:00.000Z')&&raw.getUTCFullYear()>=2000&&raw.getUTCFullYear()<2100,'شروط استحقاق غير مطابقة');
  return raw.toISOString().slice(0,10);
 });
 const rows=[];for(const [id,{r,returned,paid}] of m){
  check(returned<=r.totalFils&&paid<=r.totalFils,'تجاوز قيمة سند الاستلام');
  const net=r.totalFils-returned,owing=Math.max(0,net-paid),credit=Math.max(0,paid-net),d=dayOf(r.at),dueDate=documented.get(id)??null;
  const age=dueDate===null?null:Math.floor((Date.parse(asOf)-Date.parse(dueDate))/86400000);
  const k=age===null?'unknownDue':age<=0?'current':age<=30?'days30':age<=60?'days60':age<=90?'days90':'over90';
  rows.push({id,supplier:r.supplierId,invoice:r.supplierInvoice,date:d,dueDate,received:r.totalFils,returned,paid,owing,credit,...zero(),unknownDue:0,[k]:owing});
 }
 const keys=['received','returned','paid','owing','credit',...bands,'unknownDue'],base=()=>Object.fromEntries(keys.map(k=>[k,0])),groups=new Map(),totals=base();for(const r of rows){const g=groups.get(r.supplier)??{supplier:r.supplier,...base()};for(const k of keys){g[k]+=r[k];totals[k]+=r[k];}groups.set(r.supplier,g);}
 return {rows:rows.sort((a,b)=>b.owing-a.owing),groups:[...groups.values()].sort((a,b)=>b.owing-a.owing),totals};
}
export function periodStatement(result,profitAllowed){
 const s=result.summary;
 const complete=result.issues.length===0;
 const margin=profitAllowed&&s.gross!==null?s.gross:null;
 // This is a sales-only contribution; repair income, payroll and unposted items are excluded.
 const contribution=margin!==null&&s.expenses!==null&&complete&&!s.capitalizedCostUnreconciled?margin-s.expenses:null;
 const tender=['cash','card','cliq','bank'].map(k=>{const t=result.totals[k]??{debit:0,credit:0};return {account:k,inflow:t.debit,outflow:t.credit,net:t.debit-t.credit};});
 const cashCoverage=complete&&[s.expenses,s.collected,s.supplierPaid,s.refundPaid,s.transferred,s.payrollPaid,s.repairCollected,s.repairRefunded].every(v=>Number.isSafeInteger(v));
 return {netSales:s.net,cost:margin===null?null:s.cogs-s.returnedCost,margin,expenses:s.expenses,payrollPaid:s.payrollPaid,contribution,capitalizedCostUnreconciled:!!s.capitalizedCostUnreconciled,tender,cashCoverage};
}
