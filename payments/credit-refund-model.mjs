const money=x=>Number.isSafeInteger(x)&&x>=0&&x<=1e9;
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
export const methods=['cash','card','cliq'];
export function reversalTerms(s,p,paid){
 check(s?.format==='spark-credit-v1'&&s.serial===null&&p?.state==='open'&&s.creditId===p.receiptId,'هذه ليست فاتورة ذمة غير مسلسلة قابلة للعكس.');
 check(money(s.total)&&money(p.principal)&&money(paid)&&paid<=p.principal&&methods.every(k=>money(s.paid?.[k]))&&p.principal+s.paid.cash+s.paid.card+s.paid.cliq===s.total,'رصيد الذمة او مرجع الدفعات غير مطابق.');
 const cancelled=p.principal-paid,refundDue=s.total-cancelled;
 return {sku:s.sku,qty:s.qty,total:s.total,paid,cancelled,refundDue};
}
export const isCreditReturn=r=>r?.format==='return-spark-v1'&&Object.hasOwn(r,'approval');
export function validCreditReturn(r,s){
 return isCreditReturn(r)&&s?.format==='spark-credit-v1'&&s.creditId===r.saleId&&s.serial===null&&r.id===r.saleId&&r.saleNumber===s.number&&r.qty===s.qty&&r.beforeQty===0&&r.total===s.total&&money(r.paid)&&money(r.cancelled)&&money(r.refundDue)&&r.total===r.cancelled+r.refundDue&&methods.includes(r.refundMethod)&&r.actor!==r.approvedBy;
}
