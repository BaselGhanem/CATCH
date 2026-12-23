import {SINGLE_BRANCH_MODE,STORE_BRANCH_ID,visibleStoreRows,bindStoreField,verifyStoreBranch,storeRoleLabel} from '../single-branch.mjs?v=single1';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,onAuthStateChanged,signOut} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {getFirestore,doc,collection,getDocFromServer,getDocsFromServer,getCountFromServer,query,where,limit,addDoc,runTransaction,serverTimestamp,onSnapshot} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
const app=initializeApp({apiKey:'AIzaSyAkLxyX9UOCk7AwwMdGiZ8ITiR_rKrFfmA',authDomain:'catch-262b5.firebaseapp.com',projectId:'catch-262b5',appId:'1:596446097181:web:d54fac69ddafa0d9273bf4'}),auth=getAuth(app),db=getFirestore(app);
const provider=new GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});
const base=['erp','catchmobile'],C=(...args)=>collection(db,...base,...args),D=(...args)=>doc(db,...base,...args);
const $=x=>document.getElementById(x), say=t=>$('status').textContent=t;
const el=(k,t)=>{const n=document.createElement(k);n.textContent=t;return n;};
let user=null,member=null,seq=0,session=0,busy=false;
const owner=()=>member?.role==='owner',has=c=>owner()||member?.permissions?.includes(c)===true;
const reviewer=k=>owner()||member?.role==='branch_manager'&&(k==='installment_plan'?has('sales.approve'):has('customer.write')&&has('finance.read'));
const opener=k=>k==='installment_plan'?has('sales.write'):has('customer.write');
const ownVisible=k=>k==='installment_plan'||has('finance.read')||has('finance.write');
const branch=()=>$('branch').value, kind=()=>$('kind').value;
const coll=b=>C('branches',b,'operationRequests');
const messages={pending:'بانتظار',approved:'موافق عليه، لم يرحل',rejected:'مرفوض',cancelled:'ملغى'};
const code=s=>/^[A-Za-z0-9_.-]{1,128}$/.test(s)&&s!=='.'&&s!=='..';
function action(label,parent,fn){const b=el('button',label);b.type='button';b.onclick=()=>work(fn);parent.append(b);}
async function load(){
 const version=++seq,b=branch(),k=kind(),uid=user?.uid;
 $('rows').replaceChildren();$('form').hidden=!member||!b||!opener(k);
 if(!b||!uid)return;
 if(!reviewer(k)&&!ownVisible(k)){$('rows').textContent='هذا الحساب لا يملك صلاحية قراءة طلبات الذمم. بقدر يرسل طلب اذا صلاحية العملاء متاحة.';return;}
 const constraints=[where('kind','==',k)];if(!reviewer(k))constraints.push(where('actor','==',uid));
 const snap=await getDocsFromServer(query(coll(b),...constraints,limit(50)));
 if(version!==seq||user?.uid!==uid)return;
 if(snap.empty){$('rows').textContent='ما في طلبات ظاهرة.';return;}
 const sorted=snap.docs.sort((a,b)=>(b.data().at?.seconds??0)-(a.data().at?.seconds??0));
 for(const row of sorted){
  const d=row.data(), node=el('article','');
  node.append(el('strong',d.reference+' | '+(messages[d.status]??'غير معروف')),el('p',d.reason));
  if(d.decisionReason)node.append(el('p','سبب القرار: '+d.decisionReason));
  if(d.status==='pending'){
   const decide=async state=>{
    if(user?.uid!==uid||branch()!==b||kind()!==k)return;
    const reason=prompt('سبب القرار (بدون بيانات شخصية)')?.trim();if(!reason||reason.length>300)return;
    const ref=doc(coll(b),row.id);
    await runTransaction(db,async tx=>{const snapshot=await tx.get(ref);if(snapshot.data()?.status!=='pending')throw Error('الطلب مش بحالة انتظار.');
     tx.update(ref,{status:state,decidedBy:uid,decidedAt:serverTimestamp(),decisionReason:reason});});
    say('تم حفظ القرار فقط. ما ترحل اي مبلغ.');await load();
   };
   if(d.actor===uid)action('الغي الطلب',node,()=>decide('cancelled'));
   if(d.actor!==uid&&reviewer(k)){action('اعتمد الطلب',node,()=>decide('approved'));action('ارفض الطلب',node,()=>decide('rejected'));}
  }
  $('rows').append(node);
 }
}
async function work(f){if(busy)return;busy=true;try{await f();}catch(e){say(e.code==='permission-denied'?'Firestore رفض العملية. راجع الفرع والصلاحية ونشر القواعد.':e.message);}finally{busy=false;}}
$('form').onsubmit=e=>{e.preventDefault();work(async()=>{
 const b=branch(),k=kind(),uid=user?.uid,reference=$('reference').value.trim(),reason=$('reason').value.trim();
 if(!uid||!b||!opener(k))return;if(!code(reference)||!reason||reason.length>300)throw Error('راجع رمز المرجع والسبب.');
 await addDoc(coll(b),{kind:k,reference,reason,actor:uid,at:serverTimestamp(),status:'pending',decidedBy:null,decidedAt:null,decisionReason:null});
 $('reference').value='';$('reason').value='';say('تم تسجيل طلب. ما تسجل مبلغ او قيد.');await load();
});};
$('calc').onsubmit=e=>{e.preventDefault();const v=$('amount').value,n=$('count').valueAsNumber;
 if(!/^\d{1,8}(\.\d{1,3})?$/.test(v)||!Number.isInteger(n)||n<1||n>60){$('schedule').replaceChildren(el('li','راجع المبلغ وعدد الدفعات.'));return;}
 const [a,f='']=v.split('.'),amount=Number(a)*1000+Number(f.padEnd(3,'0'));
 if(amount<n){$('schedule').replaceChildren(el('li','المبلغ لا يكفي لدفعة بفلس واحد لكل قسط.'));return;}
 const p=Math.floor(amount/n),remainder=amount%n;
 $('schedule').replaceChildren(...Array.from({length:n},(_,i)=>el('li',((p+(i<remainder?1:0))/1000).toFixed(3)+' د.ا')));
};
$('branch').onchange=$('kind').onchange=$('refresh').onclick=()=>load().catch(e=>say(e.message));
$('login').onclick=()=>signInWithPopup(auth,provider).catch(e=>say(e.message));$('logout').onclick=()=>{if(!busy)signOut(auth);};
onAuthStateChanged(auth,async u=>{
 const stamp=++session;++seq;user=u;member=null;
 $('login').hidden=!!u;$('logout').hidden=!u;$('view').hidden=true;$('rows').replaceChildren();
 if(!u){say('سجل الدخول بحساب Google مفعل.');return;}
 try{
  const p=(await getDocFromServer(doc(db,'members',u.uid))).data();
  if(stamp!==session)return;if(p?.active!==true)throw Error('الحساب غير مفعل.');
  member=p;if(!has('branch.read'))throw Error('الحساب ما عنده صلاحية قراءة الفرع.');
  const rows=SINGLE_BRANCH_MODE?[await getDocFromServer(D('branches',STORE_BRANCH_ID))]:owner()?(await getDocsFromServer(query(C('branches'),limit(100)))).docs:await Promise.all((p.branchIds??[]).map(b=>getDocFromServer(D('branches',b))));
  if(stamp!==session)return;
  $('branch').replaceChildren(...visibleStoreRows(rows.filter(r=>r.data()?.active===true&&!r.id.startsWith('pos-test-'))).map(r=>new Option(r.data().name||r.id,r.id)));
  if(!branch()){say('ما في فرع فعلي فعال لهذا الحساب.');return;}
  if(SINGLE_BRANCH_MODE)bindStoreField($('branch'));$('view').hidden=false;say('طلبات الاقساط والذمم، بدون ترحيل.');await load();
 }catch(e){if(stamp===session)say(e.message);}
});
