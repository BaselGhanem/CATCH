const PILOT_BRANCH=/^pos-test-[a-z0-9-]{1,24}$/;
const RECEIPT_ID=/^[\w-]{1,72}$/;
export const PILOT_ITEMS=Object.freeze({cable:Object.freeze({qty:12,price:3500,lastId:''}),phone:Object.freeze({qty:1,price:125000,lastId:''})});
const hasItem=id=>Object.hasOwn(PILOT_ITEMS,id);
const fail=message=>{throw Error(message);};
const goodMoney=x=>Number.isSafeInteger(x)&&x>=0&&x<=10000000;
export function validateCheckout(input){
 const {stockId,qty,cash,card,cliq}=input??{};
 if(input?.kind==='basket'){
  const {cable,phone}=input;
  if(!Number.isInteger(cable)||cable<1||cable>12||phone!==1||![cash,card,cliq].every(goodMoney))fail('راجع كميات السلة والدفعات.');
  return {kind:'basket',cable,phone,cash,card,cliq};
 }
 if(!hasItem(stockId)||!Number.isSafeInteger(qty)||qty<1||qty>(stockId==='phone'?1:12)||![cash,card,cliq].every(goodMoney))fail('راجع الصنف والكمية والدفعات.');
 return {stockId,qty,cash,card,cliq};
}
export function openSparkRegister({db,sdk,branchId,uid}){
 if(!PILOT_BRANCH.test(branchId)||!uid)fail('حدد رمز فرع يبدأ بـ pos-test-.');
 const {doc,collection,query,orderBy,limit,getDocFromServer,getDocsFromServer,runTransaction,serverTimestamp}=sdk;
 const root=['erp','catchmobile','branches',branchId],ref=(...path)=>doc(db,...root,...path);
 const branch=doc(db,...root),member=doc(db,'members',uid),reg=ref('posPilotRegister','sandbox');
 const stock=id=>ref('posPilotStock',id),receipt=id=>ref('posPilotReceipts',id);
 const requireId=id=>{if(typeof id!=='string'||!RECEIPT_ID.test(id))fail('معرف المعاملة غير صالح.');};
 const response=s=>s.exists()?{...s.data(),id:s.id}:null;
 async function read(){
  const [m,b]=await Promise.all([getDocFromServer(member),getDocFromServer(branch)]);
  const profile=m.data(),owner=profile?.role==='owner';
  if(profile?.active!==true||(!owner&&!(profile.role==='cashier'&&profile.branchIds?.includes(branchId)&&profile.permissions?.includes('branch.read')&&profile.permissions?.includes('sales.write')&&profile.permissions?.includes('finance.write'))))fail('هذه التجربة متاحة للمالك او كاشير مصرح له في الفرع.');

  if(!b.exists()||b.data()?.active!==true)fail('انشئ الفرع التجريبي وفعل حالته من الادارة اولا.');
  const [r,c,p]=await Promise.all([getDocFromServer(reg),getDocFromServer(stock('cable')),getDocFromServer(stock('phone'))]);
  return {owner,branch:b.data(),register:response(r),items:[response(c),response(p)].filter(Boolean),ready:r.exists()&&c.exists()&&p.exists()};
 }
 async function seed(){
  return runTransaction(db,async tx=>{
   const [r,c,p]=await Promise.all([tx.get(reg),tx.get(stock('cable')),tx.get(stock('phone'))]);
   if(!r.exists())tx.set(reg,{seq:0,lastId:''});
   if(!c.exists())tx.set(stock('cable'),PILOT_ITEMS.cable);
   if(!p.exists())tx.set(stock('phone'),PILOT_ITEMS.phone);
   return Number(!r.exists())+Number(!c.exists())+Number(!p.exists());
  });
 }
 async function lookup(id){requireId(id);return response(await getDocFromServer(receipt(id)));}
 async function post(id,input){
  requireId(id);const payload=validateCheckout(input);
  return runTransaction(db,async tx=>{
   const receiptRef=receipt(id),old=await tx.get(receiptRef);
   if(old.exists()){
    const prior=old.data();if(prior.actor!==uid||Object.entries(payload).some(([k,v])=>prior[k]!==v))fail('هذا المعرف مسجل بمعاملة مختلفة.');
    return response(old);
   }
   const ids=payload.kind==='basket'?['cable','phone']:[payload.stockId];
   const [r,...rows]=await Promise.all([tx.get(reg),...ids.map(k=>tx.get(stock(k)))]);
   if(!r.exists()||rows.some(s=>!s.exists()))fail('جهز السجل والمخزون التجريبيين اولا.');
   const seq=r.data().seq;
   if(!Number.isSafeInteger(seq)||seq<0||seq>=999999)fail('بيانات السجل لا تطابق اعدادات التجربة.');
   const lines=rows.map((s,i)=>{
    const key=ids[i],amount=payload.kind==='basket'?payload[key]:payload.qty,{qty,price}=s.data();
    if(!Number.isSafeInteger(qty)||qty<amount)fail('الكمية غير متاحة.');
    if(price!==PILOT_ITEMS[key].price)fail('بيانات السجل لا تطابق اعدادات التجربة.');
    return {key,qty,price,amount};
   });
   const total=lines.reduce((n,l)=>n+l.amount*l.price,0),number=seq+1;
   if(payload.cash+payload.card+payload.cliq!==total)fail('مجموع الدفعات يجب ان يساوي الاجمالي.');
   const pricing=payload.kind==='basket'?{cablePrice:lines[0].price,phonePrice:lines[1].price}:{unitPrice:lines[0].price};
   const record={...payload,...pricing,total,number,actor:uid,at:serverTimestamp()};
   tx.update(reg,{seq:number,lastId:id});
   for(const l of lines)tx.update(stock(l.key),{qty:l.qty-l.amount,lastId:id});
   tx.set(receiptRef,record);
   return {id,...record,at:null};
  });
 }
 async function report(){
  const source=collection(db,...root,'posPilotReceipts');
  const result=await getDocsFromServer(query(source,orderBy('number','desc'),limit(25)));
  return result.docs.map(response);
 }
 const returned=(sale)=>ref('posPilotReturnBalances',sale);
 const reversal=(id)=>ref('posPilotReturns',id);
 function sold(d,k){return d.kind==='basket'?d[k]:d.stockId===k?d.qty:0;}
 function salePrice(d,k){return d.kind==='basket'?d[k+'Price']:d.stockId===k?d.unitPrice:0;}
 async function remaining(saleId){
  requireId(saleId);
  const [sale,balance]=await Promise.all([getDocFromServer(receipt(saleId)),getDocFromServer(returned(saleId))]);
  if(!sale.exists())fail('الفاتورة غير موجودة.');
  const b=balance.data()??{},d=sale.data();
  return Object.fromEntries(Object.keys(PILOT_ITEMS).map(k=>[k,sold(d,k)-(b[k]??0)]));
 }
 async function postReturn(id,input){
  requireId(id);
  const {saleId,cable,phone,reason}=input??{};requireId(saleId);
  if(!Number.isInteger(cable)||cable<0||cable>12||!Number.isInteger(phone)||phone<0||phone>1||cable+phone===0||
   typeof reason!=='string'||!reason.trim()||reason.length>300)fail('حدد الكميات وسبب الارجاع.');
  const payload={saleId,cable,phone,reason};
  return runTransaction(db,async tx=>{
   const old=await tx.get(reversal(id));
   if(old.exists()){
    const prior=old.data();
    if(prior.actor!==uid||Object.entries(payload).some(([k,v])=>prior[k]!==v))fail('معرف الارجاع مسجل ببيانات مختلفة.');
    return response(old);
   }
   const ids=Object.keys(PILOT_ITEMS).filter(k=>payload[k]>0),tally=returned(saleId);
   const [source,balance,...rows]=await Promise.all([tx.get(receipt(saleId)),tx.get(tally),...ids.map(k=>tx.get(stock(k)))]);
   if(!source.exists()||rows.some(row=>!row.exists()))fail('الفاتورة او المخزون غير متاح.');
   const d=source.data(),b=balance.data()??{cable:0,phone:0};
   if(cable+b.cable>sold(d,'cable')||phone+b.phone>sold(d,'phone'))fail('الكمية تتجاوز المتبقي في الفاتورة.');
   if(rows.some(row=>!Number.isSafeInteger(row.data().qty)||row.data().qty<0))fail('رصيد المخزون غير صالح.');
   const total=ids.reduce((n,k)=>n+payload[k]*salePrice(d,k),0);
   if(!Number.isSafeInteger(total)||total<1)fail('قيمة الارجاع غير صالحة.');
   const record={...payload,saleNumber:d.number,priorCable:b.cable,priorPhone:b.phone,total,actor:uid,at:serverTimestamp()};
   tx.set(tally,{cable:b.cable+cable,phone:b.phone+phone,lastId:id});
   for(let i=0;i<ids.length;i++)tx.update(stock(ids[i]),{qty:rows[i].data().qty+payload[ids[i]],lastId:id});
   tx.set(reversal(id),record);
   return {id,...record,at:null};
  });
 }
 async function lookupReturn(id){requireId(id);return response(await getDocFromServer(reversal(id)));}
 async function returnReport(){
  const source=collection(db,...root,'posPilotReturns');
  const result=await getDocsFromServer(query(source,orderBy('at','desc'),limit(25)));
  return result.docs.map(response);
 }
 return {read,seed,lookup,post,report,remaining,postReturn,lookupReturn,returnReport};
}
