import {doc,collection,query,limit,getDocsFromServer,runTransaction,serverTimestamp,where} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {signedFils,reconcileAmounts,tenderEvidence,fingerprint,sameEvidence,channels} from './reconciliation-model.mjs?v=repairrefund1';
import {localDay} from './model.mjs?v=repairrefund1';
import {exportXlsx} from '../exports/xlsx.mjs';
import {bindStatementMatch} from './statement-match-ui.mjs?v=20261223-4';
const $=id=>document.getElementById(id),el=(t,v)=>{const e=document.createElement(t);e.textContent=v;return e;};
const money=n=>(n/1000).toLocaleString('en-JO',{minimumFractionDigits:3,maximumFractionDigits:3})+' JOD';
const labels={bank:'بنك',cash:'نقد',card:'بطاقة',cliq:'CliQ'};
const check=(v,m)=>{if(!v)throw Error(m);};
export function bindReconciliation({db,context,report,can,run,notify,loadReport}){
 let revision=0,records=[],evidence=null;
 const t=()=>({...context(),revision}),valid=x=>JSON.stringify(x)===JSON.stringify(t());
 const ref=(b,id)=>doc(db,'erp','catchmobile','branches',b,'tenderReconciliations',id);
 const col=b=>collection(db,'erp','catchmobile','branches',b,'tenderReconciliations');
 const allowed=()=>can('recon.read'),writer=()=>can('recon.write'),reviewer=()=>can('recon.review');
 const statement=bindStatementMatch({getEvidence:()=>evidence,valid,can:allowed,notify,run});
 function clearEvidence(){statement.reset();evidence=null;$('reconSnapshot').replaceChildren();$('reconForm').hidden=true;$('reconSave').disabled=true;}
 function reset(){++revision;records=[];clearEvidence();$('reconRows').replaceChildren();$('reconExport').disabled=true;$('reconForm').reset();}
 function update(){$('reconTab').hidden=!allowed();$('reconPrepare').hidden=!writer();}
 async function current(x,k){
  const r=report();
  check(r&&r.b===x.b&&r.from===x.from&&r.to===x.to,'اعرض التقرير لنفس الفرع والفترة اولا');
  check(x.from&&x.to&&x.from<=x.to&&x.to<localDay(new Date()),'اختر فترة انتهت قبل اليوم');
  const e=tenderEvidence(r.data,k),hash=await fingerprint(e,x.b,x.from,x.to,k);
  check(valid(x),'تغيرت الفترة او الفرع');return {...e,hash};
 }
 function preview(){
  $('reconSave').disabled=true;$('reconSnapshot').replaceChildren();
  if(!evidence||!valid(evidence.t))return;
  const x=evidence;
  const div=$('reconSnapshot');div.append(el('p',labels[x.channel]+' | '+x.t.from+' الى '+x.t.to+' | '+x.count+' حركة موثقة'),el('p','داخل '+money(x.inflow)+' | خارج '+money(x.outflow)));
  try{
   if(!$('reconOpen').value||!$('reconClose').value)return;
   const a=reconcileAmounts(signedFils($('reconOpen').value),signedFils($('reconClose').value),x.inflow,x.outflow);
   div.append(el('strong','المتوقع '+money(a.expected)+' | الفرق '+money(a.variance)));
   $('reconSave').disabled=false;
  }catch(e){div.append(el('p',e.message));}
 }
 async function prepare(){
  const x=t(),k=$('reconChannel').value;check(writer(),'صلاحية التسجيل مطلوبة');clearEvidence();
  // An explicit request for fresh sources, not a background read or persisted change.
  await loadReport();if(!valid(x))return;
  const e=await current(x,k);if(!valid(x))return;evidence={t:x,channel:k,...e};$('reconForm').hidden=false;statement.show();preview();
 }
 async function submit(){
  const x=evidence;if(!x||!valid(x.t)||!writer())return;
  const reference=$('reconReference').value.trim(),note=$('reconNote').value.trim();
  check(/^[A-Za-z0-9_.-]{1,80}$/.test(reference)&&!['.','..'].includes(reference)&&note.length>0&&note.length<=300,'ادخل مرجع كشف فريد وملاحظة او تفسير الفرق');
  const a=reconcileAmounts(signedFils($('reconOpen').value),signedFils($('reconClose').value),x.inflow,x.outflow),id='recon-'+reference,d={reference,channel:x.channel,from:x.t.from,to:x.t.to,count:x.count,fingerprint:x.hash,...a,note,actor:x.t.uid};
  await runTransaction(db,async tx=>{
   const p=ref(x.t.b,id),old=await tx.get(p);
   if(old.exists()){check(Object.entries(d).every(([k,v])=>old.data()[k]===v),'مرجع المطابقة مستخدم سابقا');return;}
   tx.set(p,{...d,status:'pending',at:serverTimestamp(),decidedBy:null,decidedAt:null,decisionReason:null});
  });
  if(valid(x.t)){clearEvidence();$('reconForm').reset();notify('حفظ كشف المطابقة للمراجعة؛ لم يغير اي رصيد او يقفل الفترة.');await load();}
 }
 async function decide(x,d,status){
  if(!valid(x))return;
  let reason;
  if(status==='approved'){
   check(reviewer()&&d.actor!==x.uid,'مراجعة مستقلة مطلوبة');
   check(d.from===x.from&&d.to===x.to,'حدد نفس فترة الكشف من اعلى الصفحة، ثم اضغط اعتماد');
   await loadReport();if(!valid(x))return;const q=await current(x,d.channel);
   check(sameEvidence(d,q,q.hash),'تغيرت مستندات الفترة منذ الحفظ؛ ارفض الكشف واطلب مراجعة جديدة');
   reason=prompt('اكد مراجعة كشف الطرف الخارجي وتفسير الفرق، واكتب نتيجة المراجعة')?.trim();
  }else reason=prompt('سبب القرار')?.trim();
  if(!reason||reason.length>300)return;
  await runTransaction(db,async tx=>{
   const p=ref(x.b,d.id),old=(await tx.get(p)).data();
   check(old?.status==='pending'&&old.fingerprint===d.fingerprint,'تغيرت حالة الكشف');
   tx.update(p,{status,decidedBy:x.uid,decidedAt:serverTimestamp(),decisionReason:reason});
  });
  if(valid(x)){notify('تم توثيق القرار. لا يمثل اغلاقا محاسبيا ملزما.');await load();}
 }
 async function load(){
  const x=t();if(!allowed()||!x.b)return;const s=await getDocsFromServer(query(col(x.b),limit(101)));
  check(s.size<=100,'الفرع يتجاوز 100 كشف مطابقة؛ لا يعرض قائمة ناقصة');
  if(!valid(x))return;records=s.docs.map(k=>({id:k.id,...k.data()})).sort((a,b)=>b.to.localeCompare(a.to)||b.at.seconds-a.at.seconds);
  $('reconRows').replaceChildren();
  for(const d of records){
   const card=el('article',''),status={pending:'بانتظار المراجعة',approved:'تمت مراجعة الكشف',rejected:'مرفوض',cancelled:'ملغى'}[d.status];
   card.append(el('strong',d.reference+' | '+labels[d.channel]+' | '+status),el('p',d.from+' - '+d.to+' | '+d.count+' حركة'),el('p','افتتاحي '+money(d.open)+' | داخل '+money(d.inflow)+' | خارج '+money(d.outflow)),el('p','متوقع '+money(d.expected)+' | فعلي '+money(d.close)+' | فرق '+money(d.variance)),el('p',d.note));
   if(d.decisionReason)card.append(el('p','نتيجة المراجعة: '+d.decisionReason));
   function btn(label,status){const b=el('button',label);b.type='button';b.onclick=()=>run(()=>decide(x,d,status));card.append(b);}
   if(d.status==='pending'){if(d.actor===x.uid&&writer())btn('الغاء الطلب','cancelled');else if(reviewer()){btn('اعتماد بعد مطابقة المصادر','approved');btn('رفض','rejected');}}
   $('reconRows').append(card);
  }
  if(!records.length)$('reconRows').append(el('p','لا توجد كشوف مطابقة مسجلة.'));
  $('reconExport').disabled=!records.length;
 }
 $('reconPrepare').onclick=()=>run(prepare);$('reconRefresh').onclick=()=>run(load);$('reconChannel').onchange=clearEvidence;
 $('reconForm').oninput=preview;$('reconForm').onsubmit=e=>{e.preventDefault();run(submit);};
 $('reconExport').onclick=()=>{if(!allowed()||!records.length)return;exportXlsx('CATCH-reconciliation-'+localDay(new Date()),'Reconciliation',['Branch','Reference','Channel','From','To','Entries','Opening','In','Out','Expected','Closing','Difference','Status','Evidence','Review','Fingerprint'],records.map(d=>[context().b,d.reference,d.channel,d.from,d.to,d.count,...[d.open,d.inflow,d.outflow,d.expected,d.close,d.variance].map(v=>v/1000),d.status,d.note,d.decisionReason??'',d.fingerprint]),{moneyColumns:[6,7,8,9,10,11]});};
 return {reset,update,load,allowed,clearEvidence};
}
