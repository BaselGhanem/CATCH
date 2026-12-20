const PILOT_BRANCH=/^pos-test-[a-z0-9-]{1,24}$/;
const RECEIPT_ID=/^[\w-]{1,72}$/;
export const PILOT_ITEMS=Object.freeze({cable:Object.freeze({qty:12,price:3500,lastId:''}),phone:Object.freeze({qty:1,price:125000,lastId:''})});
const hasItem=id=>Object.hasOwn(PILOT_ITEMS,id);
const fail=message=>{throw Error(message);};
const goodMoney=x=>Number.isSafeInteger(x)&&x>=0&&x<=10000000;
export function validateCheckout(input){
 const {stockId,qty,cash,card,cliq}=input??{};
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
   const receiptRef=receipt(id),stockRef=stock(payload.stockId),old=await tx.get(receiptRef);
   if(old.exists()){
    const prior=old.data();if(prior.actor!==uid||Object.entries(payload).some(([k,v])=>prior[k]!==v))fail('هذا المعرف مسجل بمعاملة مختلفة.');
    return response(old);
   }
   const [r,s]=await Promise.all([tx.get(reg),tx.get(stockRef)]);
   if(!r.exists()||!s.exists())fail('جهز السجل والمخزون التجريبيين اولا.');
   const {qty,price}=s.data(),seq=r.data().seq;
   if(!Number.isSafeInteger(qty)||qty<payload.qty)fail('الكمية غير متاحة.');
   if(!Number.isSafeInteger(seq)||seq<0||!Number.isSafeInteger(seq+1)||price!==PILOT_ITEMS[payload.stockId].price)fail('بيانات السجل لا تطابق اعدادات التجربة.');
   const total=payload.qty*price,number=seq+1;
   if(payload.cash+payload.card+payload.cliq!==total)fail('مجموع الدفعات يجب ان يساوي الاجمالي.');
   const record={...payload,unitPrice:price,total,number,actor:uid,at:serverTimestamp()};
   tx.update(reg,{seq:number,lastId:id});tx.update(stockRef,{qty:qty-payload.qty,lastId:id});tx.set(receiptRef,record);
   return {id,...record,at:null};
  });
 }
 async function report(){
  const source=collection(db,...root,'posPilotReceipts');
  const result=await getDocsFromServer(query(source,orderBy('number','desc'),limit(25)));
  return result.docs.map(response);
 }
 return {read,seed,lookup,post,report};
}
