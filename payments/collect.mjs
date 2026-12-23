import {SINGLE_BRANCH_MODE,STORE_BRANCH_ID,visibleStoreRows,bindStoreField,verifyStoreBranch,storeRoleLabel} from '../single-branch.mjs?v=single1';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {getFirestore,doc,getDocFromServer,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
const app=initializeApp({apiKey:'AIzaSyAkLxyX9UOCk7AwwMdGiZ8ITiR_rKrFfmA',authDomain:'catch-262b5.firebaseapp.com',projectId:'catch-262b5',appId:'1:596446097181:web:d54fac69ddafa0d9273bf4'}),auth=getAuth(app),db=getFirestore(app),google=new GoogleAuthProvider();
const $=x=>document.getElementById(x), say=x=>$('status').textContent=x, money=n=>(n/1000).toFixed(3)+' د.ا';
const safe=s=>/^[A-Za-z0-9_.-]{1,128}$/.test(s)&&s!=='.'&&s!=='..';
const path=(b,k,id)=>doc(db,'erp','catchmobile','branches',b,k,id);
const fmt=new Intl.DateTimeFormat('ar-JO',{timeZone:'UTC',dateStyle:'medium'});
let user=null,active=null,busy=false,rev=0;
function setBusy(x){busy=x;for(const id of ['open','save','logout'])$(id).disabled=x;}
async function work(fn){if(busy||!user)return;setBusy(true);const version=rev;try{await fn(version);}catch(e){if(version===rev)say(e.code==='permission-denied'?'الصلاحية غير متاحة او القواعد بحاجة للنشر.':e.message);}finally{setBusy(false);}}
const key=(b,id,uid)=>['catch.installment.pending',b,id,uid].join(':');
function due(first,i){
 const date=first.toDate(),month=date.getUTCMonth()+i,year=date.getUTCFullYear(),day=date.getUTCDate();
 const end=new Date(Date.UTC(year,month+1,0)).getUTCDate();
 return new Date(Date.UTC(year,month,Math.min(day,end)));
}
async function lookup(b,id,version){
 const [s,x]=await Promise.all(['installmentSchedules','installmentBalances'].map(k=>getDocFromServer(path(b,k,id))));
 if(version!==rev)return;
 const p=s.data(),paid=x.data()?.paid??0;
 if(!p||p.receiptId!==id||!Number.isSafeInteger(p.principal)||!Number.isInteger(p.months)||p.months<1||p.months>36||p.principal<p.months||!Number.isSafeInteger(paid)||paid<0||paid>p.principal||!p.firstDue?.toDate)throw Error('ما في خطة سليمة لهذا المرجع.');
 active={b,id,p,paid};
 const stored=localStorage.getItem(key(b,id,user.uid)), pending=stored?JSON.parse(stored):null;
 $('detail').textContent='اصل الذمة '+money(p.principal)+' | مدفوع '+money(paid)+' | متبقي '+money(p.principal-paid);
 $('schedule').replaceChildren();const regular=Math.floor(p.principal/p.months);let balance=paid;
 for(let i=0;i<p.months;i++){
  const expected=regular+(i===p.months-1?p.principal%p.months:0),allocated=Math.min(balance,expected);balance-=allocated;
  const li=document.createElement('li');li.textContent=fmt.format(due(p.firstDue,i))+' | قيمة القسط '+money(expected)+' | متبقي '+money(expected-allocated);$('schedule').append(li);
 }
 $('payment').hidden=!pending&&paid===p.principal;$('save').textContent=pending?'اعد نفس سند الدفع':'سجل المبلغ المستلم';
 $('amount').disabled=!!pending;$('method').disabled=!!pending;
 if(pending){$('amount').value=(pending.amount/1000).toFixed(3);$('method').value=pending.method;}else{$('amount').value='';}
}
$('search').onsubmit=e=>{e.preventDefault();work(async version=>{
 const b=$('branch').value.trim(),id=$('plan').value.trim();
 active=null;$('payment').hidden=true;$('detail').textContent='';$('schedule').replaceChildren();
 if(!/^[A-Za-z0-9_-]{1,40}$/.test(b)||b.startsWith('pos-test-')||!safe(id))throw Error('راجع الفرع ورقم مرجع الخطة.');
 await lookup(b,id,version);
});};
$('payment').onsubmit=e=>{e.preventDefault();work(async version=>{
 if(!active||$('branch').value.trim()!==active.b||$('plan').value.trim()!==active.id)return;
 const {b,id}=active,uid=user.uid,k=key(b,id,uid);
 const remembered=localStorage.getItem(k);
 let d;
 if(remembered)d=JSON.parse(remembered);
 else{
  const n=$('amount').valueAsNumber,amount=Math.round(n*1000),method=$('method').value;
  if(!Number.isSafeInteger(amount)||amount<1||amount>active.p.principal-active.paid||Math.abs(n*1000-amount)>1e-5)throw Error('ادخل دفعة صحيحة لا تتجاوز المتبقي.');
  d={id:crypto.randomUUID(),amount,method};localStorage.setItem(k,JSON.stringify(d));
 }
 $('amount').disabled=true;$('method').disabled=true;$('save').textContent='اعد نفس سند الدفع';
 const fresh=await runTransaction(db,async tx=>{
  const payment=path(b,'installmentPayments',d.id),tally=path(b,'installmentBalances',id);
  const old=await tx.get(payment);
  if(old.exists()){
   const x=old.data();if(x.planId!==id||x.actor!==uid||x.amount!==d.amount||x.method!==d.method)throw Error('معرف السند مسجل بتفاصيل ثانية.');
   return false;
  }
  const [plan,ledger]=await Promise.all([tx.get(path(b,'installmentSchedules',id)),tx.get(tally)]);
  const p=plan.data(), paid=ledger.data()?.paid??0, after=paid+d.amount;
  if(!p||p.state!=='open'||!Number.isSafeInteger(after)||after>p.principal)throw Error('الدفعة تجاوزت الرصيد الحالي او الخطة غير متاحة.');
  const at=serverTimestamp();
  tx.set(payment,{planId:id,method:d.method,amount:d.amount,actor:uid,at});
  tx.set(tally,{paid:after,lastPaymentId:d.id,at});return true;
 });
 localStorage.removeItem(k);
 if(version!==rev)return;
 say((fresh?'تم تسجيل السند: ':'السند مسجل مسبقا: ')+d.id+' | لم يتم تحويل اي مبلغ.');
 await lookup(b,id,version);
});};
$('login').onclick=()=>signInWithPopup(auth,google).catch(e=>say(e.message));$('logout').onclick=()=>{if(!busy)signOut(auth);};
onAuthStateChanged(auth,async u=>{const stamp=++rev;user=u;active=null;$('login').hidden=!!u;$('logout').hidden=!u;$('workspace').hidden=true;$('payment').hidden=true;$('schedule').replaceChildren();$('detail').textContent='';if(!u){say('سجل دخول Google بحساب مصرح.');return;}try{if(SINGLE_BRANCH_MODE){const m=(await getDocFromServer(doc(db,'members',u.uid))).data();const b=await verifyStoreBranch(db,doc,getDocFromServer,m);if(stamp!==rev)return;bindStoreField($('branch'),b);}if(stamp!==rev)return;$('workspace').hidden=false;say('ادخل مرجع خطة مرحّلة وحقيقية.');}catch(e){if(stamp===rev)say(e.message);}});
