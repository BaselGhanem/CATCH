import {printReceiptDocument} from '../shared/receipt-print.mjs?v=print2';
import {mountInlineMaster} from '../shared/inline-master.mjs?v=delivery2';
import {SINGLE_BRANCH_MODE,STORE_BRANCH_ID,visibleStoreRows,bindStoreField,verifyStoreBranch,storeRoleLabel} from '../single-branch.mjs?v=single1';
import {postSparkBranchSale} from './branch-spark-store.mjs?v=cashlink1';
import {allocateInvoiceDiscount,quoteBasket,quoteLines} from './quote-model.mjs?v=ops2';
import {matchingWholesaleRate,wholesaleVersion} from './wholesale-model.mjs?v=wholesale1';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,onAuthStateChanged,signOut} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {getFirestore,doc,collection,query,where,limit,orderBy,documentId,startAfter,getDocFromServer,getDocsFromServer,setDoc,updateDoc,writeBatch,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
const app=initializeApp({apiKey:'AIzaSyAkLxyX9UOCk7AwwMdGiZ8ITiR_rKrFfmA',authDomain:'catch-262b5.firebaseapp.com',projectId:'catch-262b5',appId:'1:596446097181:web:d54fac69ddafa0d9273bf4'}),auth=getAuth(app),db=getFirestore(app);
const provider=new GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});
const $=id=>document.getElementById(id), e=(tag,txt)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=txt;return n;};
const methods=['cash','card','cliq'],money=n=>(n/1000).toFixed(3)+' د.ا';
let account=null,profile=null,branch=null,state=[],cart=new Map(),generation=0,pending=null,busy=false,online=false,newRules=false,threeRules=false,quoteSelected=null,wholesaleCustomers=[],cashCustomers=[],wholesaleRates=new Map(),wholesaleReady=false,lastQuoteMode=null;
const masterContext=()=>({uid:account?.uid,branch:branch?.id,member:profile,pricing:branch?.pricing});
 function adoptItem(x){
  if(x.stock&&x.price&&!state.some(p=>p.id===x.id)){state.push({id:x.id,sku:x.sku,barcode:x.barcode,name:x.name,qty:x.stock.qty,costVersion:x.stock.costVersion,trackSerial:false,price:x.price.sellFils,taxBps:x.price.taxBps});state.sort((a,b)=>a.name.localeCompare(b.name,'ar'));}
 }
 const masters=[
  mountInlineMaster({db,field:$('search'),kind:'item',context:masterContext,isBusy:()=>busy,search:false,onSelect:x=>{adoptItem(x);renderProducts();status('تم تعريف '+x.id+' برصيد صفر؛ يلزم استلام فعلي قبل البيع.');}}),
  mountInlineMaster({db,field:$('cash-customer'),kind:'customer',context:masterContext,visible:()=>!$('cash-customer-field').hidden&&!$('cash-customer').disabled,isBusy:()=>busy,onSelect:x=>{if(!cashCustomers.some(c=>c.id===x.id))cashCustomers.push(x);}}),
  mountInlineMaster({db,field:$('quote-customer'),kind:'customer',context:masterContext,wholesaleOnly:true,visible:()=>!$('quote-customer-field').hidden,isBusy:()=>busy,onSelect:x=>{if(!wholesaleCustomers.some(c=>c.id===x.id))wholesaleCustomers.push(x);}}),
  mountInlineMaster({db,field:$('wp-sku'),kind:'item',context:masterContext,isBusy:()=>busy,search:false,onSelect:x=>{adoptItem(x);wpEditor();}})
 ];const refreshMasters=()=>masters.forEach(m=>m.refresh());
 const status=t=>$('status').textContent=t;
const root=['erp','catchmobile'],col=(...p)=>collection(db,...root,...p),ref=(...p)=>doc(db,...root,...p);
const goodBranch=s=>/^[A-Za-z0-9_-]{1,40}$/.test(s)&&s!=='.'&&s!=='..'&&!s.startsWith('pos-test-');
const postingMember=()=>profile?.role==='owner'||(profile?.role==='cashier'&&['branch.read','inventory.read','sales.write','finance.write'].every(k=>profile.permissions?.includes(k)));
const cartLimit=()=>threeRules?3:newRules?2:1;
const holdKey=()=>['catch-held-cart-v1',account.uid,branch.id].join(':');
const key=()=>['catch-operational-pending',account.uid,branch.id].join(':');
const moneyValue=s=>typeof s==='number'&&Number.isFinite(s)&&s>=0&&s<=1e6&&Math.abs(s*1000-Math.round(s*1000))<0.00001?Math.round(s*1000):null;
async function readAll(ref){
 let rows=[], prev=null;
 for(let i=0;i<10;i++){
  const q=query(ref,orderBy(documentId()),...(prev?[startAfter(prev)]:[]),limit(100)),snap=await getDocsFromServer(q);
  rows=rows.concat(snap.docs.map(d=>({...d.data(),id:d.id})));
  if(snap.size<100)return rows;prev=snap.docs.at(-1);
 }
 throw Error('المجموعة تتجاوز حد العرض الحالي، ما انعرضت بيانات ناقصة.');
}
async function availability(id){
 if(!postingMember())return false;
 try{return (await getDocFromServer(ref('branches',id,'settings','pos'))).data()?.enabled===true;}
 catch{return false;}
}
async function threeAvailability(id){
 if(!postingMember())return false;
 try{await getDocFromServer(ref('branches',id,'releaseCapabilities','posThreeLines'));return true;}catch{return false;}
}
async function bundleAvailability(id){
 if(!postingMember())return false;
 try{await getDocFromServer(ref('branches',id,'releaseCapabilities','posBasketAndReturn'));return true;}catch{return false;}
}
function renderProducts(){
 const search=$('search').value.trim().toLocaleLowerCase();
 const rows=state.filter(p=>!search||[p.id,p.sku,p.barcode,p.name].some(v=>String(v??'').toLocaleLowerCase().includes(search)));
 const out=$('products');
 if(!rows.length){out.replaceChildren(e('p',state.length?'ما في نتائج لهالبحث.':'ما في مخزون فعلي محمل لهالفرع.'));return;}
 out.replaceChildren(e('p','عرض '+Math.min(30,rows.length)+' من '+rows.length+' نتيجة. استخدم البحث لتضييقها.'));
 for(const p of rows.slice(0,30)){
  const row=e('div'),btn=e('button','اضف للسلة');row.className='branch-row';
  const valid=p.qty>0&&p.price!=null&&p.taxBps!=null;
  btn.type='button';btn.disabled=!!quoteSelected||!valid||!!pending||busy||(cart.size>=cartLimit()&&!cart.has(p.id))||(p.trackSerial&&!cart.has(p.id)&&[...cart.values()].some(x=>x.p.trackSerial));btn.onclick=()=>add(p);
  row.append(e('strong',p.name),e('small',[p.sku||p.id,'متاح '+p.qty,p.price==null?'بدون سعر معتمد':money(p.price),p.taxBps==null?'الضريبة غير محددة':null].filter(Boolean).join(' | ')),btn);out.append(row);
 }
}
async function add(p){
 if(!branch||busy||pending||quoteSelected)return;
 if(cart.has(p.id)){status('الصنف موجود بالسلة، عدل الكمية من هناك.');return;}
 const g=generation;
 try{
  let serials=[];
  if(p.trackSerial){
   const r=await getDocsFromServer(query(col('branches',branch.id,'devices'),where('productId','==',p.id),limit(100)));
   serials=r.docs.filter(d=>d.data().status==='متوفر').map(d=>d.id);
   if(g!==generation)return;
   if(!serials.length)throw Error('ما في ارقام تسلسلية متاحة لهالصنف.');
  }
  if(g!==generation||pending||busy)return;cart.set(p.id,{p,qty:1,serials,selected:[]});renderBasket();renderProducts();
 }catch(x){if(g===generation)status(x.message);}
}
function summary(){
 let total=0,valid=cart.size>0&&cart.size<=cartLimit();const used=new Set();
 for(const c of cart.values()){
  const qty=c.p.trackSerial?c.selected.length:c.qty;
  if(!Number.isInteger(qty)||qty<1||qty>c.p.qty||qty>999||(c.p.trackSerial&&qty!==1)||c.selected.some(s=>{if(used.has(s))return true;used.add(s);return false;})){valid=false;continue;}
  const base=qty*c.p.price;total+=base+Math.floor((base*c.p.taxBps+5000)/10000);
 }
 if(used.size>30||!Number.isSafeInteger(total)||total<=0||total>1e9)valid=false;
 if(!quoteSelected&&cart.size===2&&[...cart.values()].some(c=>c.p.trackSerial))valid=false;
 const paid=Object.fromEntries(methods.map(k=>[k,moneyValue($(k).valueAsNumber)]));
 const sum=Object.values(paid).includes(null)?null:Object.values(paid).reduce((a,b)=>a+b,0);
 $('due').textContent='الاجمالي شامل الضريبة: '+money(total)+(sum==null?'':' | المدفوع: '+money(sum));
 updateHeldButtons();
 $('publish').disabled=busy||!online||!postingMember()||(!pending&&(!valid||sum!==total));
 return {valid,total,paid,lines:[...cart.values()].map(c=>({sku:c.p.id,qty:c.p.trackSerial?c.selected.length:c.qty,serials:c.selected,expectedPrice:c.p.price,expectedTaxBps:c.p.taxBps}))};
}
function renderBasket(){
 $('cash-customer').disabled=!!pending||busy||!online||quoteSelected?.kind==='wholesale';
 if(quoteSelected?.kind==='wholesale')$('cash-customer').value=quoteSelected.customerId??'';
 refreshMasters();
 $('basket').replaceChildren();
 $('posting-note').textContent=pending?'في فاتورة غير مؤكدة؛ اعد نفس المعاملة قبل اضافة فاتورة جديدة.':quoteSelected?'تسعيرة معتمدة: '+(quoteSelected.kind==='wholesale'?'جملة':'خصم')+' | '+quoteSelected.id:online?(threeRules?'ترحيل مباشر: حتى ثلاثة اصناف مختلفة وجهاز مسلسل واحد. سلة الصنفين المختلطة تحتاج تسعيرة معتمدة.':newRules?'ترحيل مباشر: حتى صنفين عاديين او جهاز واحد. سلة مختلطة مع جهاز تحتاج تسعيرة معتمدة.':'ترحيل مباشر: صنف واحد حاليا. تحديث القواعد مطلوب لتفعيل سلة الصنفين والمرتجعات.'):'عرض وتجهيز سلة فقط. الترحيل غير مفعل لهذا الفرع او الحساب.';
 $('publish').textContent=pending?'اعد نفس المعاملة':'تسجيل فاتورة بيع';
 for(const k of methods)$(k).disabled=!!pending;
 for(const [id,c] of cart){
  const row=e('div'),button=e('button','ازالة');row.className='branch-row';row.append(e('strong',c.p.name));
  if(c.p.trackSerial){
   const label=e('label','الارقام التسلسلية المتاحة'),sel=e('select');sel.multiple=false;sel.add(new Option('اختر الرقم التسلسلي',''));sel.disabled=!!pending||!!quoteSelected;
   for(const value of c.serials){const o=new Option(value,value);o.selected=c.selected.includes(value);sel.add(o);}
   sel.onchange=()=>{c.selected=[...sel.selectedOptions].map(o=>o.value).filter(Boolean);summary();renderQuoteDraft();};label.append(sel);row.append(label);
  }else{
   const label=e('label','الكمية'),input=e('input');input.type='number';input.value=String(c.qty);input.min='1';input.max=String(c.p.qty);input.step='1';input.disabled=!!pending||!!quoteSelected;
   input.oninput=()=>{c.qty=input.valueAsNumber;summary();renderQuoteDraft();};label.append(input);row.append(label);
  }
  button.type='button';button.disabled=!!pending;button.onclick=()=>{if(quoteSelected){cart.clear();quoteSelected=null;$('cash-customer').value='';}else cart.delete(id);renderBasket();renderProducts();};row.append(button);$('basket').append(row);
 }
 summary();renderQuoteDraft();
}
async function loadBranch(id){
 if(!goodBranch(id)||!account||!profile)return;
 const g=++generation;branch=null;refreshMasters();pending=null;quoteSelected=null;state=[];cart=new Map();cashCustomers=[];$('cash-customer').replaceChildren(new Option('بيع مباشر بدون ربط عميل',''));$('cash-customer-field').hidden=true;$('cash-customer-note').hidden=true;wholesaleRates=new Map();wholesaleReady=false;lastQuoteMode=null;for(const k of methods)$(k).value='0';$('workspace').hidden=true;$('receipts').replaceChildren();status('جاري تحميل بيانات المخزون الفعلي…');
 try{
  const b=await getDocFromServer(ref('branches',id));if(!b.exists()||b.data().active!==true)throw Error('الفرع غير متاح.');
  const [inv,catalog,pricing,ready,bundleReady,threeReady]=await Promise.all([
   readAll(col('branches',id,'inventory')),readAll(col('branches',id,'catalog')),
   readAll(b.data().pricing==='independent'?col('branches',id,'priceLists'):col('centralPrices')),availability(id),bundleAvailability(id),threeAvailability(id)
  ]);
  if(generation!==g)return;
  const products=new Map(catalog.map(x=>[x.id,x])),prices=new Map(pricing.map(x=>[x.productId||x.id,x]));
  state=inv.flatMap(i=>{const p=products.get(i.productId),r=prices.get(i.productId);if(!p||p.active===false||!Number.isSafeInteger(i.qty))return [];
   return [{id:i.productId,sku:p.sku,barcode:p.barcode,name:p.name??i.productId,qty:i.qty,costVersion:i.costVersion,trackSerial:p.trackSerial===true,
     price:r?.active===false?null:(Number.isSafeInteger(r?.sellFils)&&r.sellFils>=0&&r.sellFils<=1e9?r.sellFils:null),taxBps:Number.isSafeInteger(r?.taxBps)&&(r?.taxBps)>=0&&(r?.taxBps)<=10000?(r?.taxBps):null}];});
  state.sort((a,b)=>a.name.localeCompare(b.name,'ar'));branch={id,name:b.data().name||id,pricing:b.data().pricing};online=ready;newRules=bundleReady;threeRules=threeReady;refreshMasters();
  try{pending=JSON.parse(localStorage.getItem(key())||'null');}catch{throw Error('تعذر استعادة معرف فاتورة سابقة؛ راجع البيانات قبل تسجيل فاتورة جديدة.');}$('workspace').hidden=false;$('load-receipts').disabled=!(profile.role==='owner'||profile.permissions?.includes('sales.read'));status('مخزون فرع '+(b.data().name||id));renderProducts();renderBasket();await setupQuotes(g);
 }catch(x){if(generation===g)status(x.code==='permission-denied'?'حسابك ما عنده صلاحية مخزون هالفرع.':x.message);}
}

function readHeld(){
 if(!branch||!account)return null;
 try{const raw=localStorage.getItem(holdKey());return raw?JSON.parse(raw):null;}catch{return null;}
}
function updateHeldButtons(){
 const held=readHeld();
 $('hold').disabled=!branch||!account||!postingMember()||!cart.size||(cart.size===2&&[...cart.values()].some(c=>c.p.trackSerial))||!!quoteSelected||!!pending||busy||!!held;
 $('resume').disabled=!held||cart.size>0||!!pending||busy;
 $('discard-held').disabled=!held||!!pending||busy;
 $('held-state').textContent=held?'فاتورة معلقة على هذا الجهاز؛ لا تحجز المخزون ولا تسجل مبيعات.':'';
}
async function finishHeld(held,state){
 if(!held?.id||!branch||held.branch!==branch.id||held.uid!==account.uid)throw Error('المسودة غير مرتبطة بالحساب والفرع الحاليين.');
 const k=holdKey(),path=ref('branches',branch.id,'posDrafts',held.id),uid=account.uid;
 await updateDoc(path,{ownerUid:uid,label:'POS draft',state,updatedAt:serverTimestamp()});
 localStorage.removeItem(k);
}
$('hold').onclick=async()=>{
 if($('hold').disabled)return;const tag=generation,k=holdKey(),uid=account.uid,b=branch.id;
 const held={id:crypto.randomUUID(),uid,branch:b,customerId:$('cash-customer').value||null,items:[...cart.values()].map(c=>({sku:c.p.id,qty:c.qty,serials:c.selected,price:c.p.price,taxBps:c.p.taxBps}))};
 busy=true;renderBasket();renderProducts();
 try{
  localStorage.setItem(k,JSON.stringify(held));
  await setDoc(ref('branches',b,'posDrafts',held.id),{ownerUid:uid,label:'POS draft',state:'held',updatedAt:serverTimestamp()});
  if(tag!==generation)return;cart.clear();$('cash-customer').value='';for(const m of methods)$(m).value='0';status('تم تعليق الفاتورة بدون حجز او خصم اي كمية.');
 }catch(e){try{localStorage.removeItem(k)}catch{}if(tag===generation)status('تعذر حفظ الفاتورة المعلقة، السلة لم تتغير.');}
 finally{busy=false;if(tag===generation){renderBasket();renderProducts();}}
};
$('resume').onclick=async()=>{
 if($('resume').disabled)return;const tag=generation,held=readHeld();if(!held)return;
 busy=true;renderBasket();renderProducts();
 try{
  if(held.uid!==account.uid||held.branch!==branch.id||!Array.isArray(held.items)||held.items.length<1||held.items.length>cartLimit())throw Error('بيانات المسودة غير صالحة.');
  const loaded=new Map();let priceChanged=false;
  for(const x of held.items){
   const p=state.find(p=>p.id===x.sku);
   if(!p||p.qty<1||p.price==null||p.taxBps==null||!Number.isInteger(x.qty)||x.qty<1||x.qty>p.qty||loaded.has(p.id))throw Error('تغير المخزون؛ حدث السلة من الاصناف المتاحة او الغ المسودة.');
   let serials=[];
   if(p.trackSerial){const snap=await getDocsFromServer(query(col('branches',branch.id,'devices'),where('productId','==',p.id),limit(100)));serials=snap.docs.filter(d=>d.data().status==='متوفر').map(d=>d.id);if(!Array.isArray(x.serials)||x.serials.length>1||x.serials.some(s=>!serials.includes(s)))throw Error('الجهاز لم يعد متاحا.');}
   if(tag!==generation)return;
   priceChanged ||= x.price!==p.price||x.taxBps!==p.taxBps;
   loaded.set(p.id,{p,qty:x.qty,serials,selected:p.trackSerial?x.serials:[]});
  }
  if(priceChanged&&!confirm('تغير السعر او الضريبة لبعض الاصناف. هل تريد استئناف السلة بالسعر المعتمد الحالي؟'))return;
  if(([...loaded.values()].filter(c=>c.p.trackSerial).length>1)||(loaded.size===2&&[...loaded.values()].some(c=>c.p.trackSerial)))throw Error('لا يمكن الجمع بين جهاز مسلسل وصنف اخر.');
  if(held.customerId&&!cashCustomers.some(x=>x.id===held.customerId))throw Error('عميل المسودة لم يعد متاحا؛ لا يتم تغيير هويته تلقائيا.');
  await finishHeld(held,'released');if(tag!==generation)return;cart=loaded;$('cash-customer').value=held.customerId??'';status('تم استئناف السلة. ادخل الدفعات ثم راجع الاجمالي.');
 }catch(e){if(tag===generation)status(e.message);}
 finally{busy=false;if(tag===generation){renderBasket();renderProducts();}}
};
$('discard-held').onclick=async()=>{
 if($('discard-held').disabled||!confirm('الغاء الفاتورة المعلقة؟ لن تتغير ارصدة المخزون.'))return;
 const tag=generation;busy=true;renderBasket();renderProducts();
 try{await finishHeld(readHeld(),'cancelled');if(tag===generation)status('تم الغاء الفاتورة المعلقة.');}
 catch(e){if(tag===generation)status('تعذر الغاء المسودة: '+e.message);}
 finally{busy=false;if(tag===generation){renderBasket();renderProducts();}}
};


const quoteReview=()=>profile?.role==='owner'||(profile?.role==='branch_manager'&&profile.permissions?.includes('sales.approve'));
const quoteCollection=()=>col('branches',branch.id,'posPriceQuotes');
const qPath=id=>ref('branches',branch.id,'posPriceQuotes',id);
function cartQuoteLines(){
 return [...cart.values()].map(c=>({sku:c.p.id,qty:c.p.trackSerial?c.selected.length:c.qty,serial:c.p.trackSerial?c.selected[0]??null:null,retailPrice:c.p.price,unitPrice:c.p.price,taxBps:c.p.taxBps}));
}
function quoteForm(){
 const mode=$('quote-kind').value,wholesale=mode==='wholesale';
 $('quote-customer-field').hidden=!wholesale;$('quote-customer').required=wholesale;refreshMasters();
 $('invoice-discount-field').hidden=mode!=='invoice';$('invoice-discount').required=mode==='invoice';
 renderQuoteDraft();
}
function prepareQuote(){
 const mode=$('quote-kind').value,lines=cartQuoteLines();
 if(!lines.length||lines.some((l,i)=>!l.qty||l.qty>[...cart.values()][i].p.qty||([ ...cart.values()][i].p.trackSerial&&!l.serial)))throw Error('حدد الاصناف والكميات والارقام التسلسلية في السلة.');
 return mode==='invoice'?allocateInvoiceDiscount(lines,moneyValue($('invoice-discount').valueAsNumber)):lines.map((l,i)=>({...l,unitPrice:moneyValue($('quote-unit-'+i).valueAsNumber)}));
}
function showQuotePreview(){
 try{
  const lines=prepareQuote();
  if(lines.some(l=>l.unitPrice==null||l.unitPrice<=0||l.unitPrice>l.retailPrice))throw Error('راجع سعر الوحدة النهائي.');
  const subtotal=lines.reduce((n,l)=>n+l.qty*l.unitPrice,0),discount=lines.reduce((n,l)=>n+l.qty*(l.retailPrice-l.unitPrice),0),tax=lines.reduce((n,l)=>n+Math.floor((l.qty*l.unitPrice*l.taxBps+5000)/10000),0);
  $('quote-retail').textContent='الخصم '+money(discount)+' | قبل الضريبة '+money(subtotal)+' | الضريبة '+money(tax)+' | اجمالي الفاتورة '+money(subtotal+tax)+( $('quote-kind').value==='invoice'?' | توزيع سعر الوحدة: '+lines.map(l=>money(l.unitPrice)).join(' / '):'');
 }catch(x){$('quote-retail').textContent=x.message;}
}
function renderQuoteDraft(){
 const mode=$('quote-kind').value,box=$('quote-lines'),old=lastQuoteMode===mode?new Map([...box.querySelectorAll('input')].map(i=>[i.dataset.sku,i.value])):new Map();
 lastQuoteMode=mode;
 box.replaceChildren();
 $('quote-submit').disabled=!cart.size||!!quoteSelected||!!pending||busy;
 for(const [i,l] of cartQuoteLines().entries()){
  const row=e('div'),p=state.find(p=>p.id===l.sku),label=e('label','سعر الوحدة النهائي قبل الضريبة (د.ا)'),input=e('input');
  row.className='branch-row';row.append(e('strong',(p?.name??l.sku)+' | '+l.qty+' وحدة'+(l.serial?' | '+l.serial:'')),e('small','التجزئة '+money(l.retailPrice)+' | ضريبة '+l.taxBps/100+'%'));
  input.id='quote-unit-'+i;input.dataset.sku=l.sku;input.type='number';input.step='0.001';input.min='0.001';input.max=String(l.retailPrice/1000);const rate=wholesaleRates.get(l.sku),suggest=mode==='wholesale'&&matchingWholesaleRate(rate,p)?rate.unitPrice:null;
  input.value=old.get(l.sku)??String((suggest??l.retailPrice)/1000);
  if(mode==='wholesale')row.append(e('small',suggest!=null?'سعر الجملة المقترح: '+money(suggest)+' | قابل للتفاوض عبر الموافقة':rate?.active?'تسعيرة الجملة تحتاج تحديث المالك؛ يمكن طلب سعر مستقل':'لا توجد تسعيرة جملة ثابتة؛ يمكن طلب سعر مستقل'));input.required=mode!=='invoice';input.disabled=mode==='invoice';input.oninput=showQuotePreview;label.hidden=mode==='invoice';label.append(input);row.append(label);box.append(row);
 }
 showQuotePreview();
}
const wpDoc=(kind,id)=>ref('branches',branch.id,kind,id);
function wpEditor(){
 const sku=$('wp-sku').value,p=state.find(x=>x.id===sku),r=wholesaleRates.get(sku),valid=matchingWholesaleRate(r,p);
 $('wp-price').value=r?.active?String(r.unitPrice/1000):'';
 $('wp-save').disabled=!wholesaleReady||!p||p.price==null||p.taxBps==null;
 $('wp-retire').disabled=!wholesaleReady||!r?.active;
 $('wp-history').disabled=!wholesaleReady||!sku;
 $('wp-status').textContent=p?'التجزئة '+money(p.price??0)+' | '+(valid?'سعر جملة فعال: '+money(r.unitPrice):r?.active?'السعر يحتاج تحديث':'لا يوجد سعر فعال')+(p.trackSerial?' | تكلفة الجهاز الفعلية تتحقق عند الترحيل.':''):'الصنف غير فعال او غير موجود.';
 $('wp-versions').replaceChildren();
}
async function loadWholesaleRates(g){
 wholesaleReady=false;wholesaleRates=new Map();
 $('wholesale-policy').hidden=profile?.role!=='owner';
 if(!postingMember()&&!quoteReview())return;
 try{
  const rates=await readAll(col('branches',branch.id,'wholesalePrices'));
  if(g!==generation)return;
  wholesaleRates=new Map(rates.map(x=>[x.sku,x]));wholesaleReady=true;
 }catch(err){if(g===generation)$('wp-status').textContent='تعذر تحميل قائمة الجملة؛ لا تتغير الاسعار. راجع نشر القواعد.';return;}
 if(profile.role==='owner'){
  const previous=$('wp-sku').value;
  const options=new Map(state.filter(p=>p.price!=null&&p.taxBps!=null).map(p=>[p.id,p.name]));
  for(const r of wholesaleRates.values())if(!options.has(r.sku))options.set(r.sku,r.sku+' (غير فعال)');
  $('wp-sku').replaceChildren(new Option('اختر الصنف',''),...[...options].map(([id,name])=>new Option(name,id)));
  if(options.has(previous))$('wp-sku').value=previous;
  wpEditor();
 }
}
async function saveWholesale(active){
 if(!branch||busy||!wholesaleReady||profile?.role!=='owner')return;
 const g=generation,sku=$('wp-sku').value,p=state.find(x=>x.id===sku),version=crypto.randomUUID();
 try{
  const record=wholesaleVersion({product:p,sku,version,unitPrice:active?moneyValue($('wp-price').valueAsNumber):0,active,actor:account.uid,at:serverTimestamp()});
  busy=true;const batch=writeBatch(db);
  batch.set(wpDoc('wholesalePriceVersions',version),record);
  batch.set(wpDoc('wholesalePrices',sku),record);
  await batch.commit();
  if(g===generation){await loadWholesaleRates(g);status(active?'تم حفظ نسخة سعر الجملة دون تغيير التجزئة.':'تم ايقاف سعر الجملة وحفظ سجله.');}
 }catch(x){if(g===generation)$('wp-status').textContent=x.code==='permission-denied'?'لم يحفظ السعر. راجع الحد الادنى للتكلفة والسعر والضريبة الحاليين والصلاحية.':x.message;}
 finally{busy=false;}
}
$('wp-sku').onchange=wpEditor;
$('wp-form').onsubmit=x=>{x.preventDefault();saveWholesale(true);};
$('wp-retire').onclick=()=>{if(confirm('ايقاف اقتراح سعر الجملة لهذا الصنف؟ لا تتغير الفواتير او الاسعار السابقة.'))saveWholesale(false);};
$('wp-refresh').onclick=async()=>{if(branch&&!busy){await loadWholesaleRates(generation);lastQuoteMode=null;renderQuoteDraft();}};
$('wp-history').onclick=async()=>{
 if(!branch||busy||!wholesaleReady||profile?.role!=='owner')return;
 const g=generation,sku=$('wp-sku').value,box=$('wp-versions');
 try{
  box.replaceChildren(e('p','جار تحميل سجل الاسعار…'));
  const rows=await getDocsFromServer(query(col('branches',branch.id,'wholesalePriceVersions'),where('sku','==',sku),limit(100)));
  if(g!==generation||sku!==$('wp-sku').value)return;
  const records=rows.docs.map(x=>x.data()).sort((a,b)=>(b.at?.seconds??0)-(a.at?.seconds??0));
  box.replaceChildren(e('p',records.length?'عرض '+records.length+' نسخة'+(records.length===100?' (حد العرض الحالي)':''):'لا يوجد سجل سابق.'));
  for(const r of records)box.append(e('p',(r.at?.toDate?.().toLocaleString('ar-JO')??'')+' | '+(r.active?money(r.unitPrice):'موقوف')+' | '+r.version));
 }catch(x){if(g===generation)box.replaceChildren(e('p','تعذر تحميل السجل.'));}
};
async function setupQuotes(g){
 $('quote-panel').hidden=!postingMember()&&!quoteReview();$('quote-create').hidden=!online;
 $('quote-list').replaceChildren();wholesaleCustomers=[];
 $('quote-customer').replaceChildren(new Option('اختر عميل الجملة',''));
 if((online||quoteReview())&&(profile.role==='owner'||profile.permissions?.includes('customer.read'))){
  try{
   const rows=await readAll(col('branches',branch.id,'crmContacts'));
   if(g!==generation)return;
   cashCustomers=rows.filter(c=>c.archived===false);
   $('cash-customer').replaceChildren(new Option('بيع مباشر بدون ربط عميل',''),...cashCustomers.map(c=>new Option(c.displayName,c.id)));
   $('cash-customer-field').hidden=!online;$('cash-customer-note').hidden=true;
   if(pending?.customerId){if(!cashCustomers.some(c=>c.id===pending.customerId))$('cash-customer').append(new Option('عميل العملية السابقة',pending.customerId));$('cash-customer').value=pending.customerId;}
   wholesaleCustomers=rows.filter(c=>c.wholesale===true&&!c.archived);$('quote-customer').append(...wholesaleCustomers.map(c=>new Option(c.displayName,c.id)));
  }catch(x){if(g!==generation)return;$('cash-customer-note').hidden=false;$('cash-customer-note').textContent='تعذر جلب العملاء. لا يمكن ربط عميل جديد قبل تحديث المصدر.';}
 }
 $('cash-customer').disabled=!!pending||!online;refreshMasters();
 await loadWholesaleRates(g);if(g!==generation)return;lastQuoteMode=null;quoteForm();
}
$('quote-kind').onchange=quoteForm;$('invoice-discount').oninput=showQuotePreview;
$('quote-create').onsubmit=async ev=>{
 ev.preventDefault();if(!branch||!online||busy||pending||quoteSelected)return;
 const g=generation,allocation=$('quote-kind').value,kind=allocation==='wholesale'?'wholesale':'discount',customerId=kind==='wholesale'?$('quote-customer').value:null,reason=$('quote-reason').value;
 try{
  const lines=prepareQuote();
  if(kind==='wholesale'&&!wholesaleCustomers.some(c=>c.id===customerId))throw Error('اختر عميل جملة معتمد.');
  const q=quoteBasket(lines,{kind,allocation,customerId,reason,actor:account.uid,at:serverTimestamp()});
  busy=true;await setDoc(qPath(crypto.randomUUID()),q);
  if(g===generation){cart.clear();$('quote-lines').replaceChildren();$('quote-reason').value='';renderBasket();renderProducts();status('تم ارسال طلب اعتماد السلة.');}
 }catch(x){if(g===generation)status('تعذر حفظ طلب السعر: '+x.message);}
 finally{busy=false;if(g===generation){renderBasket();renderProducts();await refreshQuotes();}}
};
async function refreshQuotes(){
 if(!branch||busy)return;
 const g=generation,list=$('quote-list');list.replaceChildren(e('p','جار تحميل الطلبات…'));
 try{
  const rows=await getDocsFromServer(query(quoteCollection(),...(quoteReview()?[]:[where('actor','==',account.uid)]),limit(100)));
  if(g!==generation)return;list.replaceChildren();if(!rows.size)list.append(e('p','لا توجد طلبات تسعير.'));
  for(const shot of rows.docs){
   const q={...shot.data(),id:shot.id},lines=quoteLines(q),row=e('div');row.className='branch-row';
   const customer=wholesaleCustomers.find(c=>c.id===q.customerId);
   row.append(e('strong',(q.kind==='wholesale'?'جملة':q.allocation==='invoice'?'خصم فاتورة':'خصم اصناف')+' | '+q.status));
   for(const l of lines)row.append(e('p',(state.find(p=>p.id===l.sku)?.name??l.sku)+' | '+l.qty+' وحدة | التجزئة '+money(l.retailPrice)+' | المعتمد '+money(l.unitPrice)+' | ضريبة '+l.taxBps/100+'%'+(l.serial?' | '+l.serial:'')+(q.kind==='wholesale'&&matchingWholesaleRate(wholesaleRates.get(l.sku),state.find(p=>p.id===l.sku))?' | سعر القائمة الحالي '+money(wholesaleRates.get(l.sku).unitPrice):'')));
   row.append(e('p',q.reason+(q.customerId?' | عميل الجملة: '+(customer?.displayName??q.customerId):'')+' | مرجع: '+q.id));
   const fresh=()=>lines.every(l=>{const p=state.find(p=>p.id===l.sku);return p&&p.price===l.retailPrice&&p.taxBps===l.taxBps&&p.trackSerial===(l.serial!==null)&&p.qty>=l.qty;});
   if(q.status==='pending'&&quoteReview()&&q.actor!==account.uid){
    for(const [decision,label] of [['approved','اعتماد السعر المحدد'],['rejected','رفض السعر']]){
     const btn=e('button',label);btn.type='button';btn.onclick=async()=>{
      if(busy||g!==generation)return;const reason=prompt('سبب القرار (اجباري)');if(!reason?.trim()||reason.length>300)return;
      if(decision==='approved'&&!fresh()){status('السعر او المخزون تغير. لا تعتمد الطلب القديم.');return;}
      busy=true;try{await updateDoc(qPath(q.id),{status:decision,decidedBy:account.uid,decidedAt:serverTimestamp(),decisionReason:reason.trim()});status('تم حفظ القرار.');}
      catch(x){status(x.message);}finally{busy=false;if(g===generation)await refreshQuotes();}
     };row.append(btn);
    }
   }
   if(q.status==='approved'&&q.actor===account.uid&&online){
    const btn=e('button','استخدام السعر المعتمد للبيع');btn.type='button';btn.onclick=async()=>{
     if(g!==generation||busy||pending||cart.size){status('افرغ السلة قبل تطبيق السعر المعتمد.');return;}
     try{
      const prior=await getDocFromServer(ref('branches',branch.id,'salesReceipts',q.id));
      if(g!==generation)return;
      if(prior.exists()){status('هذه الفاتورة مسجلة مسبقا.');return showReceipt(q.id);}
      if(!fresh()){status('السعر او المخزون تغير. يلزم طلب جديد.');return;}
      const prepared=new Map();
      for(const l of lines){const p=state.find(p=>p.id===l.sku);
       if(l.serial){const unit=(await getDocFromServer(ref('branches',branch.id,'devices',l.serial))).data();if(unit?.status!=='متوفر'||unit.productId!==l.sku)throw Error('الجهاز لم يعد متاحا.');}
       if(g!==generation)return;
       prepared.set(l.sku,{p:{...p,price:l.unitPrice},qty:l.qty,serials:l.serial?[l.serial]:[],selected:l.serial?[l.serial]:[]});
      }
      if(prepared.size>cartLimit())throw Error('القواعد المنشورة لا تدعم حجم هذه السلة حاليا.');
      if(quoteSelected?.kind==='wholesale'&&q.kind!=='wholesale')$('cash-customer').value='';quoteSelected=q;cart=prepared;if(q.kind==='wholesale'&&q.customerId){$('cash-customer').value=q.customerId;$('cash-customer').disabled=true;}
      for(const k of methods)$(k).value='0';renderBasket();renderProducts();status('السعر المعتمد في السلة. ادخل الدفعات وسجل الفاتورة.');
     }catch(x){status(x.message);}
    };row.append(btn);
   }
   list.append(row);
  }
 }catch(x){if(g===generation)list.replaceChildren(e('p','تعذر تحميل طلبات التسعير: '+x.message));}
}
$('quote-refresh').onclick=refreshQuotes;
const receiptNumber=n=>Number.isSafeInteger(n)?String(n):'—';
const receiptMoney=n=>Number.isSafeInteger(n)?money(n):'—';
const receiptFormats=['spark-v1','spark-v2','spark-v3','spark-credit-v1','spark-exchange-v1'];
function child(parent,tag,t,cls){const n=e(tag,t);if(cls)n.className=cls;parent.append(n);return n;}
function sumLine(parent,label,value,cls){const d=child(parent,'div',null,cls);child(d,'dt',label);child(d,'dd',value);}
async function showReceipt(id){
 if(!branch||!account||!(/^[A-Za-z0-9_.-]{1,128}$/.test(id))||['.','..'].includes(id))return;
 const g=generation,b=branch;
 try{
  const snap=await getDocFromServer(ref('branches',b.id,'salesReceipts',id));if(g!==generation)return;
  const r=snap.data();if(!r||!receiptFormats.includes(r.format)||!Number.isSafeInteger(r.total))throw Error('الفاتورة غير متاحة.');
  const lines=r.format==='spark-v3'?[r.a,r.b,r.c]:r.format==='spark-v2'?[r.a,r.b]:[r];if(lines.some(l=>!l||!Number.isSafeInteger(l.qty)||!Number.isSafeInteger(l.total)||!Number.isSafeInteger(l.tax)))throw Error('تفاصيل الفاتورة غير مكتملة.');
  const sheet=e('div');sheet.className='ci-sheet';const head=child(sheet,'div',null,'ci-head'),mark=child(head,'div',null,'ci-ident');const logo=child(mark,'img',null,'ci-receipt-logo');logo.src=new URL('../assets/catch-mobile-logo.jpeg',import.meta.url).href;logo.alt='CATCH Mobile';const ident=child(mark,'div');child(ident,'strong','CATCH MOBILE','ci-name');child(ident,'small',b.name,'ci-caption');
  if(profile.role==='owner'||profile.permissions?.includes('customer.read')){try{const link=(await getDocFromServer(ref('branches',b.id,'saleCustomerLinks',id))).data();if(g!==generation)return;if(link){const c=cashCustomers.find(x=>x.id===link.customerId);child(head,'p','العميل: '+(c?.displayName??link.customerId),'ci-sub');}}catch{/* No identity inferred from a failed read. */}}
  const doc=child(head,'div',null,'ci-doc');child(doc,'h2','فاتورة بيع');child(doc,'span','#'+receiptNumber(r.number),'ci-ref');
  const main=child(sheet,'div',null,'ci-main'),meta=child(main,'dl',null,'ci-meta');for(const [k,v] of [['الفرع',b.name],['التاريخ',r.at?.toDate?.().toLocaleString('ar-JO',{timeZone:'Asia/Amman'})||'—'],['المرجع',id]])sumLine(meta,k,v);
  const wrap=child(main,'div',null,'ci-table-wrap'),table=child(wrap,'table',null,'ci-table'),thead=child(table,'thead'),tr=child(thead,'tr');for(const x of ['الصنف','الكمية','سعر الوحدة','الضريبة','الاجمالي'])child(tr,'th',x);
  const body=child(table,'tbody');for(const l of lines){const row=child(body,'tr'),first=child(row,'td'),p=state.find(x=>x.id===l.sku);child(first,'strong',p?.name||l.sku,'ci-item');if(l.serial)child(first,'small','Serial: '+l.serial,'ci-sub');for(const x of [l.qty,receiptMoney(l.unitPrice),receiptMoney(l.tax),receiptMoney(l.total)])child(row,'td',x,'ci-num');}
  const bottom=child(main,'div',null,'ci-bottom'),st=child(bottom,'div',null,'ci-status'),sums=child(bottom,'dl',null,'ci-sums');const paid=methods.reduce((n,k)=>n+(Number.isSafeInteger(r.paid?.[k])?r.paid[k]:0),0),credit=r.format==='spark-exchange-v1'&&Number.isSafeInteger(r.tradeCredit)?r.tradeCredit:0,remaining=r.total-paid-credit;
  child(st,'span',remaining>0?'رصيد مستحق':'مدفوع','ci-pill');child(st,'p','سجل بيع داخلي صادر من CATCH.');
  if(r.format==='spark-exchange-v1')child(st,'p','الجهاز المستلم '+r.inSku+' | '+r.inImei);
  sumLine(sums,'القيمة قبل الضريبة',receiptMoney(lines.reduce((n,l)=>n+l.total-l.tax,0)));sumLine(sums,'الضريبة',receiptMoney(lines.reduce((n,l)=>n+l.tax,0)));sumLine(sums,'الاجمالي',receiptMoney(r.total),'ci-grand');for(const [k,label] of [['cash','نقد'],['card','بطاقة'],['cliq','CliQ']])if(r.paid?.[k])sumLine(sums,label,receiptMoney(r.paid[k]));if(credit)sumLine(sums,'قيمة الجهاز المستلم',receiptMoney(credit));sumLine(sums,'المتبقي عند اصدار الفاتورة',receiptMoney(remaining),'ci-due');
  $('receipt-sheet').replaceChildren(sheet);if(!$('receipt-dialog').open)$('receipt-dialog').showModal();
 }catch(e){if(g===generation)status('تعذر عرض الفاتورة: '+e.message);}
}
$('close-receipt').onclick=()=>$('receipt-dialog').close();
function printLoadedReceipt(format){
 const sheet=$('receipt-sheet').querySelector('.ci-sheet'),g=generation;
 if(!sheet||!$('receipt-dialog').open||!account)return;
 const buttons=[$('print-receipt'),$('thermal-receipt')];buttons.forEach(b=>b.disabled=true);
 printReceiptDocument(sheet,{format,title:'CATCH receipt',current:()=>g===generation&&!!account&&$('receipt-dialog').open&&$('receipt-sheet').contains(sheet)})
  .catch(e=>status(e.message)).finally(()=>buttons.forEach(b=>b.disabled=false));
}
$('print-receipt').onclick=()=>printLoadedReceipt('a4');$('thermal-receipt').onclick=()=>printLoadedReceipt('thermal');
$('load-receipts').onclick=async()=>{
 if(!branch||!account||$('load-receipts').disabled)return;
 const g=generation,b=branch.id;const target=$('receipts');$('load-receipts').disabled=true;target.replaceChildren(e('p','جاري تحميل الفواتير…'));
 try{const snap=await getDocsFromServer(query(col('branches',b,'salesReceipts'),orderBy('at','desc'),limit(25)));if(g!==generation)return;target.replaceChildren();
  if(!snap.size)target.append(e('p','لا توجد فواتير مسجلة لهذا الفرع.'));
  for(const d of snap.docs){const r=d.data(),row=e('div'),button=e('button','عرض وطباعة');row.className='receipt-row';button.type='button';button.onclick=()=>showReceipt(d.id);row.append(e('strong','فاتورة '+receiptNumber(r.number)),e('span',receiptMoney(r.total)),e('small',r.at?.toDate?.().toLocaleString('ar-JO',{timeZone:'Asia/Amman'})||'—'),button);if(['spark-v1','spark-v2','spark-v3'].includes(r.format)){const a=e('a','مرتجع');a.href='./returns.html?branch='+encodeURIComponent(b)+'&receipt='+encodeURIComponent(d.id);row.append(a);}target.append(row);}
 }catch(e){if(g===generation)target.replaceChildren(e('p','تعذر قراءة الفواتير لهذا الفرع.'));}finally{if(g===generation)$('load-receipts').disabled=false;}
};

$('branch-form').onsubmit=x=>{x.preventDefault();if(!busy)loadBranch($('branch').value);};
$('search').oninput=renderProducts;
$('search').onkeydown=e=>{if(e.key!=='Enter'||busy||pending||quoteSelected)return;e.preventDefault();const v=e.currentTarget.value.trim().toLocaleLowerCase();if(!v)return;const hits=state.filter(p=>[p.id,p.sku,p.barcode].some(x=>String(x??'').toLocaleLowerCase()===v));if(hits.length===1){const p=hits[0];if(p.qty<=0||p.price==null||p.taxBps==null||(!cart.has(p.id)&&(cart.size>=cartLimit()||p.trackSerial&&[...cart.values()].some(x=>x.p.trackSerial)))){status('الصنف غير قابل للاضافة حاليا.');return;}if(cart.has(p.id)&&!p.trackSerial){const c=cart.get(p.id);if(c.qty>=Math.min(p.qty,999)){status('وصلت للكمية المتاحة.');return;}c.qty++;renderBasket();renderProducts();}else add(p);e.currentTarget.value='';renderProducts();}else status(hits.length?'الباركود غير فريد، اختر الصنف من النتائج.':'لا يوجد باركود او SKU مطابق.');};
for(const k of methods)$(k).oninput=summary;
$('checkout').onsubmit=async x=>{
 x.preventDefault();if(busy||!branch||!account||$('publish').disabled)return;
 const mayReadCustomer=profile.role==='owner'||profile.permissions?.includes('customer.read');
 const selectedCustomer=mayReadCustomer?(quoteSelected?.kind==='wholesale'?quoteSelected.customerId:($('cash-customer').value||null)):null;
 if(!pending&&selectedCustomer&&!cashCustomers.some(c=>c.id===selectedCustomer)){status('عميل الفاتورة غير فعال او غير متاح.');return;}
 const g=generation,k=key(),s=summary(),draft=pending??{id:quoteSelected?.id??crypto.randomUUID(),...(quoteSelected?{approvedQuote:true,pricingQuote:['basket-v1','basket-v2'].includes(quoteSelected.version)}:{}),branch:branch.id,pricing:branch.pricing,lines:s.lines,payments:s.paid,...(selectedCustomer?{customerId:selectedCustomer}:{})};
 try{localStorage.setItem(k,JSON.stringify(draft));}catch{status('تعذر حفظ معرف المعاملة؛ لم ترسل الفاتورة.');return;}
 pending=draft;busy=true;renderBasket();renderProducts();
 try{
  const result=await postSparkBranchSale(db,account.uid,draft);
  if(result.id!==draft.id||!Number.isInteger(result.number))throw Error('المعاملة غير مؤكدة؛ اعد نفس العملية.');
  localStorage.removeItem(k);if(generation===g){pending=null;cart.clear();await loadBranch(draft.branch);status('تم تسجيل فاتورة '+result.number+' بقيمة '+money(result.total)+' | المعرف: '+result.id); const view=e('button','عرض وطباعة الفاتورة');view.type='button';view.onclick=()=>showReceipt(draft.id);$('status').append(' ',view);const a=e('a','فتح مرتجع لهذه الفاتورة');a.href='./returns.html?branch='+encodeURIComponent(draft.branch)+'&receipt='+encodeURIComponent(result.id);$('status').append(' ',a);}
 }catch(error){
  if(error.definite){localStorage.removeItem(k);if(generation===g)pending=null;}
  if(draft.approvedQuote&&error.code==='permission-denied'){
   try{
    const confirmed=await getDocFromServer(ref('branches',draft.branch,'salesReceipts',draft.id));
    if(!confirmed.exists()){
     localStorage.removeItem(k);
     if(generation===g){pending=null;quoteSelected=null;cart.clear();$('cash-customer').value='';status('لم تسجل الفاتورة. السعر المعتمد لم يعد صالحا او الصلاحية غير متاحة؛ اطلب تسعيرة جديدة او راجع المدير.');}
     return;
    }
   }catch(x){/* unknown outcome: preserve pending transaction ID */}
  }
  if(generation===g)status(error.code==='permission-denied'?'لم تتأكد الفاتورة. راجع نشر القواعد وتفعيل الفرع والسعر والتكلفة ثم حدث المخزون.':error.message);
 }
 finally{busy=false;if(branch){renderBasket();renderProducts();}}
};
$('login').onclick=()=>signInWithPopup(auth,provider).catch(x=>status(x.message));
$('logout').onclick=()=>{if(!busy)signOut(auth);};
onAuthStateChanged(auth,async u=>{
 const g=++generation;account=u;branch=null;profile=null;refreshMasters();pending=null;$('receipts').replaceChildren();if($('receipt-dialog').open)$('receipt-dialog').close();$('receipt-sheet').replaceChildren();$('workspace').hidden=true;$('branch-form').hidden=true;$('login').hidden=!!u;$('logout').hidden=!u;
 if(!u){status('سجل الدخول بحساب Google مصرح.');return;}
 try{
  const m=(await getDocFromServer(doc(db,'members',u.uid))).data();if(g!==generation)return;profile=m;
  if(profile?.active!==true)throw Error('الحساب غير مفعل.');
  const rows=SINGLE_BRANCH_MODE?[await getDocFromServer(ref('branches',STORE_BRANCH_ID)).then(r=>({...r.data(),id:r.id}))]:profile.role==='owner'?await readAll(col('branches')):await Promise.all((Array.isArray(profile.branchIds)?profile.branchIds:[]).filter(goodBranch).map(async id=>{
   const r=await getDocFromServer(ref('branches',id));return {...r.data(),id};
  }));
  if(g!==generation)return;
  const allowed=visibleStoreRows(rows.filter(r=>r.active&&goodBranch(r.id)));
  $('branch').replaceChildren(...allowed.map(r=>new Option(r.name||r.id,r.id)));
  if(!allowed.length){status('ما في فرع فعلي فعال لهذا الحساب. الفرع التجريبي منفصل.');return;}
  if(SINGLE_BRANCH_MODE){bindStoreField($('branch'));await loadBranch(STORE_BRANCH_ID);}else{$('branch-form').hidden=false;status('اختر الفرع.');}
 }catch(x){if(g===generation)status(x.message);}
});
