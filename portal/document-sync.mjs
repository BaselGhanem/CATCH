import {validReference} from './model.mjs';
import {creditSummary,repairWarrantySummary} from './projections.mjs?v=booking1';
import {issuedCashSummary} from '../pos/cash-customer-model.mjs';
export const PAGE_SIZE=25;
export const SOURCE_QUERIES=Object.freeze({
 cash:{collection:'saleCustomerLinks',field:'customerId',section:'invoiceSummaries',kind:'cash_invoice_issued_summary'},
 credit:{collection:'installmentSchedules',field:'customerId',section:'invoiceSummaries',kind:'credit_invoice_summary'},
 warranty:{collection:'repairIntakes',field:'customerRef',section:'warrantyStatus',kind:'repair_warranty_summary'}
});
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const stamp=t=>!!t&&typeof t.toMillis==='function'&&Number.isFinite(t.toMillis());
const timestampKey=t=>stamp(t)?[t.seconds??Math.floor(t.toMillis()/1000),t.nanoseconds??Math.round((t.toMillis()%1000)*1e6)]:null;
const sameTime=(a,b)=>JSON.stringify(timestampKey(a))===JSON.stringify(timestampKey(b));
const amount=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e9;
export function verifyBinding(binding,contact,expected=null){
 check(binding?.active===true&&validReference(binding.customerRef)&&stamp(binding.verifiedAt)&&validReference(binding.verifiedBy),'حساب العميل غير معتمد او غير موثق.');
 check(!expected||binding.customerRef===expected,'تغير ربط العميل. اعد فتح الحساب.');
 check(contact?.archived===false,'جهة الاتصال غير فعالة.');
 return binding.customerRef;
}
export function documentBasis(d){
 return JSON.stringify(Object.keys(d??{}).filter(k=>k!=='publishedAt').sort().map(k=>[k,stamp(d[k])?timestampKey(d[k]):d[k]]));
}
/** Source reads are injected; no customer-facing write occurs here. */
export async function buildCustomerDocument(kind,id,customerRef,read,timestamp,publishedAt){
 const q=SOURCE_QUERIES[kind];check(q&&validReference(id)&&validReference(customerRef),'مرجع او نوع مستند غير صالح.');
 if(kind==='cash'){
  const [sale,link]=await Promise.all([read('salesReceipts',id),read('saleCustomerLinks',id)]);
  return {section:q.section,data:issuedCashSummary(id,customerRef,sale,link,publishedAt)};
 }
 if(kind==='credit'){
  const [sale,plan,ledger,reversal,payout]=await Promise.all(['salesReceipts','installmentSchedules','installmentBalances','approvedReturns','settlementReceipts'].map(k=>read(k,id)));
  return {section:q.section,data:creditSummary(id,customerRef,sale,plan,ledger??null,publishedAt,reversal??null,payout?.kind==='refund'&&payout.sourceId===id?payout:null)};
 }
 const [intake,state,warranty]=await Promise.all(['repairIntakes','repairLifecycles','repairServiceWarranties'].map(k=>read(k,id)));
 if(intake?.customerRef!==customerRef)throw Error('الصيانة لا ترتبط بهذا العميل.');
 if(state?.state!=='delivered'||!warranty)return null;
 return {section:q.section,data:repairWarrantySummary(id,customerRef,intake,state,warranty,timestamp,publishedAt)};
}
/** Never overwrite an existing projection of a different kind or immutable historical facts. */
export function classifyProjection(kind,id,fresh,old){
 const expected=SOURCE_QUERIES[kind];check(expected&&validReference(id)&&fresh?.kind===expected.kind,'نوع مستند غير مطابق.');
 const key=kind==='warranty'?'intakeId':'receiptId';
 check(fresh[key]===id,'مرجع المستند غير مطابق.');
 if(!old)return 'new';
 if(old.kind!==fresh.kind||old[key]!==id||!stamp(old.publishedAt))return 'conflict';
 if(documentBasis(old)===documentBasis(fresh))return 'current';
 // Issued cash invoice and service warranty are immutable source statements, not live balances.
 if(kind!=='credit')return 'conflict';
 const allowed=new Set(['kind','receiptId','invoiceNo','issuedAt','totalMills','paidMills','balanceMills','reversed','refundDueMills','refundPaidMills','publishedAt']);
 if(Object.keys(old).some(k=>!allowed.has(k))||old.invoiceNo!==fresh.invoiceNo||!sameTime(old.issuedAt,fresh.issuedAt)||old.totalMills!==fresh.totalMills||
    !amount(old.paidMills)||!amount(old.balanceMills)||old.paidMills>old.totalMills||old.paidMills>fresh.paidMills)return 'conflict';
 if(old.reversed===true){
  if(fresh.reversed!==true||!amount(old.refundDueMills)||!amount(old.refundPaidMills)||old.refundDueMills!==fresh.refundDueMills||old.refundPaidMills>fresh.refundPaidMills||old.balanceMills!==0)return 'conflict';
 }else if(old.paidMills+old.balanceMills!==old.totalMills||Object.hasOwn(old,'refundDueMills')||Object.hasOwn(old,'refundPaidMills'))return 'conflict';
 return 'refresh';
}
/** Query rows must bind to the already verified CRM ID. Scan never writes. */
export async function inspectCandidates({kind,customerRef,candidates,read,readProjection,timestamp,publishedAt,checkCurrent=()=>{}}){
 const q=SOURCE_QUERIES[kind];check(q&&validReference(customerRef)&&Array.isArray(candidates)&&candidates.length<=PAGE_SIZE,'نطاق الفحص غير صالح.');
 const rows=[],seen=new Set();
 for(let i=0;i<candidates.length;i+=4){
  checkCurrent();
  const group=candidates.slice(i,i+4);
  for(const r of group){check(validReference(r.id)&&!seen.has(r.id),'مرجع مكرر او غير صالح.');seen.add(r.id);}
  rows.push(...await Promise.all(group.map(async entry=>{
   if(entry.data?.[q.field]!==customerRef)return {id:entry.id,status:'conflict',detail:'مرجع العميل غير مطابق.'};
   try{
    const r=await buildCustomerDocument(kind,entry.id,customerRef,read,timestamp,publishedAt);
    if(!r)return {id:entry.id,status:'ineligible',detail:'لم تسلم الصيانة او لم تصدر كفالة.'};
    const old=await readProjection(r.section,entry.id);
    return {id:entry.id,status:classifyProjection(kind,entry.id,r.data,old),fresh:r.data,basis:documentBasis(r.data),old};
   }catch(e){return {id:entry.id,status:'unavailable',detail:e?.code==='permission-denied'?'صلاحية قراءة المصدر غير متاحة.':'تعذر مطابقة المصدر الفعلي.'};}
  })));
  checkCurrent();
 }
 return rows;
}
/** A transaction adapter must provide reads and write; the approved current binding must be re-read in that same transaction. */
export async function reconcileDocument({kind,id,customerRef,readBinding,readContact,read,readProjection,write,timestamp,publishedAt,expectedBasis=null,allowNew=true}){
 const binding=await readBinding();
 check(binding?.active===true&&validReference(binding.customerRef)&&binding.customerRef===customerRef,'تغير ربط العميل او لم يعد فعالا.');
 const verified=verifyBinding(binding,await readContact(binding.customerRef),customerRef);
 const r=await buildCustomerDocument(kind,id,verified,read,timestamp,publishedAt);
 if(!r)return 'ineligible';
 if(expectedBasis!==null&&documentBasis(r.data)!==expectedBasis)return 'changed';
 const old=await readProjection(r.section,id),state=classifyProjection(kind,id,r.data,old);
 if(state==='new'&&!allowNew)return 'not-published';
 if(['new','refresh'].includes(state)){await write(r.section,id,r.data);return state==='new'?'published':'updated';}
 return state;
}
