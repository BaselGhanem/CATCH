import {doc,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';

const methods=['cash','card','cliq'];
const safe=s=>typeof s==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(s)&&s!=='.'&&s!=='..';
const money=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000000;
const deny=x=>{throw Object.assign(Error(x),{definite:true});};
export async function postSparkBranchSale(db,uid,draft){
 const {id,branch,lines,payments}=draft??{};
 if(!safe(id)||!safe(branch)||lines?.length!==1)deny('هالنسخة بتسجل صنف واحد بكل فاتورة.');
 const l=lines[0],serial=l.serials?.[0]??null;
 if(!safe(l.sku)||!Number.isSafeInteger(l.qty)||l.qty<1||l.qty>999||!Array.isArray(l.serials)||
  l.serials.length>1||(serial!==null&&(!safe(serial)||l.qty!==1))||!money(l.expectedPrice)||!Number.isInteger(l.expectedTaxBps))deny('راجع الصنف والكمية والرقم التسلسلي.');
 const paid=Object.fromEntries(methods.map(k=>[k,payments?.[k]]));
 if(!Object.values(paid).every(money))deny('راجع الدفعات.');
 const root=['erp','catchmobile','branches',branch], at=(...p)=>doc(db,...root,...p);
 const receipt=at('salesReceipts',id), counter=at('counters','pos'),stock=at('inventory',l.sku),device=serial?at('devices',serial):null;
 return runTransaction(db,async tx=>{
  const past=await tx.get(receipt);
  if(past.exists()){
   const d=past.data();
   if(d.format!=='spark-v1'||d.actor!==uid||d.sku!==l.sku||d.qty!==l.qty||d.serial!==serial||d.unitPrice!==l.expectedPrice||
    d.tax!==Math.floor((l.expectedPrice*l.qty*l.expectedTaxBps+5000)/10000)||methods.some(k=>d.paid?.[k]!==paid[k]))deny('معرف الفاتورة مرتبط ببيانات مختلفة.');
   return {id,number:d.number,total:d.total};
  }
  const [c,s,u]=await Promise.all([tx.get(counter),tx.get(stock),device?tx.get(device):null]);
  if(!s.exists()||s.data().productId!==l.sku||!Number.isSafeInteger(s.data().qty)||s.data().qty<l.qty)deny('الكمية غير متاحة.');
  if(device&&(!u?.exists()||u.data().productId!==l.sku||u.data().status!=='متوفر'))deny('الرقم التسلسلي غير متاح.');
  const costVersion=(device?u.data():s.data()).costVersion;
  if(!safe(costVersion))deny('مرجع التكلفة الثابتة غير مجهز لهذا الصنف او الجهاز.');
  const prev=c.data()?.seq??0;
  if(!Number.isSafeInteger(prev)||prev<0||prev>=999999999)deny('عداد الفواتير يحتاج مراجعة.');
  const number=prev+1,gross=l.qty*l.expectedPrice,tax=Math.floor((gross*l.expectedTaxBps+5000)/10000),total=gross+tax;
  if(!money(total)||total===0||methods.reduce((n,k)=>n+paid[k],0)!==total)deny('الدفعات لا تطابق اجمالي الفاتورة.');
  const atTime=serverTimestamp(), record={format:'spark-v1',actor:uid,at:atTime,sku:l.sku,qty:l.qty,serial,costVersion,number,unitPrice:l.expectedPrice,tax,total,paid};
  tx.set(receipt,record);
  tx.set(counter,{seq:number,lastId:id,at:atTime});
  tx.update(stock,{qty:s.data().qty-l.qty,lastSaleId:id,updatedAt:atTime});
  if(device)tx.update(device,{status:'مباع',saleId:id,updatedAt:atTime});
  return {id,number,total};
 });
}
