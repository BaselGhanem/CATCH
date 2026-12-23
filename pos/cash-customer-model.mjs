const id=x=>typeof x==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(x)&&x!=='.'&&x!=='..';
const time=v=>v?.toMillis?.()??+(v?.toDate?.()??new Date(v));
const money=x=>Number.isSafeInteger(x)&&x>=0&&x<=1e9;
export const cashFormats=['spark-v1','spark-v2','spark-v3'];
export function exactCashCustomerLink(s,l){
 if(!s||!l||!cashFormats.includes(s.format)||!id(l.customerId)||!id(s.actor)||l.actor!==s.actor||l.receiptNo!==s.number||l.total!==s.total||!Number.isFinite(time(l.at))||time(l.at)!==time(s.at))return false;
 return money(s.total)&&['cash','card','cliq'].every(k=>money(s.paid?.[k]))&&['cash','card','cliq'].reduce((n,k)=>n+s.paid[k],0)===s.total;
}
export function issuedCashSummary(idKey,customerId,s,l,publishedAt){
 if(!id(idKey)||!exactCashCustomerLink(s,l)||l.customerId!==customerId)throw Error('الفاتورة النقدية غير مرتبطة بهذا العميل من المصدر.');
 return {kind:'cash_invoice_issued_summary',receiptId:idKey,invoiceNo:s.number,issuedAt:s.at,totalMills:s.total,paidMills:s.total,balanceMills:0,publishedAt};
}
