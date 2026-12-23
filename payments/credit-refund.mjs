import {doc,getDocFromServer,runTransaction,serverTimestamp,writeBatch} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {reversalTerms,isCreditReturn} from './credit-refund-model.mjs';
export function bindCreditRefund({db,account,branch,run,notify}){
 const $=x=>document.getElementById(x),P=(b,k,id)=>doc(db,'erp','catchmobile','branches',b,k,id),money=n=>(n/1000).toFixed(3)+' JOD';
 const scope=()=>({b:branch(),uid:account()?.uid}),safe=s=>/^[A-Za-z0-9_.-]{1,100}$/.test(s)&&!['.','..'].includes(s);
 const read=(b,k,id)=>getDocFromServer(P(b,k,id)).then(s=>s.data());
 let opened=null,proposal=null;
 const hide=()=>{$('crRequest').hidden=true;$('crReview').hidden=true;$('crPost').hidden=true;$('crPayout').hidden=true;opened=null;proposal=null;$('crInfo').textContent='';};
 async function inspect(b,id){
  const [s,p,x,r]=await Promise.all(['salesReceipts','installmentSchedules','installmentBalances','approvedReturns'].map(k=>read(b,k,id)));
  if(r){if(!isCreditReturn(r))throw Error('المعرف مستخدم بمعاملة اخرى.');return {r,receipt:await read(b,'settlementReceipts',id)};}
  return {s,terms:reversalTerms(s,p,x?.paid??0)};
 }
 function usable(t){return t.uid===account()?.uid&&t.b===branch();}
 $('crLookup').onsubmit=e=>{e.preventDefault();run(async()=>{
  const t=scope(),id=$('crSale').value.trim();hide();if(!safe(id))throw Error('ادخل مرجع خطة الذمة.');
  const x=await inspect(t.b,id);if(!usable(t))return;
  if(x.r){$('crInfo').textContent='الذمة معكوسة. الغاء المستحق '+money(x.r.cancelled)+' | الصرف '+money(x.r.refundDue)+' | '+(x.receipt?'مصروف موثق':'لم يسجل صرف')+'.';
   if(x.r.refundDue>0&&!x.receipt&&x.r.actor===t.uid){opened={...t,id,r:x.r};$('crPayout').hidden=false;}return;}
  proposal={...t,id,...x.terms};$('crInfo').textContent='ارجاع كامل الصنف: '+x.terms.sku+' × '+x.terms.qty+' | الغاء الذمة '+money(x.terms.cancelled)+' | مبلغ الصرف بعد الارجاع '+money(x.terms.refundDue);
  $('crRequest').hidden=false;
 });};
 $('crRequest').onsubmit=e=>{e.preventDefault();run(async()=>{
  const p=proposal;if(!p||!usable(p))return;const id=crypto.randomUUID(),condition=$('crCondition').value,refundMethod=$('crMethod').value,reason=$('crReason').value.trim(),fresh=await inspect(p.b,p.id);
  if(!fresh.terms||Object.keys(fresh.terms).some(k=>fresh.terms[k]!==p[k]))throw Error('تغير الرصيد؛ افتح الفاتورة مرة ثانية.');
  const batch=writeBatch(db);const at=serverTimestamp();batch.set(P(p.b,'returnIntents',id),{saleId:p.id,...fresh.terms,condition,refundMethod,reason,actor:p.uid,at});batch.set(P(p.b,'operationRequests',id),{kind:'sale_return',reference:id,reason,actor:p.uid,at,status:'pending',decidedBy:null,decidedAt:null,decisionReason:null});await batch.commit();
  if(usable(p)){$('crRef').value=id;hide();notify('تم ارسال طلب الارجاع للمراجعة: '+id);}
 });};
 async function show(t,id){
  hide();const [i,a]=await Promise.all(['returnIntents','operationRequests'].map(k=>read(t.b,k,id)));const x=i&&a?.kind==='sale_return'&&a.reference===id&&Object.hasOwn(i,'refundDue')?{...i,...a}:null;if(!x)throw Error('الطلب غير موجود.');
  const r=await read(t.b,'approvedReturns',x.saleId);if(!usable(t))return;
  opened={...t,id,x};
  $('crInfo').textContent='طلب '+id+' | فاتورة '+x.saleId+' | '+x.sku+' × '+x.qty+' | '+x.condition+' | الغاء '+money(x.cancelled)+' | صرف '+money(x.refundDue)+' '+x.refundMethod+' | '+x.status+' | '+x.reason+(r?' | منفذ':'');
  $('crReview').hidden=x.status!=='pending'||x.actor===t.uid;
  $('crPost').hidden=!!r||x.status!=='approved'||x.actor!==t.uid;
 }
 $('crFind').onsubmit=e=>{e.preventDefault();run(async()=>{const id=$('crRef').value.trim();if(!safe(id))throw Error('راجع مرجع الطلب.');await show(scope(),id);});};
 $('crReview').onsubmit=e=>{e.preventDefault();const action=e.submitter?.value;run(async()=>{
  const t=opened;if(!t||!usable(t)||!['approved','rejected'].includes(action))return;
  await runTransaction(db,async tx=>{const p=P(t.b,'operationRequests',t.id),x=(await tx.get(p)).data();if(x.status!=='pending'||x.actor===t.uid)throw Error('الطلب غير صالح للمراجعة.');tx.update(p,{status:action,decidedBy:t.uid,decidedAt:serverTimestamp(),decisionReason:$('crReviewReason').value.trim()});});await show(t,t.id);
 });};
 $('crPost').onclick=()=>run(async()=>{
  const t=opened;if(!t||!usable(t))return;
  if(!confirm('هل استلمت كامل الكمية بالفعل بالحالة المعتمدة؟ سيعكس البيع ويلغي باقي الذمة. لا يسجل صرف مال الان.'))return;
  await runTransaction(db,async tx=>{
   const [i0,a0]=await Promise.all(['returnIntents','operationRequests'].map(k=>tx.get(P(t.b,k,t.id)))),i={...i0.data(),...a0.data()},sid=i.saleId;
   const [s,p,x,r]=await Promise.all(['salesReceipts','installmentSchedules','installmentBalances','approvedReturns'].map(k=>tx.get(P(t.b,k,sid))));if(r.exists())throw Error('تم الارجاع سابقا.');
   const sale=s.data(),terms=reversalTerms(sale,p.data(),x.data()?.paid??0);
   if(Object.keys(terms).some(k=>terms[k]!==i[k])||i.status!=='approved'||i.actor!==t.uid)throw Error('تغيرت الذمة او الموافقة؛ اطلب اعتمادا جديدا.');
   const stock=P(t.b,'inventory',i.sku),st=i.condition==='sellable'?(await tx.get(stock)).data():null,at=serverTimestamp();
   if(i.condition==='sellable'){if(!Number.isSafeInteger(st?.qty))throw Error('رصيد المخزون غير صالح.');tx.update(stock,{qty:st.qty+i.qty,lastCreditReturnId:sid,updatedAt:at});}
   tx.set(P(t.b,'approvedReturns',sid),{format:'return-spark-v1',actor:t.uid,at,saleId:sid,saleNumber:sale.number,sku:i.sku,qty:i.qty,beforeQty:0,serial:null,costVersion:sale.costVersion,condition:i.condition,total:i.total,paid:i.paid,cancelled:i.cancelled,refundDue:i.refundDue,refundMethod:i.refundMethod,approval:t.id,approvedBy:i.decidedBy});
  });const sale=t.x.saleId;hide();$('crSale').value=sale;notify('تم عكس البيع والغاء المتبقي. افتح الفاتورة لتوثيق الصرف بعد حدوثه.');
 });
 $('crPayout').onclick=()=>run(async()=>{
  const t=opened;if(!t||!usable(t))return;
  if(!confirm('هل دفعت فعليا للعميل '+money(t.r.refundDue)+' عبر '+t.r.refundMethod+'؟ لا تدفع المبلغ مرة ثانية.'))return;
  await runTransaction(db,async tx=>{
   const p=P(t.b,'settlementReceipts',t.id),old=await tx.get(p),r=(await tx.get(P(t.b,'approvedReturns',t.id))).data();
   if(old.exists()){if(old.data().sourceId!==t.id||old.data().amount!==r.refundDue||old.data().kind!=='refund')throw Error('مرجع الصرف مستخدم بمعاملة مختلفة.');return;}
   if(!isCreditReturn(r)||r.actor!==t.uid||r.refundDue<=0)throw Error('المرتجع غير قابل للصرف.');
   tx.set(p,{kind:'refund',sourceId:t.id,actor:t.uid,approvedBy:r.approvedBy,at:serverTimestamp(),amount:r.refundDue,from:r.refundMethod,to:'customer'});
  });hide();notify('تم توثيق الصرف مرة واحدة. النظام لم ينفذ اي تحويل.');
 });
 return {reset:hide};
}
