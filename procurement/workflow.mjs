import {mountInlineMaster} from '../shared/inline-master.mjs?v=delivery2';
import {SINGLE_BRANCH_MODE,STORE_BRANCH_ID,visibleStoreRows,bindStoreField,verifyStoreBranch,storeRoleLabel} from '../single-branch.mjs?v=single1';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {getFirestore,doc,collection,query,where,limit,getDocFromServer,getDocsFromServer,serverTimestamp,runTransaction} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import * as receiveSdk from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {openReceiving} from './receiving.mjs';
import {createCostAdjustmentPanel} from './cost-adjustment-ui.mjs?v=cost1';
const config={apiKey:'AIzaSyAkLxyX9UOCk7AwwMdGiZ8ITiR_rKrFfmA',authDomain:'catch-262b5.firebaseapp.com',projectId:'catch-262b5',storageBucket:'catch-262b5.firebasestorage.app',messagingSenderId:'596446097181',appId:'1:596446097181:web:d54fac69ddafa0d9273bf4'};
const app=initializeApp(config), db=getFirestore(app), auth=getAuth(app);
const kinds={purchase_order:'امر شراء',purchase_receive:'استلام كامل او جزئي',purchase_return:'مرتجع شراء',supplier_quote:'عرض مورد',supplier_payment:'دفعة مورد'};
const states={draft:'مسودة',submitted:'مرسلة',cancelled:'ملغاة',pending:'بانتظار الموافقة',approved:'معتمد',rejected:'مرفوض'};
const $=id=>document.getElementById(id), key=x=>/^[a-zA-Z0-9_.-]{1,128}$/.test(x)&&x!=='.'&&x!=='..';
const el=(tag,t)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;return e;};
const hint=x=>$('feedback').textContent=x;
const root=b=>['erp','catchmobile','branches',b];
const ref=(c,k,i)=>doc(db,...root(c.branch),k,i);
const coll=(c,k)=>collection(db,...root(c.branch),k);
let current=null,busy=false;
 const masters=[
  mountInlineMaster({db,field:$('supplier'),kind:'supplier',context:()=>current,isBusy:()=>busy}),
  mountInlineMaster({db,field:$('new-line').elements.supplierId,kind:'supplier',context:()=>current,isBusy:()=>busy}),
  mountInlineMaster({db,field:$('new-line').elements.sku,kind:'item',context:()=>current,isBusy:()=>busy})
 ];const refreshMasters=()=>masters.forEach(m=>m.refresh());
const owner=c=>c.member.role==='owner';
const can=(c,k)=>owner(c)||(c.member.permissions??[]).includes(k);
const makeDraft=c=>can(c,'purchase.write')&&can(c,'cost.read');
const seeDraft=c=>can(c,'purchase.read')&&can(c,'cost.read');
const makeRequest=(c,k)=>can(c,'cost.read')&&(k==='supplier_payment'?can(c,'finance.write'):can(c,'purchase.write'));
const review=(c,k)=>owner(c)||(k!=='supplier_payment'&&c.member.role==='branch_manager'&&['purchase.read','inventory.write','cost.read'].every(x=>can(c,x)));
const pending=(c,k,reference,reason)=>({kind:k,reference,reason,actor:c.uid,at:serverTimestamp(),status:'pending',decidedBy:null,decidedAt:null,decisionReason:null});
const nz=(s,n)=>s.trim().length>0&&s.trim().length<=n;
async function work(f){if(busy)return;busy=true;try{await f();}catch(e){hint(e?.code==='permission-denied'?'العملية غير مصرح بها. تحقق من عضويتك وقواعد Firebase.':e.message||'تعذرت العملية.');}finally{busy=false;}}
function button(label,f){const e=el('button',label);e.type='button';e.onclick=()=>work(f);return e;}
function row(){const e=el('div');e.className='queue-row';return e;}
async function patchDraft(c,id,state,reason=''){
 if(current!==c)return;
 const d=ref(c,'purchaseDrafts',id), req=ref(c,'operationRequests',id);
 await runTransaction(db,async tx=>{
  const old=await tx.get(d);
  if(old.data()?.actor!==c.uid||old.data()?.state!=='draft')throw Error('المسودة لم تعد قابلة للتعديل.');
  tx.update(d,{state,updatedAt:serverTimestamp()});
  if(state==='submitted')tx.set(req,pending(c,'purchase_order',id,reason));
 });await render(c);hint('تم حفظ الحالة.');
}
function draftRow(c,d){
 const r=row(),v=d.data();r.append(el('strong',v.supplierId+' | '+states[v.state]),el('span',d.id),el('p',v.note||''));
 if(makeDraft(c)&&v.actor===c.uid&&v.state==='draft'){
  const reason=el('textarea');reason.placeholder='سبب طلب الموافقة';reason.maxLength=300;
  r.append(reason,button('ارسال للموافقة',async()=>{if(!nz(reason.value,300))throw Error('ادخل سبب الطلب.');await patchDraft(c,d.id,'submitted',reason.value.trim());}),button('الغاء المسودة',()=>patchDraft(c,d.id,'cancelled')));
 }
 return r;
}
function receiving(c){return openReceiving({db,sdk:receiveSdk,branch:c.branch,uid:c.uid});}
function requestRow(c,d){
 const r=row(),v=d.data();r.append(el('strong',kinds[v.kind]+' | '+states[v.status]),el('span',v.reference),el('p',v.reason));
 r.append(el('small','معرف الطلب: '+d.id));
 if(['purchase_order','purchase_receive','purchase_return'].includes(v.kind)){
  const detail=el('p');
  r.append(button('عرض تفاصيل الطلب',async()=>{
   if(current!==c)return;
   const x=await receiving(c).detail(v.kind,d.id);
   detail.textContent=x?(v.kind==='purchase_order'
    ?'الصنف: '+x.sku+' | المورد: '+x.supplierId+' | الكمية القصوى: '+x.quantity+' | تكلفة الوحدة: '+(x.costFils/1000).toFixed(3)+' د.ا'
    :v.kind==='purchase_return'?'وصل الاستلام: '+x.receiptId+' | الصنف: '+x.sku+' | كمية المرتجع: '+x.qty
    :'بند الشراء: '+x.lineId+' | الصنف: '+x.sku+' | الكمية: '+x.qty+' | فاتورة المورد: '+x.supplierInvoice)
    :'طلب عام بدون بند مرتبط للترحيل.';
  }),detail);
 }
 if(v.decisionReason)r.append(el('p','القرار: '+v.decisionReason));
 const allowed=v.status!=='pending'?[]:v.actor===c.uid?['cancelled']:review(c,v.kind)?['approved','rejected']:[];
 if(!allowed.length)return r;
 const reason=el('textarea');reason.placeholder='سبب القرار';reason.maxLength=300;r.append(reason);
 for(const next of allowed)r.append(button(states[next],async()=>{
  if(current!==c)return;
  if(!nz(reason.value,300))throw Error('ادخل سبب القرار.');
  const p=ref(c,'operationRequests',d.id);
  await runTransaction(db,async tx=>{
   const previous=await tx.get(p);
   if(previous.data()?.status!=='pending')throw Error('تم البت مسبقا.');
   tx.update(p,{status:next,decidedBy:c.uid,decidedAt:serverTimestamp(),decisionReason:reason.value.trim()});
  });await render(c);hint('تم تسجيل القرار دون ترحيل.');
 }));
 return r;
}
async function render(c){
 await costPanel.render(c);
 const d=$('drafts'),out=$('requests');
 $('receiving').hidden=!makeDraft(c);
 $('draft-panel').hidden=!seeDraft(c)&&!makeDraft(c);$('draft').hidden=!makeDraft(c);
 const choices=Object.entries(kinds).filter(([k])=>makeRequest(c,k));
 $('request-panel').hidden=choices.length===0;$('kind').replaceChildren(...choices.map(([k,n])=>new Option(n,k)));
 d.replaceChildren();out.replaceChildren();
 if(seeDraft(c)){
  const ds=await getDocsFromServer(query(coll(c,'purchaseDrafts'),limit(40)));
  if(current!==c)return;
  d.replaceChildren(...(ds.empty?[el('p','لا توجد مسودات معروضة.')]:ds.docs.map(x=>draftRow(c,x))));
 }
 if(!can(c,'cost.read')){out.append(el('p','عرض طلبات المشتريات يحتاج صلاحية التكلفة.'));return;}
 const writes=Object.keys(kinds).map(async k=>{
  const fs=[where('kind','==',k)];
  if(!review(c,k))fs.push(where('actor','==',c.uid));
  return (await getDocsFromServer(query(coll(c,'operationRequests'),...fs,limit(20)))).docs;
 });
 const checks=await Promise.allSettled(writes);
 if(current!==c)return;
 const list=checks.flatMap(x=>x.status==='fulfilled'?x.value:[]);
 list.sort((a,b)=>(b.data().at?.toMillis()??0)-(a.data().at?.toMillis()??0));
 out.replaceChildren(...(list.length?list.map(x=>requestRow(c,x)):[el('p','لا توجد طلبات معروضة.')]));
 if(checks.some(x=>x.status==='rejected'))out.append(el('p','لم يتم تحميل بعض انواع الطلبات. قد تكون خارج صلاحيتك.'));
}
const costPanel=createCostAdjustmentPanel({db,sdk:receiveSdk,workspace:$('workspace'),getCurrent:()=>current,notify:hint,run:work});
$('login').onclick=()=>signInWithPopup(auth,new GoogleAuthProvider()).catch(e=>hint(e.message));
$('logout').onclick=()=>work(()=>signOut(auth));
onAuthStateChanged(auth,async u=>{current=null;costPanel.clear();refreshMasters();$('workspace').hidden=true;$('scope').hidden=true;$('login').hidden=!!u;$('logout').hidden=!u;if(!u){hint('سجل الدخول.');return;}if(!SINGLE_BRANCH_MODE){$('scope').hidden=false;hint('افتح فرعا مصرحا لك.');return;}try{const m=(await getDocFromServer(doc(db,'members',u.uid))).data();const b=await verifyStoreBranch(db,doc,getDocFromServer,m);if(auth.currentUser?.uid!==u.uid)return;bindStoreField($('branch'),b);$('scope').requestSubmit();}catch(e){if(auth.currentUser?.uid===u.uid)hint(e.message);}});
$('scope').onsubmit=e=>{e.preventDefault();work(async()=>{
 const uid=auth.currentUser?.uid,branch=$('branch').value.trim();if(!uid||!/^[A-Za-z0-9_-]{1,40}$/.test(branch))throw Error('رمز الفرع غير صالح.');
 const [m,b]=await Promise.all([getDocFromServer(doc(db,'members',uid)),getDocFromServer(doc(db,...root(branch)))]);
 const c={uid,branch,member:m.data()??{},pricing:b.data()?.pricing};
 if(c.member.active!==true||b.data()?.active!==true||!can(c,'branch.read')||(!owner(c)&&!c.member.branchIds?.includes(branch)))throw Error('الفرع غير متاح لهذا الحساب.');
 if(auth.currentUser?.uid!==uid)return;
 current=c;refreshMasters();$('current').textContent=b.data()?.name||branch;$('workspace').hidden=false;
 await render(c);hint(SINGLE_BRANCH_MODE?'تم فتح المشتريات.':'تم فتح الفرع.');
});};
$('refresh').onclick=()=>work(async()=>{if(current)await render(current);});
$('draft').onsubmit=e=>{e.preventDefault();work(async()=>{
 const c=current;if(!c||!makeDraft(c))return;
 const supplierId=$('supplier').value.trim(),note=$('note').value.trim();
 if(!key(supplierId)||note.length>300)throw Error('راجع مرجع المورد والملاحظة.');
 const p=doc(coll(c,'purchaseDrafts'));
 await runTransaction(db,async tx=>{tx.set(p,{supplierId,currency:'JOD',note,actor:c.uid,createdAt:serverTimestamp(),updatedAt:serverTimestamp(),state:'draft'});});
 $('draft').reset();await render(c);hint('تم حفظ المسودة.');
});};
$('request').onsubmit=e=>{e.preventDefault();work(async()=>{
 const c=current,k=$('kind').value,reference=$('reference').value.trim(),why=$('reason').value.trim();
 if(!c||!Object.hasOwn(kinds,k)||!makeRequest(c,k))return;
 if(!key(reference)||!nz(why,300))throw Error('راجع مرجع العملية والسبب.');
 const p=doc(coll(c,'operationRequests'));
 await runTransaction(db,async tx=>{tx.set(p,pending(c,k,reference,why));});
 $('request').reset();await render(c);hint('تم ارسال الطلب دون ترحيل.');
});};

for(const [id,handler] of [
 ['new-line',async(api,v)=>'معرف بند الشراء: '+await api.order({...v,quantity:Number(v.quantity)})],
 ['new-receipt',async(api,v)=>'معرف طلب الاستلام: '+await api.requestReceipt({...v,qty:Number(v.qty)})],
 ['new-purchase-return',async(api,v)=>'معرف طلب المرتجع: '+await api.requestReturn({...v,qty:Number(v.qty)})],
 ['post-purchase-return',async(api,v)=>{const r=await api.postReturn(v.id);return 'مرتجع مورد محفوظ: '+r.id+' | الكمية: '+r.qty;}],
 ['post-receipt',async(api,v)=>{const r=await api.post(v.id.trim());return 'استلام محفوظ: '+r.id+' | الكمية: '+r.qty;}]
]){
 $(id).onsubmit=e=>{e.preventDefault();work(async()=>{
  const c=current;if(!c||!makeDraft(c))return;
  const values=Object.fromEntries([...new FormData($(id))].map(([k,v])=>[k,String(v).trim()]));
  const msg=await handler(receiving(c),values);hint(msg);await render(c);
 });};
}
