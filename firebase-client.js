import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {getFirestore,doc,getDoc,runTransaction,onSnapshot} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
const config={apiKey:'AIzaSyAkLxyX9UOCk7AwwMdGiZ8ITiR_rKrFfmA',authDomain:'catch-262b5.firebaseapp.com',projectId:'catch-262b5',storageBucket:'catch-262b5.firebasestorage.app',messagingSenderId:'596446097181',appId:'1:596446097181:web:d54fac69ddafa0d9273bf4'};
const app=initializeApp(config),auth=getAuth(app),firestore=getFirestore(app),ref=doc(firestore,'demoWorkspaces','catchmobile');let unsubscribe;
const memberRef=u=>doc(firestore,'members',u.uid);
async function connect(user){
 const member=await getDoc(memberRef(user));
 if(!member.exists()||member.data().active!==true||member.data().role!=='owner')throw Error('هذا الحساب غير مصرح له. اطلب تفعيل عضوية المالك في Firebase.');
 const initial=await getDoc(ref);
 const adapter={uid:user.uid,async modify(fn){return runTransaction(firestore,async tx=>{
  const snap=await tx.get(ref),state=snap.exists()?snap.data().state:window.catchERP.blank();
  const result=fn(state);
  if(new TextEncoder().encode(JSON.stringify(state)).length>700000)throw Error('تم بلوغ حد مساحة النسخة التجريبية. يجب ترقية نموذج البيانات.');
  tx.set(ref,{state,updatedBy:user.uid});return {state,result};
 })}};
 unsubscribe?.();window.catchERP.activate(adapter,initial.exists()?initial.data().state:window.catchERP.blank());
 unsubscribe=onSnapshot(ref,s=>window.catchERP.sync(s.exists()?s.data().state:window.catchERP.blank()),e=>{window.catchERP.toast('تعذر مزامنة Firebase: '+e.code);signOut(auth).catch(()=>{})});
}
let connecting=null, connectedUid=null;
function ensureConnected(user){
 if(connectedUid===user.uid&&connecting)return connecting;
 connectedUid=user.uid;
 connecting=connect(user).catch(async e=>{
  const message=e.code==='permission-denied'?'لم يتم تفعيل صلاحيات Firestore لهذا الحساب. UID: '+user.uid:e.message+' | UID: '+user.uid;
  await signOut(auth).catch(()=>{});throw Error(message);
 });
 return connecting;
}
const provider=new GoogleAuthProvider();
provider.setCustomParameters({prompt:'select_account'});
window.catchCloud={
 async login(){const cred=await signInWithPopup(auth,provider);await ensureConnected(cred.user)},
 async logout(){await signOut(auth)}
};
onAuthStateChanged(auth,user=>{
 if(!user){unsubscribe?.();unsubscribe=null;connecting=null;connectedUid=null;window.catchERP.deactivate();return}
 ensureConnected(user).catch(e=>window.catchERP.toast(e.message));
});
