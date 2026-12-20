// One-SKU receipt transactions, bound to two immutable approvals.
// SDK is injected by the existing Spark procurement UI.
export function openReceiving({db,sdk,branch,uid}){
 const {doc,collection,runTransaction,getDocFromServer,serverTimestamp}=sdk,
   root=['erp','catchmobile','branches',branch],ref=(k,id)=>doc(db,...root,k,id);
 const key=s=>typeof s==='string'&&/^[a-zA-Z0-9_.-]{1,128}$/.test(s)&&s!=='.'&&s!=='..';
 const ensure=(v,m)=>{if(!v)throw Error(m);};
 const req=(kind,id,reason)=>({kind,reference:id,reason,actor:uid,at:serverTimestamp(),status:'pending',decidedBy:null,decidedAt:null,decisionReason:null});
 const currency=n=>Number.isSafeInteger(n)&&n>=0;
 async function submit(kind,k,fields,reason){
  ensure(typeof reason==='string'&&reason.trim()&&reason.trim().length<=300,'ادخل سبب الطلب.');
  const p=doc(collection(db,...root,k));
  await runTransaction(db,async tx=>{
   tx.set(p,{...fields,actor:uid,at:serverTimestamp()});tx.set(ref('operationRequests',p.id),req(kind,p.id,reason.trim()));
  });
  return p.id;
 }
 async function order({sku,supplierId,quantity,reason}){
  ensure(key(sku)&&key(supplierId)&&Number.isInteger(quantity)&&quantity>=1&&quantity<=99999,'راجع الصنف والمورد والكمية.');
  const [stock,catalog]=await Promise.all([getDocFromServer(ref('inventory',sku)),getDocFromServer(ref('catalog',sku))]);
  const x=stock.data();
  ensure(x?.productId===sku&&key(x.costVersion)&&catalog.data()?.trackSerial===false,'الاستلام متاح لصنف موجود وغير متسلسل فقط.');
  const c=(await getDocFromServer(ref('costVersions',x.costVersion))).data();
  ensure(c?.productId===sku&&(c.serial??null)===null&&currency(c.costFils),'نسخة التكلفة غير جاهزة.');
  return submit('purchase_order','procOrderLines',{sku,supplierId,quantity,costVersion:x.costVersion,costFils:c.costFils},reason);
 }
 async function requestReceipt({lineId,qty,supplierInvoice,reason}){
  ensure(key(lineId)&&Number.isInteger(qty)&&qty>=1&&qty<=999&&typeof supplierInvoice==='string'&&supplierInvoice.trim()&&supplierInvoice.trim().length<=100,'راجع مرجع بند الشراء والكمية وفاتورة المورد.');
  const l=(await getDocFromServer(ref('procOrderLines',lineId))).data();
  ensure(key(l?.sku)&&qty<=l.quantity,'بند الشراء غير متاح او الكمية تتجاوزه.');
  return submit('purchase_receive','procReceiveIntents',{lineId,sku:l.sku,qty,supplierInvoice:supplierInvoice.trim()},reason);
 }
 async function post(id){
  ensure(key(id),'مرجع الاستلام غير صالح.');
  const p=ref('procPostedReceipts',id);
  return runTransaction(db,async tx=>{
   const old=await tx.get(p);
   if(old.exists()){ensure(old.data().actor===uid,'هذا الاستلام مرحل بمستخدم اخر.');return {...old.data(),id};}
   const i=(await tx.get(ref('procReceiveIntents',id))).data();
   ensure(i?.actor===uid,'هذا الطلب غير متاح لك.');
   const t=ref('procReceivedBalances',i.lineId),s=ref('inventory',i.sku);
   const [line,balance,stock,approval]=await Promise.all([tx.get(ref('procOrderLines',i.lineId)),tx.get(t),tx.get(s),tx.get(ref('operationRequests',id))]);
   const l=line.data(),b=balance.data()?.qty??0,x=stock.data();
   ensure(approval.data()?.status==='approved','طلب الاستلام لم يعتمد بعد.');
   ensure(l&&i.qty+b<=l.quantity,'الكمية تتجاوز رصيد البند المعتمد.');
   ensure(x?.productId===i.sku&&x.costVersion===l.costVersion&&Number.isSafeInteger(x.qty)&&x.qty>=0,'المخزون او نسخة التكلفة تغيرت.');
   const rec={lineId:i.lineId,sku:i.sku,qty:i.qty,beforeQty:b,supplierId:l.supplierId,supplierInvoice:i.supplierInvoice,costVersion:l.costVersion,costFils:l.costFils,totalFils:i.qty*l.costFils,actor:uid,at:serverTimestamp()};
   tx.set(p,rec);tx.set(t,{qty:b+i.qty,lastId:id,at:serverTimestamp()});
   tx.update(s,{qty:x.qty+i.qty,lastPurchaseId:id,updatedAt:serverTimestamp()});
   return {...rec,id,at:null};
  });
 }
 async function detail(kind,id){
  ensure(key(id),'مرجع العملية غير صالح.');
  return (await getDocFromServer(ref(kind==='purchase_order'?'procOrderLines':'procReceiveIntents',id))).data()??null;
 }
 return {order,requestReceipt,post,detail};
}
