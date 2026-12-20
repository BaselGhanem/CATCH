const INIT = [
  {id:'phone',name:'هاتف تجريبي 128GB',sku:'PHONE-01',barcode:'100000000001',price:125000,cost:100000,taxBps:0,stock:3,serials:['DEMO-IMEI-01','DEMO-IMEI-02','DEMO-IMEI-03']},
  {id:'cable',name:'كيبل USB-C تجريبي',sku:'USB-C-01',barcode:'100000000002',price:3500,cost:1800,taxBps:0,stock:24},
  {id:'case',name:'غطاء حماية تجريبي',sku:'CASE-01',barcode:'100000000003',price:5500,cost:2200,taxBps:0,stock:12},
  {id:'repair',name:'خدمة فحص جهاز تجريبية',sku:'SERVICE-01',barcode:'100000000004',price:5000,cost:0,taxBps:0,stock:null,service:true}
];
const METHODS = ['cash','card','cliq'];
const fail=(message)=>{throw new Error(message)};
const money=(n)=>Number.isSafeInteger(n)&&n>=0&&n<=1e9 ? n : fail('المبلغ غير صالح');
const idCheck=id=>typeof id==='string'&&/^[\w-]{1,72}$/.test(id) ? id : fail('معرف العملية غير صالح');
const copy=(x)=>structuredClone(x);
export const initialState=()=>({products:copy(INIT),drafts:[],sales:[],seq:0});

function normalize(cart){
 if(!cart || !Array.isArray(cart.lines)||cart.lines.length>30||!Array.isArray(cart.payments)||cart.payments.length>12)fail('السلة غير صالحة');
 const lines=cart.lines.map(l=>{
   if(!l||!Number.isInteger(l.quantity)||l.quantity<1||l.quantity>500)fail('الكمية غير صالحة');
   const serials=l.serials??[];
   if(!Array.isArray(serials)||serials.length>500||serials.some(s=>typeof s!=='string'))fail('الرقم التسلسلي غير صالح');
   return {productId:idCheck(l.productId),quantity:l.quantity,serials:[...serials],discount:money(l.discount??0)};
 });
 const payments=cart.payments.map(p=>{
   if(!p||!METHODS.includes(p.method))fail('طريقة الدفع غير صالحة');
   return {method:p.method,amount:money(p.amount)};
 }).filter(p=>p.amount);
 return {lines,discount:money(cart.discount??0),payments,credit:cart.credit===true,customer:String(cart.customer??'').trim().slice(0,120)};
}

function calculate(products,c){
 if(!c.lines.length)fail('اضف صنفا قبل الحساب');
 const seen=new Set(), usedSerials=new Set();
 const rows=c.lines.map(l=>{
  if(seen.has(l.productId))fail('اجمع كميات الصنف في سطر واحد');
  seen.add(l.productId);
  const p=products.find(x=>x.id===l.productId);
  if(!p)fail('الصنف غير متوفر');
  if(!p.service&&l.quantity>p.stock)fail('الرصيد لا يكفي: '+p.name);
  if(Array.isArray(p.serials)){
   if(l.serials.length!==l.quantity||l.serials.some(x=>{
    if(usedSerials.has(x)||!p.serials.includes(x))return true;
    usedSerials.add(x);return false;
   }))fail('حدد ارقاما تسلسلية متوفرة وغير مكررة');
  }else if(l.serials.length)fail('الصنف لا يحتاج رقما تسلسليا');
  const price=money(p.price), gross=money(price*l.quantity);
  if(l.discount>gross)fail('خصم الصنف اكبر من سعره');
  return {p,l,price,gross,net:gross-l.discount};
 });
 const base=money(rows.reduce((n,r)=>n+r.net,0));
 if(c.discount>base)fail('خصم الفاتورة اكبر من قيمتها');
 // Largest remainder allocation in exact integer fils; no rounding drift.
 const shares=rows.map((r,i)=>{
  const points=BigInt(c.discount)*BigInt(r.net);
  return {i,amount:base?Number(points/BigInt(base)):0,remainder:base?points%BigInt(base):0n};
 });
 let left=c.discount-shares.reduce((n,s)=>n+s.amount,0);
 for(const s of [...shares].sort((a,b)=>b.remainder>a.remainder?1:b.remainder<a.remainder?-1:a.i-b.i))if(left>0){s.amount++;left--}
 let loss=false;
 const items=rows.map(({p,l,price,gross,net},i)=>{
  const discount=l.discount+shares[i].amount, beforeTax=net-shares[i].amount;
  const bps=p.taxBps??0;
  if(!Number.isInteger(bps)||bps<0||bps>10000)fail('نسبة الضريبة غير صالحة');
  const tax=Math.floor((beforeTax*bps+5000)/10000);
  if(beforeTax<money(p.cost)*l.quantity)loss=true;
  return {productId:p.id,name:p.name,quantity:l.quantity,serials:l.serials,unitPrice:price,discount,tax,total:gross-discount+tax};
 });
 const subtotal=money(rows.reduce((n,r)=>n+r.gross,0));
 const tax=money(items.reduce((n,i)=>n+i.tax,0));
 const discount=money(items.reduce((n,i)=>n+i.discount,0));
 const total=money(subtotal-discount+tax);
 const paid=money(c.payments.reduce((n,p)=>n+p.amount,0));
 return {subtotal,tax,discount,total,paid,balance:total-paid,items,payments:c.payments,loss};
}
export function quote(products,cart){
 const {loss,...q}=calculate(products,normalize(cart));
 return q;
}
export function applySale(state,id,cart,now=new Date().toISOString()){
 idCheck(id);
 const c=normalize(cart), request=JSON.stringify(c);
 const old=state.sales.find(s=>s.id===id);
 if(old){
  if(old.request!==request)fail('رقم العملية مستخدم لسلة مختلفة');
  return {state,sale:old};
 }
 const {loss,...q}=calculate(state.products,c);
 if(loss)fail('البيع تحت التكلفة يحتاج موافقة، وهي غير مفعلة بالتجربة');
 if(q.balance<0)fail('مجموع الدفعات اعلى من قيمة الفاتورة');
 if(q.balance>0&&(!c.credit||!c.customer))fail('اكمل الدفع او اختر البيع على الذمة وحدد العميل');
 const seq=(state.seq??0)+1;
 const sale={...q,id,request,number:'DEMO-'+String(seq).padStart(5,'0'),date:now,customer:c.customer,credit:c.credit&&q.balance>0};
 const items=new Map(q.items.map(i=>[i.productId,i]));
 const products=state.products.map(p=>{
  const i=items.get(p.id);
  if(!i||p.service)return p;
  const remaining={...p,stock:p.stock-i.quantity};
  if(Array.isArray(p.serials))remaining.serials=p.serials.filter(s=>!i.serials.includes(s));
  return remaining;
 });
 return {state:{...state,seq,products,drafts:state.drafts.filter(d=>d.id!==id),sales:[sale,...state.sales]},sale};
}
function openDb(name){
 return new Promise((resolve,reject)=>{
  const r=indexedDB.open(name,1);
  r.onupgradeneeded=()=>r.result.createObjectStore('register');
  r.onblocked=()=>reject(new Error('اغلق النسخة القديمة من نقطة البيع ثم اعد المحاولة'));
  r.onerror=()=>reject(r.error);r.onsuccess=()=>resolve(r.result);
 });
}
export async function openRegister(name='catch-pos-sandbox-v1'){
 const db=await openDb(name);
 db.onversionchange=()=>db.close();
 function transaction(write,handler){
  return new Promise((resolve,reject)=>{
   let tx;
   try{tx=db.transaction('register',write?'readwrite':'readonly')}catch(e){reject(e);return}
   const store=tx.objectStore('register'), request=store.get('state');
   let value,error;
   tx.oncomplete=()=>resolve(value);
   tx.onabort=()=>reject(error??tx.error??new Error('تعذر حفظ العملية'));
   request.onsuccess=()=>{
    try{
     const before=request.result??initialState();
     const result=handler(before);
     value=result.value;
     if(write&&result.state!==before)store.put(result.state,'state');
    }catch(e){error=e;tx.abort()}
   };
  });
 }
 return {
  read:()=>transaction(false,s=>({value:copy(s)})),
  hold:(id,cart)=>transaction(true,s=>{
   idCheck(id);
   const c=normalize(cart);
   if(!c.lines.length)fail('لا يمكن تعليق سلة فارغة');
   if(s.sales.some(x=>x.id===id))fail('تم اصدار الفاتورة مسبقا');
   const draft={id,cart:c,updatedAt:new Date().toISOString()};
   return {state:{...s,drafts:[draft,...s.drafts.filter(d=>d.id!==id)]},value:copy(draft)};
  }),
  post:(id,cart)=>transaction(true,s=>{
   const result=applySale(s,id,cart);
   return {state:result.state,value:copy(result.sale)};
  }),
  close:()=>db.close()
 };
}
