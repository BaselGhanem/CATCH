import {postedReturnReceipt,printReceiptDocument} from '../shared/receipt-print.mjs?v=print2';
import {SINGLE_BRANCH_MODE,STORE_BRANCH_ID,visibleStoreRows,bindStoreField,verifyStoreBranch,storeRoleLabel} from '../single-branch.mjs?v=single1';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {getFirestore,doc,getDocFromServer,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {requestBranchReturn,postBranchReturn,branchReceipt,returnLines} from './branch-return-store.mjs?v=basket3';
const app=initializeApp({apiKey:'AIzaSyAkLxyX9UOCk7AwwMdGiZ8ITiR_rKrFfmA',authDomain:'catch-262b5.firebaseapp.com',projectId:'catch-262b5',appId:'1:596446097181:web:d54fac69ddafa0d9273bf4'}),auth=getAuth(app),db=getFirestore(app);
const provider=new GoogleAuthProvider();
const $=id=>document.getElementById(id),status=t=>$('status').textContent=t,money=n=>(n/1000).toFixed(3)+' د.ا';
const ref=(b,...p)=>doc(db,'erp','catchmobile','branches',b,...p);
const f=id=>$(id).value.trim();
let account=null,profile=null,sale=null,opened=null,busy=false,epoch=0;
const safe=s=>typeof s==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(s)&&!['.','..'].includes(s);
const bOk=b=>/^[A-Za-z0-9_-]{1,40}$/.test(b)&&!b.startsWith('pos-test-');
const actor=()=>account?.uid;
function reset(){
 sale=null;opened=null;$('request').hidden=true;$('decision').hidden=true;$('post').hidden=true;$('details').replaceChildren();
}
async function work(fn){
 if(busy||!account||profile?.active!==true)return;busy=true;const token=epoch;
 const buttons=[...document.querySelectorAll('button')];buttons.forEach(x=>x.disabled=true);
 try{await fn(()=>epoch===token);}
 catch(e){if(epoch===token)status(e.code==='permission-denied'?'العملية مرفوضة. راجع صلاحية الحساب والقواعد المنشورة.':e.message);}
 finally{busy=false;buttons.forEach(x=>x.disabled=false);}
}
$('login').onclick=()=>signInWithPopup(auth,provider).catch(e=>status(e.message));
$('logout').onclick=()=>signOut(auth);
$('branch').oninput=reset;
const params=new URLSearchParams(location.search);
$('branch').value=params.get('branch')||'';$('sale').value=params.get('receipt')||'';
onAuthStateChanged(auth,async u=>{
 const token=++epoch;reset();account=u;profile=null;$('workspace').hidden=true;$('login').hidden=!!u;$('logout').hidden=!u;
 if(!u){status('سجل الدخول بحساب Google مصرح.');return;}
 try{const m=(await getDocFromServer(doc(db,'members',u.uid))).data();if(epoch!==token)return;
  if(m?.active!==true)throw Error('الحساب غير مفعل.');
  if(SINGLE_BRANCH_MODE){if(params.has('branch')&&params.get('branch')!==STORE_BRANCH_ID)throw Error('هذه الفاتورة ليست ضمن المحل الحالي.');const b=await verifyStoreBranch(db,doc,getDocFromServer,m);if(epoch!==token)return;bindStoreField($('branch'),b);}profile=m;$('workspace').hidden=false;status(SINGLE_BRANCH_MODE?'ادخل معرف الفاتورة او معرف الطلب.':'ادخل رمز الفرع ومعرف الفاتورة او معرف الطلب.');
 }catch(e){if(epoch===token)status(e.message);}
});
$('find').onsubmit=e=>{e.preventDefault();work(async current=>{
 const b=f('branch'),id=f('sale');if(!bOk(b)||!safe(id))throw Error('راجع رمز الفرع ومعرف الفاتورة.');
 const r=await branchReceipt(db,b,id);if(!current()||b!==f('branch'))return;
 $('sku').replaceChildren(...returnLines(r).map(l=>new Option(l.sku+' | مباع '+l.qty,l.sku)));
 sale={b,r};$('request').hidden=false;status('فاتورة '+r.number+' | '+money(r.total));
});};
$('request').onsubmit=e=>{e.preventDefault();work(async current=>{
 if(!sale||sale.b!==f('branch'))throw Error('افتح الفاتورة اولا.');
 const id=crypto.randomUUID();
 await requestBranchReturn(db,sale.b,actor(),id,{saleId:sale.r.id,sku:f('sku'),qty:$('qty').valueAsNumber,condition:f('condition'),reason:f('reason')});
 if(!current())return;$('rid').value=id;$('request').hidden=true;status('تم ارسال طلب المرتجع للمراجعة. معرف الطلب: '+id);
});};
async function openRequest(b,id,current){
 const [a,i]=await Promise.all(['operationRequests','returnIntents'].map(k=>getDocFromServer(ref(b,k,id))));
 if(!current()||f('branch')!==b)return;
 const d=a.data(),x=i.data();
 if(!d||!x||d.kind!=='sale_return'||d.reference!==id)throw Error('ما في طلب مرتجع بهذا المعرف.');
 if(Object.hasOwn(x,'refundDue'))throw Error('هذا طلب عكس ذمة. افتحه من سند دفعة الاقساط لعرض المبلغ الملغى والصرف قبل الاعتماد.');
 opened={b,id,d,x};
 $('details').textContent=['فاتورة '+x.saleId,'الصنف '+x.sku,'الكمية '+x.qty,x.condition==='damaged'?'تالف':'صالح للبيع','السبب: '+x.reason,'حالة الطلب: '+({pending:'بانتظار المراجعة',approved:'معتمد',rejected:'مرفوض',cancelled:'ملغى'}[d.status]||d.status)].join(' | ');
 const reviewer=profile.role==='owner'||(profile.role==='branch_manager'&&profile.permissions?.includes('sales.approve'));
 $('decision').hidden=!(reviewer&&d.actor!==actor()&&d.status==='pending');
 $('post').hidden=!(d.status==='approved'&&(profile.role==='owner'||d.actor===actor()));
 if(d.status==='approved'){
  let posted;try{posted=await getDocFromServer(ref(b,'approvedReturns',id));}catch(err){if(err?.code==='permission-denied'){if(current()&&opened?.id===id){$('details').append(document.createElement('br'),document.createTextNode('السند غير متاح للطباعة من هذا الحساب.'));}return;}throw err;}
  if(!current()||f('branch')!==b||opened?.id!==id)return;
  if(posted.exists()){
   const r=posted.data();if(r.saleId!==x.saleId||r.sku!==x.sku||r.qty!==x.qty||r.condition!==x.condition)throw Error('تعذر مطابقة السند المسجل.');
   $('post').hidden=true;
   $('details').append(document.createElement('br'),document.createTextNode('المرتجع مسجل | '+money(r.total)));
   for(const [format,label] of [['a4','طباعة سند المرتجع A4 / PDF'],['thermal','طباعة حرارية (اختر 80mm)']]){
    const btn=document.createElement('button');btn.type='button';btn.textContent=label;
    btn.onclick=()=>work(async still=>{const fresh=(await getDocFromServer(ref(b,'approvedReturns',id))).data();if(!still()||opened?.id!==id||f('branch')!==b||!fresh||fresh.saleId!==x.saleId||fresh.sku!==x.sku||fresh.qty!==x.qty||fresh.condition!==x.condition)throw Error('تعذر مطابقة السند المسجل.');await printReceiptDocument(postedReturnReceipt(b,id,fresh),{format,title:'CATCH return '+id,current:()=>still()&&opened?.id===id&&f('branch')===b});});
    $('details').append(btn);
   }
  }
 }
}
$('open').onsubmit=e=>{e.preventDefault();work(async current=>{
 const b=f('branch'),id=f('rid');if(!bOk(b)||!safe(id))throw Error('راجع رمز الفرع ومعرف الطلب.');
 opened=null;$('decision').hidden=true;$('post').hidden=true;$('details').replaceChildren();await openRequest(b,id,current);
});};
$('decision').onsubmit=e=>{e.preventDefault();const action=e.submitter?.value;work(async current=>{
 if(!opened||opened.b!==f('branch')||!['approved','rejected'].includes(action))return;
 const {b,id}=opened, reason=f('why'),uid=actor();if(!reason)throw Error('اكتب سبب القرار.');
 await runTransaction(db,async tx=>{
  const path=ref(b,'operationRequests',id),snap=await tx.get(path),d=snap.data();
  if(d?.status!=='pending'||d.actor===uid)throw Error('الطلب مش قابل للاعتماد من هالحساب.');
  tx.update(path,{status:action,decidedBy:uid,decidedAt:serverTimestamp(),decisionReason:reason});
 });
 if(current()){await openRequest(b,id,current);status('تم تسجيل القرار. لم يتغير المخزون.');}
});};
$('post').onclick=()=>work(async current=>{
 if(!opened||opened.b!==f('branch'))return;const {b,id}=opened;
 const r=await postBranchReturn(db,b,actor(),id);
 if(current()){await openRequest(b,id,current);status('المرتجع مسجل بقيمة '+money(r.total)+'. لم يتم تحويل مبلغ.');}
});
