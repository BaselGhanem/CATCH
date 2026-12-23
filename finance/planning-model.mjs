import {registeredTax} from './tax-evidence.mjs?v=basket3';
const ok=x=>Number.isSafeInteger(x);
export const metricLabels={sales:'صافي المبيعات قبل الضريبة',gross:'مجمل ربح البيع',expenses:'مصروفات تشغيلية مدفوعة',payroll:'صافي رواتب مدفوعة'};
export const metrics=Object.keys(metricLabels);
export function change(current,prior){return !ok(current)||!ok(prior)?{difference:null,percent:null}:{difference:current-prior,percent:prior>0?(current-prior)/prior*100:null};}
export function targetResult(actual,target,lowerBetter=false){
 if(!ok(actual)||!ok(target))return {difference:null,attainment:null,favorable:null};
 const difference=actual-target;
 return {difference,attainment:target>0?actual/target*100:null,favorable:lowerBetter?difference<=0:difference>=0};
}
export function actualMetrics(report,profitAllowed){
 const s=report.summary;
 return {sales:s.net,gross:profitAllowed?s.gross:null,expenses:s.expenses,payroll:s.payrollPaid};
}
export function monthlyRange(month,today){
 if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month))throw Error('اختر شهرا صحيحا');
 const [y,m]=month.split('-').map(Number),from=month+'-01',end=new Date(Date.UTC(y,m,0)).toISOString().slice(0,10);
 return {from,end,to:from>today?null:end>today?today:end};
}
export function priorWindow(from,to){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||to<from)throw Error('حدد الفترة');
 const a=Date.parse(from),b=Date.parse(to),days=Math.round((b-a)/86400000)+1;
 if(!Number.isFinite(days)||days<1)throw Error('حدد الفترة');
 return {from:new Date(a-days*86400000).toISOString().slice(0,10),to:new Date(a-86400000).toISOString().slice(0,10)};
}
export function repActuals(sales,returns,originals){
 const tax=registeredTax(sales,returns,originals);if(tax.issues.length)return null;
 const actors=new Map(sales.map(x=>[x.id,x.actor])),refunds=new Map(returns.map(x=>[x.id,x.saleId]));
 const m=new Map();
 for(const d of tax.rows){const actor=d.kind==='sale'?actors.get(d.id):originals.get(refunds.get(d.id))?.actor;if(typeof actor!=='string'||!actor)return null;m.set(actor,(m.get(actor)??0)+d.base);}
 return m;
}
