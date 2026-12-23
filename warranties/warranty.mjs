import {SINGLE_BRANCH_MODE,STORE_BRANCH_ID,visibleStoreRows,bindStoreField,verifyStoreBranch,storeRoleLabel} from '../single-branch.mjs?v=single1';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,onAuthStateChanged,signOut} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {getFirestore,doc,getDocFromServer,serverTimestamp,Timestamp,runTransaction} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
const app=initializeApp({apiKey:'AIzaSyAkLxyX9UOCk7AwwMdGiZ8ITiR_rKrFfmA',authDomain:'catch-262b5.firebaseapp.com',projectId:'catch-262b5',appId:'1:596446097181:web:d54fac69ddafa0d9273bf4'}),auth=getAuth(app),db=getFirestore(app);
const provider=new GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});
const $=id=>document.getElementById(id),say=t=>$('status').textContent=t;
const root=['erp','catchmobile','branches'],d=(b,...x)=>doc(db,...root,b,...x);
const read=async x=>(await getDocFromServer(x)).data();
const validId=s=>typeof s==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(s)&&s!=='.'&&s!=='..';
const fmt=new Intl.DateTimeFormat('ar-JO',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Amman'});
let generation=0,user=null,m=null,current=null,busy=false;
const cap=k=>m?.role==='owner'||m?.permissions?.includes(k)===true;
const saleAccess=()=>cap('sales.read')&&cap('sales.write'),claimAccess=()=>cap('repair.read')&&cap('repair.write');
function fail(e){say(e?.code==='permission-denied'?'Firebase رفض الطلب. راجع صلاحية الفرع والقواعد وحالة الجهاز.':e.message);}
async function work(action){if(busy)return;busy=true;const g=generation;try{await action();}catch(e){if(g===generation)fail(e);}finally{busy=false;}}
async function load(b,id){
 const g=generation;current=null;$('workspace').hidden=true;
 if(!user||m?.active!==true||!cap('branch.read')||(!saleAccess()&&!claimAccess())||!/^[A-Za-z0-9_-]{1,40}$/.test(b)||b.startsWith('pos-test-')||!validId(id))throw Error('راجع الفرع ومعرف الفاتورة والصلاحية.');
 const base=['salesReceipts',id,'warranty'],wp=d(b,...base,'entitlement'),cp=d(b,...base,'claim');
 const [w,c]=await Promise.all([read(wp),read(cp)]);if(g!==generation)return;
 let draft=null;
 if(!w&&saleAccess()){
  const s=await read(d(b,'salesReceipts',id));
  const line=s?.format==='spark-v1'?s:s?.format==='spark-v3'?[s.a,s.b,s.c].find(l=>l?.serial):s?.format==='spark-v2'?[s.a,s.b].find(l=>l?.serial):null;
  if(line?.qty===1&&typeof line.serial==='string'&&validId(line.serial)&&validId(line.sku)&&s.at){
   const p=await read(d(b,'catalog',line.sku)),termDays=p?.warrantyDays;
   if(Number.isInteger(termDays)&&termDays>=1&&termDays<=1825){
    const expiresAt=new Timestamp(s.at.seconds+termDays*86400,s.at.nanoseconds);
    if(expiresAt.toMillis()>Date.now())draft={sku:line.sku,serial:line.serial,saleNumber:s.number,termDays,startsAt:s.at,expiresAt};
   }
  }
 }
 if(g!==generation)return;current={b,id,wp,cp,w,c,draft};$('workspace').hidden=false;
 $('summary').textContent=w?'فاتورة '+w.saleNumber+' | IMEI '+w.serial+' | تنتهي '+fmt.format(w.expiresAt.toDate()):
   draft?'فاتورة '+draft.saleNumber+' | IMEI '+draft.serial+' | تنتهي '+fmt.format(draft.expiresAt.toDate()):'ما في كفالة صادرة او فاتورة قابلة للاصدار ضمن الصلاحية والسياسة الحالية.';
 $('issue').hidden=!draft;$('claim').hidden=!w||!!c||!claimAccess()||w.expiresAt.toMillis()<=Date.now();
 $('claim-status').textContent=c?'المطالبة مسجلة للاستلام.':'';$('problem').value='';
 say('تم تحميل سجل الكفالة. يرجع قرار الصلاحية النهائي الى Firebase.');
}
$('find').onsubmit=x=>{x.preventDefault();work(()=>load($('branch').value.trim(),$('sale').value.trim()));};
$('issue').onclick=()=>work(async()=>{
 const here=current,g=generation,uid=user?.uid;if(!here?.draft||!uid)return;
 await runTransaction(db,async tx=>{if((await tx.get(here.wp)).exists())return;tx.set(here.wp,{...here.draft,actor:uid,at:serverTimestamp()});});
 if(g===generation)await load(here.b,here.id);
});
$('claim').onsubmit=x=>{x.preventDefault();work(async()=>{
 const here=current,g=generation,uid=user?.uid,issue=$('problem').value.trim();if(!here?.w||!uid||!issue||issue.length>300)return;
 await runTransaction(db,async tx=>{if((await tx.get(here.cp)).exists())return;tx.set(here.cp,{serial:here.w.serial,issue,status:'received',actor:uid,at:serverTimestamp()});});
 if(g===generation)await load(here.b,here.id);
});};
$('login').onclick=()=>signInWithPopup(auth,provider).catch(fail);$('logout').onclick=()=>{if(!busy)signOut(auth).catch(fail);};
onAuthStateChanged(auth,async u=>{
 const g=++generation;user=u;m=null;current=null;$('workspace').hidden=true;$('find').hidden=true;$('login').hidden=!!u;$('logout').hidden=!u;
 if(!u){say('سجل الدخول بحساب مصرح.');return;}
 try{const record=await read(doc(db,'members',u.uid));if(g!==generation)return;m=record;
  if(m?.active!==true||!cap('branch.read')||(!saleAccess()&&!claimAccess()))throw Error('الحساب غير مصرح للكفالات.');
  if(SINGLE_BRANCH_MODE){const b=await verifyStoreBranch(db,doc,getDocFromServer,m);if(g!==generation)return;bindStoreField($('branch'),b);}$('find').hidden=false;say(SINGLE_BRANCH_MODE?'ادخل معرف الفاتورة.':'ادخل رمز الفرع ومعرف الفاتورة.');
 }catch(e){if(g===generation)fail(e);}
});
