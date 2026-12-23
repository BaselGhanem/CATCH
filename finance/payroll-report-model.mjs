import {payrollMath} from './payroll-model.mjs';
const t=x=>x?.toMillis?.()??(x instanceof Date?x.getTime():NaN);
const eq=(a,b)=>a?.isEqual?.(b)??(Number.isFinite(t(a))&&t(a)===t(b));
const vals=['base','commission','allowance','gross','deduction','social','tax','net'];
export function approvedPayrollSummary(drafts,locks,branch,month){
 const totals=Object.fromEntries([...vals,'paid','outstanding'].map(k=>[k,0]));
 const records=[],issues=[],seen=new Set();let pending=0,excluded=0;
 for(const d of drafts){if(d.status!=='approved'){if(d.status==='pending')pending++;else excluded++;continue;}
  const lock=locks.get(d.id);let p;
  try{p=payrollMath(d);}catch{issues.push(d.id+': حساب المسير غير صالح');continue;}
  if(d.branch!==branch||d.month!==month||typeof d.employee!=='string'||seen.has(d.employee)||d.actor===d.decidedBy||!d.decidedBy||!lock||lock.branch!==branch||lock.month!==month||lock.employee!==d.employee||lock.draftId!==d.id||lock.approvedBy!==d.decidedBy||!eq(lock.at,d.decidedAt)||['gross','net','commission'].some(k=>p[k]!==d[k])){issues.push(d.id+': اعتماد شهر الموظف غير مطابق او غير متاح');continue;}
  seen.add(d.employee);
  const paid=d.paid;
  const paymentOK=paid===null||paid===undefined||paid.amount===d.net&&paid.amount>0&&paid.approvedBy===d.decidedBy&&['cash','card','cliq','bank'].includes(paid.method)&&Number.isFinite(t(paid.at))&&t(paid.at)>=t(d.decidedAt);
  const confirmedPaid=paymentOK?(paid?.amount??0):null;
  if(!paymentOK)issues.push(d.id+': سند صرف غير مطابق');
  for(const k of vals)totals[k]+=d[k];
  if(confirmedPaid===null){totals.paid=null;totals.outstanding=null;}
  else if(totals.paid!==null){totals.paid+=confirmedPaid;totals.outstanding+=d.net-confirmedPaid;}
  records.push({...Object.fromEntries(vals.map(k=>[k,d[k]])),id:d.id,employee:d.employee,employeeName:d.employeeName,paid:confirmedPaid,outstanding:confirmedPaid===null?null:d.net-confirmedPaid,approvedBy:d.decidedBy,paidAt:confirmedPaid?paid.at:null});
 }
 if(Object.values(totals).some(v=>v!==null&&!Number.isSafeInteger(v)))throw Error('مجموع خارج النطاق');
 return {totals,records,issues,pending,excluded,complete:issues.length===0};
}
