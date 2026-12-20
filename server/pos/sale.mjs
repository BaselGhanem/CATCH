import {createHash} from 'node:crypto';
import {FieldValue} from 'firebase-admin/firestore';

const safeId=(x)=>typeof x==='string' && /^[A-Za-z0-9_.-]{1,128}$/.test(x) && x!=='.' && x!=='..';
const err=(status,message)=>Object.assign(Error(message),{status});
const amount=(x)=>Number.isSafeInteger(x)&&x>=0&&x<=1e9;
const methods=['cash','card','cliq'];
const minor=(x)=>{
 if(typeof x!=='number'||!Number.isFinite(x)||x<0||x>1e6)throw err(409,'السعر او التكلفة بحاجة لمراجعة.');
 const n=Math.round(x*1000);if(Math.abs(x*1000-n)>0.00001)throw err(409,'السعر او التكلفة يتجاوز ثلاث منازل عشرية.');
 return n;
};
function readInput(body){
 const {branch,id}=body??{};
 if(typeof branch!=='string'||! /^[A-Za-z0-9_-]{1,40}$/.test(branch)||branch.startsWith('pos-test-')||typeof id!=='string'||!/^[-a-f0-9]{36}$/.test(id))throw err(400,'الفرع او معرف المعاملة غير صالح.');
 if(!Array.isArray(body.lines)||body.lines.length<1||body.lines.length>30)throw err(400,'السلة لازم تحتوي من 1 الى 30 صنفا.');
 const keys=new Set(), serials=new Set();
 const lines=body.lines.map(l=>{
  const {sku,qty,serials:ss=[],expectedPrice,expectedTaxBps}=l??{};
  if(!amount(expectedPrice)||!Number.isInteger(expectedTaxBps)||expectedTaxBps<0||expectedTaxBps>10000||!safeId(sku)||keys.has(sku)||!Number.isSafeInteger(qty)||qty<1||qty>999||!Array.isArray(ss)||ss.length>qty||ss.length>30)throw err(400,'راجع الصنف والكمية.');
  keys.add(sku);for(const serial of ss){if(!safeId(serial)||serials.has(serial))throw err(400,'رقم تسلسلي غير صالح او مكرر.');serials.add(serial);}
  return {sku,qty,serials:[...ss].sort(),expectedPrice,expectedTaxBps};
 }).sort((a,b)=>a.sku.localeCompare(b.sku,'en'));
 if(serials.size>30)throw err(400,'الحد الاقصى 30 جهاز في الفاتورة.');
 const paid=Object.fromEntries(methods.map(k=>[k,body.payments?.[k]??0]));
 if(!Object.values(paid).every(amount))throw err(400,'راجع قيم الدفعات.');
 const paymentTotal=Object.values(paid).reduce((a,b)=>a+b,0);
 if(!amount(paymentTotal)||paymentTotal<=0)throw err(400,'راجع مجموع الدفعات.');
 return {branch,id,lines,paid,paymentTotal};
}
const canPost=(m,branch)=>m?.active===true&&(m.role==='owner'||
 (m.role==='cashier'&&m.branchIds?.includes(branch)&&['branch.read','inventory.read','sales.write','finance.write'].every(g=>m.permissions?.includes(g))));

export async function postBranchSale(db,uid,body){
 const {branch,id,lines,paid,paymentTotal}=readInput(body);
 const hash=createHash('sha256').update(JSON.stringify({uid,branch,lines,paid})).digest('hex');
 const root=db.collection('erp').doc('catchmobile'), b=root.collection('branches').doc(branch);
 const ref=(kind,key)=>b.collection(kind).doc(key);
 const m=db.collection('members').doc(uid), receipt=ref('salesReceipts',id), counter=ref('counters','pos'), settings=ref('settings','pos');
 return db.runTransaction(async tx=>{
  const [profile,branchSnap,configuration,seq,old]=await tx.getAll(m,b,settings,counter,receipt);
  if(!canPost(profile.data(),branch)||branchSnap.data()?.active!==true)throw err(403,'لا تملك صلاحية البيع لهذا الفرع.');
  if(old.exists){
   const d=old.data();if(d.requestHash!==hash||d.actor!==uid)throw err(409,'معرف المعاملة مرتبط بسلة مختلفة.');
   return {id,number:d.number,total:d.total,duplicate:true};
  }
  if(configuration.data()?.enabled!==true)throw err(409,'البيع الفعلي غير مفعل لهذا الفرع.');
  const previous=seq.data()?.seq??0;
  if(!Number.isSafeInteger(previous)||previous<0||previous>=999999999)throw err(409,'عداد الفواتير يحتاج مراجعة.');
  const priceRef=l=>branchSnap.data().pricing==='independent'?ref('priceLists',l.sku):root.collection('centralPrices').doc(l.sku);
  const lookups=lines.map(l=>({l,product:ref('catalog',l.sku),stock:ref('inventory',l.sku),price:priceRef(l),
    cost:ref('costs',l.sku),devices:l.serials.map(s=>({serial:s,device:ref('devices',s),cost:ref('costs','device-'+s)}))}));
  const refs=[...new Map(lookups.flatMap(a=>[a.product,a.stock,a.price,a.cost,...a.devices.flatMap(d=>[d.device,d.cost])]).map(x=>[x.path,x])).values()];
  const values=new Map((await tx.getAll(...refs)).map(s=>[s.ref.path,s.data()]));
  const records=lookups.map(a=>{
   const {l,devices}=a, product=values.get(a.product.path), stock=values.get(a.stock.path), pricing=values.get(a.price.path);
   if(!product||product.active===false||!stock||stock.productId!==l.sku||!Number.isSafeInteger(stock.qty)||stock.qty<l.qty)throw err(409,'الصنف غير متاح او الكمية غير كافية.');
   if(typeof product.trackSerial!=='boolean')throw err(409,'حدد نوع تتبع الصنف قبل البيع.');
   const track=product.trackSerial;
   if((track&&devices.length!==l.qty)||(!track&&devices.length))throw err(409,'اختر الرقم التسلسلي لكل جهاز.');
   if(!pricing||pricing.active===false||pricing.productId&&pricing.productId!==l.sku)throw err(409,'لا يوجد سعر معتمد للصنف.');
   const price=minor(pricing.sell??pricing.price);
   const costAtSale=track?devices.map(d=>{
    const device=values.get(d.device.path), cost=values.get(d.cost.path);
    if(device?.productId!==l.sku||device.status!=='متوفر'||cost?.productId!==l.sku||cost.serial!==d.serial)throw err(409,'جهاز غير متاح او تكلفته غير معتمدة.');
    return {serial:d.serial,cost:minor(cost.cost)};
   }):[{serial:null,cost:minor(values.get(a.cost.path)?.productId===l.sku?values.get(a.cost.path).cost:null)}];
   if(costAtSale.some(c=>c.cost>price))throw err(409,'البيع تحت التكلفة غير مسموح بهذه النسخة.');
   const taxBps=pricing.taxBps??product.taxBps;
   if(!Number.isSafeInteger(taxBps)||taxBps<0||taxBps>10000)throw err(409,'حدد ضريبة الصنف في تسعيرة الفرع.');
   if(price!==l.expectedPrice||taxBps!==l.expectedTaxBps)throw err(409,'تغير السعر او الضريبة؛ حدث الفرع والسلة.');
   const base=price*l.qty,tax=Math.floor((base*taxBps+5000)/10000),total=base+tax;
   if(!amount(total))throw err(409,'قيمة السطر تتجاوز الحد.');
   return {...a,stock,price,costAtSale,total,tax,name:String(product.name??l.sku).slice(0,150)};
  });
  const total=records.reduce((n,r)=>n+r.total,0);
  if(!amount(total)||total!==paymentTotal)throw err(409,'الدفعات لا تطابق الاجمالي المعتمد؛ حدث السلة.');
  const number=previous+1, now=FieldValue.serverTimestamp();
  const receiptData={number,actor:uid,total,tax:records.reduce((n,r)=>n+r.tax,0),paid,
   lines:records.map(r=>({sku:r.l.sku,qty:r.l.qty,name:r.name,unitPrice:r.price,tax:r.tax,total:r.total})),
   requestHash:hash,at:now,status:'posted',currency:'JOD',amountUnit:'fils'};
  tx.create(receipt,receiptData);
  tx.create(ref('saleCosts',id),{receiptId:id,number,at:now,amountUnit:'fils',
   cost:records.reduce((n,r)=>n+r.costAtSale.reduce((m,c)=>m+c.cost,0)*(r.devices.length?1:r.l.qty),0),
   lines:records.map(r=>({sku:r.l.sku,qty:r.l.qty,unitCosts:r.costAtSale}))});
  tx.create(ref('operationsAudit',id),{type:'pos.sale',receiptId:id,actor:uid,at:now,number,total});
  tx.set(counter,{seq:number,lastId:id,at:now});
  records.forEach((r,i)=>{
   tx.update(ref('inventory',r.l.sku),{qty:r.stock.qty-r.l.qty,lastSaleId:id,updatedAt:now});
   tx.create(ref('movements',id+'-'+i),{type:'sale',receiptId:id,productId:r.l.sku,qty:-r.l.qty,before:r.stock.qty,after:r.stock.qty-r.l.qty,actor:uid,at:now});
   for(const d of r.devices)tx.update(d.device,{status:'مباع',saleId:id,updatedAt:now});
  });
  for(const key of methods)if(paid[key])tx.create(ref('payments',id+'-'+key),{type:'sale_tender',amount:paid[key],currency:'JOD',amountUnit:'fils',method:key,receiptId:id,actor:uid,at:now});
  return {id,number,total,duplicate:false};
 });
}
