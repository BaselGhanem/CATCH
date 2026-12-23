import {mountInlineMaster} from '../shared/inline-master.mjs?v=delivery2';
import {SINGLE_BRANCH_MODE,STORE_BRANCH_ID,visibleStoreRows,bindStoreField,verifyStoreBranch,storeRoleLabel} from '../single-branch.mjs?v=single1';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {getFirestore,doc,collection,getDocFromServer,getDocsFromServer,query,orderBy,startAt,endAt,limit,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {readQuote,requestCredit,postCredit} from './credit-store.mjs?v=credit-price1';
import {termsOf,dueDate} from './installment-model.mjs?v=advanced1';
const app=initializeApp({apiKey:'AIzaSyAkLxyX9UOCk7AwwMdGiZ8ITiR_rKrFfmA',authDomain:'catch-262b5.firebaseapp.com',projectId:'catch-262b5',appId:'1:596446097181:web:d54fac69ddafa0d9273bf4'}),auth=getAuth(app),db=getFirestore(app),google=new GoogleAuthProvider();
const $=id=>document.getElementById(id),val=id=>$(id).value.trim(),status=t=>$('status').textContent=t;
const path=(b,k,id)=>doc(db,'erp','catchmobile','branches',b,k,id);
const safe=s=>typeof s==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(s)&&!['.','..'].includes(s);
const branchOk=b=>/^[A-Za-z0-9_-]{1,40}$/.test(b)&&!b.startsWith('pos-test-');
const jod=n=>(n/1000).toFixed(3)+' د.ا';
const amount=k=>{const n=$(k).valueAsNumber;return Number.isFinite(n)&&n>=0&&Math.abs(n*1000-Math.round(n*1000))<1e-5?Math.round(n*1000):NaN;};
let account=null,profile=null,quote=null,opened=null,busy=false,epoch=0,branchPricing=null;
 const masterContext=()=>({uid:account?.uid,branch:val('branch'),member:profile,pricing:branchPricing});
 const masters=[
  mountInlineMaster({db,field:$('customer'),kind:'customer',context:masterContext,isBusy:()=>busy,onSelect:x=>{$('customer-status').textContent=x.displayName;preview();}}),
  mountInlineMaster({db,field:$('sku'),kind:'item',context:masterContext,isBusy:()=>busy,onSelect:x=>{if(x.stock?.qty===0)status('تم تعريف '+x.id+' برصيد صفر. يلزم استلام فعلي قبل البيع.');}})
 ];const refreshMasters=()=>masters.forEach(m=>m.refresh());
function displaySchedule(node,terms){node.replaceChildren(...terms.map((x,i)=>{const li=document.createElement('li');li.textContent=(i+1)+'. '+x.date+' | '+jod(x.amount);return li;}));}
function customRows(){
 const custom=val('schedule-mode')==='custom',count=$('months').valueAsNumber;
 $('months').max=custom?'6':'36';if(custom&&count>6)$('months').value='6';
 $('custom-terms').hidden=!custom;$('first-due-field').hidden=custom;$('due').disabled=custom;$('due').required=!custom;
 const container=$('custom-terms'),requested=$('months').valueAsNumber,n=custom&&Number.isInteger(requested)&&requested>=1&&requested<=6?requested:0;
 while(container.children.length>n)container.lastElementChild.remove();
 if(custom&&Number.isInteger(n)&&n>=1&&n<=6)while(container.children.length<n){
  const i=container.children.length,box=document.createElement('fieldset'),legend=document.createElement('legend');legend.textContent='القسط '+(i+1);box.append(legend);
  for(const [label,type] of [['تاريخ الاستحقاق','date'],['مبلغ القسط بالدينار','number']]){
   const l=document.createElement('label'),input=document.createElement('input');l.textContent=label;input.type=type;input.required=true;if(type==='number'){input.min='0.001';input.step='0.001';}l.append(input);box.append(l);
  }container.append(box);
 }
}
function pricingFields(reset=false){
 const special=val('price-kind')!=='retail';$('special-price-fields').hidden=!special;
 for(const id of ['special-price','price-reason']){$(id).disabled=!special;$(id).required=special;if(reset)$(id).value='';}
 if(quote){$('retail-price').textContent='السعر الاعتيادي للوحدة: '+jod(quote.unitPrice)+' | ضريبة '+quote.taxBps/100+'%';$('special-price').max=((quote.unitPrice-1)/1000).toFixed(3);}
}
function enteredTerms(){
 const qty=$('qty').valueAsNumber,cash=amount('cash'),card=amount('card'),cliq=amount('cliq'),months=$('months').valueAsNumber;
 const kind=val('price-kind'),special=kind!=='retail',unitPrice=special?amount('special-price'):quote.unitPrice;
 const pricing=special?{priceKind:kind,retailPrice:quote.unitPrice,pricingReason:val('price-reason')}:{};
 if(special&&(!['discount','wholesale'].includes(kind)||!Number.isSafeInteger(unitPrice)||unitPrice<1||unitPrice>=quote.unitPrice||!pricing.pricingReason))throw Error('ادخل سعرا خاصا اقل من السعر الاعتيادي وسبب طلبه.');
 const tax=Math.floor((qty*unitPrice*quote.taxBps+5000)/10000),total=unitPrice*qty+tax,principal=total-cash-card-cliq;
 if(!Number.isInteger(qty)||qty<1||qty>Math.min(quote.available,999)||![cash,card,cliq].every(Number.isSafeInteger)||!Number.isSafeInteger(principal)||principal<months)throw Error('راجع مبلغ الدفعة الاولى والكمية.');
 const custom=val('schedule-mode')==='custom';
 const entries=custom?Array.from($('custom-terms').children).map(box=>{const [date,m]=box.querySelectorAll('input');const n=m.valueAsNumber,fils=Math.round(n*1000);if(!Number.isFinite(n)||Math.abs(n*1000-fils)>1e-5)throw Error('ادخل قيمة كل قسط بثلاث منازل عشرية او اقل.');return {due:dueDate(date.value),amount:fils};}):null;
 const firstDue=custom?entries[0]?.due:dueDate(val('due'));
 if(!firstDue||firstDue<=new Date())throw Error('موعد الاستحقاق الاول يجب ان يكون لاحقا.');
 const terms={qty,cash,card,cliq,principal,months,firstDue,...(custom?{custom:entries}:{})};termsOf(terms);return {...terms,total,unitPrice,tax,...pricing};
}
function preview(){
 if(!quote)return;try{const x=enteredTerms();$('plan-summary').textContent='سعر الوحدة '+jod(x.unitPrice)+' | وفر قبل الضريبة '+jod((quote.unitPrice-x.unitPrice)*x.qty)+' | الضريبة '+jod(x.tax)+' | الفاتورة '+jod(x.total)+' | الدفعة الاولى '+jod(x.cash+x.card+x.cliq)+' | المتبقي '+jod(x.principal);displaySchedule($('plan-preview'),termsOf(x));}catch(e){$('plan-summary').textContent=e.message;$('plan-preview').replaceChildren();}
}
$('plan').addEventListener('input',e=>{if(['months','schedule-mode'].includes(e.target.id))customRows();if(e.target.id==='price-kind')pricingFields();preview();});
$('find-customer').onclick=()=>work(async current=>{
 const b=val('branch'),q=val('customer-search');if(!q||!branchOk(b))throw Error('ادخل بداية اسم العميل.');
 const snap=await getDocsFromServer(query(collection(db,'erp','catchmobile','branches',b,'crmContacts'),orderBy('displayName'),startAt(q),endAt(q+'\uf8ff'),limit(50)));
 if(!current()||b!==val('branch'))return;$('customers').replaceChildren();const live=snap.docs.filter(r=>r.data().archived===false);
 for(const r of live){const o=document.createElement('option');o.value=r.id;o.label=r.data().displayName;$('customers').append(o);}
 if(live.length===1)$('customer').value=live[0].id;$('customer-status').textContent=live.length?'اختر المعرف من القائمة. النتائج '+live.length:'لا توجد مطابقة فعالة.';
});
function reset(){quote=null;opened=null;$('plan').hidden=true;$('decision').hidden=true;$('execute').hidden=true;$('detail').textContent='';$('approved-terms').replaceChildren();$('customers').replaceChildren();$('customer').value='';$('customer-status').textContent='';}
async function work(fn){
 if(busy||!account||profile?.active!==true)return;busy=true;const g=epoch;const list=[...document.querySelectorAll('button')];list.forEach(n=>n.disabled=true);
 try{await fn(()=>g===epoch);}catch(e){if(g===epoch)status(e.code==='permission-denied'?'القواعد او صلاحية الفرع لا تسمح بهالعملية. ما تغيرت الذمم او المخزون.':e.message);}
 finally{busy=false;list.forEach(n=>n.disabled=false);}
}
$('login').onclick=()=>signInWithPopup(auth,google).catch(e=>status(e.message));$('logout').onclick=()=>signOut(auth);$('branch').oninput=reset;
onAuthStateChanged(auth,async u=>{
 const g=++epoch;account=u;profile=null;branchPricing=null;refreshMasters();reset();$('workspace').hidden=true;$('login').hidden=!!u;$('logout').hidden=!u;
 if(!u){status('سجل الدخول بحساب Google مصرح.');return;}
 try{const m=(await getDocFromServer(doc(db,'members',u.uid))).data();if(g!==epoch)return;if(m?.active!==true)throw Error('الحساب غير مفعل.');
  if(SINGLE_BRANCH_MODE){const b=await verifyStoreBranch(db,doc,getDocFromServer,m);if(g!==epoch)return;bindStoreField($('branch'),b);branchPricing=(await getDocFromServer(doc(db,'erp','catchmobile','branches',b))).data()?.pricing;if(g!==epoch)return;}profile=m;refreshMasters();$('workspace').hidden=false;status(SINGLE_BRANCH_MODE?'اختار الصنف او افتح طلب سابق.':'اختار الفرع والصنف او افتح طلب سابق.');
 }catch(e){if(g===epoch)status(e.message);}
});
$('quote').onsubmit=e=>{e.preventDefault();work(async current=>{
 const b=val('branch'),sku=val('sku');if(!branchOk(b)||!safe(sku))throw Error('راجع الفرع والصنف.');
 const p=await readQuote(db,b,sku);if(!current()||val('branch')!==b)return;
 quote={b,...p};$('qty').max=String(Math.min(999,p.available));$('plan').hidden=false;$('price-kind').value='retail';pricingFields(true);customRows();preview();status(p.name+' | متاح '+p.available+' | '+jod(p.unitPrice)+' قبل الضريبة');
});};
$('plan').onsubmit=e=>{e.preventDefault();work(async current=>{
 if(!quote||val('branch')!==quote.b||val('sku')!==quote.sku)throw Error('حمل الصنف مرة ثانية.');
 const id=crypto.randomUUID(),terms=enteredTerms();
 await requestCredit(db,quote.b,account.uid,id,{customerId:val('customer'),sku:quote.sku,unitPrice:quote.unitPrice,taxBps:quote.taxBps,...terms});
 if(current()){$('rid').value=id;$('plan').hidden=true;status('تم تسجيل طلب الخطة: '+id);}
});};
async function open(b,id,current){
 const [p,a]=await Promise.all(['creditIntents','operationRequests'].map(k=>getDocFromServer(path(b,k,id))));
 if(!current()||val('branch')!==b)return;
 const x=p.data(),review=a.data();
 if(!x||review?.kind!=='installment_plan'||review.reference!==id)throw Error('معرف الطلب غير موجود او غير مرتبط بخطة.');
 opened={b,id,x,review};
 const list=termsOf(x);
 $('detail').textContent='عميل '+x.customerId+' | صنف '+x.sku+' × '+x.qty+' | دفعة '+jod(x.cash+x.card+x.cliq)+' | '+(x.priceKind==='wholesale'?'سعر جملة':x.priceKind==='discount'?'خصم خاص':'سعر اعتيادي')+' '+jod(x.unitPrice)+(x.priceKind?' بدل '+jod(x.retailPrice)+' | سبب '+x.pricingReason:'')+' | ذمة '+jod(x.principal)+' | '+x.months+' دفعة | '+({pending:'بانتظار المراجعة',approved:'معتمد',rejected:'مرفوض',cancelled:'ملغى'}[review.status]||'');
 displaySchedule($('approved-terms'),list);
 const reviewer=profile.role==='owner'||(profile.role==='branch_manager'&&profile.permissions?.includes('sales.approve'));
 $('decision').hidden=!(reviewer&&review.actor!==account.uid&&review.status==='pending');
 $('execute').hidden=!(review.actor===account.uid&&review.status==='approved');
 if(!$('execute').hidden){
  const r=await getDocFromServer(path(b,'salesReceipts',id));if(!current()||val('branch')!==b)return;
  if(r.exists()&&r.data().format==='spark-credit-v1'&&r.data().creditId===id){$('execute').hidden=true;$('detail').append(' | فاتورة مرحّلة '+r.data().number+' | مرجع الخطة '+id);}
 }
}
$('find').onsubmit=e=>{e.preventDefault();work(async current=>{
 const b=val('branch'),id=val('rid');if(!branchOk(b)||!safe(id))throw Error('راجع رمز الفرع ومعرف الطلب.');
 opened=null;$('decision').hidden=true;$('execute').hidden=true;$('detail').textContent='';$('approved-terms').replaceChildren();await open(b,id,current);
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
