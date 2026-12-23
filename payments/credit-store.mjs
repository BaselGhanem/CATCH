import {termsOf} from './installment-model.mjs?v=advanced1';
import {doc,writeBatch,getDocFromServer,runTransaction,serverTimestamp,Timestamp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
const safe=x=>typeof x==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(x)&&x!=='.'&&x!=='..';
const at=(db,b,...p)=>doc(db,'erp','catchmobile','branches',b,...p);
const fail=x=>{throw Error(x);};
const money=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e9;
const taxOf=(qty,price,bps)=>Math.floor((qty*price*bps+5000)/10000);
export async function readQuote(db,b,sku){
 if(!safe(b)||!safe(sku))fail('راجع الفرع ورمز الصنف.');
 const branch=await getDocFromServer(at(db,b));
 const central=branch.data()?.pricing==='central';
 if(!branch.exists()||branch.data().active!==true)fail('الفرع غير فعال.');
 const paths=[at(db,b,'catalog',sku),at(db,b,'inventory',sku),
  central?doc(db,'erp','catchmobile','centralPrices',sku):at(db,b,'priceLists',sku)];
 const [p,s,l]=(await Promise.all(paths.map(getDocFromServer))).map(z=>z.data());
 if(p?.trackSerial!==false||p.active===false||l?.active===false||!Number.isSafeInteger(s?.qty)||s.qty<1||!safe(s.costVersion)||!money(l?.sellFils)||
  !Number.isInteger(l?.taxBps)||l.taxBps<0||l.taxBps>10000)fail('الصنف غير جاهز للذمة: لازم يكون غير مسلسل وله مخزون وسعر وتكلفة معتمدة.');
 return {sku,name:p.name??sku,available:s.qty,unitPrice:l.sellFils,taxBps:l.taxBps};
}
export async function requestCredit(db,b,uid,id,terms){
 const {customerId,sku,qty,unitPrice,taxBps,cash,card,cliq,months,firstDue,custom,priceKind,retailPrice,pricingReason}=terms;
 if(![b,id,customerId,sku].every(safe)||!Number.isInteger(qty)||qty<1||qty>999||
   ![unitPrice,cash,card,cliq].every(money)||!Number.isInteger(months)||months<1||months>36||
   !Number.isInteger(taxBps)||taxBps<0||taxBps>10000||!(firstDue instanceof Date)||isNaN(firstDue)||firstDue<=new Date())fail('راجع العميل والكميات والدفعة وموعد القسط.');
 const special=priceKind!==undefined;
 if(!special&&(retailPrice!==undefined||pricingReason!==undefined)||special&&(!['discount','wholesale'].includes(priceKind)||!money(retailPrice)||unitPrice<=0||unitPrice>=retailPrice||typeof pricingReason!=='string'||!pricingReason.trim()||pricingReason.length>300))fail('راجع السعر الخاص وسبب اعتماده.');
 const pricing=special?{priceKind,retailPrice,pricingReason:pricingReason.trim()}:{};
 const total=unitPrice*qty+taxOf(qty,unitPrice,taxBps),principal=total-cash-card-cliq;
 if(!money(total)||!money(principal)||principal<months)fail('قيمة الذمة لازم تكون موجبة وكافية للاقساط.');
 const schedule={principal,months,firstDue,...(custom!==undefined?{custom}:{})};termsOf(schedule);
 const batch=writeBatch(db),atTime=serverTimestamp();
 batch.set(at(db,b,'creditIntents',id),{customerId,sku,qty,unitPrice,taxBps,cash,card,cliq,principal,months,firstDue:Timestamp.fromDate(firstDue),...pricing,...(custom!==undefined?{scheduleProof:true,custom:custom.map(t=>({due:Timestamp.fromDate(t.due),amount:t.amount}))}:{}),actor:uid,at:atTime});
 if(custom!==undefined)batch.set(at(db,b,'creditTermsProofs',id),{actor:uid,at:atTime});
 batch.set(at(db,b,'operationRequests',id),{kind:'installment_plan',reference:id,reason:special?'مراجعة تسعير خاص وجدولة تقسيط الفاتورة':'مراجعة طلب تقسيط او ذمة مرتبط بتفاصيل الفاتورة',actor:uid,at:atTime,status:'pending',decidedBy:null,decidedAt:null,decisionReason:null});
 await batch.commit();return id;
}
export async function postCredit(db,b,uid,id){
 if(!safe(b)||!safe(id))fail('راجع رمز الفرع ومعرف الطلب.');
 const intent=at(db,b,'creditIntents',id),approval=at(db,b,'operationRequests',id),plan=at(db,b,'installmentSchedules',id);
 // Use the immutable approval ID as the receipt ID, so retries cannot create a second invoice.
 const receipt=at(db,b,'salesReceipts',id), counter=at(db,b,'counters','pos');
 return runTransaction(db,async tx=>{
  const [a,i,p,c,old]=await Promise.all([tx.get(approval),tx.get(intent),tx.get(plan),tx.get(counter),tx.get(receipt)]);
  const d=i.data(),review=a.data();
  if(!d||d.actor!==uid||review?.status!=='approved'||review.actor!==uid||review.decidedBy===uid||review.reference!==id||review.kind!=='installment_plan')fail('طلب الذمة بحاجة لموافقة مستخدم ثاني.');
  if(old.exists()){
   const d=old.data();
   if(d.format!=='spark-credit-v1'||d.actor!==uid||d.creditId!==id||p.data()?.receiptId!==id)fail('المعرف مستخدم بمعاملة اخرى.');
   return {id,number:d.number,total:d.total,principal:p.data().principal};
  }
  if(p.exists())fail('خطة الدفع مرتبطة بعملية سابقة.');
  termsOf(d);
  if(d.firstDue.toMillis()<=Date.now())fail('موعد اول دفعة مر. اطلب اعتماد خطة جديدة.');
  const stockRef=at(db,b,'inventory',d.sku);
  const [ss,bs,cs]=await Promise.all([tx.get(stockRef),tx.get(at(db,b)),tx.get(at(db,b,'crmContacts',d.customerId))]);
  const stock=ss.data(),branch=bs.data(),customer=cs.data();
  if(!branch?.active||customer?.archived!==false||(d.priceKind==='wholesale'&&customer.wholesale!==true))fail('العميل غير فعال او لم يعد معتمدا للجملة.');
  const priceRef=branch.pricing==='independent'?at(db,b,'priceLists',d.sku):doc(db,'erp','catchmobile','centralPrices',d.sku);
  const price=(await tx.get(priceRef)).data();
  if(!price||price.active===false||price.taxBps!==d.taxBps||price.sellFils!==(d.priceKind?d.retailPrice:d.unitPrice))fail('تغير السعر او الضريبة بعد الاعتماد. اطلب اعتماد خطة جديدة.');
  if(!Number.isSafeInteger(stock?.qty)||stock.qty<d.qty||!safe(stock.costVersion))fail('رصيد الصنف او مرجع التكلفة غير متاح.');
  const prev=c.data()?.seq??0;if(!Number.isSafeInteger(prev)||prev<0||prev>=999999999)fail('عداد الفواتير يحتاج مراجعة.');
  const number=prev+1,tax=taxOf(d.qty,d.unitPrice,d.taxBps),total=d.qty*d.unitPrice+tax,timestamp=serverTimestamp();
  const paid={cash:d.cash,card:d.card,cliq:d.cliq};
  tx.set(plan,{receiptId:id,customerId:d.customerId,principal:d.principal,months:d.months,firstDue:d.firstDue,...(Object.hasOwn(d,'custom')?{custom:d.custom}:{}),actor:uid,at:timestamp,state:'open'});
  tx.set(receipt,{format:'spark-credit-v1',actor:uid,at:timestamp,sku:d.sku,qty:d.qty,serial:null,costVersion:stock.costVersion,number,unitPrice:d.unitPrice,tax,total,paid,creditId:id});
  tx.set(counter,{seq:number,lastId:id,at:timestamp});
  tx.update(stockRef,{qty:stock.qty-d.qty,lastSaleId:id,updatedAt:timestamp});
  return {id,number,total,principal:d.principal};
 });
}
