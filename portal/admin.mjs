import qrcode from './vendor/qrcode.mjs';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,onAuthStateChanged,signOut} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import * as fs from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {validBranch,validReference,kinds,states} from './model.mjs';
const app=initializeApp({apiKey:'AIzaSyAkLxyX9UOCk7AwwMdGiZ8ITiR_rKrFfmA',authDomain:'catch-262b5.firebaseapp.com',projectId:'catch-262b5',appId:'1:596446097181:web:d54fac69ddafa0d9273bf4'});
const auth=getAuth(app),db=fs.getFirestore(app),provider=new GoogleAuthProvider();
provider.setCustomParameters({prompt:'select_account'});
const $=id=>document.getElementById(id),el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n;};
const status=v=>$('notice').textContent=v;
const base=c=>['erp','catchmobile','branches',c.branch];
const doc=(c,k,id)=>fs.doc(db,...base(c),k,id);
const projection=(c,k,id)=>fs.doc(db,...base(c),'portalUsers',c.uid,k,id);
const access=c=>doc(c,'portalAccess',c.uid);
let ctx=null,epoch=0,ownerUid=null,busy=false,verifiedContact=null,inspected=null;
const current=c=>ctx===c&&auth.currentUser?.uid===ownerUid&&c.epoch===epoch;
function wipe(){ctx=null;epoch++;verifiedContact=null;inspected=null;$('workspace').hidden=true;$('requests').replaceChildren();$('bind').reset();$('publish').reset();$('contact').textContent='';$('state').textContent='';$('qr-area').hidden=true;$('qr-code').replaceChildren();}
async function work(c,fn){
 if(busy||!current(c))return;busy=true;
 try{await fn();}catch(e){if(current(c))status(e?.code==='permission-denied'?'الصلاحية غير متاحة. تحقق من الحساب والقواعد والفرع.':e?.message||'تعذر اتمام العملية.');}finally{busy=false;}
}
async function contact(c,id){
 if(!validReference(id))throw Error('مرجع العميل غير صالح.');
 const r=await fs.getDocFromServer(doc(c,'crmContacts',id));if(!r.exists()||r.data().archived!==false)throw Error('جهة الاتصال ليست فعالة.');
 return r.data();
}
async function activeBinding(c){const r=await fs.getDocFromServer(access(c));if(r.data()?.active!==true)throw Error('حساب العميل غير معتمد.');const d=r.data();await contact(c,d.customerRef);return d;}
async function load(c){
 const a=await fs.getDocFromServer(access(c));if(!current(c))return;
 const d=a.data();$('selected').textContent='الفرع: '+c.branch+' / العميل: '+c.uid;
 $('bind').hidden=a.exists();$('active-tools').hidden=d?.active!==true;$('request-panel').hidden=true;$('status-panel').hidden=true;$('requests').replaceChildren();
 $('workspace').hidden=false;
 if(!a.exists()){$('binding').textContent='غير معتمد. يلزم التحقق من الهوية قبل الربط.';return;}
 $('binding').textContent='مرجع العميل: '+d.customerRef+' | '+(d.active===true?'معتمد':'ملغاة صلاحيته - لا يمكن اعادة الربط');
 if(d.active!==true)return;
 try{await contact(c,d.customerRef);}catch{if(current(c))status('جهة الاتصال غير فعالة. يمكن الغاء صلاحية الحساب.');return;}
 if(!current(c))return;
 $('request-panel').hidden=false;$('status-panel').hidden=false;
 const box=$('requests');
 const list=async name=>[...(await fs.getDocsFromServer(fs.query(fs.collection(db,...base(c),'portalUsers',c.uid,name),fs.limit(100)))).docs];
 const [entries,replies]=await Promise.all([list('inbox'),list('customerMessages')]);if(!current(c))return;
 const by=new Map(replies.map(x=>[x.id,x.data()]));
 if(!entries.length)box.append(el('p','لا توجد طلبات مسجلة.'));
 for(const x of entries){const d=x.data(),r=el('article',undefined,'record');r.append(el('h3',kinds[d.kind]??'طلب'),el('p',d.comment??''),el('small','المرجع: '+x.id+(d.reference?' | '+d.reference:'')));
  const reply=by.get(x.id);if(reply){r.append(el('p','رد الفرع: '+reply.message));}
  else {const f=el('form'),input=el('textarea');input.required=true;input.maxLength=300;input.rows=3;input.placeholder='رد داخل البوابة فقط';f.append(input,el('button','نشر رد للعميل','primary'));
  f.onsubmit=e=>{e.preventDefault();work(c,async()=>{const message=input.value.trim();if(!message||message.length>300)throw Error('اكتب ردا لا يتجاوز 300 حرف.');await activeBinding(c);const replyRef=projection(c,'customerMessages',x.id);const existing=await fs.getDocFromServer(replyRef);if(!current(c))return;if(existing.exists())throw Error('تم الرد على الطلب مسبقا. حدث القائمة.');
   try{await fs.setDoc(replyRef,{message,requestId:x.id,at:fs.serverTimestamp()});}catch(err){const check=await fs.getDocFromServer(replyRef);if(check.data()?.message!==message)throw err;}
   if(current(c)){status('تم نشر الرد داخل البوابة. لم ترسل رسالة خارجية.');await load(c);}
  });};r.append(f);}box.append(r);
 }
}
$('lookup').onsubmit=e=>{e.preventDefault();if(busy||auth.currentUser?.uid!==ownerUid)return;const f=e.currentTarget,branch=f.elements.branch.value.trim(),uid=f.elements.uid.value.trim();if(!validBranch(branch)||!validReference(uid)){status('تحقق من رمز الفرع ومعرف الحساب.');return;}wipe();const c={branch,uid,epoch};ctx=c;work(c,()=>load(c));};
$('refresh').onclick=()=>{if(ctx)work(ctx,()=>load(ctx));};
$('verify').onclick=()=>{const c=ctx;if(c)work(c,async()=>{verifiedContact=null;$('bind').elements.verified.checked=false;const id=$('bind').elements.customerRef.value.trim(),d=await contact(c,id);if(!current(c))return;verifiedContact=id;$('contact').textContent='الاسم: '+d.displayName+' | الهاتف: '+d.mobile;status('تحقق من التطابق قبل اعتماد الحساب.');});};
$('bind').elements.customerRef.oninput=()=>{verifiedContact=null;$('contact').textContent='';$('bind').elements.verified.checked=false;};
$('bind').onsubmit=e=>{e.preventDefault();const c=ctx,f=e.currentTarget;if(c)work(c,async()=>{const customerRef=f.elements.customerRef.value.trim();if(!verifiedContact||verifiedContact!==customerRef||!f.elements.verified.checked)throw Error('اعرض جهة الاتصال واكد التحقق من الهوية اولا.');await contact(c,customerRef);const old=await fs.getDocFromServer(access(c));if(!current(c))return;if(old.exists())throw Error('هذا المعرف مرتبط بالفعل ولا يمكن تبديل العميل.');
 await fs.setDoc(access(c),{active:true,customerRef,verifiedBy:ownerUid,verifiedAt:fs.serverTimestamp()});if(current(c)){status('تم اعتماد الحساب.');await load(c);}
 });};
$('revoke').onclick=()=>{const c=ctx;if(c&&confirm('الغاء صلاحية الحساب نهائيا؟ لا يمكن اعادة ربط هذا المعرف من البوابة.'))work(c,async()=>{await fs.updateDoc(access(c),{active:false,revokedAt:fs.serverTimestamp(),revokedBy:ownerUid});if(current(c)){status('تم الغاء الصلاحية.');await load(c);}});};
$('copy-link').onclick=()=>{const c=ctx;if(c)work(c,async()=>{const link=new URL('./',location.href);link.searchParams.set('branch',c.branch);try{await navigator.clipboard.writeText(link.href);if(current(c))status('تم نسخ الرابط.');}catch{if(current(c))status('رابط الفرع: '+link.href);}});};

let currentQr=null;
$('show-qr').onclick=()=>{const c=ctx;if(c)work(c,async()=>{await activeBinding(c);if(!current(c))return;const link=new URL('./',location.href);link.searchParams.set('branch',c.branch);const qr=qrcode(0,'M');qr.addData(link.href);qr.make();currentQr=qr.createSvgTag({cellSize:5,margin:20,scalable:true});$('qr-code').innerHTML=currentQr;$('qr-area').hidden=false;});};
$('download-qr').onclick=()=>{if(!currentQr||$('qr-area').hidden)return;const url=URL.createObjectURL(new Blob([currentQr],{type:'image/svg+xml'}));const a=el('a');a.href=url;a.download='CATCH-customer-portal.svg';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};

async function getState(c,id){
 if(!validReference(id))throw Error('مرجع الاستلام غير صالح.');
 const a=await activeBinding(c);const [intake,lifecycle]=await Promise.all([fs.getDocFromServer(doc(c,'repairIntakes',id)),fs.getDocFromServer(doc(c,'repairLifecycles',id))]);
 if(intake.data()?.customerRef!==a.customerRef||!lifecycle.exists())throw Error('لا توجد دورة صيانة مطابقة لهذا العميل.');
 const d=lifecycle.data();if(!Object.hasOwn(states,d.state)||!Number.isInteger(d.version)||!d.updatedAt)throw Error('حالة الصيانة غير متاحة للنشر.');return d;
}
$('inspect').onclick=()=>{const c=ctx;if(c)work(c,async()=>{inspected=null;const id=$('publish').elements.intakeId.value.trim(),d=await getState(c,id);if(!current(c))return;inspected={id,version:d.version};$('state').textContent=states[d.state];});};
$('publish').elements.intakeId.oninput=()=>{inspected=null;$('state').textContent='';};
$('publish').onsubmit=e=>{e.preventDefault();const c=ctx;if(c)work(c,async()=>{const id=e.currentTarget.elements.intakeId.value.trim();if(!inspected||inspected.id!==id)throw Error('اعرض الحالة المحفوظة قبل النشر.');const d=await getState(c,id);if(!current(c))return;if(d.version!==inspected.version)throw Error('تغيرت حالة الصيانة. اعرضها مرة اخرى.');await fs.setDoc(projection(c,'repairStatus',id),{kind:'repair_status',intakeId:id,status:d.state,version:d.version,updatedAt:d.updatedAt,publishedAt:fs.serverTimestamp()});if(current(c))status('تم نشر حالة الصيانة لحساب العميل.');});};
$('login').onclick=()=>signInWithPopup(auth,provider).catch(()=>status('تعذر الدخول.'));
$('logout').onclick=()=>{wipe();ownerUid=null;$('lookup-panel').hidden=true;signOut(auth).catch(()=>status('تعذر الخروج.'));};
onAuthStateChanged(auth,async u=>{wipe();ownerUid=null;$('lookup-panel').hidden=true;$('login').hidden=!!u;$('logout').hidden=!u;const g=epoch;if(!u){status('ادخل بحساب المالك.');return;}try{const m=await fs.getDocFromServer(fs.doc(db,'members',u.uid));if(g!==epoch)return;if(m.data()?.active!==true||m.data()?.role!=='owner')throw Error('غير مصرح.');ownerUid=u.uid;$('lookup-panel').hidden=false;status('اختر حساب العميل.');}catch{if(g===epoch)status('هذه العملية متاحة للمالك المعتمد فقط.');}});
