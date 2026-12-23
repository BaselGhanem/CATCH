import {sourceAudit,exclusions} from './source-audit-model.mjs?v=accountaudit1';
import {exportXlsx} from '../exports/xlsx.mjs';
const el=(t,v)=>{const n=document.createElement(t);if(v!==undefined)n.textContent=v;return n};
const fmt=x=>x===null||x===undefined?'غير متاح':(x/1000).toLocaleString('en-JO',{minimumFractionDigits:3,maximumFractionDigits:3});
const status={represented:'المقروء ممثل',partial:'ناقص / استثناء',unavailable:'غير متاح'};
export function bindSourceAudit({table,allowed,context}){
 const audit=document.getElementById('sourceAuditBody'),button=document.getElementById('sourceAuditExport'),coverageBtn=document.getElementById('sourceAuditCoverageExport');
 let saved=null;
 const reset=()=>{saved=null;button.disabled=coverageBtn.disabled=true;audit.replaceChildren(el('p','حدد الفترة واعرض التقرير لاستخراج كشف المراجعة.'));};
 function show(result,sources){
  reset();if(!allowed())return;
  const r=sourceAudit(result,sources),contextValue=context(),at=new Date().toISOString();saved={r,contextValue,at};
  audit.replaceChildren(el('p',(r.partial?'تغطية ناقصة او مقيدة':'تطابق المصادر المقروءة')+' | الفترة '+contextValue.from+' الى '+contextValue.to+' | '+r.exceptions.length+' استثناء ربط، '+r.issues.length+' استثناء من محرك التقارير. التوازن لا يثبت اكتمال الحسابات.'));
  if(r.capitalizedCostUnreconciled)audit.append(el('p','تكلفة تجهيز محملة من مصروف سابق؛ لم تسو محاسبيا ولا يجوز اعتبار المساهمة ربحا نهائيا.'));
  const balance=el('div'),coverage=el('div'),errors=el('div'),detail=el('div');
  audit.append(el('h3','حركة الحسابات خلال الفترة (مستنتجة غير مرحلة)'),balance,el('h3','تغطية المصادر المباشرة'),coverage,el('h3','مستندات تحتاج مراجعة'),detail,el('h3','استثناءات محرك التقارير'),errors);
  table(balance,['الحساب','مدين JOD','دائن JOD','صافي حركة JOD'],[...r.rows.map(x=>[x.label,fmt(x.debit),fmt(x.credit),fmt(x.net)]),['مجموع الحركة',fmt(r.totals.debit),fmt(r.totals.credit),fmt(r.totals.debit-r.totals.credit)]]);
  table(coverage,['المصدر','التغطية','عدد مقروء','عدد ممثل','بلا قيمة','ناقص','قيمة المصدر JOD','قيمة ممثلة JOD'],r.groups.map(x=>[x.label,status[x.status],x.read??'—',x.represented??'—',x.zero??'—',x.unmatched??'—',fmt(x.sourceAmount),fmt(x.representedAmount)]));
  table(detail,['المصدر','المرجع','التاريخ','القيمة JOD','السبب'],r.exceptions.map(x=>[x.group,x.reference,x.date,fmt(x.amount),x.reason]));
  for(const q of r.issues)errors.append(el('p',q));if(!r.issues.length)errors.append(el('p','لا توجد استثناءات ضمن المصادر المقروءة.'));
  const list=el('ul');for(const q of exclusions)list.append(el('li',q));audit.append(el('h3','ما لا تمثله هذه الحركة'),list);
  button.disabled=coverageBtn.disabled=false;
 }
 const active=()=>saved&&allowed()&&JSON.stringify(saved.contextValue)===JSON.stringify(context());
 const head=['Store','From','To','Read UTC','Scope'];
 const prefix=()=>[saved.contextValue.b,saved.contextValue.from,saved.contextValue.to,saved.at,'Source-derived movement only - NOT posted GL'];
 button.onclick=()=>{if(!active())return;const {r}=saved;exportXlsx('CATCH-source-movement-'+saved.contextValue.to,'Derived movements',[...head,'Account','Debit JOD','Credit JOD','Net movement JOD'],[...r.rows.map(x=>[...prefix(),x.label,x.debit/1000,x.credit/1000,x.net/1000]),[...prefix(),'TOTAL',r.totals.debit/1000,r.totals.credit/1000,0]],{moneyColumns:[6,7,8],rtl:false});};
 coverageBtn.onclick=()=>{if(!active())return;const {r}=saved;const rows=[...r.groups.map(x=>[...prefix(),'Coverage',x.label,x.status,'',x.read??'Unavailable',x.represented??'Unavailable',x.zero??'Unavailable',x.unmatched??'Unavailable',x.sourceAmount===null?'Unavailable':x.sourceAmount/1000,x.representedAmount===null?'Unavailable':x.representedAmount/1000,'']),...r.exceptions.map(x=>[...prefix(),'Exception',x.group,'partial',x.reference,'','','','',x.amount===null?'Unavailable':x.amount/1000,'',x.date+' | '+x.reason]),...r.issues.map(x=>[...prefix(),'Projection issue','','partial','','','','','','','',x]),...exclusions.map(x=>[...prefix(),'Not covered','','Unavailable','','','','','','','',x])];
  exportXlsx('CATCH-source-coverage-'+saved.contextValue.to,'Coverage and exceptions',[...head,'Section','Source','Coverage','Reference','Read count','Represented count','Zero value','Unmatched count','Source JOD','Represented JOD','Note'],rows,{moneyColumns:[13,14],rtl:false});};
 const fail=e=>{reset();audit.replaceChildren(el('p','تعذر احتساب كشف المراجعة: '+e.message+'؛ لم يتم عرض مجموع ناقص.'));};
 const update=()=>{document.getElementById('sourceAuditTab').hidden=!allowed();};
 reset();return {reset,show,fail,update};
}
