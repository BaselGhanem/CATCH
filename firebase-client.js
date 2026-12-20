import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {getFirestore,doc,getDocFromServer,runTransaction,onSnapshot} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
const config={apiKey:'AIzaSyAkLxyX9UOCk7AwwMdGiZ8ITiR_rKrFfmA',authDomain:'catch-262b5.firebaseapp.com',projectId:'catch-262b5',storageBucket:'catch-262b5.firebasestorage.app',messagingSenderId:'596446097181',appId:'1:596446097181:web:d54fac69ddafa0d9273bf4'};
const app=initializeApp(config),auth=getAuth(app),firestore=getFirestore(app),ref=doc(firestore,'demoWorkspaces','catchmobile');
const provider=new GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});
const login=document.getElementById('auth-login'),problem=document.getElementById('auth-problem');
let generation=0,stopData=null,stopMember=null,waiting=false,lastError='';
function message(text){problem.textContent=text;problem.hidden=!text;}
function syncButton(){login.disabled=waiting;login.textContent=waiting?'جاري تسجيل الدخول…':'الدخول باستخدام Google';}
function clearSubscriptions(){stopData?.();stopMember?.();stopData=null;stopMember=null;}
const staff=document.getElementById('staff-home'), staffLinks=document.getElementById('staff-links');
function closeStaff(){staff.hidden=true;staff.inert=true;staffLinks.replaceChildren();}
function lock(){generation++;clearSubscriptions();closeStaff();window.catchERP.deactivate();}
function showStaff(profile,branches){
 const grants=new Set(profile.permissions), tools=[
  ['pos/branch.html','نقطة البيع','فتح المخزون والفواتير حسب صلاحيتك',['inventory.read','sales.write']],
  ['pos/returns.html','المرتجعات','طلبات المرتجع ومراجعتها',['sales.read']],
  ['repairs/live.html','الصيانة','استلام الجهاز ومتابعة طلب الصيانة',['repair.read']],
  ['procurement/','المشتريات','مسودات وطلبات الموردين',['purchase.read']],
  ['crm/','العملاء','ملفات العملاء والكفالات',['customer.read']],
  ['payments/','الذمم والاقساط','طلبات الدفع والتحصيل',['finance.read','sales.write']],
  ['branches.html','ادارة الفروع','المخزون والتحويلات والاعتمادات',['branch.read']]
 ];
 staffLinks.replaceChildren();
 if(branches.length)for(const [href,title,detail,required] of tools){
  if(!required.some(p=>grants.has(p)))continue;
  const a=document.createElement('a'), b=document.createElement('strong'), c=document.createElement('small');
  a.href=href;b.textContent=title;c.textContent=detail;a.append(b,c);staffLinks.append(a);
 }
 document.getElementById('staff-branch-note').textContent=branches.length
  ? 'الفروع المصرح فيها: '+branches.map(x=>x.name===x.id?x.id:(x.name||x.id)+' ('+x.id+')').join('، ')
  : 'ما في فرع تشغيل فعال مرتبط بهاد الحساب. راجع المالك لتعديل التعيين.';
 document.getElementById('auth-gate').hidden=true;
 staff.hidden=false;staff.inert=false;
}
function denied(text){
 lastError=text;lock();waiting=false;syncButton();message(text);
 if(auth.currentUser)signOut(auth).catch(()=>{});
}
async function connect(user){
 const tag=++generation;
 clearSubscriptions();closeStaff();window.catchERP.deactivate();waiting=true;syncButton();message('');
 const same=()=>tag===generation&&auth.currentUser?.uid===user.uid;
 const path=doc(firestore,'members',user.uid);
 try{
  const member=await getDocFromServer(path);if(!same())return;
  const profile=member.data();
  if(profile?.active!==true){denied('هالحساب غير مصرح له بالدخول.');return;}
  if(profile.role!=='owner'){
   if(!Array.isArray(profile.permissions)||!profile.permissions.includes('branch.read')){
    denied('الحساب ما عنده صلاحية دخول للفروع.');return;
   }
   const ids=[...new Set(Array.isArray(profile.branchIds)?profile.branchIds:[])].filter(b=>typeof b==='string'&&/^[A-Za-z0-9_-]{1,40}$/.test(b)&&!b.startsWith('pos-test-'));
   const allowed=(await Promise.all(ids.map(async id=>{
    const b=await getDocFromServer(doc(firestore,'erp','catchmobile','branches',id));
    return b.exists()&&b.data().active===true?{...b.data(),id}:null;
   }))).filter(Boolean);
   if(!same())return;
   waiting=false;syncButton();showStaff(profile,allowed);
   const grantsKey=JSON.stringify([profile.role,profile.permissions,profile.branchIds]);
   stopMember=onSnapshot(path,{includeMetadataChanges:true},snap=>{
    if(!same()||snap.metadata.fromCache)return;
    const m=snap.data();if(m?.active!==true){denied('صلاحية الدخول انتهت.');return;}
    if(JSON.stringify([m.role,m.permissions,m.branchIds])!==grantsKey)connect(user);
   },()=>{if(same())denied('تعذر التحقق من صلاحية الحساب.');});
   return;
  }
  const initial=await getDocFromServer(ref);if(!same())return;
  const adapter={uid:user.uid,modify(fn){
   if(!same())return Promise.reject(Error('انتهت جلسة تسجيل الدخول.'));
   return runTransaction(firestore,async tx=>{
    if(!same())throw Error('انتهت جلسة تسجيل الدخول.');
    const snap=await tx.get(ref),state=snap.exists()?snap.data().state:window.catchERP.blank(),result=fn(state);
    if(new TextEncoder().encode(JSON.stringify(state)).length>700000)throw Error('تم بلوغ حد مساحة البيانات.');
    if(!same())throw Error('انتهت جلسة تسجيل الدخول.');
    tx.set(ref,{state,updatedBy:user.uid});return {state,result};
   });
  }};
  waiting=false;syncButton();window.catchERP.activate(adapter,initial.exists()?initial.data().state:window.catchERP.blank());
  stopMember=onSnapshot(path,{includeMetadataChanges:true},snap=>{
   if(!same()||snap.metadata.fromCache)return;
   const m=snap.data();if(m?.active!==true||m.role!=='owner')denied('صلاحية الدخول انتهت.');
  },()=>{if(same())denied('تعذر التحقق من صلاحية الحساب.');});
  stopData=onSnapshot(ref,{includeMetadataChanges:true},snap=>{
   if(same()&&!snap.metadata.fromCache)window.catchERP.sync(snap.exists()?snap.data().state:window.catchERP.blank());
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
