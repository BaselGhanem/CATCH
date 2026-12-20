import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {getFirestore,doc,getDocFromServer,setDoc,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
const app=initializeApp({apiKey:'AIzaSyAkLxyX9UOCk7AwwMdGiZ8ITiR_rKrFfmA',authDomain:'catch-262b5.firebaseapp.com',projectId:'catch-262b5',appId:'1:596446097181:web:d54fac69ddafa0d9273bf4'}),auth=getAuth(app),db=getFirestore(app),google=new GoogleAuthProvider();
const $=id=>document.getElementById(id),status=t=>$('notice').textContent=t;
const p=new URLSearchParams(location.search),branch=p.get('branch')??'',id=p.get('quote')??'';
const good=/^[A-Za-z0-9_-]{1,40}$/.test(branch)&&/^[A-Za-z0-9_.-]{1,128}$/.test(id)&&!['.','..'].includes(id);
let seen=null, busy=false, epoch=0;
const at=(uid,k)=>doc(db,'erp','catchmobile','branches',branch,'portalUsers',uid,k,id);
$('login').onclick=()=>signInWithPopup(auth,google).catch(e=>status(e.message));
$('logout').onclick=()=>signOut(auth);
function delivered(d){$('reply').hidden=true;status(d.decision==='accept'?'تم تسجيل موافقتك.':'تم تسجيل رفضك.');}
onAuthStateChanged(auth,async u=>{
 const g=++epoch;seen=null;$('reply').hidden=true;$('login').hidden=!!u||!good;$('logout').hidden=!u;
 if(!good){status('رابط العرض غير صالح.');return;}
 if(!u){status('ادخل بحسابك حتى تظهر تكلفة عرضك فقط.');return;}
 try{
  const [quote,answer]=await Promise.all([getDocFromServer(at(u.uid,'repairStatus')),getDocFromServer(at(u.uid,'quoteResponses'))]);
  if(g!==epoch)return;if(answer.exists()){delivered(answer.data());return;}
  const q=quote.data();if(q?.kind!=='repair_quote'||q.status!=='pending'||q.expiresAt?.toMillis()<=Date.now())throw Error('عرض السعر غير متاح او منتهي.');
  status('تكلفة الصيانة: '+(q.totalMills/1000).toFixed(3)+' د.ا. تسجيل الموافقة لا ينفذ اي دفعة.');
  seen=u.uid;$('reply').hidden=false;
 }catch{if(g===epoch)status('العرض غير متاح لهذا الحساب او منتهي.');}
});
$('reply').onsubmit=async ev=>{
 ev.preventDefault();const decision=ev.submitter?.value,uid=auth.currentUser?.uid,g=epoch;
 if(busy||!seen||seen!==uid||!['accept','decline'].includes(decision))return;
 busy=true;for(const n of $('reply').querySelectorAll('button'))n.disabled=true;
 try{await setDoc(at(uid,'quoteResponses'),{decision,at:serverTimestamp()});if(g===epoch)delivered({decision});}
 catch{
  try{const r=await getDocFromServer(at(uid,'quoteResponses'));if(g===epoch&&r.exists()){delivered(r.data());return;}}catch{}
  if(g===epoch)status('لم يتأكد تسجيل قرارك. حدث الصفحة وراجع حالة العرض.');
 }
 finally{busy=false;for(const n of $('reply').querySelectorAll('button'))n.disabled=false;}
};
