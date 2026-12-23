const validId=s=>typeof s==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(s)&&s!=='.'&&s!=='..';
const money=x=>Number.isSafeInteger(x)&&x>=0&&x<=1e9;
const ts=x=>x?.toMillis?.()??+(x?.toDate?.()??new Date(x));
export const ammanMonth=x=>{const t=ts(x);if(!Number.isFinite(t))return null;return new Date(t+3*3600000).toISOString().slice(0,7);};
export function eligibleRepairEvidence(rows,employee,month){
 const seen=new Set(),out=[];
 for(const e of rows){if(e.technicianUid!==employee)continue;
  if(!validId(e.id)||seen.has(e.id)||!Number.isFinite(ts(e.deliveredAt))||!Number.isFinite(ts(e.at))||ts(e.at)<ts(e.deliveredAt))throw Error('اثبات صيانة غير مكتمل او مكرر.');
  seen.add(e.id);if(ammanMonth(e.deliveredAt)===month)out.push(e);
 }
 return out;
}
export function repairIncentiveBasis({employee,month,evidence,claims,head,defaultRate}){
 const eligible=eligibleRepairEvidence(evidence,employee,month),source=new Map(eligible.map(e=>[e.id,e])),seen=new Set();
 for(const c of claims){
  const e=source.get(c.id);
  if(!e||seen.has(c.id)||c.employee!==employee||c.month!==month||!money(c.jobRate)||ts(c.deliveredAt)!==ts(e.deliveredAt)||ts(c.evidenceAt)!==ts(e.at))throw Error('سجل عمولة الصيانة لا يطابق اثبات التسليم.');
  seen.add(c.id);
 }
 const jobs=claims.length,jobRate=head?.jobRate??defaultRate;
 if(!money(jobRate)||jobs>10000||!money(jobs*jobRate)||claims.some(c=>c.jobRate!==jobRate))throw Error('سعر او عدد عمولة الصيانة غير مطابق.');
 if(head&&(head.employee!==employee||head.month!==month||head.jobs!==jobs||head.total!==jobs*jobRate||!seen.has(head.lastId))||!head&&jobs)throw Error('رصيد عمولة الشهر غير مطابق لسجل الاثباتات.');
 return {jobs,jobRate,repairSourceVersion:jobs,missing:eligible.filter(e=>!seen.has(e.id)),eligible};
}
