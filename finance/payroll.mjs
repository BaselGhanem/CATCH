import {approvedPayrollSummary} from './payroll-report-model.mjs?v=accountreport1';
import {eligibleRepairEvidence,repairIncentiveBasis} from './repair-incentive-model.mjs';
import {doc,collection,query,where,limit,getDocFromServer,getDocsFromServer,runTransaction,serverTimestamp,Timestamp,setDoc} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {payrollMath,salesCommissionBasis,validMonth} from './payroll-model.mjs?v=basket3';
import {localDay,dayOf} from './model.mjs?v=basket3';
import {fils} from './cash-model.mjs?v=basket3';
import {exportXlsx} from '../exports/xlsx.mjs';
const $=id=>document.getElementById(id),el=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e;};
const format=n=>(n/1000).toLocaleString('en-JO',{minimumFractionDigits:3,maximumFractionDigits:3})+' JOD';
const root=['erp','catchmobile'],key=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(s);
const check=(v,m)=>{if(!v)throw Error(m);};
const labels={none:'بدون عمولة',sales:'نسبة صافي مبيعات الموظف',repair:'مبلغ لكل صيانة موثقة'};
export function bindPayroll({db,identity,can,run,notify}){
 const D=(...p)=>doc(db,...root,...p),B=(b,k,id)=>D('branches',b,k,id),C=(b,k)=>collection(db,...root,'branches',b,k);
 let rev=0,staff=[],profile=null,drafts=[];
 const ctx=()=>({...identity(),rev}),valid=t=>JSON.stringify(t)===JSON.stringify(ctx()),allowed=()=>can('payroll.view'),owner=()=>can('payroll.owner');
 const month=$('payMonth'),staffSelect=$('payEmployee');
 const summaryBox=el('section',''),summaryBtn=el('button','كشف محاسبي للرواتب المعتمدة'),summaryExport=el('button','Excel الكشف المحاسبي'),summaryContent=el('div','');summaryBtn.type=summaryExport.type='button';summaryExport.disabled=true;summaryBox.className='finance-card';summaryBox.append(summaryBtn,summaryExport,summaryContent);$('payrollList').before(summaryBox);
 let summary=null;
 function clearSummary(){summary=null;summaryExport.disabled=true;summaryContent.replaceChildren();}
 const labelsSummary={base:'الاساسي',commission:'العمولات',allowance:'الاضافات',gross:'الاجمالي',deduction:'خصومات اخرى',social:'ضمان مقتطع من الموظف',tax:'ضريبة مقتطعة',net:'الصافي المعتمد',paid:'صافي مدفوع فعليا',outstanding:'صافي غير مدفوع'};
 summaryBtn.onclick=()=>run(async()=>{const t=ctx(),m=month.value;clearSummary();check(allowed()&&validMonth(m),'حدد الشهر');await load();if(!valid(t)||month.value!==m)return;
  const approved=drafts.filter(d=>d.status==='approved'),locks=new Map();
  for(let i=0;i<approved.length;i+=12){await Promise.all(approved.slice(i,i+12).map(async d=>{try{const x=await getDocFromServer(D('payrollMonthLocks',d.employee+'_'+d.month));if(x.exists())locks.set(d.id,x.data());}catch{ /* unavailable remains explicit */ }}));if(!valid(t)||month.value!==m)return;}
  const r=approvedPayrollSummary(drafts,locks,t.b,m);summary={t,m,r};summaryContent.append(el('h3','الرواتب المثبتة والمعتمدة - '+m),el('p',r.records.length+' مسير مطابق للاعتماد | '+r.pending+' معلق | '+r.excluded+' مستبعد | '+r.issues.length+' استثناء. '+(r.complete?'لا توجد استثناءات في السجلات المقروءة.':'المجموع جزئي، راجع الاستثناءات.')),el('p','المبالغ من الاقتطاعات المسجلة، لا تمثل نسبة قانونية او مساهمة صاحب العمل او سدادا للجهات. الصرف المسجل هو صافي الراتب فقط.'));
  for(const [k,v] of Object.entries(r.totals))summaryContent.append(el('p',labelsSummary[k]+': '+(v===null?'غير متاح':format(v))));for(const issue of r.issues)summaryContent.append(el('p',issue));summaryExport.disabled=false;
 });
 summaryExport.onclick=()=>{if(!summary||!valid(summary.t)||!allowed()||summary.m!==month.value)return;const {r,m,t}=summary,ks=Object.keys(labelsSummary),v=x=>x===null?'Unavailable':x/1000;
  const base=[t.b,m,r.complete?'Verified approved records only':'Partial - exceptions'];
  const rows=[...r.records.map(x=>[...base,'Employee',x.employeeName,x.id,...ks.map(k=>v(x[k])),x.approvedBy,x.paidAt?dayOf(x.paidAt):'']),[...base,'TOTAL','','',...ks.map(k=>v(r.totals[k]))],...r.issues.map(x=>[...base,'Exception',x]),[...base,'Note','Stored employee deductions only; employer contributions, remittance, statutory rates unavailable']];
  exportXlsx('CATCH-approved-payroll-'+m,'Approved payroll',['Store','Month','Coverage','Section','Employee','Draft ID',...ks.map(k=>labelsSummary[k]),'Reviewer','Payment date'],rows,{moneyColumns:ks.map((_,i)=>i+6)});
 };
 const last=new Date();last.setUTCDate(1);last.setUTCMonth(last.getUTCMonth()-1);month.value=last.toISOString().slice(0,7);
 function reset(){clearSummary();++rev;staff=[];profile=null;drafts=[];pending=null;$('paySubmit').disabled=true;$('payProfileForm').reset();$('payRunForm').reset();$('payrollList').replaceChildren();$('payProfileStatus').replaceChildren();$('payPreview').replaceChildren();$('payProfileForm').hidden=true;$('payRunForm').hidden=true;$('payExport').disabled=true;staffSelect.replaceChildren();}
 function update(){$('payrollTab').hidden=!allowed();$('payrollOwner').hidden=!owner();}
 async function readProfile(){
  const t=ctx(),u=staffSelect.value;profile=null;$('payRunForm').hidden=true;$('payPreview').replaceChildren();$('payProfileForm').hidden=true;
  if(!key(u)||!owner())return;
  const d=(await getDocFromServer(D('payrollProfiles',u))).data();if(!valid(t)||u!==staffSelect.value)return;
  const e=staff.find(x=>x.id===u);check(e,'الموظف غير متاح');profile=d?.branch===t.b?d:null;
  $('payProfileForm').hidden=false;$('payMode').replaceChildren(...Object.entries(labels).filter(([k])=>k==='none'||k==='sales'&&['cashier','sales_rep'].includes(e.role)||k==='repair'&&e.role==='technician').map(([k,v])=>new Option(v,k)));
  $('payMode').value=profile?.mode??'none';$('payBase').value=profile?(profile.base/1000).toFixed(3):'';$('payRate').value=profile?(profile.rateBps/100).toFixed(2):'';$('payJobRate').value=profile?(profile.jobRate/1000).toFixed(3):'';
  $('payProfileStatus').textContent=d&&d.branch!==t.b?'ملف الراتب مرتبط بفرع اخر. حفظه هنا ينقل فرع المسير المستقبلي فقط.':profile?'تم تحميل شروط الراتب المحفوظة.':'لا يوجد تعريف راتب بعد. ادخل القيم الفعلية.';
  mode();$('payRunForm').hidden=!profile;
 }
 function mode(){const v=$('payMode').value;$('payRateLabel').hidden=v!=='sales';$('payJobLabel').hidden=v!=='repair';$('payRate').required=v==='sales';$('payJobRate').required=v==='repair';$('payJobsLabel').hidden=profile?.mode!=='repair';$('payJobs').required=false;$('payJobs').readOnly=true;$('paySyncRepairs').hidden=profile?.mode!=='repair';}
 async function load(){
  const t=ctx();if(!allowed()||!t.b)return;
  const m=month.value;check(validMonth(m),'حدد الشهر');
  if(owner()){
   const list=await getDocsFromServer(query(collection(db,'members'),limit(301)));check(list.size<=300,'عدد الموظفين يتجاوز 300؛ راجع ادارة المستخدمين');
   if(!valid(t))return;
   const prior=staffSelect.value;staff=list.docs.map(x=>({id:x.id,...x.data()})).filter(x=>x.role!=='owner'&&x.branchIds?.includes(t.b));
   staffSelect.replaceChildren(new Option('اختر الموظف',''),...staff.map(v=>new Option(v.name+' | '+v.role+(v.active?'':' (غير فعال)'),v.id)));if(staff.some(x=>x.id===prior))staffSelect.value=prior;
  }
  const snap=await getDocsFromServer(query(C(t.b,'payrollDrafts'),where('month','==',m),limit(301)));check(snap.size<=300,'عدد المسيرات يتجاوز حد العرض');
  if(!valid(t)||m!==month.value)return;
  drafts=[];for(let i=0;i<snap.docs.length;i+=12){const part=await Promise.all(snap.docs.slice(i,i+12).map(async x=>({id:x.id,...x.data(),paid:(await getDocFromServer(B(t.b,'payrollCashMovements',x.id))).data()??null})));if(!valid(t)||m!==month.value)return;drafts.push(...part);}
  show(t,m);if(owner()&&staffSelect.value)await readProfile();
 }
 async function sourceRows(b,name,m,dateField='at'){
  const [y,mo]=m.split('-').map(Number),start=Date.UTC(y,mo-1,1)-86400000,end=Date.UTC(y,mo,1)+86400000;
  const snap=await getDocsFromServer(query(C(b,name),where(dateField,'>=',Timestamp.fromMillis(start)),where(dateField,'<',Timestamp.fromMillis(end)),limit(1001)));
  check(snap.size<=1000,'مصدر العمولة يتجاوز 1000 مستند؛ لا يعتمد مبلغ ناقص.');
  return snap.docs.map(x=>({id:x.id,...x.data()})).filter(x=>dayOf(x[dateField]).slice(0,7)===m);
 }
 async function readRepairBasis(b,u,m,rate){
  const [evidence,claims,head]=await Promise.all([
   sourceRows(b,'repairTechnicianEvidence',m,'deliveredAt'),
   getDocsFromServer(query(C(b,'repairIncentiveClaims'),where('month','==',m),limit(1001))),
   getDocFromServer(B(b,'repairIncentiveMonths',u+'_'+m))]);
  check(claims.size<=1000,'سجل عمولة الصيانة يتجاوز حد القراءة؛ لا يحتسب رقم ناقص.');
  return repairIncentiveBasis({employee:u,month:m,evidence,claims:claims.docs.map(x=>({...x.data(),id:x.id})).filter(c=>c.employee===u),head:head.data(),defaultRate:rate});
 }
 async function syncRepairs(){
  const t=ctx(),u=staffSelect.value,m=month.value,c=profile;
  check(owner()&&c?.mode==='repair'&&validMonth(m)&&m<localDay(new Date()).slice(0,7),'اختر فني وشهرا مكتملا.');
  let basis=await readRepairBasis(t.b,u,m,c.jobRate);
  if(!basis.missing.length){$('payJobs').value=basis.jobs;notify('جميع اثباتات التسليم لهذا الفني والشهر مرتبطة.');return;}
  check(basis.jobRate===c.jobRate,'سعر العمولة تغير بعد تثبيت سعر الشهر. انشئ المسير بالسعر المثبت او اعد السعر المؤقت المطابق لاستكمال الحالات المتبقية.');
  if(!confirm('سيتم ربط '+basis.missing.length+' تسليمات مثبتة بسعر '+format(c.jobRate)+' لكل صيانة. لا يتم دفع او اعتماد راتب. متاكد؟'))return;
  for(const proof of basis.missing){
   check(valid(t)&&u===staffSelect.value&&m===month.value&&profile===c,'تغير سياق الموظف.');
   const claim=B(t.b,'repairIncentiveClaims',proof.id),head=B(t.b,'repairIncentiveMonths',u+'_'+m),lock=D('payrollMonthLocks',u+'_'+m);
   await runTransaction(db,async tx=>{
    const [old,h,l]=await Promise.all([tx.get(claim),tx.get(head),tx.get(lock)]);
    if(old.exists()){check(old.data().employee===u&&old.data().month===m,'اثبات مرتبط باستحقاق مختلف');return;}
    check(!l.exists(),'الشهر معتمد مسبقا. لا يضاف استحقاق لاحق الى راتب محمي.');
    const prior=h.data();check(!prior||prior.jobRate===c.jobRate,'سعر الشهر المثبت مختلف.');
    const jobs=(prior?.jobs??0)+1,at=serverTimestamp(),jobRate=c.jobRate;check(jobs<=10000&&jobs*jobRate<=1e9,'استحقاق خارج النطاق');
    tx.set(claim,{employee:u,month:m,jobRate,deliveredAt:proof.deliveredAt,evidenceAt:proof.at,actor:t.uid,at});
    tx.set(head,{employee:u,month:m,jobRate,jobs,total:jobs*jobRate,lastId:proof.id,updatedAt:at});
   });
  }
  if(valid(t)){basis=await readRepairBasis(t.b,u,m,c.jobRate);check(!basis.missing.length,'ظهرت اثباتات جديدة. اعد المزامنة قبل الحساب.');$('payJobs').value=basis.jobs;invalidate();notify('تم ربط '+basis.jobs+' صيانة موثقة. لم يعتمد او يدفع راتب.');}
 }
 async function calculate(t){
  const u=staffSelect.value,m=month.value,c=profile;check(owner()&&c&&key(u)&&validMonth(m)&&m<localDay(new Date()).slice(0,7),'اختر موظفا معرفا وشهرا مكتملا');
  const e=staff.find(x=>x.id===u);check(e,'الموظف غير متاح');
  const input={employee:u,employeeName:e.name,branch:t.b,month:m,mode:c.mode,base:c.base,rateBps:c.rateBps,jobRate:c.jobRate,salesBasis:0,sold:0,returned:0,invoiceCount:0,returnCount:0,jobs:0,allowance:fils($('payAllowance').value),deduction:fils($('payDeduction').value),social:fils($('paySocial').value),tax:fils($('payTax').value),evidence:$('payEvidence').value.trim()};
  check(input.evidence.length>0&&input.evidence.length<=300,'اكتب مرجع مراجعة المدخلات والاقتطاعات');
  if(c.mode==='repair'){
   const basis=await readRepairBasis(t.b,u,m,c.jobRate);
   check(!basis.missing.length,'هناك تسليمات مثبتة غير مرتبطة. اضغط ربط الاستحقاقات اولا.');
   input.jobs=basis.jobs;input.jobRate=basis.jobRate;input.repairSourceVersion=basis.repairSourceVersion;$('payJobs').value=basis.jobs;
  }
  if(c.mode==='sales'){
   const [sales,returns]=await Promise.all(['salesReceipts','approvedReturns'].map(k=>sourceRows(t.b,k,m)));
   const originals=new Map(sales.map(x=>[x.id,x])),missing=[...new Set(returns.map(x=>x.saleId).filter(id=>!originals.has(id)))];
   for(let i=0;i<missing.length;i+=12)await Promise.all(missing.slice(i,i+12).map(async id=>{const d=(await getDocFromServer(B(t.b,'salesReceipts',id))).data();if(d)originals.set(id,d);}));
   Object.assign(input,salesCommissionBasis(u,sales,returns,originals));
  }
  check(valid(t)&&u===staffSelect.value&&m===month.value&&profile===c,'تغير سياق المسير');return {...input,...payrollMath(input)};
 }
 function preview(d){$('payPreview').replaceChildren(el('strong','صافي الاستحقاق '+format(d.net)),el('p','الاساسي '+format(d.base)+' | العمولة '+format(d.commission)+' | الاضافات '+format(d.allowance)+' | الاجمالي '+format(d.gross)),el('p','اقتطاع '+format(d.deduction)+' | ضمان '+format(d.social)+' | ضريبة '+format(d.tax)),el('p',d.mode==='sales'?'اساس العمولة '+format(d.salesBasis)+' = صافي البيع '+format(d.sold)+' ناقص المردود '+format(d.returned)+' | '+d.invoiceCount+' فاتورة / '+d.returnCount+' مردود':d.mode==='repair'?'عدد الصيانات من اثبات التسليم المثبت: '+d.jobs:'بدون عمولة'));}
 let pending=null;
 function invalidate(){pending=null;$('paySubmit').disabled=true;$('payPreview').replaceChildren();}
 async function decide(t,m,d,status){
  if(!valid(t)||month.value!==m)return;
  if(status==='approved'&&d.mode==='repair'){
   const basis=await readRepairBasis(t.b,d.employee,d.month,d.jobRate);
   check(!basis.missing.length&&basis.jobs===d.jobs&&basis.jobRate===d.jobRate&&d.repairSourceVersion===basis.repairSourceVersion,'المسير قديم او لا يطابق كامل اثباتات الشهر. يجب رفضه واعادة احتسابه.');
  }
  const reason=prompt('سبب القرار ومراجعة المصدر')?.trim();if(!reason||reason.length>300)return;
  const doc=B(t.b,'payrollDrafts',d.id),lock=D('payrollMonthLocks',d.employee+'_'+d.month);
  await runTransaction(db,async tx=>{const current=(await tx.get(doc)).data();check(current?.status==='pending','تغيرت حالة المسير');if(status==='approved'){tx.set(lock,{branch:t.b,draftId:d.id,employee:d.employee,month:d.month,approvedBy:t.uid,at:serverTimestamp()});}tx.update(doc,{status,decidedBy:t.uid,decidedAt:serverTimestamp(),decisionReason:reason});});
  if(valid(t)){notify(status==='approved'?'اعتمد الاستحقاق، لم يسجل دفع.':'حفظ القرار');await load();}
 }
 async function post(t,m,d,method){
  if(!valid(t)||month.value!==m||!owner())return;
  if(!confirm('هل تم دفع '+format(d.net)+' فعليا بهذه الوسيلة؟ لن يتم تحويل اموال وسيحفظ السند مرة واحدة.'))return;
  const p=B(t.b,'payrollCashMovements',d.id);
  await runTransaction(db,async tx=>{const [old,run]=await Promise.all([tx.get(p),tx.get(B(t.b,'payrollDrafts',d.id))]);if(old.exists()){check(old.data().amount===d.net&&old.data().method===method,'تم تسجيل دفع المسير بتفاصيل اخرى');return;}const x=run.data();check(x?.status==='approved'&&x.net===d.net&&x.decidedBy!==x.actor,'المسير غير معتمد');tx.set(p,{amount:x.net,method,actor:t.uid,approvedBy:x.decidedBy,at:serverTimestamp()});});
  if(valid(t)){notify('تم تسجيل صرف الراتب الفعلي.');await load();}
 }
 function show(t,m){
  clearSummary();
  $('payrollList').replaceChildren();for(const d of drafts.sort((a,b)=>a.employeeName.localeCompare(b.employeeName))){
   const card=el('article',''),label=d.paid?'مدفوع':({pending:'بانتظار مراجعة مستقلة',approved:'معتمد غير مدفوع',rejected:'مرفوض',cancelled:'ملغى'})[d.status];
   card.append(el('strong',d.employeeName+' | '+label),el('p','صافي '+format(d.net)+' | '+labels[d.mode]+' | عمولة '+format(d.commission)),el('p','اساسي '+format(d.base)+' | اضافات '+format(d.allowance)+' | اقتطاعات '+format(d.deduction+d.social+d.tax)),el('p',d.mode==='sales'?'البيع '+format(d.sold)+' | المردود '+format(d.returned)+' | نسبة '+d.rateBps/100+'%':d.mode==='repair'?'عدد الصيانات الموثقة '+d.jobs+' | قيمة الواحدة '+format(d.jobRate):'بدون عمولة'),el('p','مرجع المراجعة: '+d.evidence));
   if(d.mode==='repair'){
    const detail=el('details','');detail.append(el('summary','مصادر الصيانة ومراجعتها'));const body=el('p','افتح لعرض مصادر التسليم.');detail.append(body);
    detail.ontoggle=()=>{if(!detail.open)return;run(async()=>{const basis=await readRepairBasis(t.b,d.employee,d.month,d.jobRate);if(!valid(t))return;
      body.textContent='اثباتات التسليم '+basis.eligible.length+' | المرتبطة '+basis.jobs+' | غير مرتبطة '+basis.missing.length+' | سعر مثبت '+format(basis.jobRate);
      const old=detail.querySelector('ul');old?.remove();const ul=el('ul','');for(const e of basis.eligible){ul.append(el('li',e.id+' | '+dayOf(e.deliveredAt)+(basis.missing.some(v=>v.id===e.id)?' | غير مرتبطة':'')));}detail.append(ul);
    });};card.append(detail);
   }if(d.decisionReason)card.append(el('p',d.decisionReason));if(d.paid)card.append(el('p','سند مدفوع: '+d.paid.method+' | '+format(d.paid.amount)));
   const button=(name,fn)=>{const b=el('button',name);b.type='button';b.onclick=()=>run(fn);card.append(b);};
   if(d.status==='pending'){if(d.actor===t.uid&&owner())button('الغاء المسير',()=>decide(t,m,d,'cancelled'));else if(d.actor!==t.uid){button('اعتماد الارقام بعد المراجعة',()=>decide(t,m,d,'approved'));button('رفض',()=>decide(t,m,d,'rejected'));}}
   if(owner()&&d.status==='approved'&&!d.paid&&d.net>0){const s=el('select','');s.setAttribute('aria-label','وسيلة صرف الراتب');for(const [k,v] of Object.entries({cash:'نقد',card:'بطاقة',cliq:'CliQ',bank:'بنك'}))s.append(new Option(v,k));card.append(s);button('تسجيل الصرف الفعلي',()=>post(t,m,d,s.value));}
   $('payrollList').append(card);
  }if(!drafts.length)$('payrollList').append(el('p','لا توجد مسيرات لهذا الشهر.'));$('payExport').disabled=!drafts.length;
 }
 $('paySyncRepairs').onclick=()=>run(syncRepairs);$('payMode').onchange=mode;staffSelect.onchange=()=>{invalidate();run(readProfile);};month.onchange=()=>{clearSummary();++rev;invalidate();$('payrollList').replaceChildren();$('payExport').disabled=true;run(load);};
 $('payProfileForm').onsubmit=e=>{e.preventDefault();run(async()=>{const t=ctx(),u=staffSelect.value,v=$('payMode').value;check(owner()&&key(u),'اختر الموظف');const rate=v==='sales'?Math.round($('payRate').valueAsNumber*100):0;check(Number.isInteger(rate)&&rate>=0&&rate<=10000&&(!rate||Math.abs($('payRate').valueAsNumber*100-rate)<0.000001),'ادخل نسبة حتى 100% بدقة منزلتين');await setDoc(D('payrollProfiles',u),{branch:t.b,mode:v,base:fils($('payBase').value),rateBps:rate,jobRate:v==='repair'?fils($('payJobRate').value):0,updatedBy:t.uid,updatedAt:serverTimestamp()});if(valid(t)){invalidate();notify('تم حفظ شروط الراتب.');await readProfile();}});};
 $('payRunForm').oninput=invalidate;
 $('payRunForm').onsubmit=e=>{e.preventDefault();run(async()=>{invalidate();const t=ctx(),d=await calculate(t);if(valid(t)){pending={t,d};preview(d);$('paySubmit').disabled=false;}});};
 $('paySubmit').onclick=()=>run(async()=>{const p=pending;if(!p||!valid(p.t)||!owner())return;const {t,d}=p;check(month.value===d.month&&staffSelect.value===d.employee,'تغير المسير');const id=crypto.randomUUID();await runTransaction(db,async tx=>{const lock=await tx.get(D('payrollMonthLocks',d.employee+'_'+d.month));check(!lock.exists(),'سبق اعتماد شهر الموظف في احد الفروع');tx.set(B(t.b,'payrollDrafts',id),{...d,actor:t.uid,at:serverTimestamp(),status:'pending',decidedBy:null,decidedAt:null,decisionReason:null});});if(valid(t)){invalidate();notify('سجل المسير للمراجعة المستقلة.');await load();}});
 $('payRefresh').onclick=()=>run(load);$('payExport').onclick=()=>{if(!allowed()||!drafts.length)return;exportXlsx('CATCH-payroll-'+month.value,'Payroll',['Branch','Month','Employee','Mode','Base','Commission','Allowance','Deduction','Social security','Tax','Gross','Net','Status','Paid amount','Verified repairs','Repair rate'],drafts.map(d=>[d.branch,d.month,d.employeeName,labels[d.mode],...[d.base,d.commission,d.allowance,d.deduction,d.social,d.tax,d.gross,d.net].map(v=>v/1000),d.status,d.paid?d.paid.amount/1000:0,d.mode==='repair'?d.jobs:'',d.mode==='repair'?d.jobRate/1000:'']),{moneyColumns:[4,5,6,7,8,9,10,11,13]});};
 return {reset,load,update,allowed};
}
