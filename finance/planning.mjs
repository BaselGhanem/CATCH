import {doc,collection,query,where,limit,getDocsFromServer,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {localDay} from './model.mjs?v=basket3';
import {fils} from './cash-model.mjs?v=basket3';
import {metrics,metricLabels,change,targetResult,actualMetrics,monthlyRange,priorWindow,repActuals} from './planning-model.mjs?v=basket3';
import {productTargetValues,productActuals,productRows,productKey} from './product-target-model.mjs?v=product1';
import {exportXlsx} from '../exports/xlsx.mjs';
const $=id=>document.getElementById(id),el=(tag,value)=>{const e=document.createElement(tag);e.textContent=value;return e;};
const today=()=>localDay(new Date()),amount=n=>n==null?'غير متاح':(n/1000).toLocaleString('en-JO',{minimumFractionDigits:3,maximumFractionDigits:3})+' JOD',pct=n=>n==null?'—':n.toFixed(1)+'%';
const check=(v,m)=>{if(!v)throw Error(m);},validMonth=m=>/^20\d{2}-(0[1-9]|1[0-2])$/.test(m);
const root=['erp','catchmobile'],keys={sales:'planSales',gross:'planGross',expenses:'planExpense',payroll:'planPayroll'};
const numInput=id=>$(id).value===''?null:fils($(id).value);
export function bindPlanning({db,context,can,run,readPeriod,notify,table}){
 let rev=0,employees=[],catalog=[],heads=[],monthly=null,comparison=null;
 const ctxt=()=>({...context(),rev,month:$('planMonth').value}),valid=t=>JSON.stringify(t)===JSON.stringify(ctxt());
 const allowed=()=>can('planning.read'),owner=()=>can('planning.owner');
 const H=(b,k,id)=>doc(db,...root,'branches',b,k,id),C=(b,k)=>collection(db,...root,'branches',b,k);
 $('planMonth').value=today().slice(0,7);
 function clearComparison(){comparison=null;$('compareRows').replaceChildren();$('compareExport').disabled=true;}
 function clearMonth(){monthly=null;heads=[];$('planBudgetForm').hidden=true;$('planRepForm').hidden=true;$('budgetCards').replaceChildren();$('budgetRows').replaceChildren();$('repTargetRows').replaceChildren();$('productTargetRows').replaceChildren();$('planProductForm').hidden=true;$('planProductExport').disabled=true;$('planExport').disabled=true;$('planStatus').textContent='';$('planHistoryRows').replaceChildren();}
 function reset(){++rev;employees=[];catalog=[];clearMonth();clearComparison();$('planEmployee').replaceChildren();$('planProduct').replaceChildren();$('planProductForm').reset();$('planProductSearch').value='';$('planBudgetForm').reset();$('planRepForm').reset();$('planBudgetForm').hidden=true;$('planRepForm').hidden=true;}
 function update(){$('planningTab').hidden=!allowed();$('planEditor').hidden=!owner();}
 function defaults(){const x=ctxt();if(x.from&&x.to&&x.from<=x.to){const p=priorWindow(x.from,x.to);$('compareFrom').value=p.from;$('compareTo').value=p.to;}}
 async function compare(){
  const t=ctxt(),a=t.from,b=t.to,c=$('compareFrom').value,d=$('compareTo').value;
  check(allowed()&&a&&b&&c&&d&&a<=b&&c<=d&&b<=today()&&d<=today(),'حدد فترتين صحيحتين حتى اليوم');
  clearComparison();notify('جاري احتساب الفترتين من واقع المستندات...');
  const [now,prior]=await Promise.all([readPeriod(a,b),readPeriod(c,d)]);if(!valid(t)||c!==$('compareFrom').value||d!==$('compareTo').value)return;
  const x=actualMetrics(now.data,true),y=actualMetrics(prior.data,true),rows=metrics.map(k=>({label:metricLabels[k],now:x[k],prior:y[k],...change(x[k],y[k])}));
  // A separate cash flow/volume comparison; never turn a missing source into zero.
  for(const [label,k] of [['عدد الفواتير','invoiceCount'],['مردودات البيع (شامل الضريبة)','returns'],['تحصيل اقساط','collected'],['دفعات موردين','supplierPaid'],['صرف مردودات','refundPaid']]){
    const n=k==='invoiceCount'?now.sales.length:k==='returns'&&now.data.summary.net===null?null:now.data.summary[k],p=k==='invoiceCount'?prior.sales.length:k==='returns'&&prior.data.summary.net===null?null:prior.data.summary[k];rows.push({label,now:n,prior:p,...change(n,p),count:k==='invoiceCount'});
  }
  comparison={t,c,d,rows};const display=(r,v)=>r.count?(v??'غير متاح'):amount(v);
  table($('compareRows'),['المؤشر',a+' - '+b,c+' - '+d,'الفرق','التغير %'],rows.map(r=>[r.label,display(r,r.now),display(r,r.prior),display(r,r.difference),pct(r.percent)]));
  $('compareExport').disabled=false;notify('تم احتساب المقارنة. تختلف النسب اذا اختلف طول الفترتين.');
 }
 async function loadHeads(t){
  const snap=await getDocsFromServer(query(C(t.b,'planningHeads'),where('month','==',t.month),limit(301)));check(snap.size<=300,'عدد الخطط يتجاوز حد القراءة الآمن');
  const rows=snap.docs.map(x=>({key:x.id,...x.data()}));if(!valid(t))return null;return rows;
 }
 async function history(){
  const t=ctxt();if(!allowed()||!t.b)return;const snap=await getDocsFromServer(query(C(t.b,'planningRevisions'),where('month','==',t.month),limit(301)));check(snap.size<=300,'عدد تعديلات الخطة يتجاوز حد القراءة');
  if(!valid(t))return;const rows=snap.docs.map(x=>x.data()).sort((a,b)=>(b.at?.seconds??0)-(a.at?.seconds??0)||b.version-a.version);
  table($('planHistoryRows'),['النوع','الموظف / الصنف','النسخة','التاريخ','صافي المبيعات','مجمل الربح','المصروفات','الرواتب','الكمية'],rows.map(x=>[x.kind==='branch'?'ميزانية الفرع':x.kind==='product'?'هدف الصنف':'هدف الموظف',x.sku??x.employeeName??'—',x.version,x.at?.toDate?.().toLocaleString('en-GB',{timeZone:'Asia/Amman'})??'—',...metrics.map(k=>amount(x.values[k])),x.values.units??'—']));
 }
 $('planHistory').onclick=()=>run(history);
 function populate(){
  if(!owner())return;
  const budget=heads.find(x=>x.kind==='branch');
  for(const k of metrics)$(keys[k]).value=budget?.values?.[k]==null?'':(budget.values[k]/1000).toFixed(3);
  $('planBudgetForm').hidden=false;$('planRepForm').hidden=false;
  const prior=$('planEmployee').value;$('planEmployee').replaceChildren(new Option('اختر الموظف',''),...employees.map(e=>new Option(e.name+(e.active?'':' (غير فعال)'),e.id)));if(employees.some(e=>e.id===prior))$('planEmployee').value=prior;
  const priorSku=$('planProduct').value;$('planProduct').replaceChildren(new Option('اختر الصنف',''),...catalog.filter(p=>p.active!==false&&/^[A-Za-z0-9_.-]{1,110}$/.test(p.id)).map(p=>new Option(p.name??p.id,p.id)));
  if([...$('planProduct').options].some(o=>o.value===priorSku))$('planProduct').value=priorSku;
  $('planProductForm').hidden=false;productInput();repInput();
 }
 function repInput(){const h=heads.find(x=>x.kind==='rep'&&x.employee===$('planEmployee').value);$('planRepSales').value=h?.values?.sales==null?'':(h.values.sales/1000).toFixed(3);}
 function productInput(){const h=heads.find(x=>x.kind==='product'&&x.sku===$('planProduct').value);$('planProductSales').value=h?.values?.sales==null?'':(h.values.sales/1000).toFixed(3);$('planProductUnits').value=h?.values?.units??'';}
 function visibleProducts(){const q=$('planProductSearch').value.trim().toLowerCase();return (monthly?.products??[]).filter(x=>[x.sku,x.name].join(' ').toLowerCase().includes(q));}
 function renderProducts(){
  const fmt=(r,v)=>r.metric==='units'?(v??'غير متاح'):amount(v);
  table($('productTargetRows'),['الصنف','المؤشر','الهدف','الفعلي','الفرق','التحقق %','نسخة الهدف'],visibleProducts().flatMap(p=>p.metrics.map(r=>[p.name+' | '+p.sku,r.metric==='units'?'كمية':'قيمة قبل الضريبة',fmt(r,r.target),fmt(r,r.actual),fmt(r,r.difference),pct(r.attainment),p.version??'—'])));
 }
 async function loadMonth(){
  const t=ctxt(),range=monthlyRange(t.month,today());check(allowed()&&t.b,'اختر الفرع');
  clearMonth();notify('جاري قراءة الخطط والمبيعات الفعلية للشهر...');
  const [h,data,staff,items]=await Promise.all([loadHeads(t),range.to?readPeriod(range.from,range.to):null,owner()?getDocsFromServer(query(collection(db,'members'),limit(301))):null,owner()?getDocsFromServer(query(C(t.b,'catalog'),limit(1001))):null]);
  if(!valid(t)||!h)return;heads=h;
  if(staff){check(staff.size<=300,'عدد الموظفين يتجاوز الحد');employees=staff.docs.map(x=>({id:x.id,...x.data()})).filter(x=>x.branchIds?.includes(t.b)&&['sales_rep','cashier'].includes(x.role));}
  if(items){check(items.size<=1000,'عدد الاصناف يتجاوز حد القراءة الآمن');catalog=items.docs.map(x=>({id:x.id,...x.data()}));}else catalog=[];
  populate();
  const actual=data?actualMetrics(data.data,true):Object.fromEntries(metrics.map(k=>[k,null])),groups=data?repActuals(data.sales,data.returns,data.originals):null;
  const budget=heads.find(x=>x.kind==='branch'),br=metrics.map(k=>({metric:k,label:metricLabels[k],actual:actual[k],target:budget?.values?.[k]??null,...targetResult(actual[k],budget?.values?.[k],['expenses','payroll'].includes(k))}));
  // Show planned reps, including all with zero activity when source complete, and
  // unplanned receipt actors. Returns attributed to original salesperson.
  const targetHeads=new Map(heads.filter(x=>x.kind==='rep').map(x=>[x.employee,x]));
  const names=new Map(employees.map(e=>[e.id,e.name]));
  const uids=new Set([...targetHeads.keys(),...names.keys(),...(groups?.keys()??[])]);
  const reps=[...uids].map(uid=>{const h=targetHeads.get(uid),a=groups===null?null:(groups.get(uid)??0),tar=h?.values?.sales??null;return {uid,name:h?.employeeName??names.get(uid)??uid,actual:a,target:tar,...targetResult(a,tar)};}).sort((a,b)=>(b.actual??-Infinity)-(a.actual??-Infinity));
  monthly={t,range,br,reps,products:productRows(heads,productActuals(data,range),catalog)};renderProducts();$('planProductExport').disabled=false;$('planStatus').textContent=range.to?'الفترة الفعلية '+range.from+' الى '+range.to+' | الهدف لشهر كامل. ':'شهر مستقبلي | لا تعرض فعليات.';
  $('planStatus').append(document.createTextNode(!data?'':groups===null?'تعذر ربط بعض مستندات البيع والمردود؛ ارقام المندوبين غير متاحة.':'مبيعات المندوب قبل الضريبة ناقص المردود المرتبط به، بغض النظر عمن سجل المردود.'));
  const rows=a=>a.map(r=>[r.label??r.name,amount(r.target),amount(r.actual),amount(r.difference),pct(r.attainment),r.favorable===null?'غير معرف':r.favorable?'ضمن الهدف':'خارج الهدف']);
  $('budgetCards').replaceChildren(...br.map(r=>{
   const card=el('div','');card.className='finance-kpi plan-kpi';
   card.append(el('span',r.label),el('strong',amount(r.actual)),el('small','الخطة: '+amount(r.target)));
   if(r.attainment!==null){const track=el('div',''),bar=el('div','');track.className='plan-progress';track.setAttribute('role','meter');track.setAttribute('aria-label',r.label+' نسبة الفعلي للخطة '+pct(r.attainment));bar.style.width=Math.max(0,Math.min(100,r.attainment))+'%';bar.className=r.favorable?'plan-good':'plan-warn';track.append(bar);card.append(track,el('small',pct(r.attainment)+' | '+(r.favorable?'ضمن الهدف':'خارج الهدف')));}
   return card;
  }));
  table($('budgetRows'),['المؤشر','الخطة','الفعلي','الفرق (فعلي-خطة)','نسبة الفعلي للخطة','الحالة'],rows(br));
  table($('repTargetRows'),['الموظف','الهدف','صافي البيع الفعلي','الفرق','التحقق %','الحالة'],rows(reps));
  $('planExport').disabled=false;notify('تم عرض الخطة والاداء للشهر.');
 }
 async function save(kind){
  const t=ctxt();check(owner()&&validMonth(t.month)&&t.b,'المالك يحدد الخطة');
  const employee=kind==='rep'?employees.find(e=>e.id===$('planEmployee').value):null;
  if(kind==='rep')check(employee,'اختر الموظف');
  const values=kind==='branch'?Object.fromEntries(metrics.map(k=>[k,numInput(keys[k])])):{sales:numInput('planRepSales'),gross:null,expenses:null,payroll:null};
  check(metrics.some(k=>values[k]!==null)&& (kind!=='rep'||values.sales!==null),'ادخل قيمة واحدة على الاقل؛ الحقل الفارغ ليس صفرا');
  const key=kind==='branch'?'budget_'+t.month:'rep_'+employee.id+'_'+t.month,head=H(t.b,'planningHeads',key),id=crypto.randomUUID(),revision=H(t.b,'planningRevisions',id);
  await runTransaction(db,async tx=>{
    const old=(await tx.get(head)).data();const record={key,kind,month:t.month,employee:employee?.id??null,employeeName:employee?.name??null,values,revisionId:id,previousId:old?.revisionId??null,version:(old?.version??0)+1,actor:t.uid,at:serverTimestamp()};
    tx.set(head,record);tx.set(revision,record);
  });if(valid(t)){notify('تم حفظ الخطة مع سجل نسخة مستقل.');await loadMonth();}
 }
 async function saveProduct(){
  const t=ctxt();check(owner()&&validMonth(t.month)&&t.b,'المالك يحدد الخطة');
  const sku=$('planProduct').value,p=catalog.find(x=>x.id===sku&&x.active!==false);check(p,'اختر صنفا فعالا');
  const values=productTargetValues(numInput('planProductSales'),$('planProductUnits').value===''?null:Number($('planProductUnits').value));
  const key=productKey(sku,t.month),head=H(t.b,'planningHeads',key),id=crypto.randomUUID(),revision=H(t.b,'planningRevisions',id);
  await runTransaction(db,async tx=>{
   check(valid(t)&&owner(),'تغير الحساب او الشهر');
   const old=(await tx.get(head)).data();
   const record={key,kind:'product',month:t.month,sku,employee:null,employeeName:null,values,revisionId:id,previousId:old?.revisionId??null,version:(old?.version??0)+1,actor:t.uid,at:serverTimestamp()};
   tx.set(head,record);tx.set(revision,record);
  });if(valid(t)){notify('تم حفظ هدف الصنف مع نسخة مستقلة.');await loadMonth();}
 }
 $('planProduct').onchange=productInput;$('planProductSearch').oninput=()=>{if(monthly)renderProducts();};
 $('planProductForm').onsubmit=e=>{e.preventDefault();run(saveProduct);};
 $('planProductExport').onclick=()=>{if(!monthly)return;const {t,range}=monthly;
 exportXlsx('CATCH-product-targets-'+t.month,'Product targets',['Branch','Month','Actual through','SKU','Product','Metric','Target','Actual','Difference','Attainment %','Revision'],visibleProducts().flatMap(p=>p.metrics.map(r=>[t.b,t.month,range.to??'Future',p.sku,p.name,r.metric==='units'?'Units':'Net sales JOD',...[r.target,r.actual,r.difference].map(v=>v==null?'Unavailable':r.metric==='units'?v:v/1000),r.attainment??'Unavailable',p.version??'Not planned'])));};
 $('compareDefault').onclick=defaults;$('compareLoad').onclick=()=>run(compare);$('compareFrom').onchange=$('compareTo').onchange=clearComparison;
 $('planLoad').onclick=()=>run(loadMonth);$('planMonth').onchange=()=>{++rev;clearMonth();$('planBudgetForm').hidden=true;$('planRepForm').hidden=true;};
 $('planEmployee').onchange=repInput;
 $('planBudgetForm').onsubmit=e=>{e.preventDefault();run(()=>save('branch'));};$('planRepForm').onsubmit=e=>{e.preventDefault();run(()=>save('rep'));};
 $('compareExport').onclick=()=>{if(!comparison)return;const {t,c,d,rows}=comparison,excel=v=>v==null?'Unavailable':v;exportXlsx('CATCH-period-comparison-'+t.to,'Periods',['Branch','From','To','Compare from','Compare to','Metric','Current','Prior','Difference','Change %'],rows.map(r=>[t.b,t.from,t.to,c,d,r.label,...[r.now,r.prior,r.difference].map(v=>v==null?'Unavailable':r.count?v:v/1000),excel(r.percent)]),{moneyColumns:[6,7,8]});};
 $('planExport').onclick=()=>{if(!monthly)return;const {t,range,br,reps}=monthly;exportXlsx('CATCH-budget-'+t.month,'Monthly plan',['Branch','Month','Actual through','Scope','Metric / employee','Target JOD','Actual JOD','Difference JOD','Attainment %','Favorable'],[...br.map(r=>['Branch',r]),...reps.map(r=>['Employee',r])].map(([scope,r])=>[t.b,t.month,range.to??'Future',scope,r.label??r.name,...[r.target,r.actual,r.difference].map(v=>v==null?'Unavailable':v/1000),r.attainment??'Unavailable',r.favorable==null?'Unavailable':r.favorable?'Yes':'No']),{moneyColumns:[5,6,7]});};
 return {reset,update,defaults,allowed};
}
