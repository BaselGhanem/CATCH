import {doc,writeBatch,serverTimestamp,getDocFromServer,runTransaction} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
const at=(db,b,...p)=>doc(db,'erp','catchmobile','branches',b,...p);
const idOk=s=>typeof s==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(s)&&!['.','..'].includes(s);
const fail=s=>{throw Error(s);};
export function returnLines(r){
 if(r?.format==='spark-v1')return [r];
 if(r?.format==='spark-v3')return [r.a,r.b,r.c];
 if(r?.format==='spark-v2')return [r.a,r.b];
 return [];
}
export async function requestBranchReturn(db,b,uid,id,payload){
 const {saleId,sku,qty,condition}=payload;
 const reason=String(payload.reason??'').trim();
 if(![b,id,saleId,sku].every(idOk)||!Number.isInteger(qty)||qty<1||qty>999||!['sellable','damaged'].includes(condition)||!reason||reason.length>300)fail('راجع الكمية وحالة المرتجع والسبب.');
 const batch=writeBatch(db), atTime=serverTimestamp();
 batch.set(at(db,b,'returnIntents',id),{saleId,sku,qty,condition,reason,actor:uid,at:atTime});
 batch.set(at(db,b,'operationRequests',id),{kind:'sale_return',reference:id,reason,actor:uid,at:atTime,status:'pending',decidedBy:null,decidedAt:null,decisionReason:null});
 await batch.commit();return id;
}
export async function postBranchReturn(db,b,uid,id){
 if(![id,b].every(idOk))fail('معرف المرتجع غير صالح.');
 const intent=at(db,b,'returnIntents',id),decision=at(db,b,'operationRequests',id),result=at(db,b,'approvedReturns',id);
 return runTransaction(db,async tx=>{
  const [i,d,old]=await Promise.all([tx.get(intent),tx.get(decision),tx.get(result)]);
  if(old.exists())return {id,...old.data()};
  const x=i.data(),a=d.data();
  if(!x||a?.status!=='approved'||a.reference!==id||a.kind!=='sale_return'||a.actor!==x.actor||a.decidedBy===x.actor)fail('الطلب لازم يعتمد من شخص ثاني قبل تسجيله.');
  const s=at(db,b,'salesReceipts',x.saleId), t=at(db,b,'salesReceipts',x.saleId,'returnBalances',x.sku);
  const [original,cumulative]=await Promise.all([tx.get(s),tx.get(t)]);
  const sale=original.data(),line=returnLines(sale).find(l=>l.sku===x.sku), beforeQty=cumulative.data()?.qty??0;
  if(!line||!Number.isInteger(beforeQty)||x.qty+beforeQty>line.qty)fail('الكمية تتجاوز المتبقي القابل للارجاع.');
  const stockRef=at(db,b,'inventory',x.sku),serialRef=line.serial?at(db,b,'devices',line.serial):null;
  const [stock,device]=await Promise.all([x.condition==='sellable'?tx.get(stockRef):null,serialRef?tx.get(serialRef):null]);
  if(stock&&(!stock.exists()||!Number.isSafeInteger(stock.data().qty)))fail('المخزون غير متاح.');
  if(serialRef&&(!device?.exists()||device.data().status!=='مباع'||device.data().saleId!==x.saleId))fail('الجهاز غير مرتبط بعملية البيع هذه.');
  const timestamp=serverTimestamp(), total=Math.floor(line.total*(beforeQty+x.qty)/line.qty)-Math.floor(line.total*beforeQty/line.qty);
  const record={format:'return-spark-v1',actor:uid,at:timestamp,saleId:x.saleId,saleNumber:sale.number,sku:x.sku,qty:x.qty,beforeQty,serial:line.serial,costVersion:line.costVersion,condition:x.condition,total};
  tx.set(t,{qty:beforeQty+x.qty,lastId:id,at:timestamp});
  if(stock)tx.update(stockRef,{qty:stock.data().qty+x.qty,lastReturnId:id,updatedAt:timestamp});
  if(serialRef)tx.update(serialRef,{status:x.condition==='sellable'?'متوفر':'مرتجع تالف',lastReturnId:id,updatedAt:timestamp});
  tx.set(result,record);
  return {...record,id,at:null};
 });
}
export async function branchReceipt(db,b,id){
 if(![b,id].every(idOk))fail('معرف الفاتورة غير صالح.');
 const s=await getDocFromServer(at(db,b,'salesReceipts',id));
 if(!s.exists()||!returnLines(s.data()).length)fail('الفاتورة غير موجودة لهذا الفرع او لا تدعم الارجاع.');
 return {...s.data(),id:s.id};
}
