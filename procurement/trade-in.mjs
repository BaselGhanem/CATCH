import {mountInlineMaster} from '../shared/inline-master.mjs?v=delivery2';
import {SINGLE_BRANCH_MODE,STORE_BRANCH_ID,visibleStoreRows,bindStoreField,verifyStoreBranch,storeRoleLabel} from '../single-branch.mjs?v=single1';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {getFirestore,doc,getDocFromServer,runTransaction,writeBatch,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
const app=initializeApp({apiKey:'AIzaSyAkLxyX9UOCk7AwwMdGiZ8ITiR_rKrFfmA',authDomain:'catch-262b5.firebaseapp.com',projectId:'catch-262b5',appId:'1:596446097181:web:d54fac69ddafa0d9273bf4'}),auth=getAuth(app),db=getFirestore(app),g=new GoogleAuthProvider();
const $=id=>document.getElementById(id),val=id=>$(id).value.trim(),say=t=>$('status').textContent=t,jod=x=>(x/1000).toFixed(3)+' د.ا';
const bOk=b=>/^[A-Za-z0-9_-]{1,40}$/.test(b)&&!b.startsWith('pos-test-');
const idOk=s=>/^[A-Za-z0-9_.-]{1,128}$/.test(s)&&!['.','..'].includes(s);
const ref=(b,...p)=>doc(db,'erp','catchmobile','branches',b,...p);
let account=null,profile=null,active=null,busy=false,epoch=0;
 const master=mountInlineMaster({db,field:$('customer'),kind:'customer',context:()=>({uid:account?.uid,branch:val('branch'),member:profile}),isBusy:()=>busy});
function reset(){active=null;$('detail').textContent='';$('review').hidden=true;$('post').hidden=true;}
$('branch').oninput=reset;
async function work(cb){
 if(!account||!profile?.active||busy)return;busy=true;const tag=epoch,buttons=[...document.querySelectorAll('button')];buttons.forEach(x=>x.disabled=true);
 try{await cb(account.uid,()=>tag===epoch);}
 catch(e){if(tag===epoch)say(e.code==='permission-denied'?'رفض Firebase العملية. راجع الصلاحية والقواعد والتأكد من ان الـIMEI مش مسجل مسبقا.':e.message);}
 finally{busy=false;buttons.forEach(x=>x.disabled=false);}
}
$('login').onclick=()=>signInWithPopup(auth,g).catch(e=>say(e.message));
$('logout').onclick=()=>signOut(auth);
onAuthStateChanged(auth,async u=>{
 const t=++epoch;account=u;profile=null;master.refresh();reset();$('workspace').hidden=true;$('login').hidden=!!u;$('logout').hidden=!u;
 if(!u){say('سجل الدخول بحساب Google مصرح.');return;}
 try{const m=(await getDocFromServer(doc(db,'members',u.uid))).data();if(epoch!==t)return;
  if(!m?.active||!['owner','branch_manager'].includes(m.role))throw Error('هالشاشة للمالك او مدير الفرع المصرح.');
  if(SINGLE_BRANCH_MODE){const b=await verifyStoreBranch(db,doc,getDocFromServer,m);if(epoch!==t)return;bindStoreField($('branch'),b);}profile=m;master.refresh();$('workspace').hidden=false;say(SINGLE_BRANCH_MODE?'سجل تقييم الجهاز او افتح طلب سابق.':'حدد الفرع، ثم سجل تقييم الجهاز او افتح طلب سابق.');
 }catch(e){if(epoch===t)say(e.message);}
});
$('request').onsubmit=e=>{e.preventDefault();work(async(uid,current)=>{
 const b=val('branch'),sku=val('sku'),customerId=val('customer'),imei=val('imei'),condition=val('condition'),battery=$('battery').valueAsNumber,x=$('value').valueAsNumber,valueFils=Math.round(x*1000);
 if(!bOk(b)||![sku,customerId].every(idOk)||!/^\d{15}$/.test(imei)||!condition||!Number.isInteger(battery)||battery<0||battery>100||!Number.isSafeInteger(valueFils)||valueFils<=0||valueFils>1e9||Math.abs(x*1000-valueFils)>1e-5)throw Error('راجع رقم الجهاز وحالة البطارية والمبلغ.');
 const id=crypto.randomUUID(),at=serverTimestamp(),batch=writeBatch(db);
 batch.set(ref(b,'tradeInIntents',id),{sku,customerId,imei,condition,battery,valueFils,actor:uid,at});
 batch.set(ref(b,'operationRequests',id),{kind:'tradein_assessment',reference:id,reason:'مراجعة تقييم شراء جهاز مستعمل',actor:uid,at,status:'pending',decidedBy:null,decidedAt:null,decisionReason:null});
 await batch.commit();if(current()){$('rid').value=id;say('تم ارسال التقييم للاعتماد: '+id);}
});};
async function show(b,id,uid,current){
 const [i,a]=await Promise.all(['tradeInIntents','operationRequests'].map(k=>getDocFromServer(ref(b,k,id))));
 if(!current()||val('branch')!==b)return;
 const x=i.data(),d=a.data();
 if(!x||d?.kind!=='tradein_assessment'||d.reference!==id)throw Error('الطلب غير موجود.');
 active={b,id};$('detail').textContent='SKU '+x.sku+' | IMEI '+x.imei+' | بطارية '+x.battery+'% | '+x.condition+' | '+jod(x.valueFils)+' | '+({pending:'بانتظار الموافقة',approved:'معتمد',rejected:'مرفوض',cancelled:'ملغى'}[d.status]??d.status);
 $('review').hidden=!(d.status==='pending'&&d.actor!==uid);
 $('post').hidden=!(d.status==='approved'&&d.actor===uid);
 if(d.status==='approved'&&d.actor===uid&&profile.role==='owner'){
  const link=document.createElement('a');link.textContent='استبدل الجهاز بدل تسجيل شراء مستقل';
  link.href='./exchange.html?branch='+encodeURIComponent(b)+'&id='+encodeURIComponent(id);
  $('detail').append(' | ',link);
 }
}
$('find').onsubmit=e=>{e.preventDefault();work(async(uid,current)=>{
 const b=val('branch'),id=val('rid');if(!bOk(b)||!idOk(id))throw Error('راجع الفرع ومعرف الطلب.');
 reset();await show(b,id,uid,current);
});};
$('review').onsubmit=e=>{e.preventDefault();const choice=e.submitter?.value;work(async(uid,current)=>{
 if(!active||active.b!==val('branch')||!['approved','rejected'].includes(choice))return;
 const {b,id}=active,why=val('why');if(!why)throw Error('اكتب سبب القرار.');
 await runTransaction(db,async tx=>{
  const p=ref(b,'operationRequests',id),d=(await tx.get(p)).data();
  if(d?.actor===uid||d?.status!=='pending'||d?.kind!=='tradein_assessment')throw Error('لا يمكن اعتماد هالطلب.');
  tx.update(p,{status:choice,decidedBy:uid,decidedAt:serverTimestamp(),decisionReason:why});
 });
 if(current()){await show(b,id,uid,current);say('تم تسجيل القرار. لم يضاف جهاز او يسجل دفع.');}
});};
$('post').onclick=()=>work(async(uid,current)=>{
 if(!active||active.b!==val('branch'))return;
 const {b,id}=active;
 await runTransaction(db,async tx=>{
  const done=ref(b,'tradeInReceiptsPrivate',id), intent=ref(b,'tradeInIntents',id),approval=ref(b,'operationRequests',id);
  const [o,i,a]=await Promise.all([tx.get(done),tx.get(intent),tx.get(approval)]);
  const x=i.data(),d=a.data();
  if(!x||x.actor!==uid||d?.status!=='approved'||d.actor!==uid||d.decidedBy===uid||d.reference!==id)throw Error('الطلب يحتاج اعتماد مستخدم ثاني.');
  if(o.exists()){if(o.data().imei!==x.imei||o.data().actor!==uid)throw Error('المعرف مرتبط بحركة مختلفة.');return;}
  const stockRef=ref(b,'inventory',x.sku),s=(await tx.get(stockRef)).data();
  if(!Number.isSafeInteger(s?.qty)||s.qty<0)throw Error('صنف الجهاز المستعمل غير مجهز بالمخزون.');
  const at=serverTimestamp();
  tx.set(done,{...x,at});
  tx.set(doc(db,'erp','catchmobile','imeiRegistry',x.imei),{branchId:b,receiptId:id,at});
  tx.set(ref(b,'devices',x.imei),{productId:x.sku,status:'متوفر',tradeInId:id,costVersion:id,openedAt:at});
  tx.set(ref(b,'costVersions',id),{productId:x.sku,serial:x.imei,costFils:x.valueFils,openedAt:at});
  tx.update(stockRef,{qty:s.qty+1,lastTradeInId:id,updatedAt:at});
 });
 if(current()){$('post').hidden=true;say('انضاف الجهاز للمخزون وسجلت تكلفته. ما تم تحويل مبلغ او دمجها بفاتورة بيع.');}
});