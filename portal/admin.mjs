import {mountInlineMaster} from '../shared/inline-master.mjs?v=inline1';
import {SINGLE_BRANCH_MODE,STORE_BRANCH_ID,visibleStoreRows,bindStoreField,verifyStoreBranch,storeRoleLabel} from '../single-branch.mjs?v=single1';
import qrcode from './vendor/qrcode.mjs';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,onAuthStateChanged,signOut} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import * as fs from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {validBranch,validReference,kinds,states} from './model.mjs';
import {appointmentSummary} from './projections.mjs?v=booking1';
import {SOURCE_QUERIES,PAGE_SIZE,verifyBinding,documentBasis,buildCustomerDocument,inspectCandidates,reconcileDocument} from './document-sync.mjs?v=portalsync1';
import {maskedJordanMobile,replyChoices,templateText,replyMessage,recordPortalReply} from './contact-workflow.mjs?v=contactreadiness1';
const app=initializeApp({apiKey:'AIzaSyAkLxyX9UOCk7AwwMdGiZ8ITiR_rKrFfmA',authDomain:'catch-262b5.firebaseapp.com',projectId:'catch-262b5',appId:'1:596446097181:web:d54fac69ddafa0d9273bf4'});
const auth=getAuth(app),db=fs.getFirestore(app),provider=new GoogleAuthProvider();
provider.setCustomParameters({prompt:'select_account'});
const $=id=>document.getElementById(id),el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n;};
const status=v=>$('notice').textContent=v;
const base=c=>['erp','catchmobile','branches',c.branch];
const doc=(c,k,id)=>fs.doc(db,...base(c),k,id);
const projection=(c,k,id)=>fs.doc(db,...base(c),'portalUsers',c.uid,k,id);
const access=c=>doc(c,'portalAccess',c.uid);
let ctx=null,epoch=0,ownerUid=null,busy=false,verifiedContact=null,inspected=null,inspectedDocument=null,syncPage=null;
const master=mountInlineMaster({db,field:$('bind').elements.customerRef,kind:'customer',context:()=>ctx&&ownerUid?{uid:ownerUid,branch:ctx.branch,member:{active:true,role:'owner'}}:null,isBusy:()=>busy,onSelect:()=>{$('bind').elements.customerRef.dispatchEvent(new Event('input'));}});
 const current=c=>ctx===c&&auth.currentUser?.uid===ownerUid&&c.epoch===epoch;
function wipe(){clearSync();$('contact-readiness').replaceChildren();$('communication-panel').hidden=true;ctx=null;master.refresh();epoch++;verifiedContact=null;inspected=null;inspectedDocument=null;$('publish-document').reset();$('document-preview').textContent='';$('workspace').hidden=true;$('requests').replaceChildren();$('bind').reset();$('publish').reset();$('contact').textContent='';$('state').textContent='';$('qr-area').hidden=true;$('qr-code').replaceChildren();}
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
 clearSync();$('communication-panel').hidden=true;$('contact-readiness').replaceChildren();const a=await fs.getDocFromServer(access(c));if(!current(c))return;
 const d=a.data();$('selected').textContent='الفرع: '+c.branch+' / العميل: '+c.uid;
 $('bind').hidden=a.exists();$('active-tools').hidden=d?.active!==true;$('request-panel').hidden=true;$('status-panel').hidden=true;$('documents-panel').hidden=true;$('requests').replaceChildren();
 $('workspace').hidden=false;
 if(!a.exists()){$('binding').textContent='غير معتمد. يلزم التحقق من الهوية قبل الربط.';return;}
 $('binding').textContent='مرجع العميل: '+d.customerRef+' | '+(d.active===true?'معتمد':'ملغاة صلاحيته - لا يمكن اعادة الربط');
 if(d.active!==true)return;
 try{await contact(c,d.customerRef);}catch{if(current(c))status('جهة الاتصال غير فعالة. يمكن الغاء صلاحية الحساب.');return;}
 if(!current(c))return;
 $('request-panel').hidden=false;$('status-panel').hidden=false;const verified=!!d.verifiedAt?.toMillis;$('documents-panel').hidden=!verified;$('communication-panel').hidden=!(verified&&validReference(d.verifiedBy));
 const box=$('requests');
 const list=async name=>[...(await fs.getDocsFromServer(fs.query(fs.collection(db,...base(c),'portalUsers',c.uid,name),fs.limit(100)))).docs];
 const [entries,replies,appointments]=await Promise.all([list('inbox'),list('customerMessages'),verified?list('appointments'):Promise.resolve([])]);if(!current(c))return;
 const by=new Map(replies.map(x=>[x.id,x.data()])), appointmentBy=new Map(appointments.map(x=>[x.id,x.data()]));
 if(!entries.length)box.append(el('p','لا توجد طلبات مسجلة.'));
 for(const x of entries){const d=x.data(),r=el('article',undefined,'record');r.append(el('h3',kinds[d.kind]??'طلب'),el('p',d.comment??''),el('small','المرجع: '+x.id+(d.reference?' | '+d.reference:'')));
  if(d.kind==='appointment'&&verified){
   const booking=appointmentBy.get(x.id);
   if(booking){r.append(el('p','الموعد: '+dateText(booking.scheduledAt)+' | '+(booking.status==='confirmed'?'مؤكد':'ملغى')));
    if(booking.status==='confirmed'){const f=el('form'),why=el('input');why.required=true;why.maxLength=300;why.placeholder='سبب الالغاء';const btn=el('button','الغاء الموعد','quiet');f.append(why,btn);f.onsubmit=e=>{e.preventDefault();work(c,async()=>{const reason=why.value.trim();if(!reason||reason.length>300)throw Error('حدد سبب الالغاء.');await activeBinding(c);const target=projection(c,'appointments',x.id);await fs.runTransaction(db,async tx=>{const old=(await tx.get(target)).data();if(old?.status!=='confirmed'||old.scheduledAt?.toMillis()!==booking.scheduledAt?.toMillis())throw Error('تغير الموعد، حدث الصفحة.');if(old.slotId){const lock=doc(c,'appointmentSlots',old.slotId),l=(await tx.get(lock)).data();if(l?.uid!==c.uid||l?.requestId!==x.id)throw Error('تعذر مطابقة حجز الموعد.');tx.delete(lock);}tx.update(target,{status:'cancelled',cancelledAt:fs.serverTimestamp(),reason});});if(current(c)){status('تم الغاء الموعد داخل البوابة.');await load(c);}});};r.append(f);}
   }else{const f=el('form'),at=el('input');at.type='datetime-local';at.step='1800';at.required=true;const label=el('label','موعد الفرع (بتوقيت عمان)');label.append(at);f.append(label,el('small','كل موعد 30 دقيقة. تحقق من عدم تعارض الحجوزات القديمة قبل التأكيد.'),el('button','تأكيد الموعد داخل البوابة','primary'));f.onsubmit=e=>{e.preventDefault();work(c,async()=>{await activeBinding(c);const target=projection(c,'appointments',x.id),when=fs.Timestamp.fromDate(new Date(at.value+':00+03:00'));const data=appointmentSummary(x.id,d,when,Date.now(),fs.serverTimestamp());await fs.runTransaction(db,async tx=>{if((await tx.get(target)).exists())throw Error('الموعد مؤكد او ملغى مسبقا، حدث الصفحة.');const lock=doc(c,'appointmentSlots',data.slotId);if((await tx.get(lock)).exists())throw Error('هذه الفترة محجوزة. اختر وقتا اخر.');tx.set(target,data);tx.set(lock,{uid:c.uid,requestId:x.id,scheduledAt:when});});if(current(c)){status('تم تأكيد الموعد داخل البوابة فقط.');await load(c);}});};r.append(f);}
  }
  const reply=by.get(x.id);if(reply){r.append(el('p','رد الفرع: '+reply.message));}
  else {const f=el('form'),input=el('textarea'),choice=el('select'),counter=el('small','0 / 300'),label=el('label','قالب رد اختياري');input.required=true;input.maxLength=300;input.rows=3;input.placeholder='معاينة وتعديل الرد داخل البوابة فقط';
  for(const option of replyChoices(d.kind))choice.append(new Option(option.label,option.key));label.append(choice);
  const count=()=>counter.textContent=input.value.length+' / 300';choice.onchange=()=>{if(!choice.value)return;if(input.value.trim()&&!confirm('استبدال النص الحالي بالقالب المختار؟')){choice.value='';return;}input.value=templateText(choice.value,d.kind);count();};input.oninput=count;
  f.append(label,input,counter,el('small','راجع النص قبل النشر. لا تضع كلمة مرور او بيانات بطاقة او رمز تحقق.'),el('button','نشر رد داخل بوابة العميل','primary'));
  f.onsubmit=e=>{e.preventDefault();work(c,async()=>{const message=replyMessage(input.value);const customerRef=await verifiedCustomer(c),requestId=x.id;ensureCurrent(c);
   const outcome=await fs.runTransaction(db,async tx=>{ensureCurrent(c);const out=await recordPortalReply({requestId,expectedKind:d.kind,customerRef,message,readBinding:async()=>(await tx.get(access(c))).data(),readContact:async id=>(await tx.get(doc(c,'crmContacts',id))).data(),readRequest:async id=>(await tx.get(projection(c,'inbox',id))).data(),readReply:async id=>(await tx.get(projection(c,'customerMessages',id))).data(),write:async(id,data)=>{ensureCurrent(c);tx.set(projection(c,'customerMessages',id),data);},publishedAt:fs.serverTimestamp()});ensureCurrent(c);return out;});
   if(current(c)){status(outcome==='recorded'?'هذا الرد محفوظ مسبقا.':'تم نشر الرد داخل البوابة. لم ترسل رسالة خارجية.');await load(c);}
  });};r.append(f);}box.append(r);
 }
}
$('lookup').onsubmit=e=>{e.preventDefault();if(busy||auth.currentUser?.uid!==ownerUid)return;const f=e.currentTarget,branch=f.elements.branch.value.trim(),uid=f.elements.uid.value.trim();if(!validBranch(branch)||!validReference(uid)){status('تحقق من رمز الفرع ومعرف الحساب.');return;}wipe();const c={branch,uid,epoch};ctx=c;master.refresh();work(c,()=>load(c));};
$('refresh').onclick=()=>{if(ctx)work(ctx,()=>load(ctx));};
$('check-contact').onclick=()=>{const c=ctx;if(c)work(c,async()=>{
 const box=$('contact-readiness');box.replaceChildren(el('p','جاري فحص جهة الاتصال...'));
 const customerRef=await verifiedCustomer(c),record=await contact(c,customerRef);ensureCurrent(c);
 const mobile=maskedJordanMobile(record.mobile);box.replaceChildren(el('p',mobile?'رقم الجوال المسجل ضمن الصيغة الاردنية: '+mobile+' (لا يثبت الملكية او توفر واتساب).':'رقم الجوال المسجل خارج الصيغة الاردنية المدعومة. راجع جهة الاتصال بدون تعديل تلقائي.'));
 // Consent is deliberately customer-only under the existing rules.
 try{const result=await fs.getDocFromServer(projection(c,'communication','consent'));ensureCurrent(c);
  const d=result.data();box.append(el('p',d?.whatsapp===true&&d.updatedAt?.toMillis?'يوجد تفضيل واتساب محفوظ؛ الارسال الخارجي غير مفعل في هذا الاصدار.':'لا توجد موافقة واتساب قابلة للاعتماد من السجل المقروء.'));
 }catch(e){ensureCurrent(c);box.append(el('p',e?.code==='permission-denied'?'صلاحيات المالك الحالية لا تتيح قراءة موافقة واتساب الخاصة بالعميل. لا يمكن اعتمادها.':'تعذر التحقق من موافقة التواصل. لا تفترض الموافقة.'));}
 box.append(el('p','البديل: اختر قالب رد داخل البوابة في طلب وارد، واطلب من العميل اختيار تفضيلاته اذا رغِب. لا يتم فتح WhatsApp او مشاركة الرقم خارج النظام.'));
});};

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
const dateText=t=>t?.toDate?new Intl.DateTimeFormat('ar-JO',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Amman'}).format(t.toDate()):'غير متاح';
const money=n=>(n/1000).toFixed(3)+' د.ا.';
const stampExpiry=(t,days)=>new fs.Timestamp(t.seconds+days*86400,t.nanoseconds);
function ensureCurrent(c){if(!current(c))throw Error('تغير حساب العميل او انتهت الجلسة.');}
async function verifiedCustomer(c){
 const d=(await fs.getDocFromServer(access(c))).data();ensureCurrent(c);if(d?.active!==true||!validReference(d.customerRef))throw Error('حساب العميل غير معتمد.');return verifyBinding(d,await contact(c,d.customerRef));
}
async function getCustomerDocument(c,kind,id){
 const customerRef=await verifiedCustomer(c),read=async(k,key)=>(await fs.getDocFromServer(doc(c,k,key))).data();
 const r=await buildCustomerDocument(kind,id,customerRef,read,stampExpiry,fs.serverTimestamp());ensureCurrent(c);
 if(!r)throw Error('لم تسلم الصيانة او لم تصدر كفالة لهذا العميل.');
 return r;
}
async function syncOne(c,kind,id,customerRef,basis,allowNew){
 ensureCurrent(c);
 return fs.runTransaction(db,async tx=>{
  ensureCurrent(c);
  const read=async(k,key)=>(await tx.get(doc(c,k,key))).data(),readProjection=async(k,key)=>(await tx.get(projection(c,k,key))).data();
  const result=await reconcileDocument({kind,id,customerRef,readBinding:async()=>(await tx.get(access(c))).data(),readContact:async key=>read('crmContacts',key),read,readProjection,
   write:async(k,key,data)=>{ensureCurrent(c);tx.set(projection(c,k,key),data);},timestamp:stampExpiry,publishedAt:fs.serverTimestamp(),expectedBasis:basis,allowNew});
  ensureCurrent(c);return result;
 });
}
function documentText(d){return d.kind==='cash_invoice_issued_summary'?'فاتورة '+d.invoiceNo+' | مدفوعة عند الاصدار '+money(d.totalMills)+' (لا تشمل الردود اللاحقة)':d.kind==='credit_invoice_summary'?'فاتورة '+d.invoiceNo+' | الاجمالي '+money(d.totalMills)+' | المدفوع '+money(d.paidMills)+' | المتبقي '+money(d.balanceMills)+(d.reversed?' | معكوسة | رد مستحق '+money(d.refundDueMills)+' | رد مدفوع '+money(d.refundPaidMills):''):d.productName+' | تنتهي '+dateText(d.expiresAt)+' | '+d.terms;}
const docForm=$('publish-document');
docForm.oninput=()=>{inspectedDocument=null;$('document-preview').textContent='';};
$('inspect-document').onclick=()=>{const c=ctx;if(c)work(c,async()=>{inspectedDocument=null;const kind=docForm.elements.kind.value,id=docForm.elements.reference.value.trim(),r=await getCustomerDocument(c,kind,id);if(!current(c))return;inspectedDocument={kind,id,basis:documentBasis(r.data)};$('document-preview').textContent=documentText(r.data);});};
docForm.onsubmit=e=>{e.preventDefault();const c=ctx;if(c)work(c,async()=>{const kind=docForm.elements.kind.value,id=docForm.elements.reference.value.trim();if(!inspectedDocument||inspectedDocument.kind!==kind||inspectedDocument.id!==id)throw Error('اعرض المستند الفعلي قبل النشر.');const r=await getCustomerDocument(c,kind,id);if(!current(c))return;if(documentBasis(r.data)!==inspectedDocument.basis)throw Error('تغير المصدر بعد العرض. اعرض المستند مجددا.');const customerRef=await verifiedCustomer(c),out=await syncOne(c,kind,id,customerRef,inspectedDocument.basis,true);if(current(c))status(out==='current'?'المستند المنشور مطابق للمصدر.':out==='published'||out==='updated'?'تم نشر المستند لهذا الحساب فقط.':out==='conflict'?'تعارض في المستند المنشور؛ لم يتم استبداله.':'تغير المصدر؛ اعرضه مجددا.');});};
const syncStates={new:'غير منشور',refresh:'يحتاج تحديث',current:'مطابق للمصدر',conflict:'تعارض - لن يستبدل',ineligible:'غير مؤهل',unavailable:'تعذر الفحص',published:'تم النشر',updated:'تم التحديث',changed:'تغير بعد الفحص', 'not-published':'لم ينشر'};
function clearSync(){
 syncPage=null;
 for(const x of ['sync-result','sync-rows'])$(x)?.replaceChildren();
 for(const x of ['sync-next','sync-refresh','sync-publish'])if($(x))$(x).hidden=true;
}
function renderSync(page){
 const root=$('sync-rows');root.replaceChildren();
 $('sync-result').textContent='تم فحص '+page.rows.length+' مرجع من هذه الدفعة.'+(page.next?' توجد دفعة تالية.':' لا توجد نتائج اضافية في هذا الفحص.');
 for(const row of page.rows){
  const card=el('article',undefined,'record');
  card.append(el('strong',syncStates[row.status]??row.status),el('small','المرجع: '+row.id));
  if(row.fresh)card.append(el('p',documentText(row.fresh)));
  if(row.old?.publishedAt)card.append(el('small','اخر نشر: '+dateText(row.old.publishedAt)));
  if(row.old&&row.status==='refresh')card.append(el('p','الملخص السابق: '+documentText(row.old)));
  if(row.detail)card.append(el('p',row.detail));root.append(card);
 }
 $('sync-next').hidden=!page.next;
 $('sync-refresh').hidden=!page.rows.some(r=>r.status==='refresh');
 $('sync-publish').hidden=!page.rows.some(r=>['new','refresh'].includes(r.status));
 if(!page.rows.length)root.append(el('p','لا توجد مستندات مطابقة في هذا المصدر.'));
}
async function scanSync(c,next=false){
 const kind=$('sync-kind').value,prior=syncPage,q=SOURCE_QUERIES[kind];if(!q)throw Error('نوع المستند غير صالح.');
 if(next&&(!prior||prior.kind!==kind||!prior.next))return;
 const customerRef=await verifiedCustomer(c);if(next&&prior.customerRef!==customerRef)throw Error('تغير ربط العميل.');
 const start=next?prior.cursor:null;
 clearSync();$('sync-result').textContent='جاري قراءة المستندات المطابقة فقط...';
 const query=fs.query(fs.collection(db,...base(c),q.collection),fs.where(q.field,'==',customerRef),fs.orderBy(fs.documentId()),...(start?[fs.startAfter(start)]:[]),fs.limit(PAGE_SIZE+1));
 const snap=await fs.getDocsFromServer(query);ensureCurrent(c);if($('sync-kind').value!==kind)throw Error('تغير نوع الفحص. اعد الفحص.');
 const docs=snap.docs.slice(0,PAGE_SIZE),read=async(k,key)=>(await fs.getDocFromServer(doc(c,k,key))).data(),readProjection=async(k,key)=>(await fs.getDocFromServer(projection(c,k,key))).data();
 const rows=await inspectCandidates({kind,customerRef,candidates:docs.map(d=>({id:d.id,data:d.data()})),read,readProjection,timestamp:stampExpiry,publishedAt:fs.serverTimestamp(),checkCurrent:()=>ensureCurrent(c)});
 ensureCurrent(c);if($('sync-kind').value!==kind)throw Error('تغير نوع الفحص. اعد الفحص.');syncPage={kind,customerRef,rows,next:snap.size>PAGE_SIZE,cursor:docs.at(-1)??null};renderSync(syncPage);
}
async function publishSync(c,allowNew){
 const page=syncPage;if(!page)return;
 const candidates=page.rows.filter(r=>r.status==='refresh'||(allowNew&&r.status==='new'));
 if(!candidates.length)return;
 if(!confirm('نشر او تحديث '+candidates.length+' مستند مطابق من هذه الدفعة لهذا العميل فقط؟ لا يتم ارسال رسائل.'))return;
 const customerRef=await verifiedCustomer(c);if(customerRef!==page.customerRef)throw Error('تغير ربط العميل.');
 let done=0;
 for(const row of candidates){
  ensureCurrent(c);if(syncPage!==page||$('sync-kind').value!==page.kind)throw Error('تغير نطاق المزامنة؛ راجع النتائج قبل اعادة التشغيل.');
  try{row.status=await syncOne(c,page.kind,row.id,customerRef,row.basis,allowNew);}
  catch(e){row.status='unavailable';row.detail=e?.code==='permission-denied'?'رفضت قواعد Firebase النشر.':'تعذر التحقق او تغير المصدر.';}
  if(['updated','published'].includes(row.status))done++;
 }
 ensureCurrent(c);if(syncPage!==page)return;renderSync(page);status('تم نشر او تحديث '+done+' مستند من '+candidates.length+'. راجع حالة كل مرجع. المستند غير المطابق لم يستبدل.');
}
$('sync-kind').onchange=clearSync;
$('sync-scan').onclick=()=>{if(ctx)work(ctx,()=>scanSync(ctx));};
$('sync-next').onclick=()=>{if(ctx)work(ctx,()=>scanSync(ctx,true));};
$('sync-refresh').onclick=()=>{if(ctx)work(ctx,()=>publishSync(ctx,false));};
$('sync-publish').onclick=()=>{if(ctx)work(ctx,()=>publishSync(ctx,true));};
$('login').onclick=()=>signInWithPopup(auth,provider).catch(()=>status('تعذر الدخول.'));
$('logout').onclick=()=>{wipe();ownerUid=null;$('lookup-panel').hidden=true;signOut(auth).catch(()=>status('تعذر الخروج.'));};
onAuthStateChanged(auth,async u=>{wipe();ownerUid=null;$('lookup-panel').hidden=true;$('login').hidden=!!u;$('logout').hidden=!u;const g=epoch;if(!u){status('ادخل بحساب المالك.');return;}try{const m=await fs.getDocFromServer(fs.doc(db,'members',u.uid));if(g!==epoch)return;if(m.data()?.active!==true||m.data()?.role!=='owner')throw Error('غير مصرح.');if(SINGLE_BRANCH_MODE){const b=await verifyStoreBranch(db,fs.doc,fs.getDocFromServer,m.data());if(g!==epoch)return;bindStoreField($('lookup').elements.branch,b);}ownerUid=u.uid;$('lookup-panel').hidden=false;status('اختر حساب العميل.');}catch{if(g===epoch)status('هذه العملية متاحة للمالك المعتمد فقط.');}});
