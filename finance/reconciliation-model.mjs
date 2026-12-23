const signed=n=>Number.isSafeInteger(n)&&Math.abs(n)<=1000000000;
const positive=n=>signed(n)&&n>=0;
export const channels=['cash','card','cliq','bank'];
const verify=(v,m)=>{if(!v)throw Error(m);};
export const signedFils=value=>{
 const s=String(value);verify(/^-?\d{1,7}(\.\d{1,3})?$/.test(s),'ادخل رصيدا صحيحا حتى ثلاث منازل عشرية');
 const [a,b='']=s.replace(/^-/,'').split('.'),n=(Number(a)*1000+Number(b.padEnd(3,'0')))*(s.startsWith('-')?-1:1);verify(signed(n),'الرصيد خارج النطاق');return n;
};
export function reconcileAmounts(open,close,inflow,outflow){
 verify(signed(open)&&signed(close)&&positive(inflow)&&positive(outflow),'قيمة مطابقة غير سليمة');
 const expected=open+inflow-outflow,variance=close-expected;
 verify(signed(expected)&&signed(variance),'قيمة المطابقة خارج النطاق');
 return {open,close,inflow,outflow,expected,variance};
}
export function tenderEvidence(report,channel){
 verify(channels.includes(channel)&&report?.summary&&report.issues.length===0,'لا يمكن اعتماد تقرير ناقص او فيه استثناءات');
 const s=report.summary;
 verify([s.expenses,s.collected,s.supplierPaid,s.refundPaid,s.transferred,s.payrollPaid,s.repairCollected,s.repairRefunded].every(positive),'احد مصادر الحركة غير متاح');
 const details=[];
 for(const entry of report.entries){
  for(const row of entry.rows.filter(x=>x.account===channel)){
   const debit=row.debit??0,credit=row.credit??0;
   verify(positive(debit)&&positive(credit)&&(debit>0)!==(credit>0)&&typeof entry.source==='string'&&typeof entry.date==='string','قيد دفع غير صالح');
   details.push([entry.date,entry.source,debit,credit]);
  }
 }
 details.sort((a,b)=>a[0].localeCompare(b[0])||a[1].localeCompare(b[1])||a[2]-b[2]||a[3]-b[3]);
 const inflow=details.reduce((n,r)=>n+r[2],0),outflow=details.reduce((n,r)=>n+r[3],0);
 verify(positive(inflow)&&positive(outflow)&&details.length<=10000,'الحركة خارج نطاق المطابقة');
 return {inflow,outflow,count:details.length,details};
}
export async function fingerprint(e,branch,from,to,channel){
 const bytes=new TextEncoder().encode(JSON.stringify(['catch-period-v1',branch,from,to,channel,e.details]));
 return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(v=>v.toString(16).padStart(2,'0')).join('');
}
export const sameEvidence=(d,e,hash)=>d.fingerprint===hash&&d.count===e.count&&d.inflow===e.inflow&&d.outflow===e.outflow;
