import {doc,collection,query,where,limit,getDocFromServer,getDocsFromServer,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {labels,key,refundTerms,validTransfer,mixedRefundTerms,validAllocation,nextAllocation,emptyAllocation,channels} from './settlements-model.mjs?v=basket3';
import {fils} from './cash-model.mjs?v=basket3';
const $=id=>document.getElementById(id),el=(tag,txt)=>{const e=document.createElement(tag);e.textContent=txt;return e;};
const money=n=>(n/1000).toFixed(3)+' JOD';
const allocationText=a=>channels.map(k=>labels[k]+' '+money(a[k])).join(' | ');
const mixedFormIds={cash:'mixedCash',card:'mixedCard',cliq:'mixedCliq'};
export function bindSettlements({db,identity,can,run,notify}){
 let epoch=0,terms=null;
 const context=()=>({...identity(),epoch}),valid=t=>JSON.stringify(t)===JSON.stringify(context());
 const R=(b,k,id)=>doc(db,'erp','catchmobile','branches',b,k,id);
 const allowed=()=>can('finance.read')&&can('sales.read')&&can('branch.read'),writer=()=>allowed()&&can('finance.write'),reviewer=()=>can('reviewSettlement');
 const clearRefund=()=>{terms=null;$('settlementRefundInfo').replaceChildren();$('settlementRefundRequest').hidden=true;$('mixedRefundFields').hidden=true;$('mixedRefundCheck').textContent='';};
 function reset(){++epoch;clearRefund();$('settlementList').replaceChildren();$('settlementLookup').reset();$('settlementRefundRequest').reset();$('settlementTransfer').reset();}
 function update(){ document.querySelector('[data-tab=settlement]').hidden=!allowed();$('settlementPanel').hidden=!allowed();$('settlementLookup').hidden=!writer();$('settlementTransfer').hidden=!writer();}
 async function lookup(){
  const t=context(),id=$('settlementReturnId').value.trim();clearRefund();
  if(!writer()||!key(id))throw Error('راجع معرف المردود.');
  const [r,lock]=await Promise.all(['approvedReturns','refundDisbursementLocks'].map(k=>getDocFromServer(R(t.b,k,id))));
  if(!valid(t)||$('settlementReturnId').value.trim()!==id)return;if(!r.exists())throw Error('المردود المعتمد غير موجود.');
  const d=r.data();if(lock.exists()){$('settlementRefundInfo').append(el('p','تم توثيق صرف هذا المردود سابقا: '+lock.data().receiptId));return;}
  const s=await getDocFromServer(R(t.b,'salesReceipts',d.saleId));if(!valid(t)||$('settlementReturnId').value.trim()!==id)return;
  const sale=s.data(),used=channels.filter(k=>(sale?.paid?.[k]??0)>0);
  if(used.length>1){
   const bal=await getDocFromServer(R(t.b,'mixedRefundBalances',d.saleId));if(!valid(t)||$('settlementReturnId').value.trim()!==id)return;
   const x=mixedRefundTerms(d,sale,bal.data());terms={sourceId:id,...x};
   $('settlementRefundInfo').append(el('strong','فاتورة '+d.saleNumber+' | '+d.sku+' | '+money(x.amount)),el('p','وسائل الدفع الاصلية: '+allocationText(sale.paid)),el('p','متاح للصرف حتى الآن: '+allocationText(x.remaining)));
   $('mixedRefundFields').hidden=false;for(const k of channels){$(mixedFormIds[k]).value=(x.suggested[k]/1000).toFixed(3);$(mixedFormIds[k]).max=(x.remaining[k]/1000).toFixed(3);}validateMix();
  }else{
   terms={kind:'refund',sourceId:id,...refundTerms(d,sale)};
   $('settlementRefundInfo').append(el('strong','فاتورة '+d.saleNumber+' | '+d.sku+' | '+money(terms.amount)+' | '+labels[terms.from]),el('p','القيمة وطريقة الصرف مستمدتان من الفاتورة والمردود. لا يمكن تعديلهما.'));
  }
  $('settlementRefundRequest').hidden=false;
 }
 function mixInput(){return Object.fromEntries(channels.map(k=>[k,fils($(mixedFormIds[k]).value)]));}
 function validateMix(){if(terms?.kind!=='refund_mixed')return;try{const a=mixInput();$('mixedRefundCheck').textContent=validAllocation(a,terms.amount,terms.remaining)?'التوزيع مطابق للمردود.':'وزع كامل المبلغ من دون تجاوز المتاح بكل وسيلة.';}catch(e){$('mixedRefundCheck').textContent=e.message;}}
 for(const k of channels)$(mixedFormIds[k]).oninput=validateMix;
 async function request(t,x,reference,reason){
  if(!writer()||!key(reference)||reference.length>100||!reason||reason.length>300)throw Error('راجع المرجع والسبب.');
  const i=R(t.b,'settlementIntents',reference),a=R(t.b,'settlementApprovals',reference);
  await runTransaction(db,async tx=>{
   const old=await tx.get(i);
   if(old.exists()){const d=old.data();if(!Object.entries({...x,actor:t.uid,reason}).every(([k,v])=>k==='allocation'?channels.every(m=>d.allocation?.[m]===v[m]):d[k]===v))throw Error('المرجع مستخدم لطلب مختلف.');return;}
   if(['refund','refund_mixed'].includes(x.kind)){const lock=await tx.get(R(t.b,'refundDisbursementLocks',x.sourceId));if(lock.exists())throw Error('المردود مصروف سابقا.');}
   const at=serverTimestamp();
   tx.set(i,{...x,reason,actor:t.uid,at});
   tx.set(a,{kind:x.kind,reference,reason,actor:t.uid,at,status:'pending',decidedBy:null,decidedAt:null,decisionReason:null});
  });
  if(valid(t)){notify('سجل الطلب للمراجعة. لا يحول النظام المال.');clearRefund();$('settlementTransfer').reset();await load();}
 }
 async function post(t,id,x){
  if(!valid(t)||!writer())return;
  if(x.kind==='refund_mixed'){
   const [r,s,b,l]=await Promise.all([getDocFromServer(R(t.b,'approvedReturns',x.sourceId)),getDocFromServer(R(t.b,'salesReceipts',x.saleId)),getDocFromServer(R(t.b,'mixedRefundBalances',x.saleId)),getDocFromServer(R(t.b,'refundDisbursementLocks',x.sourceId))]);
   if(!valid(t))return;if(l.exists()||!validAllocation(x.allocation,x.amount,mixedRefundTerms(r.data(),s.data(),b.data()).remaining))throw Error('تغير الرصيد المتاح، لا تصرف المبلغ.');
  }
  if(!confirm('هل تمت الحركة فعليا بمبلغ '+money(x.amount)+(x.kind==='refund_mixed'?' ('+allocationText(x.allocation)+')':'')+' وفق المرجع '+id+'؟ لا تصرف او تحول المبلغ مرة اخرى.'))return;
  const i=R(t.b,'settlementIntents',id),a=R(t.b,'settlementApprovals',id),receipt=R(t.b,'settlementReceipts',id),lock=['refund','refund_mixed'].includes(x.kind)?R(t.b,'refundDisbursementLocks',x.sourceId):null,tally=x.kind==='refund_mixed'?R(t.b,'mixedRefundBalances',x.saleId):null;
  await runTransaction(db,async tx=>{
   const [ir,ar,rr,lr,tr,sr,ret]=await Promise.all([tx.get(i),tx.get(a),tx.get(receipt),lock?tx.get(lock):Promise.resolve(null),tally?tx.get(tally):null,tally?tx.get(R(t.b,'salesReceipts',x.saleId)):null,tally?tx.get(R(t.b,'approvedReturns',x.sourceId)):null]);
   const d=ir.data(),q=ar.data();
   if(rr.exists())return;if(lr?.exists())throw Error('تم توثيق صرف هذا المردود سابقا.');
   if(d?.actor!==t.uid||q?.actor!==t.uid||q.status!=='approved'||q.decidedBy===t.uid||!q.decidedBy)throw Error('تحتاج موافقة مستقلة.');
   const at=serverTimestamp(),extra={};if(tally){const z=mixedRefundTerms(ret.data(),sr.data(),tr.data());if(d.saleId!==x.saleId||!validAllocation(d.allocation,d.amount,z.remaining))throw Error('تغير رصيد وسائل الدفع؛ لا يمكن تسجيل المبلغ بهذا التوزيع.');Object.assign(extra,{saleId:d.saleId,allocation:d.allocation});tx.set(tally,{paid:nextAllocation(z.settled,d.allocation),lastId:id,at});}
   tx.set(receipt,{kind:d.kind,sourceId:d.sourceId,amount:d.amount,from:d.from,to:d.to,...extra,actor:t.uid,approvedBy:q.decidedBy,at});
   if(lock)tx.set(lock,{receiptId:id,at});
  });
  if(valid(t)){notify('تم توثيق الحركة المالية الفعلية دون تكرار.');await load();}
 }
 async function load(){
  const t=context();update();if(!allowed())return;
  const c=collection(db,'erp','catchmobile','branches',t.b,'settlementApprovals');
  const snap=await getDocsFromServer(query(c,...(reviewer()?[]:[where('actor','==',t.uid)]),limit(40)));
  const rows=[];
  for(let j=0;j<snap.size;j+=8)rows.push(...await Promise.all(snap.docs.slice(j,j+8).map(async r=>{
   const [i,p]=await Promise.all(['settlementIntents','settlementReceipts'].map(k=>getDocFromServer(R(t.b,k,r.id))));return {id:r.id,a:r.data(),i:i.data(),posted:p.exists()};
  })));
  if(!valid(t))return;$('settlementList').replaceChildren();
  for(const x of rows.sort((a,b)=>(b.a.at?.seconds??0)-(a.a.at?.seconds??0))){
   const {id,a,i,posted}=x,card=el('article','');
   card.append(el('strong',id+' | '+(posted?'موثق فعليا':({pending:'بانتظار',approved:'معتمد - لم يوثق الصرف',rejected:'مرفوض',cancelled:'ملغى'})[a.status])),el('p',i?(i.kind.startsWith('refund')?'مردود '+i.sourceId:'تحويل')+' | '+labels[i.from]+' → '+labels[i.to]+' | '+money(i.amount):'تفاصيل الطلب غير متاحة.'),el('p',a.reason));if(i?.kind==='refund_mixed')card.append(el('p',allocationText(i.allocation)));
   if(a.status==='pending'){
    const decision=(label,status)=>{const b=el('button',label);b.onclick=()=>run(async()=>{if(!valid(t))return;const reason=prompt('سبب القرار')?.trim();if(!reason||reason.length>300)return;
     await runTransaction(db,async tx=>{const r=R(t.b,'settlementApprovals',id),d=(await tx.get(r)).data();if(d?.status!=='pending')throw Error('تغيرت حالة الطلب.');tx.update(r,{status,decidedBy:t.uid,decidedAt:serverTimestamp(),decisionReason:reason});});if(valid(t))await load();
    });card.append(b);};
    if(a.actor===t.uid)decision('الغاء','cancelled');else if(reviewer()){if(i)decision('اعتماد','approved');decision('رفض','rejected');}
   }
   if(i&&!posted&&a.actor===t.uid&&a.status==='approved'&&writer()){const b=el('button','توثيق الحركة الفعلية');b.onclick=()=>run(()=>post(t,id,i));card.append(b);}
   $('settlementList').append(card);
  }
  if(!rows.length)$('settlementList').append(el('p','لا توجد عمليات مطابقة.'));
  if(snap.size===40)$('settlementList').prepend(el('p','يعرض حتى 40 طلبا مطابقا.'));
 }
 $('settlementLookup').onsubmit=e=>{e.preventDefault();run(lookup);};
 $('settlementReturnId').oninput=clearRefund;
 $('settlementRefundRequest').onsubmit=e=>{e.preventDefault();run(()=>{if(!terms)throw Error('افحص المردود اولا.');let x=terms;if(terms.kind==='refund_mixed'){const {remaining,settled,suggested,...fields}=terms,allocation=mixInput();if(!validAllocation(allocation,terms.amount,remaining))throw Error('توزيع المردود لا يطابق المبلغ او يتجاوز المتاح.');x={...fields,allocation};}return request(context(),x,$('settlementRefundRef').value.trim(),$('settlementRefundReason').value.trim());});};
 $('settlementTransfer').onsubmit=e=>{e.preventDefault();run(()=>{const [from,to]=$('settlementRoute').value.split(':');const x={kind:'transfer',sourceId:null,from,to,amount:fils($('settlementAmount').value)};if(!validTransfer(x))throw Error('مسار او مبلغ تحويل غير صالح.');return request(context(),x,$('settlementTransferRef').value.trim(),$('settlementTransferReason').value.trim());});};
 $('settlementRefresh').onclick=()=>run(load);
 return {reset,load,update,allowed};
}
