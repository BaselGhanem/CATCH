export const labels={cash:'نقد',card:'بطاقة',cliq:'CliQ',bank:'بنك',customer:'عميل',mixed:'متعدد الوسائل'};
export const channels=['cash','card','cliq'];
export const isMoney=n=>Number.isSafeInteger(n)&&n>0&&n<=1000000000;
export const key=s=>typeof s==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(s)&&!['.','..'].includes(s);
export function refundTerms(r,s){
 if(r?.format!=='return-spark-v1'||!isMoney(r.total)||!['spark-v1','spark-v2','spark-v3'].includes(s?.format)||!isMoney(s.total)||r.total>s.total||r.saleNumber!==s.number)throw Error('المردود او الفاتورة غير صالحين للتسوية.');
 const paid=s.paid??{},used=channels.filter(k=>Number.isSafeInteger(paid[k])&&paid[k]===s.total);
 if(used.length!==1||channels.some(k=>k!==used[0]&&paid[k]!==0))throw Error('المردود المختلط يحتاج تخصيص دفعات مستقلا؛ لا يمكن صرفه تلقائيا.');
 return {amount:r.total,from:used[0],to:'customer'};
}
export function validTransfer(x){
 return x.kind==='transfer'&&x.sourceId===null&&isMoney(x.amount)&&((x.to==='bank'&&channels.includes(x.from))||(x.from==='bank'&&x.to==='cash'));
}
export function validSettlement(x){
 return !!x&&key(x.actor)&&key(x.approvedBy)&&x.actor!==x.approvedBy&&isMoney(x.amount)&&
 (validTransfer(x)||(x.kind==='refund'&&key(x.sourceId)&&channels.includes(x.from)&&x.to==='customer')||(x.kind==='refund_mixed'&&key(x.sourceId)&&key(x.saleId)&&x.from==='mixed'&&x.to==='customer'&&validAllocation(x.allocation,x.amount)));
}
const nonnegative=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000000;
export const emptyAllocation=()=>Object.fromEntries(channels.map(k=>[k,0]));
export function validAllocation(a,amount,remaining=null){
 return !!a&&Object.keys(a).length===3&&channels.every(k=>nonnegative(a[k])&&(!remaining||a[k]<=remaining[k]))&&channels.reduce((s,k)=>s+a[k],0)===amount;
}
export function mixedRefundTerms(r,s,balance=null){
 if(r?.format!=='return-spark-v1'||!key(r.saleId)||!isMoney(r.total)||!['spark-v1','spark-v2','spark-v3'].includes(s?.format)||!isMoney(s.total)||r.total>s.total||r.saleNumber!==s.number||!validAllocation(s.paid,s.total)||channels.filter(k=>s.paid[k]>0).length<2)throw Error('الفاتورة ليست نقدية متعددة وسائل الدفع.');
 const settled=balance?.paid??emptyAllocation();
 if(!channels.every(k=>nonnegative(settled[k])&&settled[k]<=s.paid[k]))throw Error('رصيد وسائل الصرف غير صالح.');
 const remaining=Object.fromEntries(channels.map(k=>[k,s.paid[k]-settled[k]])),total=channels.reduce((n,k)=>n+remaining[k],0);
 if(total<r.total)throw Error('المتبقي عبر وسائل الدفع لا يغطي المردود.');
 // Distribute proportional to remaining original tender amounts; allocate rounding
 // residual only where available. Operator may change the mix within these caps.
 const suggested=Object.fromEntries(channels.map(k=>[k,Number(BigInt(r.total)*BigInt(remaining[k])/BigInt(total))]));
 let left=r.total-channels.reduce((n,k)=>n+suggested[k],0);
 for(const k of channels){const n=Math.min(left,remaining[k]-suggested[k]);suggested[k]+=n;left-=n;}
 if(left||!validAllocation(suggested,r.total,remaining))throw Error('تعذر توزيع القيمة.');
 return {kind:'refund_mixed',saleId:r.saleId,amount:r.total,from:'mixed',to:'customer',remaining,settled,suggested};
}
export const nextAllocation=(paid,allocation)=>Object.fromEntries(channels.map(k=>[k,paid[k]+allocation[k]]));
