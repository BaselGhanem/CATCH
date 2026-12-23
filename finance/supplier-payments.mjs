import {doc,collection,query,where,limit,getDocFromServer,getDocsFromServer,runTransaction,serverTimestamp,Timestamp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {fils} from './cash-model.mjs?v=basket3';
const $=id=>document.getElementById(id), el=(tag,txt)=>{const e=document.createElement(tag);e.textContent=txt;return e;};
const key=s=>typeof s==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(s)&&!['.','..'].includes(s);
const methods={cash:'نقد',card:'بطاقة',cliq:'CliQ'};
const money=n=>new Intl.NumberFormat('en-JO',{minimumFractionDigits:3,maximumFractionDigits:3}).format(n/1000)+' JOD';
const paths=(b,k,id)=>['erp','catchmobile','branches',b,k,id];
const ref=(db,b,k,id)=>doc(db,...paths(b,k,id));
function amounts(receipt,returns,paid){
 const v=receipt?.totalFils,c=receipt?.costFils,q=receipt?.qty,returned=returns?.qty??0,settled=paid?.paid??0;
 if(![v,c,q,returned,settled].every(x=>Number.isSafeInteger(x)&&x>=0)||q<1||returned>q||v!==q*c)throw Error('مستند الاستلام او رصيده غير صالح.');
 const net=v-returned*c;
 return {gross:v,returned:returned*c,net,settled,due:Math.max(0,net-settled),credit:Math.max(0,settled-net)};
}
export function bindSupplier({db,identity,can,run,notify}){
 let revision=0, selected=null, selectedAllocation=null;
 const context=()=>({...identity(),revision}), valid=t=>JSON.stringify(t)===JSON.stringify(context());
 const allowed=()=>can('finance.read')&&can('purchase.read')&&can('cost.read');
 const writer=()=>allowed()&&can('finance.write');
 const reviewer=()=>can('reviewSupplier');
 function clearTerms(){$('supplierTermsForm').reset();$('supplierTermsForm').hidden=true;$('supplierTermStatus').textContent='';}
 function resetAllocation(){selectedAllocation=null;$('supplierAllocationForm').reset();$('supplierAllocationForm').hidden=true;$('saBalances').replaceChildren();$('saTotal').textContent='';}
 function reset(){resetAllocation();$('supplierAllocationLookup').reset();clearTerms();++revision;selected=null;$('supplierBalance').replaceChildren();$('supplierPayments').replaceChildren();$('supplierPayForm').hidden=true;$('supplierLookup').reset();}
 function showBalance(d,x){$('supplierBalance').replaceChildren(el('strong',d.supplierId+' | '+d.supplierInvoice+' | '+d.sku),el('p','استلام '+money(x.gross)+' | مردود '+money(x.returned)+' | مدفوع '+money(x.settled)),el('p','مبلغ متبقي على هذا الوصل '+money(x.due)+' | رصيد لصالحنا من المردود '+money(x.credit)));}
 async function lookup(){
  const t=context(),id=$('supplierReceiptId').value.trim();selected=null;clearTerms();$('supplierPayForm').hidden=true;$('supplierBalance').replaceChildren();
  if(!allowed()||!key(id))throw Error('ادخل معرف سند استلام صحيحا.');
  const [r,ret,paid,terms]=await Promise.all([...['procPostedReceipts','procReturnedBalances','supplierPaidBalances'].map(k=>getDocFromServer(ref(db,t.b,k,id))),getDocFromServer(ref(db,t.b,'supplierReceiptTerms',id)).catch(e=>{if(e.code==='permission-denied')return null;throw e;})]);
  if(!r.exists())throw Error('سند الاستلام غير موجود في الفرع.');
  const d=r.data(),x=amounts(d,ret.data(),paid.data());if(!valid(t))return;
  selected={id, ...x, supplierId:d.supplierId};showBalance(d,x);$('supplierPayForm').hidden=!writer()||!x.due;
  $('supplierTermStatus').textContent=terms===null?'بيانات الاستحقاق غير متاحة.':terms.exists()?'الاستحقاق التعاقدي: '+terms.data().dueAt.toDate().toISOString().slice(0,10)+' | المرجع: '+terms.data().evidence:'لا يوجد تاريخ استحقاق موثق لهذا السند.';
  $('supplierTermsForm').hidden=terms===null||terms.exists()||!writer();
 }
 async function saveTerms(){
  const t=context(),d=selected;if(!d||!writer())return;
  const day=$('supplierDueAt').value,evidence=$('supplierTermEvidence').value.trim(),due=new Date(day+'T00:00:00Z');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(due.getTime())||due.toISOString().slice(0,10)!==day||day<'2000-01-01'||day>'2099-12-31'||!evidence||evidence.length>300)throw Error('راجع موعد الاستحقاق الفعلي ومرجع الاتفاق.');
  if(!confirm('توثيق تاريخ استحقاق '+day+' للسند '+d.id+'؟ لا يمكن تغييره او تسجيله مرة اخرى.'))return;
  const term=ref(db,t.b,'supplierReceiptTerms',d.id);
  await runTransaction(db,async tx=>{
   const [r,old]=await Promise.all([tx.get(ref(db,t.b,'procPostedReceipts',d.id)),tx.get(term)]);
   if(!r.exists()||r.data().supplierId!==d.supplierId)throw Error('سند الاستلام غير مطابق.');
   if(old.exists())throw Error('هذا السند لديه اتفاق موثق مسبقا.');
   if(!valid(t)||selected?.id!==d.id)throw Error('تغير السند او الفرع.');
   tx.set(term,{supplierId:d.supplierId,dueAt:Timestamp.fromDate(due),evidence,actor:t.uid,at:serverTimestamp()});
  });
  if(valid(t)&&selected?.id===d.id){notify('تم توثيق تاريخ الاستحقاق دون تغيير الرصيد.');await lookup();}

 }
 const allocationId=(reference,index)=>'spa-'+reference+'-'+(index+1);
 async function allocationBalance(t,id,reader=getDocFromServer){
  const [r,ret,p]=await Promise.all(['procPostedReceipts','procReturnedBalances','supplierPaidBalances'].map(k=>reader(ref(db,t.b,k,id))));
  if(!r.exists())throw Error('سند استلام غير موجود: '+id);
  return {id,supplierId:r.data().supplierId,invoice:r.data().supplierInvoice,...amounts(r.data(),ret.data(),p.data())};
 }
 async function lookupAllocation(){
  const t=context(),ids=['saReceipt1','saReceipt2'].map(id=>$(id).value.trim());resetAllocation();
  if(!allowed()||!ids.every(key)||ids[0]===ids[1])throw Error('حدد وصلين فعليين مختلفين.');
  const rows=await Promise.all(ids.map(id=>allocationBalance(t,id)));
  if(!valid(t))return;
  if(rows[0].supplierId!==rows[1].supplierId)throw Error('يجب ان يكون الوصلان لنفس المورد.');
  for(const r of rows)$('saBalances').append(el('p',r.id+' | '+r.supplierId+' | فاتورة '+r.invoice+' | المتبقي '+money(r.due)+' | رصيد دائن منفصل '+money(r.credit)));
  if(rows.some(r=>!r.due))throw Error('لا يمكن توزيع دفعة على وصل مسدد او دائن.');
  selectedAllocation=rows;$('saAmount1').max=(rows[0].due/1000).toFixed(3);$('saAmount2').max=(rows[1].due/1000).toFixed(3);
  $('supplierAllocationForm').hidden=!writer();
 }
 function previewAllocation(){
  const n=['saAmount1','saAmount2'].map(id=>fils($(id).value));$('saTotal').textContent=n.every(x=>Number.isSafeInteger(x)&&x>0)?'اجمالي دفعة واحدة: '+money(n[0]+n[1]):'ادخل مبلغ كل وصل.';
 }
 async function requestAllocation(){
  const t=context(),rows=selectedAllocation;if(!writer()||!rows)return;
  if(rows.some((r,i)=>r.id!==$('saReceipt'+(i+1)).value.trim()))throw Error('تغيرت الوصلات، افحص ارصدتها مرة اخرى.');
  const reference=$('saRef').value.trim(),reason=$('saReason').value.trim(),method=$('saMethod').value,values=['saAmount1','saAmount2'].map(id=>fils($(id).value));
  const amount=values.reduce((n,x)=>n+x,0);
  if(!key(reference)||reference.length>80||!reason||reason.length>300||!Object.hasOwn(methods,method)||!Number.isSafeInteger(amount)||amount>1e9||!values.every((x,i)=>Number.isSafeInteger(x)&&x>0&&x<=rows[i].due))throw Error('راجع المرجع والمبلغ والمتبقي.');
  const supplierId=rows[0].supplierId,allocations=rows.map((r,i)=>({receiptId:r.id,amount:values[i],beforePaid:r.settled,net:r.net}));
  const id='sup-'+reference,intent=ref(db,t.b,'supplierPaymentIntents',id),approval=ref(db,t.b,'supplierPaymentApprovals',id);
  await runTransaction(db,async tx=>{
   const old=await tx.get(intent);
   if(old.exists()){
    const x=old.data();if(x.actor!==t.uid||x.supplierId!==supplierId||x.amount!==amount||x.method!==method||x.reason!==reason||!Array.isArray(x.allocations)||x.allocations.length!==2||allocations.some((r,i)=>Object.keys(r).some(k=>x.allocations[i][k]!==r[k])))throw Error('مرجع مستخدم سابقا.');return;
   }
   const current=await Promise.all(rows.map(r=>allocationBalance(t,r.id,p=>tx.get(p))));
   if(current.some((r,i)=>r.supplierId!==supplierId||r.settled!==allocations[i].beforePaid||r.net!==allocations[i].net||r.due<allocations[i].amount))throw Error('تغير رصيد احد الوصلين. افحصهما مرة اخرى.');
   const at=serverTimestamp();tx.set(intent,{reference,supplierId,amount,method,reason,actor:t.uid,at,allocations});
   tx.set(approval,{kind:'supplier_payment',reference:id,reason,actor:t.uid,at,status:'pending',decidedBy:null,decidedAt:null,decisionReason:null});
  });
  if(valid(t)){resetAllocation();notify('تم ارسال طلب توزيع دفعة واحدة على الوصلين للمراجعة.');await load();}
 }
 async function postAllocation(t,id,i){
  if(!valid(t)||!writer())return;
  if(!confirm('هل تم دفع '+money(i.amount)+' فعليا للمورد '+i.supplierId+' لتوزيعها على الوصلين؟ سيحفظ سند واحد وملحقان.'))return;
  const master=ref(db,t.b,'supplierAllocatedPayments',id);
  await runTransaction(db,async tx=>{
   const [q,a,old]=await Promise.all([tx.get(ref(db,t.b,'supplierPaymentIntents',id)),tx.get(ref(db,t.b,'supplierPaymentApprovals',id)),tx.get(master)]);
   const x=q.data(),decision=a.data();
   if(x?.actor!==t.uid||decision?.kind!=='supplier_payment'||decision.reference!==id||decision.actor!==t.uid||decision.status!=='approved'||!decision.decidedBy||decision.decidedBy===t.uid||!Array.isArray(x.allocations)||x.allocations.length!==2)throw Error('يتطلب اعتماد مستقل لنفس التوزيع.');
   if(old.exists())return;
   const current=await Promise.all(x.allocations.map(r=>allocationBalance(t,r.receiptId,p=>tx.get(p))));
   if(current.some((r,j)=>r.supplierId!==x.supplierId||r.settled!==x.allocations[j].beforePaid||r.net!==x.allocations[j].net||r.due<x.allocations[j].amount))throw Error('تغير رصيد احد الوصلين؛ لا تسجل هذه الدفعة. اطلب اعتماد توزيع جديد.');
   const at=serverTimestamp(),approvedBy=decision.decidedBy;
   tx.set(master,{reference:x.reference,supplierId:x.supplierId,amount:x.amount,method:x.method,allocations:x.allocations,actor:t.uid,approvedBy,at});
   for(const [j,r] of x.allocations.entries()){
    const child=allocationId(x.reference,j);
    tx.set(ref(db,t.b,'supplierPaymentReceipts',child),{reference:x.reference,receiptId:r.receiptId,supplierId:x.supplierId,amount:r.amount,method:x.method,actor:t.uid,approvedBy,at,allocationId:id,allocationIndex:j});
    tx.set(ref(db,t.b,'supplierPaidBalances',r.receiptId),{paid:r.beforePaid+r.amount,lastId:child,at});
   }
  });
  if(valid(t)){notify('تم توثيق دفعة واحدة موزعة على الوصلين دون تكرار.');await load();if(i.allocations.some(r=>r.receiptId===$('supplierReceiptId').value.trim()))await lookup();}
 }
 async function requestPayment(){
  const t=context(),d=selected;if(!writer()||!d)return;
  const reference=$('spRef').value.trim(),description=$('spReason').value.trim(),method=$('spMethod').value,amount=fils($('spAmount').value);
  if(!key(reference)||reference.length>80||!description||description.length>300||!Object.hasOwn(methods,method)||!amount||amount>d.due)throw Error('راجع المرجع والمبلغ والمتبقي.');
  const id='sup-'+reference, intent=ref(db,t.b,'supplierPaymentIntents',id),approval=ref(db,t.b,'supplierPaymentApprovals',id);
  await runTransaction(db,async tx=>{
   const old=await tx.get(intent);if(old.exists()){
    const x=old.data();if(x.actor!==t.uid||x.receiptId!==d.id||x.amount!==amount||x.method!==method||x.reason!==description)throw Error('مرجع مستخدم سابقا.');return;
   }
   const [r,ret,p]=await Promise.all(['procPostedReceipts','procReturnedBalances','supplierPaidBalances'].map(k=>tx.get(ref(db,t.b,k,d.id))));
   if(r.data()?.supplierId!==d.supplierId||amount>amounts(r.data(),ret.data(),p.data()).due)throw Error('تغير رصيد الوصل.');
   const at=serverTimestamp();tx.set(intent,{reference,receiptId:d.id,supplierId:d.supplierId,amount,method,reason:description,actor:t.uid,at});
   tx.set(approval,{kind:'supplier_payment',reference:id,reason:description,actor:t.uid,at,status:'pending',decidedBy:null,decidedAt:null,decisionReason:null});
  });
  if(valid(t)){$('supplierPayForm').reset();notify('سجل طلب الدفع. لا تدفع قبل موافقة المراجع.');await load();}
 }
 async function post(t,id,i){
  if(!valid(t)||!writer())return;
  if(!confirm('هل تم دفع '+money(i.amount)+' فعليا للمورد '+i.supplierId+'؟ سيتم حفظ سند غير قابل للتكرار.'))return;
  const pp=ref(db,t.b,'supplierPaymentReceipts',id),bp=ref(db,t.b,'supplierPaidBalances',i.receiptId);
  await runTransaction(db,async tx=>{
   const [a,q,existing,r,ret,p]=await Promise.all([tx.get(ref(db,t.b,'supplierPaymentIntents',id)),tx.get(ref(db,t.b,'supplierPaymentApprovals',id)),tx.get(pp),tx.get(ref(db,t.b,'procPostedReceipts',i.receiptId)),tx.get(ref(db,t.b,'procReturnedBalances',i.receiptId)),tx.get(bp)]);
   const x=a.data(),decision=q.data();if(x?.actor!==t.uid||decision?.kind!=='supplier_payment'||decision.actor!==t.uid||decision.reference!==id||decision.status!=='approved'||!decision.decidedBy||decision.decidedBy===t.uid)throw Error('يتطلب موافقة مستقلة.');
   if(existing.exists())return;
   const balance=amounts(r.data(),ret.data(),p.data());if(x.receiptId!==i.receiptId||x.supplierId!==r.data()?.supplierId||x.amount>balance.due)throw Error('تغير رصيد الوصل؛ لا يمكن الدفع بهذا المبلغ.');
   const at=serverTimestamp();tx.set(pp,{reference:x.reference,receiptId:x.receiptId,supplierId:x.supplierId,amount:x.amount,method:x.method,actor:t.uid,approvedBy:decision.decidedBy,at});
   tx.set(bp,{paid:balance.settled+x.amount,lastId:id,at});
  });
  if(valid(t)){notify('تم تسجيل الدفع الفعلي مرة واحدة.');await load();if($('supplierReceiptId').value.trim()===i.receiptId)await lookup();}
 }
 async function load(){
  const t=context();if(!allowed())return;
  const c=collection(db,'erp','catchmobile','branches',t.b,'supplierPaymentApprovals');
  const snap=await getDocsFromServer(query(c,where('kind','==','supplier_payment'),...(reviewer()?[]:[where('actor','==',t.uid)]),limit(50)));
  const list=[];
  for(const batch of Array.from({length:Math.ceil(snap.size/10)},(_,j)=>snap.docs.slice(j*10,j*10+10))){
   list.push(...await Promise.all(batch.map(async r=>{
    const i=await getDocFromServer(ref(db,t.b,'supplierPaymentIntents',r.id));
    const p=await getDocFromServer(ref(db,t.b,Array.isArray(i.data()?.allocations)?'supplierAllocatedPayments':'supplierPaymentReceipts',r.id));
    return {id:r.id,...r.data(),intent:i.data(),posted:p.exists()};
   })));
  }
  if(!valid(t))return;$('supplierPayments').replaceChildren();
  for(const x of list.sort((a,b)=>(b.at?.seconds??0)-(a.at?.seconds??0))){
   const i=x.intent,card=el('article','');
   card.append(el('strong',(i?.reference??x.reference)+' | '+(x.posted?'مسجل ومدفوع':({pending:'بانتظار',approved:'معتمد - لم يسجل الدفع',rejected:'مرفوض',cancelled:'ملغى'})[x.status])),el('p',i?i.supplierId+' | '+(Array.isArray(i.allocations)?'توزيع على وصلين':i.receiptId)+' | '+money(i.amount)+' | '+methods[i.method]:'طلب قديم دون مستند دفع محدد.'));
   if(Array.isArray(i?.allocations))for(const r of i.allocations)card.append(el('p',r.receiptId+' | مبلغ '+money(r.amount)+' | رصيد قبل التوزيع '+money(r.net-r.beforePaid)));
   card.append(el('p',x.reason));
   if(x.status==='pending'){
    const decision=(label,status)=>{const b=el('button',label);b.onclick=()=>run(async()=>{if(!valid(t))return;const reason=prompt('سبب القرار')?.trim();if(!reason||reason.length>300)return;await runTransaction(db,async tx=>{const r=ref(db,t.b,'supplierPaymentApprovals',x.id),d=(await tx.get(r)).data();if(d?.status!=='pending'||d.kind!=='supplier_payment')throw Error('تغيرت حالة الطلب.');tx.update(r,{status,decidedBy:t.uid,decidedAt:serverTimestamp(),decisionReason:reason});});if(valid(t))await load();});card.append(b);};
    if(x.actor===t.uid)decision('الغاء','cancelled');else if(reviewer()){if(i)decision('اعتماد','approved');decision('رفض','rejected');}
   }
   if(i&&x.status==='approved'&&!x.posted&&x.actor===t.uid&&writer()){const b=el('button','تسجيل الدفع الفعلي');b.onclick=()=>run(()=>Array.isArray(i.allocations)?postAllocation(t,x.id,i):post(t,x.id,i));card.append(b);}
   $('supplierPayments').append(card);
  }
  if(!list.length)$('supplierPayments').append(el('p','لا توجد طلبات دفع لهذا الحساب.'));
  if(snap.size===50)$('supplierPayments').prepend(el('p','يعرض حتى 50 طلبا مطابقا.'));
 }
 $('supplierAllocationLookup').onsubmit=e=>{e.preventDefault();run(lookupAllocation);};
 $('supplierAllocationForm').onsubmit=e=>{e.preventDefault();run(requestAllocation);};
 $('saAmount1').oninput=$('saAmount2').oninput=previewAllocation;
 $('saReceipt1').oninput=$('saReceipt2').oninput=resetAllocation;
 $('saUseSelected').onclick=()=>{if(!selected)return;const a=$('saReceipt1'),b=$('saReceipt2');if(a.value===selected.id||b.value===selected.id)return;resetAllocation();(a.value?b:a).value=selected.id;};
 $('supplierTermsForm').onsubmit=e=>{e.preventDefault();run(saveTerms);};
 $('supplierLookup').onsubmit=e=>{e.preventDefault();run(lookup);};
 $('supplierPayForm').onsubmit=e=>{e.preventDefault();run(requestPayment);};
 $('supplierPayRefresh').onclick=()=>run(load);
 return {reset,load,allowed};
}
