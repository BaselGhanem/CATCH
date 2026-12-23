import {SINGLE_BRANCH_MODE,STORE_BRANCH_ID,visibleStoreRows,bindStoreField,verifyStoreBranch,storeRoleLabel} from '../single-branch.mjs?v=single1';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {getFirestore,doc,getDocFromServer,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {readQuote,requestCredit,postCredit} from './credit-store.mjs';
const app=initializeApp({apiKey:'AIzaSyAkLxyX9UOCk7AwwMdGiZ8ITiR_rKrFfmA',authDomain:'catch-262b5.firebaseapp.com',projectId:'catch-262b5',appId:'1:596446097181:web:d54fac69ddafa0d9273bf4'}),auth=getAuth(app),db=getFirestore(app),google=new GoogleAuthProvider();
const $=id=>document.getElementById(id),val=id=>$(id).value.trim(),status=t=>$('status').textContent=t;
const path=(b,k,id)=>doc(db,'erp','catchmobile','branches',b,k,id);
const safe=s=>typeof s==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(s)&&!['.','..'].includes(s);
const branchOk=b=>/^[A-Za-z0-9_-]{1,40}$/.test(b)&&!b.startsWith('pos-test-');
const jod=n=>(n/1000).toFixed(3)+' د.ا';
const amount=k=>{const n=$(k).valueAsNumber;return Number.isFinite(n)&&n>=0&&Math.abs(n*1000-Math.round(n*1000))<1e-5?Math.round(n*1000):NaN;};
const date=new Intl.DateTimeFormat('ar-JO',{timeZone:'Asia/Amman',dateStyle:'medium'});
let account=null,profile=null,quote=null,opened=null,busy=false,epoch=0;
function reset(){quote=null;opened=null;$('plan').hidden=true;$('decision').hidden=true;$('execute').hidden=true;$('detail').textContent='';}
async function work(fn){
 if(busy||!account||profile?.active!==true)return;busy=true;const g=epoch;const list=[...document.querySelectorAll('button')];list.forEach(n=>n.disabled=true);
 try{await fn(()=>g===epoch);}catch(e){if(g===epoch)status(e.code==='permission-denied'?'القواعد او صلاحية الفرع لا تسمح بهالعملية. ما تغيرت الذمم او المخزون.':e.message);}
 finally{busy=false;list.forEach(n=>n.disabled=false);}
}
$('login').onclick=()=>signInWithPopup(auth,google).catch(e=>status(e.message));$('logout').onclick=()=>signOut(auth);$('branch').oninput=reset;
onAuthStateChanged(auth,async u=>{
 const g=++epoch;account=u;profile=null;reset();$('workspace').hidden=true;$('login').hidden=!!u;$('logout').hidden=!u;
 if(!u){status('سجل الدخول بحساب Google مصرح.');return;}
 try{const m=(await getDocFromServer(doc(db,'members',u.uid))).data();if(g!==epoch)return;if(m?.active!==true)throw Error('الحساب غير مفعل.');
  if(SINGLE_BRANCH_MODE){const b=await verifyStoreBranch(db,doc,getDocFromServer,m);if(g!==epoch)return;bindStoreField($('branch'),b);}profile=m;$('workspace').hidden=false;status(SINGLE_BRANCH_MODE?'اختار الصنف او افتح طلب سابق.':'اختار الفرع والصنف او افتح طلب سابق.');
 }catch(e){if(g===epoch)status(e.message);}
});
$('quote').onsubmit=e=>{e.preventDefault();work(async current=>{
 const b=val('branch'),sku=val('sku');if(!branchOk(b)||!safe(sku))throw Error('راجع الفرع والصنف.');
 const p=await readQuote(db,b,sku);if(!current()||val('branch')!==b)return;
 quote={b,...p};$('qty').max=String(Math.min(999,p.available));$('plan').hidden=false;status(p.name+' | متاح '+p.available+' | '+jod(p.unitPrice)+' قبل الضريبة');
});};
$('plan').onsubmit=e=>{e.preventDefault();work(async current=>{
 if(!quote||val('branch')!==quote.b||val('sku')!==quote.sku)throw Error('حمل الصنف مرة ثانية.');
 const dateStr=val('due');
 if(!/^\d{4}-\d\d-\d\d$/.test(dateStr))throw Error('حدد تاريخ اول دفعة.');
 const id=crypto.randomUUID(),firstDue=new Date(dateStr+'T12:00:00+03:00');
 await requestCredit(db,quote.b,account.uid,id,{customerId:val('customer'),sku:quote.sku,qty:$('qty').valueAsNumber,
 unitPrice:quote.unitPrice,taxBps:quote.taxBps,cash:amount('cash'),card:amount('card'),cliq:amount('cliq'),months:$('months').valueAsNumber,firstDue});
 if(current()){$('rid').value=id;$('plan').hidden=true;status('تم تسجيل طلب الخطة: '+id);}
});};
async function open(b,id,current){
 const [p,a]=await Promise.all(['creditIntents','operationRequests'].map(k=>getDocFromServer(path(b,k,id))));
 if(!current()||val('branch')!==b)return;
 const x=p.data(),review=a.data();
 if(!x||review?.kind!=='installment_plan'||review.reference!==id)throw Error('معرف الطلب غير موجود او غير مرتبط بخطة.');
 opened={b,id,x,review};
 const min=Math.floor(x.principal/x.months), remainder=x.principal%x.months;
 $('detail').textContent='عميل '+x.customerId+' | صنف '+x.sku+' × '+x.qty+' | دفعة '+jod(x.cash+x.card+x.cliq)+' | ذمة '+jod(x.principal)+' | '+x.months+' دفعة | اول استحقاق '+date.format(x.firstDue.toDate())+' | قيمة الدفعة '+jod(min)+(remainder?' وفرق '+jod(remainder)+' يضاف على الدفعة الاخيرة':'')+' | '+({pending:'بانتظار المراجعة',approved:'معتمد',rejected:'مرفوض',cancelled:'ملغى'}[review.status]||'');
 const reviewer=profile.role==='owner'||(profile.role==='branch_manager'&&profile.permissions?.includes('sales.approve'));
 $('decision').hidden=!(reviewer&&review.actor!==account.uid&&review.status==='pending');
 $('execute').hidden=!(review.actor===account.uid&&review.status==='approved');
}
$('find').onsubmit=e=>{e.preventDefault();work(async current=>{
 const b=val('branch'),id=val('rid');if(!branchOk(b)||!safe(id))throw Error('راجع رمز الفرع ومعرف الطلب.');
 opened=null;$('decision').hidden=true;$('execute').hidden=true;await open(b,id,current);
});};
$('decision').onsubmit=e=>{e.preventDefault();const change=e.submitter?.value;work(async current=>{
 if(!opened||opened.b!==val('branch')||!['approved','rejected'].includes(change))return;
 const {b,id}=opened,reason=val('why'),uid=account.uid;
 if(!reason)throw Error('اكتب سبب القرار.');
 await runTransaction(db,async tx=>{
  const ref=path(b,'operationRequests',id),r=(await tx.get(ref)).data();
  if(r?.status!=='pending'||r.actor===uid)throw Error('الطلب غير قابل للمراجعة.');
  tx.update(ref,{status:change,decidedBy:uid,decidedAt:serverTimestamp(),decisionReason:reason});
 });
 if(current()){await open(b,id,current);status('تم تسجيل القرار. ما تسجلت الفاتورة لسه.');}
});};
$('execute').onclick=()=>work(async current=>{
 if(!opened||opened.b!==val('branch'))return;
 const p=await postCredit(db,opened.b,account.uid,opened.id);
 if(current()){$('execute').hidden=true;status('تم تسجيل فاتورة '+p.number+'، الذمة '+jod(p.principal)+'. لم يتم تحويل او تحصيل اي مبلغ.');}
});
