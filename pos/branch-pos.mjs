import {postSparkBranchSale} from './branch-spark-store.mjs';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,onAuthStateChanged,signOut} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {getFirestore,doc,collection,query,where,limit,orderBy,documentId,startAfter,getDocFromServer,getDocsFromServer} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
const app=initializeApp({apiKey:'AIzaSyAkLxyX9UOCk7AwwMdGiZ8ITiR_rKrFfmA',authDomain:'catch-262b5.firebaseapp.com',projectId:'catch-262b5',appId:'1:596446097181:web:d54fac69ddafa0d9273bf4'}),auth=getAuth(app),db=getFirestore(app);
const provider=new GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});
const $=id=>document.getElementById(id), e=(tag,txt)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=txt;return n;};
const methods=['cash','card','cliq'],money=n=>(n/1000).toFixed(3)+' د.ا';
let account=null,profile=null,branch=null,state=[],cart=new Map(),generation=0,pending=null,busy=false,online=false,newRules=false;
const status=t=>$('status').textContent=t;
const root=['erp','catchmobile'],col=(...p)=>collection(db,...root,...p),ref=(...p)=>doc(db,...root,...p);
const goodBranch=s=>/^[A-Za-z0-9_-]{1,40}$/.test(s)&&s!=='.'&&s!=='..'&&!s.startsWith('pos-test-');
const postingMember=()=>profile?.role==='owner'||(profile?.role==='cashier'&&['branch.read','inventory.read','sales.write','finance.write'].every(k=>profile.permissions?.includes(k)));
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
function renderProducts(){
 const search=$('search').value.trim().toLocaleLowerCase();
 const rows=state.filter(p=>!search||[p.id,p.sku,p.barcode,p.name].some(v=>String(v??'').toLocaleLowerCase().includes(search)));
 const out=$('products');
 if(!rows.length){out.replaceChildren(e('p',state.length?'ما في نتائج لهالبحث.':'ما في مخزون فعلي محمل لهالفرع.'));return;}
 out.replaceChildren(e('p','عرض '+Math.min(30,rows.length)+' من '+rows.length+' نتيجة. استخدم البحث لتضييقها.'));
 for(const p of rows.slice(0,30)){
  const row=e('div'),btn=e('button','اضف للسلة');row.className='branch-row';
  const valid=p.qty>0&&p.price!=null&&p.taxBps!=null;
  btn.type='button';btn.disabled=!valid||!!pending||busy||(cart.size>=(newRules?2:1)&&!cart.has(p.id))||(cart.size>0&&!cart.has(p.id)&&(p.trackSerial||[...cart.values()].some(x=>x.p.trackSerial)));btn.onclick=()=>add(p);
  row.append(e('strong',p.name),e('small',[p.sku||p.id,'متاح '+p.qty,p.price==null?'بدون سعر معتمد':money(p.price),p.taxBps==null?'الضريبة غير محددة':null].filter(Boolean).join(' | ')),btn);out.append(row);
 }
}
async function add(p){
 if(!branch||busy||pending)return;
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
 let total=0,valid=cart.size>0&&cart.size<=(newRules?2:1);const used=new Set();
 for(const c of cart.values()){
  const qty=c.p.trackSerial?c.selected.length:c.qty;
  if(!Number.isInteger(qty)||qty<1||qty>c.p.qty||qty>999||(c.p.trackSerial&&qty!==1)||c.selected.some(s=>{if(used.has(s))return true;used.add(s);return false;})){valid=false;continue;}
  const base=qty*c.p.price;total+=base+Math.floor((base*c.p.taxBps+5000)/10000);
 }
 if(used.size>30||!Number.isSafeInteger(total)||total<=0||total>1e9)valid=false;
 const paid=Object.fromEntries(methods.map(k=>[k,moneyValue($(k).valueAsNumber)]));
 const sum=Object.values(paid).includes(null)?null:Object.values(paid).reduce((a,b)=>a+b,0);
 $('due').textContent='الاجمالي شامل الضريبة: '+money(total)+(sum==null?'':' | المدفوع: '+money(sum));
 $('publish').disabled=busy||!online||!postingMember()||(!pending&&(!valid||sum!==total));
 return {valid,total,paid,lines:[...cart.values()].map(c=>({sku:c.p.id,qty:c.p.trackSerial?c.selected.length:c.qty,serials:c.selected,expectedPrice:c.p.price,expectedTaxBps:c.p.taxBps}))};
}
function renderBasket(){
 $('basket').replaceChildren();
 $('posting-note').textContent=pending?'في فاتورة غير مؤكدة؛ اعد نفس المعاملة قبل اضافة فاتورة جديدة.':online?(newRules?'ترحيل مباشر: حتى صنفين من كميات المخزون، او جهاز واحد برقم تسلسلي.':'ترحيل مباشر: صنف واحد حاليا. تحديث القواعد مطلوب لتفعيل سلة الصنفين والمرتجعات.'):'عرض وتجهيز سلة فقط. الترحيل غير مفعل لهذا الفرع او الحساب.';
 $('publish').textContent=pending?'اعد نفس المعاملة':'تسجيل فاتورة بيع';
 for(const k of methods)$(k).disabled=!!pending;
 for(const [id,c] of cart){
  const row=e('div'),button=e('button','ازالة');row.className='branch-row';row.append(e('strong',c.p.name));
  if(c.p.trackSerial){
   const label=e('label','الارقام التسلسلية المتاحة'),sel=e('select');sel.multiple=false;sel.add(new Option('اختر الرقم التسلسلي',''));sel.disabled=!!pending;
   for(const value of c.serials){const o=new Option(value,value);o.selected=c.selected.includes(value);sel.add(o);}
   sel.onchange=()=>{c.selected=[...sel.selectedOptions].map(o=>o.value).filter(Boolean);summary();};label.append(sel);row.append(label);
  }else{
   const label=e('label','الكمية'),input=e('input');input.type='number';input.value=String(c.qty);input.min='1';input.max=String(c.p.qty);input.step='1';input.disabled=!!pending;
   input.oninput=()=>{c.qty=input.valueAsNumber;summary();};label.append(input);row.append(label);
  }
  button.type='button';button.disabled=!!pending;button.onclick=()=>{cart.delete(id);renderBasket();renderProducts();};row.append(button);$('basket').append(row);
 }
 summary();
}
async function loadBranch(id){
 if(!goodBranch(id)||!account||!profile)return;
 const g=++generation;branch=null;pending=null;state=[];cart=new Map();$('workspace').hidden=true;status('جاري تحميل بيانات المخزون الفعلي…');
 try{
  const b=await getDocFromServer(ref('branches',id));if(!b.exists()||b.data().active!==true)throw Error('الفرع غير متاح.');
  const [inv,catalog,pricing,ready,bundleReady]=await Promise.all([
   readAll(col('branches',id,'inventory')),readAll(col('branches',id,'catalog')),
   readAll(b.data().pricing==='independent'?col('branches',id,'priceLists'):col('centralPrices')),availability()
  ]);
  if(generation!==g)return;
  const products=new Map(catalog.map(x=>[x.id,x])),prices=new Map(pricing.map(x=>[x.productId||x.id,x]));
  state=inv.flatMap(i=>{const p=products.get(i.productId),r=prices.get(i.productId);if(!p||p.active===false||!Number.isSafeInteger(i.qty))return [];
   return [{id:i.productId,sku:p.sku,barcode:p.barcode,name:p.name??i.productId,qty:i.qty,trackSerial:p.trackSerial===true,
     price:r?.active===false?null:(Number.isSafeInteger(r?.sellFils)&&r.sellFils>=0&&r.sellFils<=1e9?r.sellFils:null),taxBps:Number.isSafeInteger(r?.taxBps)&&(r?.taxBps)>=0&&(r?.taxBps)<=10000?(r?.taxBps):null}];});
  state.sort((a,b)=>a.name.localeCompare(b.name,'ar'));branch={id,pricing:b.data().pricing};online=ready;newRules=bundleReady;
  pending=JSON.parse(localStorage.getItem(key())||'null');$('workspace').hidden=false;status('مخزون فرع '+(b.data().name||id));renderProducts();renderBasket();
 }catch(x){if(generation===g)status(x.code==='permission-denied'?'حسابك ما عنده صلاحية مخزون هالفرع.':x.message);}
}
$('branch-form').onsubmit=x=>{x.preventDefault();if(!busy)loadBranch($('branch').value);};
$('search').oninput=renderProducts;
for(const k of methods)$(k).oninput=summary;
$('checkout').onsubmit=async x=>{
 x.preventDefault();if(busy||!branch||!account||$('publish').disabled)return;
 const g=generation,k=key(),s=summary(),draft=pending??{id:crypto.randomUUID(),branch:branch.id,pricing:branch.pricing,lines:s.lines,payments:s.paid};
 try{localStorage.setItem(k,JSON.stringify(draft));}catch{status('تعذر حفظ معرف المعاملة؛ لم ترسل الفاتورة.');return;}
 pending=draft;busy=true;renderBasket();renderProducts();
 try{
  const result=await postSparkBranchSale(db,account.uid,draft);
  if(result.id!==draft.id||!Number.isInteger(result.number))throw Error('المعاملة غير مؤكدة؛ اعد نفس العملية.');
  localStorage.removeItem(k);if(generation===g){pending=null;cart.clear();await loadBranch(draft.branch);status('تم تسجيل فاتورة '+result.number+' بقيمة '+money(result.total)+' | المعرف: '+result.id); const a=e('a','فتح مرتجع لهذه الفاتورة');a.href='./returns.html?branch='+encodeURIComponent(draft.branch)+'&receipt='+encodeURIComponent(result.id);$('status').append(' ',a);}
 }catch(error){
  if(error.definite){localStorage.removeItem(k);if(generation===g)pending=null;}
  if(generation===g)status(error.code==='permission-denied'?'لم تتأكد الفاتورة. راجع نشر القواعد وتفعيل الفرع والسعر والتكلفة ثم حدث المخزون.':error.message);
 }
 finally{busy=false;if(branch){renderBasket();renderProducts();}}
};
$('login').onclick=()=>signInWithPopup(auth,provider).catch(x=>status(x.message));
$('logout').onclick=()=>{if(!busy)signOut(auth);};
onAuthStateChanged(auth,async u=>{
 const g=++generation;account=u;branch=null;profile=null;pending=null;$('workspace').hidden=true;$('branch-form').hidden=true;$('login').hidden=!!u;$('logout').hidden=!u;
 if(!u){status('سجل الدخول بحساب Google مصرح.');return;}
 try{
  const m=(await getDocFromServer(doc(db,'members',u.uid))).data();if(g!==generation)return;profile=m;
  if(profile?.active!==true)throw Error('الحساب غير مفعل.');
  const rows=profile.role==='owner'?await readAll(col('branches')):await Promise.all((Array.isArray(profile.branchIds)?profile.branchIds:[]).filter(goodBranch).map(async id=>{
   const r=await getDocFromServer(ref('branches',id));return {...r.data(),id};
  }));
  if(g!==generation)return;
  const allowed=rows.filter(r=>r.active&&goodBranch(r.id));
  $('branch').replaceChildren(...allowed.map(r=>new Option(r.name||r.id,r.id)));
  if(!allowed.length){status('ما في فرع فعلي فعال لهذا الحساب. الفرع التجريبي منفصل.');return;}
  $('branch-form').hidden=false;status('اختر الفرع.');
 }catch(x){if(g===generation)status(x.message);}
});
