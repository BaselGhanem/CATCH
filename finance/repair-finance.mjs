import {doc,collection,query,where,orderBy,limit,getDocFromServer,getDocsFromServer,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {fils} from './cash-model.mjs?v=repairrefund1';
import {repairKey,remainingRepair,repairBalanceAfter,repairMethods,refundRepairTerms,isRepairRefund} from './repair-finance-model.mjs?v=repairrefund1';
const $=id=>document.getElementById(id),el=(tag,txt)=>{const n=document.createElement(tag);n.textContent=txt;return n;};
const money=n=>(n/1000).toFixed(3)+' JOD',methods={cash:'نقد',card:'بطاقة',cliq:'CliQ'},status={pending:'بانتظار الاعتماد',approved:'معتمد - لم يوثق القبض',rejected:'مرفوض',cancelled:'ملغى'};
export function bindRepairFinance({db,identity,can,run,notify}){
 let epoch=0,selected=null,refundSelected=null;
 const context=()=>({...identity(),epoch}),valid=t=>JSON.stringify(t)===JSON.stringify(context());
 const D=(b,k,i)=>doc(db,'erp','catchmobile','branches',b,k,i),C=(b,k)=>collection(db,'erp','catchmobile','branches',b,k);
 const read=()=>can('branch.read')&&can('finance.read'),write=()=>can('branch.read')&&can('finance.write'),review=()=>read()&&can('repairfinance.review'),allowed=()=>read()||write();
 function clearLookup(){selected=null;$('repairChargeInfo').replaceChildren();$('repairPaymentForm').hidden=true;}
 function clearRefund(){refundSelected=null;$('repairRefundInfo').replaceChildren();$('repairRefundForm').hidden=true;}
 function reset(){++epoch;clearLookup();clearRefund();$('repairRefundLookup').reset();$('repairRefundForm').reset();$('repairChargeLookup').reset();$('repairPaymentForm').reset();$('repairIntentFind').reset();$('repairPaymentList').replaceChildren();}
 function update(){ $('repairPaymentTab').hidden=!allowed();$('repairPaymentPanel').hidden=!allowed();$('repairRefundPanel').hidden=!allowed();}
 async function lookup(){
  const t=context(),id=$('repairIntakeRef').value.trim();clearLookup();
  if(!allowed()||!repairKey(id))throw Error('ادخل معرف الاستلام.');
  const [c,b]=await Promise.all(['repairCharges','repairPaymentBalances'].map(k=>getDocFromServer(D(t.b,k,id))));
  if(!valid(t)||$('repairIntakeRef').value.trim()!==id)return;
  if(!c.exists()){$('repairChargeInfo').append(el('p','المقابل المالي لم يوثق لهذا الاستلام. يثبته المشرف من صفحة الصيانة بعد نجاح الجودة.'));return;}
  const x=remainingRepair(c.data(),b.data());selected={intakeId:id,...x};
  $('repairChargeInfo').append(el('strong','مرجع الاستلام '+id),el('p','المقابل المعتمد '+money(x.amount)+' | المقبوض '+money(x.paid)+' | المتبقي '+money(x.remaining)),el('p',x.amount===0?'التقدير المعتمد مجاني؛ لا توجد دفعة.':'القيمة والاجمالي لا يمثلان ضريبة مفصولة او فاتورة ضريبية.'));
  $('repairPaymentForm').hidden=!write()||x.remaining===0;
  $('repairPayAmount').max=(x.remaining/1000).toFixed(3);$('repairPayAmount').value=(x.remaining/1000).toFixed(3);
 }
 async function request(t){
  if(!valid(t)||!write()||!selected)throw Error('افحص المقابل المالي اولا.');
  const ref=$('repairPayRef').value.trim(),reason=$('repairPayReason').value.trim(),method=$('repairPayMethod').value,amount=fils($('repairPayAmount').value),intakeId=selected.intakeId,id='rp-'+ref;
  if(!repairKey(ref)||ref.length>100||!reason||reason.length>300||!repairMethods.includes(method))throw Error('راجع المرجع والسبب ووسيلة الدفع.');
  const intent=D(t.b,'repairPaymentIntents',id),x={intakeId,amount,method,reason,actor:t.uid};
  await runTransaction(db,async tx=>{
   if(!valid(t))throw Error('تغير الحساب او الفرع.');
   const [i,c,b]=await Promise.all([tx.get(intent),tx.get(D(t.b,'repairCharges',intakeId)),tx.get(D(t.b,'repairPaymentBalances',intakeId))]);
   if(i.exists()){if(Object.entries(x).every(([k,v])=>i.data()[k]===v))return;throw Error('مرجع القبض مستخدم لعملية اخرى.');}
   repairBalanceAfter(c.data(),b.data(),amount);
   tx.set(intent,{...x,at:serverTimestamp(),status:'pending',decidedBy:null,decidedAt:null,decisionReason:null});
  });
  if(valid(t)){notify('حفظ طلب قبض الصيانة للمراجعة؛ لم يسجل قبض.');$('repairPaymentForm').reset();clearLookup();await load();}
 }
 async function refundLookup(){
  const t=context(),sourceId=$('repairRefundSource').value.trim();clearRefund();
  if(!repairKey(sourceId)||sourceId.length>125)throw Error('ادخل معرف سند القبض الاصلي.');
  const [src,existing,auth]=await Promise.all([getDocFromServer(D(t.b,'repairPaymentReceipts',sourceId)),getDocFromServer(D(t.b,'repairPaymentReceipts','rr-'+sourceId)),getDocFromServer(D(t.b,'repairRefundAuthorizations',sourceId))]);
  if(!valid(t))return;if(!src.exists())throw Error('السند الاصلي غير موجود.');
  if(existing.exists()){$('repairRefundInfo').append(el('p','تم صرف هذا السند سابقا: '+existing.id));return;}
  if(auth.exists()){$('repairRefundInfo').append(el('p','يوجد طلب صرف معتمد لهذا السند: '+auth.data().intentId+'؛ لا تصرف من طلب اخر.'));return;}
  const p=src.data(),[c,b]=await Promise.all(['repairCharges','repairPaymentBalances'].map(k=>getDocFromServer(D(t.b,k,p.intakeId))));
  const terms=refundRepairTerms(c.data(),b.data(),p,sourceId);if(!valid(t)||$('repairRefundSource').value.trim()!==sourceId)return;
  refundSelected=terms;$('repairRefundInfo').append(el('strong',sourceId+' | '+money(terms.amount)+' | '+methods[terms.method]),el('p','استلام '+terms.intakeId+' | قيمة الصيانة مسددة بالكامل. يتحقق النظام من اعتماد مطالبة الكفالة عند حفظ الطلب.'));$('repairRefundForm').hidden=!write();
 }
 async function requestRefund(t){
  if(!valid(t)||!write()||!refundSelected)throw Error('افحص سند القبض اولا.');
  const ref=$('repairRefundRef').value.trim(),reason=$('repairRefundReason').value.trim(),id='rf-'+ref,x={...refundSelected,reason,actor:t.uid};
  if(!repairKey(ref)||ref.length>100||!reason||reason.length>300)throw Error('راجع المرجع والسبب.');
  await runTransaction(db,async tx=>{
   const intent=D(t.b,'repairPaymentIntents',id),[i,s,c,b,r,auth]=await Promise.all([tx.get(intent),tx.get(D(t.b,'repairPaymentReceipts',x.refundOf)),tx.get(D(t.b,'repairCharges',x.intakeId)),tx.get(D(t.b,'repairPaymentBalances',x.intakeId)),tx.get(D(t.b,'repairPaymentReceipts','rr-'+x.refundOf)),tx.get(D(t.b,'repairRefundAuthorizations',x.refundOf))]);
   if(r.exists()||auth.exists())throw Error('تم صرف هذا السند او اعتماد طلب له سابقا.');if(i.exists()){if(Object.entries(x).every(([k,v])=>i.data()[k]===v))return;throw Error('مرجع الطلب مستخدم.');}
   const current=refundRepairTerms(c.data(),b.data(),s.data(),x.refundOf);if(Object.keys(current).some(k=>current[k]!==x[k]))throw Error('السند لم يعد مطابقا.');
   if(!valid(t))throw Error('تغير الفرع.');tx.set(intent,{...x,at:serverTimestamp(),status:'pending',decidedBy:null,decidedAt:null,decisionReason:null});
  });if(valid(t)){notify('تم حفظ طلب صرف بدل الكفالة للمراجعة؛ لم يصرف اي مبلغ.');clearRefund();$('repairRefundForm').reset();await load();}
 }
 async function postRefund(t,id,i){
  if(!valid(t)||!write())return;
  const intent=D(t.b,'repairPaymentIntents',id),receipt=D(t.b,'repairPaymentReceipts','rr-'+i.refundOf);
  const [already,authorized]=await Promise.all([getDocFromServer(receipt),getDocFromServer(D(t.b,'repairRefundAuthorizations',i.refundOf))]);
  if(!valid(t))return;if(already.exists()||authorized.data()?.intentId!==id)throw Error('تم صرف السند سابقا او لا يوجد اعتماد صرف مطابق. لا تصرف المبلغ.');
  if(!confirm('هل تم صرف '+money(i.amount)+' فعليا للعميل عبر '+methods[i.method]+' وفق سند القبض '+i.refundOf+'؟ لا تصرف المبلغ مرة اخرى.'))return;
  await runTransaction(db,async tx=>{
   const [a,r,s,c,b,auth]=await Promise.all([tx.get(intent),tx.get(receipt),tx.get(D(t.b,'repairPaymentReceipts',i.refundOf)),tx.get(D(t.b,'repairCharges',i.intakeId)),tx.get(D(t.b,'repairPaymentBalances',i.intakeId)),tx.get(D(t.b,'repairRefundAuthorizations',i.refundOf))]);
   if(r.exists()){if(r.data().intentId===id)return;throw Error('السند مصروف سابقا من طلب اخر.');}
   const d=a.data(),terms=refundRepairTerms(c.data(),b.data(),s.data(),i.refundOf);
   if(!d||d.status!=='approved'||d.actor!==t.uid||d.actor===d.decidedBy||auth.data()?.intentId!==id||Object.keys(terms).some(k=>terms[k]!==d[k])||!valid(t))throw Error('تحتاج اعتمادا مستقلا مطابقا.');
   tx.set(receipt,{...terms,intentId:id,actor:t.uid,approvedBy:d.decidedBy,at:serverTimestamp()});
  });if(valid(t)){notify('تم توثيق صرف بدل الكفالة مرة واحدة. لم يتم تحويل مبلغ بواسطة النظام.');clearRefund();await load();}
 }
 async function decide(t,id,choice){
  if(!valid(t))return;const reason=prompt('سبب القرار')?.trim();if(!reason||reason.length>300)return;
  await runTransaction(db,async tx=>{
   if(!valid(t))throw Error('تغير الفرع.');
   const p=D(t.b,'repairPaymentIntents',id),i=(await tx.get(p)).data();
   if(!i||i.status!=='pending'||(choice==='cancelled'?i.actor!==t.uid||!write():i.actor===t.uid||!review()))throw Error('لا يمكن اتخاذ القرار.');
   if(choice==='approved'){const [c,b]=await Promise.all([tx.get(D(t.b,'repairCharges',i.intakeId)),tx.get(D(t.b,'repairPaymentBalances',i.intakeId))]);if(isRepairRefund(i)){const lock=D(t.b,'repairRefundAuthorizations',i.refundOf),[s,r,a]=await Promise.all([tx.get(D(t.b,'repairPaymentReceipts',i.refundOf)),tx.get(D(t.b,'repairPaymentReceipts','rr-'+i.refundOf)),tx.get(lock)]);if(r.exists()||a.exists())throw Error('يوجد صرف او طلب معتمد لهذا السند سابقا.');const terms=refundRepairTerms(c.data(),b.data(),s.data(),i.refundOf);if(Object.keys(terms).some(k=>terms[k]!==i[k]))throw Error('السند غير مطابق.');tx.set(lock,{intentId:id,approvedBy:t.uid,at:serverTimestamp()});}else repairBalanceAfter(c.data(),b.data(),i.amount);}
   tx.update(p,{status:choice,decidedBy:t.uid,decidedAt:serverTimestamp(),decisionReason:reason});
  });
  if(valid(t)){notify('تم حفظ القرار دون تسجيل قبض.');await load();}
 }
 async function post(t,id,i){
  if(!valid(t)||!write())return;
  if(!confirm('هل تم قبض '+money(i.amount)+' فعليا عبر '+methods[i.method]+' وفق هذا المرجع؟ لا تقبض مرة اخرى.'))return;
  const intent=D(t.b,'repairPaymentIntents',id),receipt=D(t.b,'repairPaymentReceipts',id),charge=D(t.b,'repairCharges',i.intakeId),bal=D(t.b,'repairPaymentBalances',i.intakeId);
  await runTransaction(db,async tx=>{
   if(!valid(t))throw Error('تغير الفرع.');
   const [a,p,c,b]=await Promise.all([tx.get(intent),tx.get(receipt),tx.get(charge),tx.get(bal)]);
   if(p.exists()){if(p.data().actor===t.uid&&p.data().intakeId===i.intakeId&&p.data().amount===i.amount&&p.data().method===i.method)return;throw Error('السند مسجل سابقا لعملية اخرى.');}
   const d=a.data();
   if(!d||d.status!=='approved'||d.actor!==t.uid||d.actor===d.decidedBy||!d.decidedBy||d.intakeId!==i.intakeId||d.amount!==i.amount||d.method!==i.method)throw Error('تحتاج اعتمادا مستقلا مطابقا.');
   const paid=repairBalanceAfter(c.data(),b.data(),d.amount),at=serverTimestamp();
   tx.set(receipt,{intakeId:d.intakeId,amount:d.amount,method:d.method,actor:t.uid,approvedBy:d.decidedBy,at});
   tx.set(bal,{paid,lastId:id,at});
  });
  if(valid(t)){notify('تم توثيق قبض الصيانة الفعلي مرة واحدة. حدث تقرير الفترة لعرض الحركة.');clearLookup();await load();}
 }
 async function render(t,rows,cap){
  if(!valid(t))return;
  const list=$('repairPaymentList');list.replaceChildren();
  for(const x of rows.sort((a,b)=>(b.d.at?.seconds??0)-(a.d.at?.seconds??0))){
   const {id,d,posted,authorization}=x,refund=isRepairRefund(d),card=el('article','');
   card.append(el('strong',id+' | '+(posted?(refund?'صرف موثق لهذا السند':'قبض موثق'):(refund&&authorization&&authorization!==id?'محجوز بطلب صرف اخر':refund&&d.status==='approved'?'معتمد - لم يوثق الصرف':status[d.status]??d.status))),el('p','استلام '+d.intakeId+' | '+money(d.amount)+' | '+methods[d.method]),el('p',d.reason));if(refund)card.append(el('p','صرف بدل كفالة لسند '+d.refundOf));
   if(d.decisionReason)card.append(el('p','القرار: '+d.decisionReason));
   function button(label,fn){const b=el('button',label);b.type='button';b.onclick=()=>run(fn);card.append(b);}
   if(d.status==='pending'&&d.actor===t.uid&&write())button('الغاء الطلب',()=>decide(t,id,'cancelled'));
   if(d.status==='pending'&&d.actor!==t.uid&&review()){if(!refund||!authorization||authorization===id)button('اعتماد',()=>decide(t,id,'approved'));button('رفض',()=>decide(t,id,'rejected'));}
   if(!posted&&d.status==='approved'&&d.actor===t.uid&&write()&&(!refund||authorization===id))button(refund?'توثيق الصرف الفعلي':'توثيق القبض الفعلي',()=>refund?postRefund(t,id,d):post(t,id,d));
   list.append(card);
  }
  if(!rows.length)list.append(el('p','لا توجد عمليات مطابقة.'));
  if(cap)list.prepend(el('p','يعرض حتى 50 طلبا؛ استخدم المرجع الفريد للبحث عن السجلات الاخرى.'));
 }
 async function records(t,docs){
  const rows=[];for(let i=0;i<docs.length;i+=8)rows.push(...await Promise.all(docs.slice(i,i+8).map(async p=>{const d=p.data(),refund=isRepairRefund(d),[r,a]=await Promise.all([getDocFromServer(D(t.b,'repairPaymentReceipts',refund?'rr-'+d.refundOf:p.id)),refund?getDocFromServer(D(t.b,'repairRefundAuthorizations',d.refundOf)):null]);return {id:p.id,d,posted:r.exists(),authorization:a?.data()?.intentId};})));
  return rows;
 }
 async function load(){
  const t=context();update();if(!t.uid||!t.b||!allowed())return;
  const res=await getDocsFromServer(query(C(t.b,'repairPaymentIntents'),...(read()?[orderBy('at','desc')]:[where('actor','==',t.uid)]),limit(50)));
  if(valid(t))await render(t,await records(t,res.docs),res.size===50);
 }
 async function find(){
  const t=context(),raw=$('repairIntentId').value.trim(),id=raw.startsWith('rp-')||raw.startsWith('rf-')?raw:'rp-'+raw;
  if(!repairKey(id)||!raw)throw Error('ادخل مرجع القبض او الصرف.');
  const s=await getDocFromServer(D(t.b,'repairPaymentIntents',id));
  if(valid(t))await render(t,await records(t,s.exists()?[s]:[]),false);
 }
 $('repairChargeLookup').onsubmit=e=>{e.preventDefault();run(lookup);};$('repairIntakeRef').oninput=clearLookup;
 $('repairRefundLookup').onsubmit=e=>{e.preventDefault();run(refundLookup);};$('repairRefundSource').oninput=clearRefund;$('repairRefundForm').onsubmit=e=>{e.preventDefault();run(()=>requestRefund(context()));};
 $('repairPaymentForm').onsubmit=e=>{e.preventDefault();run(()=>request(context()));};
 $('repairIntentFind').onsubmit=e=>{e.preventDefault();run(find);};$('repairPaymentRefresh').onclick=()=>run(load);
 return {reset,update,load,allowed};
}
