import {doc,collection,query,where,orderBy,limit,getDocFromServer,getDocsFromServer,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {fils} from './cash-model.mjs?v=20261223-3';
import {repairKey,remainingRepair,repairBalanceAfter,repairMethods} from './repair-finance-model.mjs?v=20261223-3';
const $=id=>document.getElementById(id),el=(tag,txt)=>{const n=document.createElement(tag);n.textContent=txt;return n;};
const money=n=>(n/1000).toFixed(3)+' JOD',methods={cash:'نقد',card:'بطاقة',cliq:'CliQ'},status={pending:'بانتظار الاعتماد',approved:'معتمد - لم يوثق القبض',rejected:'مرفوض',cancelled:'ملغى'};
export function bindRepairFinance({db,identity,can,run,notify}){
 let epoch=0,selected=null;
 const context=()=>({...identity(),epoch}),valid=t=>JSON.stringify(t)===JSON.stringify(context());
 const D=(b,k,i)=>doc(db,'erp','catchmobile','branches',b,k,i),C=(b,k)=>collection(db,'erp','catchmobile','branches',b,k);
 const read=()=>can('branch.read')&&can('finance.read'),write=()=>can('branch.read')&&can('finance.write'),review=()=>read()&&can('repairfinance.review'),allowed=()=>read()||write();
 function clearLookup(){selected=null;$('repairChargeInfo').replaceChildren();$('repairPaymentForm').hidden=true;}
 function reset(){++epoch;clearLookup();$('repairChargeLookup').reset();$('repairPaymentForm').reset();$('repairIntentFind').reset();$('repairPaymentList').replaceChildren();}
 function update(){ $('repairPaymentTab').hidden=!allowed();$('repairPaymentPanel').hidden=!allowed();}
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
 async function decide(t,id,choice){
  if(!valid(t))return;const reason=prompt('سبب القرار')?.trim();if(!reason||reason.length>300)return;
  await runTransaction(db,async tx=>{
   if(!valid(t))throw Error('تغير الفرع.');
   const p=D(t.b,'repairPaymentIntents',id),i=(await tx.get(p)).data();
   if(!i||i.status!=='pending'||(choice==='cancelled'?i.actor!==t.uid||!write():i.actor===t.uid||!review()))throw Error('لا يمكن اتخاذ القرار.');
   if(choice==='approved'){const [c,b]=await Promise.all([tx.get(D(t.b,'repairCharges',i.intakeId)),tx.get(D(t.b,'repairPaymentBalances',i.intakeId))]);repairBalanceAfter(c.data(),b.data(),i.amount);}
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
   const {id,d,posted}=x,card=el('article','');
   card.append(el('strong',id+' | '+(posted?'قبض موثق':status[d.status]??d.status)),el('p','استلام '+d.intakeId+' | '+money(d.amount)+' | '+methods[d.method]),el('p',d.reason));
   if(d.decisionReason)card.append(el('p','القرار: '+d.decisionReason));
   function button(label,fn){const b=el('button',label);b.type='button';b.onclick=()=>run(fn);card.append(b);}
   if(d.status==='pending'&&d.actor===t.uid&&write())button('الغاء الطلب',()=>decide(t,id,'cancelled'));
   if(d.status==='pending'&&d.actor!==t.uid&&review()){button('اعتماد',()=>decide(t,id,'approved'));button('رفض',()=>decide(t,id,'rejected'));}
   if(!posted&&d.status==='approved'&&d.actor===t.uid&&write())button('توثيق القبض الفعلي',()=>post(t,id,d));
   list.append(card);
  }
  if(!rows.length)list.append(el('p','لا توجد عمليات مطابقة.'));
  if(cap)list.prepend(el('p','يعرض حتى 50 طلبا؛ استخدم المرجع الفريد للبحث عن السجلات الاخرى.'));
 }
 async function records(t,docs){
  const rows=[];for(let i=0;i<docs.length;i+=8)rows.push(...await Promise.all(docs.slice(i,i+8).map(async p=>({id:p.id,d:p.data(),posted:(await getDocFromServer(D(t.b,'repairPaymentReceipts',p.id))).exists()}))));
  return rows;
 }
 async function load(){
  const t=context();update();if(!t.uid||!t.b||!allowed())return;
  const res=await getDocsFromServer(query(C(t.b,'repairPaymentIntents'),...(read()?[orderBy('at','desc')]:[where('actor','==',t.uid)]),limit(50)));
  if(valid(t))await render(t,await records(t,res.docs),res.size===50);
 }
 async function find(){
  const t=context(),raw=$('repairIntentId').value.trim(),id=raw.startsWith('rp-')?raw:'rp-'+raw;
  if(!repairKey(id)||!raw)throw Error('ادخل مرجع القبض.');
  const s=await getDocFromServer(D(t.b,'repairPaymentIntents',id));
  if(valid(t))await render(t,await records(t,s.exists()?[s]:[]),false);
 }
 $('repairChargeLookup').onsubmit=e=>{e.preventDefault();run(lookup);};$('repairIntakeRef').oninput=clearLookup;
 $('repairPaymentForm').onsubmit=e=>{e.preventDefault();run(()=>request(context()));};
 $('repairIntentFind').onsubmit=e=>{e.preventDefault();run(find);};$('repairPaymentRefresh').onclick=()=>run(load);
 return {reset,update,load,allowed};
}
