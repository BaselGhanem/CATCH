import {SINGLE_BRANCH_MODE,STORE_BRANCH_ID,visibleStoreRows,bindStoreField,verifyStoreBranch,storeRoleLabel} from '../single-branch.mjs?v=single1';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,onAuthStateChanged,signOut} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import * as fs from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {validBranch,validReference,kinds,states,intent,quoteState,sameIntent} from './model.mjs';
import {printableSummary} from './projections.mjs?v=20261223-3';
const app=initializeApp({apiKey:'AIzaSyAkLxyX9UOCk7AwwMdGiZ8ITiR_rKrFfmA',authDomain:'catch-262b5.firebaseapp.com',projectId:'catch-262b5',appId:'1:596446097181:web:d54fac69ddafa0d9273bf4'});
const auth=getAuth(app),db=fs.getFirestore(app),provider=new GoogleAuthProvider();
provider.setCustomParameters({prompt:'select_account'});
const $=id=>document.getElementById(id),el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n;};
const query=new URLSearchParams(location.search),initialBranch=query.get('branch')??'',deepQuote=query.get('quote')??'';
const date=new Intl.DateTimeFormat('ar-JO',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Amman'}),money=n=>Number.isSafeInteger(n)&&n>=0?(n/1000).toFixed(3)+' د.ا.':'القيمة غير متاحة',time=t=>t?.toDate&&Number.isFinite(+t.toDate())?date.format(t.toDate()):'غير محدد';
const label=s=>states[s]??'غير محدد';
const status=t=>$('notice').textContent=t;
const containerIds=['repair-list','invoice-list','warranty-list','inbox-list','updates-list'];
let ctx=null,epoch=0,busy=false,requestPending=null;
const base=c=>['erp','catchmobile','branches',c.branch,'portalUsers',c.uid];
const ref=(c,section,id)=>fs.doc(db,...base(c),section,id);
const current=c=>ctx===c&&auth.currentUser?.uid===c.uid&&c.epoch===epoch;
function clear(){
 ctx=null;epoch++;requestPending=null;$('workspace').hidden=true;$('workspace').inert=true;
 containerIds.forEach(id=>$(id).replaceChildren());
 $('request-form').reset();$('consent-form').reset();$('access').hidden=false;
}
function record(title,lines){const r=el('article',undefined,'record');r.append(el('h3',title));for(const line of lines)if(line)r.append(el('p',line));return r;}
function downloadable(c,title,lines,ref,publishedAt){const r=record(title,lines),btn=el('button','تنزيل الملخص للطباعة','quiet');btn.type='button';btn.onclick=()=>{if(!current(c))return;run(c,async()=>{const fresh=await fs.getDocFromServer(ref);if(!current(c))return;if(!fresh.exists()||fresh.data().publishedAt?.toMillis()!==publishedAt?.toMillis()){status('تغير المستند. حدث الصفحة وحاول مجددا.');await load(c);return;}const blob=new Blob([printableSummary(title,lines)],{type:'text/html;charset=utf-8'}),url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='CATCH-summary.html';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});};r.append(btn);return r;}
function fill(id,rows,empty){$(id).replaceChildren(...(rows.length?rows:[el('p',empty)]));}
function unavailable(id){fill(id,[],'تعذر تحميل سجلات هذا القسم. حاول التحديث.');}
function sorted(rows){return rows.sort((a,b)=>((b.data().at??b.data().issuedAt??b.data().updatedAt)?.toMillis?.()??0)-((a.data().at??a.data().issuedAt??a.data().updatedAt)?.toMillis?.()??0));}
async function list(c,name){
 const docs=await fs.getDocsFromServer(fs.query(fs.collection(db,...base(c),name),fs.limit(100)));
 return sorted([...docs.docs]);
}
function disableAll(state){$('refresh').disabled=state;$('change').disabled=state;$('branch-form').querySelector('button').disabled=state;$('request-form').querySelector('button').disabled=state;$('consent-form').querySelector('button').disabled=state;}
async function run(c,fn){
 if(busy||!current(c))return;
 busy=true;disableAll(true);
 try{await fn();}catch(e){if(current(c)){if(e.code==='permission-denied'){clear();status('لم يعد الوصول للحساب معتمدا. تواصل مع المحل.');}else status('تعذر اتمام العملية. تحقق من الاتصال ثم حاول مجددا.');}}
 finally{busy=false;disableAll(false);}
}
async function saveDecision(c,id,decision){
 if(!validReference(id)||!['accept','decline'].includes(decision)||!current(c))return;
 await run(c,async()=>{
  const [q,a]=await Promise.all([fs.getDocFromServer(ref(c,'repairStatus',id)),fs.getDocFromServer(ref(c,'quoteResponses',id))]);if(!current(c))return;
  if(quoteState(q.data(),a.data())!=='pending'){status('العرض غير متاح للرد.');await load(c);return;}
  try{await fs.setDoc(ref(c,'quoteResponses',id),{decision,at:fs.serverTimestamp()});}
  catch(e){const reply=await fs.getDocFromServer(ref(c,'quoteResponses',id));if(!reply.exists())throw e;}
  if(current(c)){status('تم تسجيل قرارك، ولا توجد اي دفعة منفذة من البوابة.');await load(c);}
 });
}
function renderRepairs(c,rows,answers){
 const map=new Map(answers.map(a=>[a.id,a.data()]));
 const cards=rows.map(x=>{
 const q=x.data();
 if(q.kind==='repair_quote'){
  const state=quoteState(q,map.get(x.id)),r=record('عرض تكلفة الصيانة',['مرجع الجهاز: '+(q.intakeId??x.id),'الصلاحية: '+time(q.expiresAt)]);
  if(x.id===deepQuote)r.id='requested-quote';
  r.append(el('p',money(q.totalMills),'amount'),el('small',({accepted:'تم تسجيل الموافقة',declined:'تم تسجيل الرفض',pending:'بانتظار قرارك',unavailable:'العرض منتهي او غير متاح'})[state]));
  if(state==='pending'){const box=el('div',undefined,'actions');for(const [decision,caption] of [['accept','الموافقة على التكلفة'],['decline','رفض العرض']]){const b=el('button',caption,decision==='accept'?'primary':'quiet');b.type='button';b.onclick=()=>saveDecision(c,x.id,decision);box.append(b);}r.append(box);}
  return r;
 }
 // Only customer-safe fields on an explicitly identified projection.
 if(q.kind==='repair_status')return record('متابعة الصيانة',['المرجع: '+(q.intakeId??x.id),'الحالة: '+label(q.status),'آخر تحديث: '+time(q.updatedAt),q.expectedAt?'الموعد المتوقع: '+time(q.expectedAt):'']);
 return null;
 }).filter(Boolean);
 fill('repair-list',cards,'لا توجد عروض او تحديثات صيانة منشورة لحسابك حاليا.');
}
async function load(c){
 const [rs,ans,inv,war,inbox,appointments,messages,consent]=await Promise.allSettled([
 list(c,'repairStatus'),list(c,'quoteResponses'),list(c,'invoiceSummaries'),list(c,'warrantyStatus'),list(c,'inbox'),list(c,'appointments'),list(c,'customerMessages'),fs.getDocFromServer(ref(c,'communication','consent'))]);
 if(!current(c))return;
 if(consent.status!=='fulfilled'){clear();status('تعذر توثيق صلاحية الوصول. لم تعرض البيانات.');return;}
 if(rs.status==='fulfilled'&&ans.status==='fulfilled'){
  const repairs=rs.value,answers=ans.value;
  // An exact deep link must not rely on the bounded list.
  if(validReference(deepQuote)&&!repairs.some(x=>x.id===deepQuote)){
   try{const [q,a]=await Promise.all([fs.getDocFromServer(ref(c,'repairStatus',deepQuote)),fs.getDocFromServer(ref(c,'quoteResponses',deepQuote))]);if(q.exists())repairs.unshift(q);if(a.exists()&&!answers.some(x=>x.id===a.id))answers.push(a);}catch{}
  }
  if(!current(c))return;renderRepairs(c,repairs,answers);
 }else unavailable('repair-list');
 if(inv.status==='fulfilled')fill('invoice-list',inv.value.map(x=>{const d=x.data(),title=(d.kind==='cash_invoice_issued_summary'?'فاتورة نقدية عند الاصدار ':'فاتورة ')+(d.invoiceNo??x.id),lines=['التاريخ: '+time(d.issuedAt),'المجموع: '+money(d.totalMills),'المدفوع: '+money(d.paidMills),'المتبقي: '+money(d.balanceMills),d.kind==='cash_invoice_issued_summary'?'الملخص وقت اصدار الفاتورة، لا يشمل المرتجعات اللاحقة.':'',d.publishedAt?'آخر نشر من المحل: '+time(d.publishedAt):'',...(d.reversed===true?['الفاتورة معكوسة','مبلغ الرد المستحق: '+money(d.refundDueMills),'تم رد: '+money(d.refundPaidMills)]:[])];return ['credit_invoice_summary','cash_invoice_issued_summary'].includes(d.kind)?downloadable(c,title,lines,ref(c,'invoiceSummaries',x.id),d.publishedAt):record(title,lines);}), 'لا توجد ملخصات فواتير منشورة لحسابك.');else unavailable('invoice-list');
 if(war.status==='fulfilled')fill('warranty-list',war.value.map(x=>{const d=x.data(),title='كفالة '+(d.productName??x.id),lines=['رقم المرجع: '+x.id,'الحالة: '+(d.kind==='repair_warranty_summary'?(d.expiresAt?.toMillis()>Date.now()?'سارية':'منتهية'):label(d.status)),'تاريخ الانتهاء: '+time(d.expiresAt),d.terms?'الشروط: '+d.terms:'',d.publishedAt?'آخر نشر من المحل: '+time(d.publishedAt):''];return d.kind==='repair_warranty_summary'?downloadable(c,title,lines,ref(c,'warrantyStatus',x.id),d.publishedAt):record(title,lines);}), 'لا توجد ملخصات كفالات منشورة لحسابك.');else unavailable('warranty-list');
 if(inbox.status==='fulfilled')fill('inbox-list',inbox.value.map(x=>{const d=x.data();return record(kinds[d.kind]??'طلب',['مرجع الطلب: '+x.id,d.reference?'مرجع الموضوع: '+d.reference:'',d.comment,'تم ارساله: '+time(d.at)]);}), 'لم ترسل طلبات حتى الآن.');else unavailable('inbox-list');
 if(appointments.status==='fulfilled'&&messages.status==='fulfilled')fill('updates-list',[...appointments.value.map(x=>{const d=x.data();return record('موعد '+x.id,['الحالة: '+(d.status==='confirmed'?'مؤكد':label(d.status)),'التاريخ: '+time(d.scheduledAt),d.reason?'سبب الالغاء: '+d.reason:'']);}),...messages.value.map(x=>{const d=x.data();return record('رد المحل',['التاريخ: '+time(d.at),String(d.message??'')]);})],'لا توجد مواعيد او ردود منشورة لحسابك.');else unavailable('updates-list');
 const d=consent.value.data();$('consent-form').elements.whatsapp.checked=d?.whatsapp===true;$('consent-form').elements.email.checked=d?.email===true;
 $('access').hidden=true;$('workspace').hidden=false;$('workspace').inert=false;$('branch-name').textContent='المحل: '+c.branch;$('branch-name').hidden=SINGLE_BRANCH_MODE;
}
async function connect(u,branch){
 clear();const c={uid:u.uid,branch,epoch};ctx=c;if(!validBranch(branch)){status('ادخل رمز محل صحيح.');return;}
 status('جاري التحقق من اعتماد الحساب…');
 try{await fs.getDocFromServer(ref(c,'communication','consent'));if(!current(c))return;await load(c);if(current(c)){status('تم تحديث ملفك الخاص. تعرض البوابة حتى 100 سجل لكل قسم.');if(deepQuote)$('requested-quote')?.scrollIntoView({block:'center'});}}
 catch{if(current(c)){clear();status(SINGLE_BRANCH_MODE?'لم يعتمد المحل هذا الحساب بعد. انسخ معرف حسابك للتوثيق.':'لم يعتمد المحل هذا الحساب، او رمز المحل غير صحيح. انسخ معرفك للمحل لتوثيقه.');}}
}
$('login').onclick=async()=>{try{await signInWithPopup(auth,provider);}catch{status('لم يكتمل تسجيل الدخول. حاول مرة اخرى.');}};
$('logout').onclick=async()=>{clear();try{await signOut(auth);}catch{status('تعذر تسجيل الخروج، اعد المحاولة.');}};
$('copy-uid').onclick=async()=>{const u=auth.currentUser;if(!u)return;const detail='Google: '+(u.email??'')+'\nUID: '+u.uid;try{await navigator.clipboard.writeText(detail);status('تم نسخ بريد ومعرف حسابك. شاركهما مع موظف المحل الموثوق فقط.');}catch{status(detail);}};
$('branch-form').onsubmit=e=>{e.preventDefault();const u=auth.currentUser;if(u)connect(u,e.currentTarget.elements.branch.value.trim());};
$('change').onclick=()=>{if(SINGLE_BRANCH_MODE)return;clear();status('اختر رمز المحل.');};
$('refresh').onclick=()=>{const c=ctx;if(c)run(c,async()=>{await load(c);if(current(c))status('تم تحديث ملفك الخاص.');});};
$('request-form').onsubmit=e=>{
 e.preventDefault();const c=ctx,f=e.currentTarget;if(!c)return;
 let data;try{data=intent(f.elements.kind.value,f.elements.reference.value,f.elements.comment.value);}catch(err){status(err.message);return;}
 run(c,async()=>{
  if(requestPending&&!sameIntent(requestPending.data,data)){status('يوجد طلب غير مؤكد؛ اعد نفس البيانات للتحقق من الارسال السابق.');return;}
  const id=requestPending?.id??crypto.randomUUID();requestPending={id,data};
  try{await fs.setDoc(ref(c,'inbox',id),{...data,at:fs.serverTimestamp()});}
  catch(err){try{const r=await fs.getDocFromServer(ref(c,'inbox',id));if(!r.exists()||!sameIntent(r.data(),data))throw err;}catch{if(err.code==='permission-denied'||err.code==='invalid-argument')requestPending=null;throw err;}}
  if(!current(c))return;requestPending=null;f.reset();await load(c);if(current(c))status('تم تسجيل طلبك. رقم المرجع: '+id+'. بانتظار مراجعة المحل.');
 });
};
$('consent-form').onsubmit=e=>{e.preventDefault();const c=ctx,f=e.currentTarget;if(!c)return;run(c,async()=>{
 await fs.setDoc(ref(c,'communication','consent'),{whatsapp:f.elements.whatsapp.checked,email:f.elements.email.checked,updatedAt:fs.serverTimestamp()});
 if(current(c))status('تم حفظ تفضيلات التواصل.');
});};
onAuthStateChanged(auth,u=>{
 clear();$('login').hidden=!!u;$('logout').hidden=!u;$('copy-uid').hidden=!u;$('branch-form').hidden=SINGLE_BRANCH_MODE||!u;
 $('auth-note').textContent=u?'تم تسجيل الدخول. يلزم اعتماد المحل لهذا الحساب.':'ادخل بحساب Google الذي اعتمده المحل.';
 if(u&&SINGLE_BRANCH_MODE){bindStoreField($('branch-form').elements.branch);$('change').hidden=true;if(initialBranch&&initialBranch!==STORE_BRANCH_ID){status('هذا الرابط ليس ضمن المحل الحالي.');return;}connect(u,STORE_BRANCH_ID);}else if(u&&validBranch(initialBranch)){$('branch-form').elements.branch.value=initialBranch;connect(u,initialBranch);}else status(u?'ادخل رمز المحل.':'');
},()=>{clear();status('تعذر التحقق من الجلسة.');});
