// Customer-facing records are minimal source-backed summaries, never internal receipt or cost records.
import {validReference} from './model.mjs';
const mills=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e9;
const stamp=t=>typeof t?.toMillis==='function'&&Number.isFinite(t.toMillis());
export function creditSummary(id,customerRef,sale,plan,ledger,publishedAt,reversal=null,payout=null){
 if(!validReference(id)||!validReference(customerRef)||sale?.format!=='spark-credit-v1'||sale.creditId!==id||plan?.receiptId!==id||plan.customerId!==customerRef||plan.state!=='open'||!stamp(sale.at)||!Number.isSafeInteger(sale.number)||sale.number<1||!mills(sale.total)||!mills(plan.principal))throw Error('لا توجد فاتورة تقسيط مرتبطة بهذا العميل.');
 const paid=sale.paid;
 if(!paid||!['cash','card','cliq'].every(k=>mills(paid[k])))throw Error('بيانات الدفع غير مكتملة.');
 const initial=paid.cash+paid.card+paid.cliq, collected=ledger===null?0:ledger?.paid;
 if(!mills(collected)||collected>plan.principal||initial+plan.principal!==sale.total)throw Error('لا يمكن مطابقة رصيد الفاتورة مع المصدر.');
 if(reversal){
  if(reversal.saleId!==id||reversal.qty!==sale.qty||reversal.total!==sale.total||reversal.cancelled!==plan.principal-collected||reversal.refundDue!==initial+collected||!mills(reversal.refundDue)||(payout&&(payout.kind!=='refund'||payout.sourceId!==id||payout.amount!==reversal.refundDue)))throw Error('عكس الذمة غير مطابق للمصدر.');
  return {kind:'credit_invoice_summary',receiptId:id,invoiceNo:sale.number,issuedAt:sale.at,totalMills:sale.total,paidMills:initial+collected,balanceMills:0,reversed:true,refundDueMills:reversal.refundDue,refundPaidMills:payout?.amount??0,publishedAt};
 }
 return {kind:'credit_invoice_summary',receiptId:id,invoiceNo:sale.number,issuedAt:sale.at,totalMills:sale.total,paidMills:initial+collected,balanceMills:plan.principal-collected,publishedAt};
}
export function repairWarrantySummary(id,customerRef,intake,state,warranty,timestamp,publishedAt){
 if(!validReference(id)||!validReference(customerRef)||intake?.customerRef!==customerRef||state?.state!=='delivered'||!warranty||!stamp(warranty.issuedAt)||typeof warranty.service!=='string'||!warranty.service||typeof warranty.terms!=='string'||!warranty.terms||!Number.isInteger(warranty.days)||warranty.days<1||warranty.days>365)throw Error('لا توجد كفالة صيانة موثقة لهذا العميل.');
 const expiry=timestamp(warranty.issuedAt,warranty.days);
 if(!stamp(expiry))throw Error('تاريخ الكفالة غير صالح.');
 return {kind:'repair_warranty_summary',intakeId:id,productName:warranty.service,terms:warranty.terms,issuedAt:warranty.issuedAt,expiresAt:expiry,publishedAt};
}
// Half-hour capacity is one booking per branch; slot ID is canonical UTC milliseconds.
export function appointmentSlotId(scheduledAt){
 if(!stamp(scheduledAt)||scheduledAt.toMillis()%1800000!==0)throw Error('اختار بداية موعد عند الدقيقة 00 او 30.');
 return String(scheduledAt.toMillis());
}
export function appointmentSummary(id,request,scheduledAt,now,publishedAt){
 if(!validReference(id)||request?.kind!=='appointment'||!stamp(scheduledAt)||scheduledAt.toMillis()<=now||scheduledAt.toMillis()>now+90*86400000)throw Error('اختر موعدا مستقبليا خلال 90 يوما مرتبطا بطلب موعد فعلي.');
 return {kind:'appointment_confirmation',requestId:id,status:'confirmed',scheduledAt,confirmedAt:publishedAt,cancelledAt:null,reason:null,slotId:appointmentSlotId(scheduledAt)};
}
export const escapeHtml=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function printableSummary(title,lines){
 return '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escapeHtml(title)+'</title><style>body{font:16px Tahoma,Arial,sans-serif;color:#281c23;margin:30px;line-height:1.8}main{max-width:680px;margin:auto;border:1px solid #e9dce1;border-radius:22px;overflow:hidden}header{background:#571029;color:#fff;padding:28px}header small{letter-spacing:3px}section{padding:24px}p{padding:8px 0;margin:0;border-bottom:1px solid #e9dce1}footer{padding:20px;color:#74656b;font-size:12px}@media print{body{margin:0}main{border:none}header{color:#000;background:white;border-bottom:3px solid #571029}}</style><main><header><small>CATCH CUSTOMER CARE</small><h1>'+escapeHtml(title)+'</h1></header><section>'+lines.filter(Boolean).map(x=>'<p>'+escapeHtml(x)+'</p>').join('')+'</section><footer>ملخص خاص للعميل حسب اخر نشر من الفرع. ليس فاتورة ضريبية رسمية.</footer></main></html>';
}
