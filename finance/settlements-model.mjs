export const labels={cash:'نقد',card:'بطاقة',cliq:'CliQ',bank:'بنك',customer:'عميل'};
export const channels=['cash','card','cliq'];
export const isMoney=n=>Number.isSafeInteger(n)&&n>0&&n<=1000000000;
export const key=s=>typeof s==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(s)&&!['.','..'].includes(s);
export function refundTerms(r,s){
 if(r?.format!=='return-spark-v1'||!isMoney(r.total)||!['spark-v1','spark-v2'].includes(s?.format)||!isMoney(s.total)||r.total>s.total||r.saleNumber!==s.number)throw Error('المردود او الفاتورة غير صالحين للتسوية.');
 const paid=s.paid??{},used=channels.filter(k=>Number.isSafeInteger(paid[k])&&paid[k]===s.total);
 if(used.length!==1||channels.some(k=>k!==used[0]&&paid[k]!==0))throw Error('المردود المختلط يحتاج تخصيص دفعات مستقلا؛ لا يمكن صرفه تلقائيا.');
 return {amount:r.total,from:used[0],to:'customer'};
}
export function validTransfer(x){
 return x.kind==='transfer'&&x.sourceId===null&&isMoney(x.amount)&&((x.to==='bank'&&channels.includes(x.from))||(x.from==='bank'&&x.to==='cash'));
}
export function validSettlement(x){
 return !!x&&key(x.actor)&&key(x.approvedBy)&&x.actor!==x.approvedBy&&isMoney(x.amount)&&
 (validTransfer(x)||(x.kind==='refund'&&key(x.sourceId)&&channels.includes(x.from)&&x.to==='customer'));
}
