import {SINGLE_BRANCH_MODE,STORE_BRANCH_ID,visibleStoreRows,bindStoreField,verifyStoreBranch,storeRoleLabel} from '../single-branch.mjs?v=single1';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {getFirestore,doc,getDocFromServer,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
const app=initializeApp({apiKey:'AIzaSyAkLxyX9UOCk7AwwMdGiZ8ITiR_rKrFfmA',authDomain:'catch-262b5.firebaseapp.com',projectId:'catch-262b5',appId:'1:596446097181:web:d54fac69ddafa0d9273bf4'}),auth=getAuth(app),db=getFirestore(app),google=new GoogleAuthProvider();
const $=id=>document.getElementById(id),text=id=>$(id).value.trim(),number=id=>$(id).valueAsNumber,status=t=>$('status').textContent=t;
const ref=(b,...p)=>doc(db,'erp','catchmobile','branches',b,...p);
const branchOk=b=>/^[A-Za-z0-9_-]{1,40}$/.test(b)&&!b.startsWith('pos-test-'),skuOk=s=>/^[A-Z0-9_-]{1,70}$/.test(s);
const convert=(n,m)=>Number.isFinite(n)&&n>=0&&Math.abs(n*m-Math.round(n*m))<1e-5?Math.round(n*m):NaN;
let who=null,busy=false,ticket=0;
async function work(fn){
 if(!who||busy)return;busy=true;const token=ticket;const bars=[...document.querySelectorAll('button')];bars.forEach(b=>b.disabled=true);
 try{await fn(who,()=>ticket===token);}catch(e){if(ticket===token)status(e.code==='permission-denied'?'العملية غير مسموحة. راجع القواعد والفرع والتسعير المستقل، ولا تعدل مستندات قديمة.':e.message);}finally{busy=false;bars.forEach(b=>b.disabled=false);}
}
$('login').onclick=()=>signInWithPopup(auth,google).catch(e=>status(e.message));$('logout').onclick=()=>signOut(auth);
onAuthStateChanged(auth,async u=>{
 const token=++ticket;who=null;$('workspace').hidden=true;$('login').hidden=!!u;$('logout').hidden=!u;
 if(!u){status('سجل الدخول بحساب المالك.');return;}
 try{const m=(await getDocFromServer(doc(db,'members',u.uid))).data();if(token!==ticket)return;
  if(m?.role!=='owner'||m.active!==true)throw Error('التحكم بالرصيد الافتتاحي للمالك فقط.');
  if(SINGLE_BRANCH_MODE){const b=await verifyStoreBranch(db,doc,getDocFromServer,m);if(token!==ticket)return;bindStoreField($('branch'),b);}who=u.uid;$('workspace').hidden=false;status('الاضافة ما بتستبدل اي صنف موجود.');
 }catch(e){if(token===ticket)status(e.message);}
});
$('opening').onsubmit=e=>{e.preventDefault();work(async(uid,current)=>{
 const b=text('branch'),sku=text('sku').toUpperCase(),name=text('name'),barcode=text('barcode'),qty=number('qty');
 const sellFils=convert(number('price'),1000),costFils=convert(number('cost'),1000),taxBps=convert(number('tax'),100);
 if(!branchOk(b)||!skuOk(sku)||!name||!Number.isInteger(qty)||qty<0||qty>99999||!Number.isSafeInteger(sellFils)||sellFils<1||sellFils>1e9||
  !Number.isSafeInteger(costFils)||costFils>sellFils||!Number.isInteger(taxBps)||taxBps<0||taxBps>10000)throw Error('راجع الفرع وSKU والكمية والتسعير والضريبة.');
 const record=ref(b,'openingRecords',sku);
 await runTransaction(db,async tx=>{
  const row=await tx.get(record);
  if(row.exists()){
   const old=row.data();if(Object.entries({name,barcode,qty,sellFils,costFils,taxBps,actor:uid}).every(([k,v])=>old[k]===v))return;
   throw Error('للصنف رصيد افتتاحي سابق. ما تم استبداله.');
  }
  const now=serverTimestamp();
  tx.set(record,{name,barcode,qty,sellFils,costFils,taxBps,actor:uid,at:now});
  tx.set(ref(b,'catalog',sku),{productId:sku,sku,name,barcode,trackSerial:false,active:true,openedAt:now});
  tx.set(ref(b,'inventory',sku),{productId:sku,qty,costVersion:sku,openedAt:now});
  tx.set(ref(b,'priceLists',sku),{productId:sku,sellFils,taxBps,active:true,openedAt:now});
  tx.set(ref(b,'costVersions',sku),{productId:sku,costFils,openedAt:now});
 });
 if(current()){$('opening-sku').value=sku;status('تم حفظ الرصيد الافتتاحي للصنف '+sku+' بدون تفعيل البيع.');}
});};
$('enable').onsubmit=e=>{e.preventDefault();work(async(uid,current)=>{
 const b=text('branch'),sku=text('opening-sku').toUpperCase(),enabled=text('enabled')==='on';
 if(!branchOk(b)||!skuOk(sku))throw Error('راجع رمز الفرع وSKU.');
 await runTransaction(db,async tx=>{
  const target=ref(b,'settings','pos'),x=await tx.get(target);
  const record={enabled,openingSku:sku,updatedBy:uid,updatedAt:serverTimestamp()};
  if(x.exists())tx.update(target,record);else tx.set(target,record);
 });
 if(current())status(enabled?'تم تفعيل تسجيل البيع للفرع.':'تم ايقاف تسجيل البيع للفرع.');
});};