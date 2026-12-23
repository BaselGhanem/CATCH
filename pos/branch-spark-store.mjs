import {doc,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
const methods=['cash','card','cliq'];
const safe=s=>typeof s==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(s)&&s!=='.'&&s!=='..';
const money=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000000;
const deny=x=>{throw Object.assign(Error(x),{definite:true});};
const totalTax=(line)=>Math.floor((line.qty*line.expectedPrice*line.expectedTaxBps+5000)/10000);
export async function postSparkBranchSale(db,uid,draft){
 const {id,branch,lines,payments,pricing,pricingQuote=false}=draft??{};
 if(!safe(id)||!safe(branch)||!Array.isArray(lines)||lines.length<1||lines.length>2)deny('هالنسخة بتسجل صنف او صنفين كحد اقصى.');
 const parsed=lines.map(l=>{
  const serial=l?.serials?.[0]??null;
  if(!l||!safe(l.sku)||!Number.isSafeInteger(l.qty)||l.qty<1||l.qty>999||!Array.isArray(l.serials)||l.serials.length>1||
   (serial!==null&&(!safe(serial)||l.qty!==1))||!money(l.expectedPrice)||!Number.isInteger(l.expectedTaxBps)||l.expectedTaxBps<0||l.expectedTaxBps>10000)deny('راجع الصنف والكمية والرقم التسلسلي.');
  return {...l,serial};
 });
 const bundled=parsed.length===2;
 if((pricingQuote&&!['central','independent'].includes(pricing))||(bundled&&((pricingQuote?parsed.filter(l=>l.serial!==null).length>1:parsed.some(l=>l.serial!==null))||parsed[0].sku===parsed[1].sku||!['central','independent'].includes(pricing))))deny('سلة الصنفين للاصناف بدون رقم تسلسلي فقط.');
 const paid=Object.fromEntries(methods.map(k=>[k,payments?.[k]]));
 if(!Object.values(paid).every(money))deny('راجع الدفعات.');
 const root=['erp','catchmobile','branches',branch], at=(...p)=>doc(db,...root,...p);
 const receipt=at('salesReceipts',id),counter=at('counters','pos'),
  itemRefs=parsed.map(l=>at('inventory',l.sku)), deviceLine=parsed.find(l=>l.serial!==null),device=deviceLine?at('devices',deviceLine.serial):null;
 return runTransaction(db,async tx=>{
  const past=await tx.get(receipt);
  if(past.exists()){
   const d=past.data(), prior=bundled?[d.a,d.b]:[d];
   if(d.format!==(bundled?'spark-v2':'spark-v1')||d.actor!==uid||(d.pricingQuote===true)!==pricingQuote||
    prior.some((row,i)=>!row||row.sku!==parsed[i].sku||row.qty!==parsed[i].qty||
      row.serial!==parsed[i].serial||row.unitPrice!==parsed[i].expectedPrice||row.tax!==totalTax(parsed[i]))||
    methods.some(k=>d.paid?.[k]!==paid[k]))deny('معرف الفاتورة مرتبط ببيانات مختلفة.');
   return {id,number:d.number,total:d.total};
  }
  const [c,...rows]=await Promise.all([tx.get(counter),...itemRefs.map(ref=>tx.get(ref)),...(device?[tx.get(device)]:[])]);
  const unit=device?rows.at(-1).data():null;
  if(device&&(unit?.productId!==deviceLine.sku||unit.status!=='متوفر'))deny('الرقم التسلسلي غير متاح.');
  const before=parsed.map((l,i)=>{
   const old=rows[i].data();
   if(!old||old.productId!==l.sku||!Number.isSafeInteger(old.qty)||old.qty<l.qty)deny('الكمية غير متاحة.');
   const costVersion=(l.serial?unit:old).costVersion;if(!safe(costVersion))deny('مرجع التكلفة الثابتة غير مجهز لهذا الصنف او الجهاز.');
   const unitPrice=l.expectedPrice,tax=totalTax(l),total=l.qty*unitPrice+tax;
   if(!money(total)||total<=0)deny('قيمة سطر غير صالحة.');
   return {qty:old.qty,line:{sku:l.sku,qty:l.qty,serial:l.serial,costVersion,unitPrice,tax,total}};
  });
  const prev=c.data()?.seq??0;if(!Number.isSafeInteger(prev)||prev<0||prev>=999999999)deny('عداد الفواتير يحتاج مراجعة.');
  const number=prev+1, total=before.reduce((n,x)=>n+x.line.total,0);
  if(!money(total)||methods.reduce((n,k)=>n+paid[k],0)!==total)deny('الدفعات لا تطابق اجمالي الفاتورة.');
  const timestamp=serverTimestamp(), items=bundled?{a:before[0].line,b:before[1].line,pricing}:before[0].line;
  tx.set(receipt,{format:bundled?'spark-v2':'spark-v1',...(pricingQuote?{pricingQuote:true,pricing}:{}),actor:uid,at:timestamp,number,paid,...items,total});
  tx.set(counter,{seq:number,lastId:id,at:timestamp});
  for(let i=0;i<before.length;i++)tx.update(itemRefs[i],{qty:before[i].qty-before[i].line.qty,lastSaleId:id,updatedAt:timestamp});
  if(device)tx.update(device,{status:'مباع',saleId:id,updatedAt:timestamp});
  return {id,number,total};
 });
}
