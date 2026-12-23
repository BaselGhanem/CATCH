import {exchangeCoverage} from './exchange-coverage.mjs';
import {doc,collection,query,where,orderBy,limit,getDocFromServer,getDocsFromServer,runTransaction,serverTimestamp,Timestamp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {fils,reconcile} from './cash-model.mjs?v=repairrefund1';
const $=id=>document.getElementById(id), el=(tag,txt)=>{const e=document.createElement(tag);e.textContent=txt;return e;};
const money=n=>new Intl.NumberFormat('en-JO',{minimumFractionDigits:3,maximumFractionDigits:3}).format(n/1000)+' JOD';
const time=t=>t?.toDate?.().toLocaleString('en-GB',{timeZone:'Asia/Amman'})??'—';
export function bindCash({db,identity,can,run,notify}){
 let revision=0, selected=null, current=null;
 const root=(b,...p)=>['erp','catchmobile','branches',b,...p], ref=(b,...p)=>doc(db,...root(b,...p)), col=(b,...p)=>collection(db,...root(b,...p));
 const context=()=>({...identity(),revision});
 const valid=t=>JSON.stringify(t)===JSON.stringify(context());
 function reset(){++revision;selected=null;current=null;$('cashList').replaceChildren();$('cashEvidence').replaceChildren();$('cashCurrent').textContent='اختر الفرع ثم اعرض الجلسات.';$('openDrawer').hidden=true;$('closeDrawer').hidden=true;}
 async function refresh(){
  const t=context(); if(!t.uid||!t.b||!(can('finance.read')||can('finance.write')))return;
  const [head,list]=await Promise.all([
   can('finance.write')?getDocFromServer(ref(t.b,'cashSessionHeads',t.uid)):null,
   getDocsFromServer(query(col(t.b,'cashSessions'),...(can('finance.read')?[orderBy('openedAt','desc')]:[where('actor','==',t.uid)]),limit(50)))
  ]);
  const active=head?.data()?.activeId; let row=null;
  if(active){const snap=await getDocFromServer(ref(t.b,'cashSessions',active));row=snap.exists()?{...snap.data(),id:snap.id}:null;if(!row||row.state!=='open'||row.actor!==t.uid)throw Error('مرجع الجلسة يحتاج مراجعة.');}
  if(!valid(t))return;current=row;
  $('cashCurrent').textContent=row?'جلسة مفتوحة منذ '+time(row.openedAt)+' | افتتاحي '+money(row.openingCash):'لا توجد جلسة مفتوحة باسمك.';
  $('openDrawer').hidden=!can('finance.write')||!!row;$('closeDrawer').hidden=!can('finance.write')||!row;
  $('cashList').replaceChildren();
  const rows=list.docs.map(d=>({...d.data(),id:d.id})).sort((a,b)=>(b.openedAt?.toMillis()??0)-(a.openedAt?.toMillis()??0));
  for(const d of rows){
   const card=el('article','');card.append(el('strong',(d.label??d.actor)+' | '+(d.state==='open'?'مفتوح':'مغلق')+' | '+time(d.openedAt)),el('p','افتتاحي '+money(d.openingCash)+(d.state==='closed'?' | جرد النقد '+money(d.counted.cash)+' | اغلاق '+time(d.closedAt):'')));
   if(can('finance.read')&&can('sales.read')){const b=el('button','مطابقة الحركات');b.type='button';b.onclick=()=>run(()=>evidence(d));card.append(b);}
   if(d.reviewedBy)card.append(el('p','مراجعة الجرد: '+time(d.reviewedAt)+' | '+d.reviewNote));
   $('cashList').append(card);
  }
  if(!rows.length)$('cashList').append(el('p','لا توجد جلسات مسجلة.'));
  if(list.size===50)$('cashList').append(el('p','يعرض حتى 50 جلسة؛ يمكن استخراج بقية السجل لاحقا.'));
 }
 async function evidence(d){
  const t=context();if(!can('finance.read')||!can('sales.read')||!valid(t))return;
  $('cashEvidence').replaceChildren(el('p','جاري قراءة مستندات الجلسة...'));
  const from=d.openedAt,to=d.closedAt;
  if(!from?.toMillis)throw Error('وقت افتتاح الجلسة غير متاح.');
  const read=async k=>{const filters=[where('at','>=',from)];if(to)filters.push(where('at','<',to));const s=await getDocsFromServer(query(col(t.b,k),...filters,limit(501)));if(s.size>500)throw Error('اكثر من 500 سجل في '+k+'؛ لا يمكن عرض مطابقة ناقصة.');return s.docs.map(x=>x.data());};
  let data;
  try{const [sales,collections,expenses,returns,supplierPayments,settlements,payrollPayments,repairPayments]=await Promise.all(['salesReceipts','installmentPayments','expenseReceipts','approvedReturns','supplierPaymentReceipts','settlementReceipts','payrollCashMovements','repairPaymentReceipts'].map(read));const xr=await exchangeCoverage({low:from.toMillis(),high:to?.toMillis()??Date.now()+1,
   readParents:async h=>{const q=await getDocsFromServer(query(col(t.b,'exchangeReversals'),where('at','<',Timestamp.fromMillis(h)),limit(501)));return q.docs.map(x=>({...x.data(),id:x.id}));},
   readPayout:async(id,method)=>(await getDocFromServer(ref(t.b,'exchangeReversals',id,'payouts',method))).data(),
   readOriginal:async id=>(await getDocFromServer(ref(t.b,'salesReceipts',id))).data()});
   data=reconcile(d,{sales,collections,expenses,returns,supplierPayments,settlements,payrollPayments,repairPayments,exchangeReversals:xr.reversals,exchangeParents:xr.parents,exchangePayouts:xr.payouts,exchangeOriginals:xr.originals,exchangeIssues:xr.issues});}
  catch(err){if(valid(t))$('cashEvidence').replaceChildren(el('p','لم تكتمل المطابقة؛ لا يتم اظهار رصيد ناقص. '+err.message));return;}
  if(!valid(t))return;selected=d;
  const card=$('cashEvidence');card.replaceChildren(el('h3','مطابقة '+(d.label??d.actor)),el('p',time(from)+' — '+(to?time(to):'الآن (مؤقت)')));
  const wrap=el('div','');wrap.className='finance-table';const tbl=el('table','');const head=el('tr','');head.append(...['وسيلة الدفع','افتتاحي','فواتير','تحصيل اقساط','قبض صيانة','صرف كفالة','مصروفات','رواتب مدفوعة','دفعات موردين','صرف مردودات','تحويل خارج','تحويل داخل','المتوقع من المصادر','المعدود','الفرق'].map(x=>el('th',x)));tbl.append(head);
  for(const [k,label] of [['cash','نقد'],['card','بطاقة'],['cliq','CliQ']]){const r=el('tr','');r.append(...[label,k==='cash'?money(d.openingCash):'—',money(data.invoice[k]),money(data.payment[k]),money(data.repairIn[k]),money(data.repairOut[k]),money(data.outflows[k]-data.repairOut[k]-data.supplierOut[k]-data.refundOut[k]-data.transferOut[k]-data.payrollOut[k]),money(data.payrollOut[k]),money(data.supplierOut[k]),money(data.refundOut[k]),money(data.transferOut[k]),money(data.transferIn[k]),money(data.expected[k]),data.observed?money(data.observed[k]):'—',data.variance?money(data.variance[k]):'—'].map(x=>el('td',x)));tbl.append(r);}
  wrap.append(tbl);card.append(wrap,el('p','عدد الفواتير '+data.counts.sales+' | التحصيل '+data.counts.collections+' | قبض الصيانة '+data.counts.repairPayments+' | صرف كفالة '+data.counts.repairRefunds+' | المصروفات '+data.counts.expenses+' | دفعات الموردين '+data.counts.supplierPayments+' | قيمة مردودات موظف الجلسة '+money(data.refundReview)));
  card.append(el('p','الفرق مقارنة بالسجلات التي تحمل نفس منفذ العملية ووقت الجلسة. يخصم صرف المردودات والتحويلات الموثقة فقط؛ لا يشمل رسوم وتسويات البنك غير المسجلة. لا يمثل اغلاق دفتر الاستاذ.'));
  if(d.state==='closed'&&!d.reviewedBy&&d.actor!==t.uid&&can('reviewCash')){
   const btn=el('button','توثيق مراجعة الجرد');btn.onclick=()=>run(async()=>{
    if(!valid(t)||selected?.id!==d.id)return;const note=prompt('اكتب نتيجة المراجعة (والحركات النقدية غير المثبتة ان وجدت)')?.trim();if(!note||note.length>300)return;
    await runTransaction(db,async tx=>{const r=ref(t.b,'cashSessions',d.id),s=(await tx.get(r)).data();if(s?.state!=='closed'||s.reviewedBy||s.actor===t.uid)throw Error('تغيرت حالة الجلسة.');tx.update(r,{reviewedBy:t.uid,reviewedAt:serverTimestamp(),reviewNote:note});});
    if(valid(t)){notify('تم توثيق مراجعة الجرد، دون ترحيل قيد.');await refresh();card.replaceChildren();}
   });card.append(btn);
  }
 }
 $('cashRefresh').onclick=()=>run(refresh);
 $('openDrawer').onsubmit=e=>{e.preventDefault();run(async()=>{
  const t=context();if(!can('finance.write')||!valid(t))return;const openingCash=fils($('openingCash').value),label=$('drawerLabel').value.trim();if(!label||label.length>80)throw Error('ادخل اسم الصندوق.');
  const head=ref(t.b,'cashSessionHeads',t.uid),r=doc(col(t.b,'cashSessions'));
  await runTransaction(db,async tx=>{const d=(await tx.get(head)).data();if(d?.activeId)throw Error('يوجد صندوق مفتوح باسمك في الفرع.');tx.set(r,{actor:t.uid,label,openingCash,openedAt:serverTimestamp(),state:'open',closedAt:null,counted:null,closeNote:null,reviewedBy:null,reviewedAt:null,reviewNote:null});tx.set(head,{actor:t.uid,activeId:r.id,lastId:r.id,at:serverTimestamp()});});
  if(valid(t)){$('openDrawer').reset();notify('تم تسجيل افتتاح الصندوق.');await refresh();}
 });};
 $('closeDrawer').onsubmit=e=>{e.preventDefault();run(async()=>{
  const t=context(),d=current;if(!d||!can('finance.write'))return;
  const counted={cash:fils($('countCash').value),card:fils($('countCard').value),cliq:fils($('countCliq').value)},closeNote=$('closeNote').value.trim();
  if(closeNote.length>300)throw Error('الملاحظة طويلة.');
  if(!confirm('هل هذه مبالغ الجرد الفعلي لهذا الصندوق؟ لن يتم تعديلها بعد الاغلاق.'))return;
  const head=ref(t.b,'cashSessionHeads',t.uid),r=ref(t.b,'cashSessions',d.id);
  await runTransaction(db,async tx=>{const [h,s]=await Promise.all([tx.get(head),tx.get(r)]);if(h.data()?.activeId!==d.id||s.data()?.actor!==t.uid||s.data()?.state!=='open')throw Error('الجلسة تغيرت.');tx.update(r,{state:'closed',closedAt:serverTimestamp(),counted,closeNote});tx.set(head,{actor:t.uid,activeId:null,lastId:d.id,at:serverTimestamp()});});
  if(valid(t)){$('closeDrawer').reset();notify('اغلق الصندوق وسجل الجرد.');await refresh();}
 });};
 return {reset,refresh};
}
