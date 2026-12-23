import './quick-fab.mjs?v=delivery2';
import {isCutoverMarker,matchesArchivedSource} from './foundation/store-cutover.mjs?v=1';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {getFirestore,doc,getDocFromServer,runTransaction,onSnapshot,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
const config={apiKey:'AIzaSyAkLxyX9UOCk7AwwMdGiZ8ITiR_rKrFfmA',authDomain:'catch-262b5.firebaseapp.com',projectId:'catch-262b5',storageBucket:'catch-262b5.firebasestorage.app',messagingSenderId:'596446097181',appId:'1:596446097181:web:d54fac69ddafa0d9273bf4'};
const app=initializeApp(config),auth=getAuth(app),firestore=getFirestore(app),ref=doc(firestore,'demoWorkspaces','catchmobile');
const provider=new GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});
const login=document.getElementById('auth-login'),problem=document.getElementById('auth-problem');
let generation=0,stopData=null,stopMember=null,waiting=true,lastError='';
function message(text){problem.textContent=text;problem.hidden=!text;}
function syncButton(){login.disabled=waiting;login.textContent=waiting?'جاري تسجيل الدخول…':'الدخول باستخدام Google';const loader=document.getElementById('catch-auth-loader');loader.hidden=!waiting;document.getElementById('auth-gate').setAttribute('aria-busy',String(waiting));}
syncButton();
function clearSubscriptions(){stopData?.();stopMember?.();stopData=null;stopMember=null;}
const staff=document.getElementById('staff-home');
function closeStaff(){staff.hidden=true;staff.inert=true;window.catchUnified.clear();}
function lock(){window.CatchQuickFab.disconnect();generation++;clearSubscriptions();closeStaff();window.catchERP.deactivate();}
function showStaff(profile){
 document.getElementById('auth-gate').hidden=true;staff.hidden=false;staff.inert=false;
 window.catchUnified.staff(profile);
}
function denied(text){
 lastError=text;lock();waiting=false;syncButton();message(text);
 if(auth.currentUser)signOut(auth).catch(()=>{});
}
async function connect(user){
 const tag=++generation;
 clearSubscriptions();closeStaff();window.CatchQuickFab.disconnect();window.catchERP.deactivate();waiting=true;syncButton();message('');
 const same=()=>tag===generation&&auth.currentUser?.uid===user.uid;
 const path=doc(firestore,'members',user.uid);
 try{
  let membership=await getDocFromServer(path);if(!same())return;
  if(!membership.exists()&&user.email&&user.emailVerified){
   const email=user.email.toLowerCase(),invite=doc(firestore,'staffInvites',email),auditId=crypto.randomUUID();
   await runTransaction(firestore,async tx=>{
    if(!same())throw Error('انتهت الجلسة.');
    const [existing,request]=await Promise.all([tx.get(path),tx.get(invite)]);
    if(existing.exists())return;
    const invitation=request.data();if(invitation?.state!=='pending')return;
    if(invitation.profile.googleEmail!==email||invitation.profile.active!==true||invitation.profile.role==='owner')throw Error('الدعوة غير صالحة.');
    const profile={...invitation.profile,lastAudit:auditId};
    tx.set(path,profile);tx.update(invite,{state:'claimed',uid:user.uid,claimedAt:serverTimestamp()});
    tx.set(doc(firestore,'erp','catchmobile','audit',auditId),{actor:user.uid,kind:'member',target:user.uid,before:null,after:profile,at:serverTimestamp()});
   });
   if(!same())return;membership=await getDocFromServer(path);
  }
  const profile=membership.data();
  if(profile?.active!==true){denied(membership.exists()?'صلاحية هالحساب موقوفة.':'هالحساب غير معتمد. اطلب من المدير اضافته من ادارة المستخدمين.');return;}
  if(profile.role!=='owner'){
   if(!Array.isArray(profile.permissions)||!profile.permissions.includes('branch.read')){
    denied('الحساب ما عنده صلاحية دخول للمحل.');return;
   }
   if(!same())return;
   waiting=false;syncButton();showStaff(profile);window.CatchQuickFab.connect(user.uid,profile);
   const grantsKey=JSON.stringify([profile.role,profile.permissions,profile.branchIds]);
   stopMember=onSnapshot(path,{includeMetadataChanges:true},snap=>{
    if(!same()||snap.metadata.fromCache)return;
    const m=snap.data();if(m?.active!==true){denied('صلاحية الدخول انتهت.');return;}
    if(JSON.stringify([m.role,m.permissions,m.branchIds])!==grantsKey)connect(user);
   },()=>{if(same())denied('تعذر التحقق من صلاحية الحساب.');});
   return;
  }
  const initial=await getDocFromServer(ref);if(!same())return;
  const initialState=initial.exists()?initial.data().state:window.catchERP.blank();
  if(initialState?.cutover){
   const marker=initialState.cutover;if(!isCutoverMarker(marker)||!await matchesArchivedSource(initialState,marker))throw Error('Cutover source integrity failed');
   const [b,a,p]=await Promise.all([getDocFromServer(doc(firestore,'erp','catchmobile','branches','main')),getDocFromServer(doc(firestore,'erp','catchmobile','imports',marker.archiveId)),getDocFromServer(doc(firestore,'erp','catchmobile','branches','main','settings','pos'))]);
   if(!same())return;if(b.data()?.active!==true||a.data()?.status!=='verified'||a.data().sourceHash!==marker.sourceHash||a.data().resultHash!==marker.resultHash||p.data()?.openingSku!==marker.openingSku)throw Error('Verified store cutover unavailable');
   waiting=false;syncButton();showStaff(profile);window.CatchQuickFab.connect(user.uid,profile);
   stopMember=onSnapshot(path,{includeMetadataChanges:true},snap=>{if(!same()||snap.metadata.fromCache)return;const m=snap.data();if(m?.active!==true||m.role!=='owner')denied('صلاحية الدخول انتهت.');},()=>{if(same())denied('تعذر التحقق من صلاحية الحساب.');});return;
  }
  const adapter={uid:user.uid,modify(fn){
   if(!same())return Promise.reject(Error('انتهت جلسة تسجيل الدخول.'));
   return runTransaction(firestore,async tx=>{
    if(!same())throw Error('انتهت جلسة تسجيل الدخول.');
    const snap=await tx.get(ref),state=snap.exists()?snap.data().state:window.catchERP.blank();if(state?.cutover)throw Error('تم توحيد السجل. اعد تحميل مساحة المتجر.');const result=fn(state);
    if(new TextEncoder().encode(JSON.stringify(state)).length>700000)throw Error('تم بلوغ حد مساحة البيانات.');
    if(!same())throw Error('انتهت جلسة تسجيل الدخول.');
    tx.set(ref,{state,updatedBy:user.uid});return {state,result};
   });
  }};
  waiting=false;syncButton();window.catchERP.activate(adapter,initialState);window.CatchQuickFab.connect(user.uid,profile);
  stopMember=onSnapshot(path,{includeMetadataChanges:true},snap=>{
   if(!same()||snap.metadata.fromCache)return;
   const m=snap.data();if(m?.active!==true||m.role!=='owner')denied('صلاحية الدخول انتهت.');
  },()=>{if(same())denied('تعذر التحقق من صلاحية الحساب.');});
  stopData=onSnapshot(ref,{includeMetadataChanges:true},snap=>{
   if(same()&&!snap.metadata.fromCache){const state=snap.exists()?snap.data().state:window.catchERP.blank();if(state?.cutover)connect(user);else window.catchERP.sync(state);}
  },()=>{if(same())denied('تعذر فتح بيانات CATCH بهالحساب.');});
 }catch(e){
  if(same())denied(e?.code==='permission-denied'?'هالحساب غير مصرح له بالدخول.':'تعذر التحقق من تسجيل الدخول. حاول مرة ثانية.');
 }
}
async function loginFlow(){
 if(waiting)return;
 waiting=true;syncButton();lastError='';message('');
 try{await signInWithPopup(auth,provider);}
 catch(e){
  waiting=false;syncButton();
  if(e?.code!=='auth/popup-closed-by-user')message(e?.code==='auth/popup-blocked'?'اسمح لنافذة تسجيل الدخول وجرب مرة ثانية.':'ما اكتمل تسجيل الدخول. جرب مرة ثانية.');
 }
}
window.catchCloud={login:loginFlow,async logout(){lock();waiting=true;syncButton();lastError='';message('');try{await signOut(auth);}catch{waiting=false;syncButton();message('تعذر تسجيل الخروج. جرب تحديث الصفحة.');}}};
login.onclick=loginFlow;
document.getElementById('staff-logout').onclick=()=>window.catchCloud.logout();
onAuthStateChanged(auth,user=>{
 if(!user){lock();waiting=false;syncButton();message(lastError);return;}connect(user);
},()=>denied('تعذر التحقق من تسجيل الدخول.'));
