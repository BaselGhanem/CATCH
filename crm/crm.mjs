import {CUSTOMER_GOOGLE_EMAIL_ENABLED,googleEmail,jordanWhatsApp,whatsappTemplates,whatsappLink,portalUrl,portalCardSvg,verifiedPortalBinding} from './customer-convenience.mjs';
import {SINGLE_BRANCH_MODE,STORE_BRANCH_ID,visibleStoreRows,bindStoreField,verifyStoreBranch,storeRoleLabel} from '../single-branch.mjs?v=single1';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,onAuthStateChanged,signOut} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {getFirestore,doc,collection,query,where,orderBy,documentId,startAfter,limit,getDocFromServer,getDocsFromServer,setDoc,updateDoc,addDoc,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
const app=initializeApp({apiKey:'AIzaSyAkLxyX9UOCk7AwwMdGiZ8ITiR_rKrFfmA',authDomain:'catch-262b5.firebaseapp.com',projectId:'catch-262b5',appId:'1:596446097181:web:d54fac69ddafa0d9273bf4'}),auth=getAuth(app),db=getFirestore(app);
const provider=new GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});
const $=id=>document.getElementById(id), e=(tag,text)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;};
const path=['erp','catchmobile','branches'], branchDoc=id=>doc(db,...path,id), list=(id,kind)=>collection(db,...path,id,kind);
const validBranch=id=>/^[A-Za-z0-9_-]{1,40}$/.test(id)&&!id.startsWith('pos-test-');
const status=x=>$('status').textContent=x, msg=x=>x?.code==='permission-denied'?'الصلاحية غير متاحة لهذا الحساب.':x.message;
let member=null,user=null,branch=null,customer=null,records=[],cursor=null,ticket=0,detailsTicket=0,busy=false,newId=null;
const can=k=>member?.role==='owner'||member?.permissions?.includes(k)===true;
const cleanPhone=x=>x.trim().replace(/[٠-٩]/g,v=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(v))).replace(/[۰-۹]/g,v=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(v)));
function view(){
 const q=$('search').value.trim().toLocaleLowerCase(), archived=$('archived-filter').checked;
 const results=records.filter(r=>(archived||!r.archived)&&(!q||[r.displayName,cleanPhone(r.mobile||'')].some(v=>String(v??'').toLocaleLowerCase().includes(q))));
 const box=$('contacts');box.replaceChildren();
 if(!results.length)box.append(e('p',records.length?'لا توجد نتائج ضمن السجلات المحملة.':'لا توجد جهات اتصال بعد.'));
 for(const r of results){const row=e('div'),open=e('button','فتح الملف');row.className='crm-card';open.type='button';open.onclick=()=>{if(!busy)select(r);};row.append(e('strong',r.displayName),e('small',(r.mobile||'')+(r.archived?' | مؤرشف':'')),open);box.append(row);}
}
async function page(reset=false){
 const g=ticket,b=branch;
 if(reset){records=[];cursor=null;}
 const snap=await getDocsFromServer(query(list(b,'crmContacts'),orderBy(documentId()),...(cursor?[startAfter(cursor)]:[]),limit(50)));
 if(g!==ticket)return;
 records=records.concat(snap.docs.map(x=>({...x.data(),id:x.id})));cursor=snap.docs.at(-1)||cursor;
 $('next').hidden=snap.size<50;view();
}
function editor(r){
 $('contact').hidden=!can('customer.write');$('display-name').value=r?.displayName||'';$('mobile').value=r?.mobile||'';$('google-email-field').hidden=!CUSTOMER_GOOGLE_EMAIL_ENABLED;$('google-email').value=r?.googleEmail||'';
 $('wholesale').checked=r?.wholesale===true;$('wholesale-field').hidden=member?.role!=='owner';$('archive').checked=r?.archived===true;$('archive-field').hidden=!r||member?.role!=='owner';
 $('selected').textContent=r?r.displayName:(can('customer.write')?'اضف بيانات جهة اتصال جديدة.':'اختر جهة اتصال.');
 $('details').hidden=!r;$('customer-tools').hidden=!r||r.archived===true;$('portal-link').hidden=!r||r.archived===true||member?.role!=='owner';$('portal-link').reset();$('portal-status').textContent='';$('whatsapp').disabled=!jordanWhatsApp(r?.mobile);for(const id of ['wa-dialog','qr-dialog'])if($(id).open)$(id).close();
}
const kinds=[['customerHistory','سجل العميل'],['warranties','الكفالات'],['warrantyClaims','مطالبات الكفالة']];
async function select(r){
 customer=r;newId=r?null:crypto.randomUUID();editor(r);const t=++detailsTicket,b=branch;
 $('request').hidden=!r||!can('customer.write')||r.archived;$('reason').value='';$('requests').replaceChildren();$('history').replaceChildren();
 if(!r)return;
 const panes=kinds.map(([,title])=>{const x=e('div');x.append(e('h4',title),e('p','جار التحميل…'));$('history').append(x);return x;});
 await Promise.all(kinds.map(async ([kind],i)=>{
  const p=panes[i];try{
   const snap=await getDocsFromServer(query(list(b,kind),where('customerId','==',r.id),limit(25)));
   if(t!==detailsTicket||b!==branch)return;
   p.lastChild.remove();if(!snap.size){p.append(e('p','لا توجد سجلات مرتبطة ضمن هذا المصدر.'));return;}
   for(const x of snap.docs){const d=x.data(),fields=[d.label??d.title??d.productName??d.reference??x.id,d.status].filter(v=>v!=null);p.append(e('p',fields.map(String).join(' | ')));}
  }catch(x){if(t===detailsTicket&&b===branch)p.lastChild.textContent=msg(x);}
 }));
}
$('new').onclick=()=>{if(!busy)select(null);};
$('search').oninput=view;$('archived-filter').onchange=view;
$('next').onclick=async()=>{if(busy)return;busy=true;$('next').disabled=true;try{await page();}catch(x){status(msg(x));}finally{busy=false;$('next').disabled=false;}};
$('branch-form').onsubmit=async x=>{
 x.preventDefault();if(busy||!validBranch($('branch').value))return;busy=true;const g=++ticket;branch=$('branch').value;customer=null;++detailsTicket;$('workspace').hidden=true;
 try{await page(true);if(g!==ticket)return;$('new').hidden=!can('customer.write');$('workspace').hidden=false;select(null);status('تم فتح دليل العملاء.');}
 catch(x){if(g===ticket)status(msg(x));}finally{busy=false;}
};
$('contact').onsubmit=async x=>{
 x.preventDefault();if(busy||!user||!branch||!can('customer.write'))return;
 const displayName=$('display-name').value.trim(),mobile=cleanPhone($('mobile').value), b=branch,g=ticket,r=customer,uid=user.uid,id=r?.id??newId;
 if(!id||!displayName||displayName.length>120||mobile.length<7||mobile.length>24||!/^([0-9+() -]+)$/.test(mobile)||(mobile.match(/[0-9]/g)||[]).length<7){status('راجع اسم العميل ورقم الهاتف.');return;}
 busy=true;$('save').disabled=true;const ref=doc(list(b,'crmContacts'),id), now=serverTimestamp();
 const update={displayName,mobile,updatedBy:uid,updatedAt:now};
 if(CUSTOMER_GOOGLE_EMAIL_ENABLED){try{const email=googleEmail($('google-email').value);if(email||r?.googleEmail)update.googleEmail=email;}catch(err){status(err.message);busy=false;$('save').disabled=false;return;}}
 if(member.role==='owner'){update.wholesale=$('wholesale').checked;if(r)update.archived=$('archive').checked;}
 try{
  if(r)await updateDoc(ref,update);
  else await setDoc(ref,{...update,createdBy:uid,createdAt:now,archived:false});
  if(g!==ticket)return;const s=await getDocFromServer(ref);
  if(g!==ticket||!s.exists())return;
  const saved={...s.data(),id};const j=records.findIndex(v=>v.id===id);if(j<0)records.unshift(saved);else records[j]=saved;
  view();select(saved);status('تم حفظ جهة الاتصال.');
 }catch(x){if(g===ticket)status(msg(x));}finally{busy=false;$('save').disabled=false;}
};
$('request').onsubmit=async x=>{
 x.preventDefault();if(busy||!user||!branch||!customer||customer.archived||!can('customer.write'))return;
 const kind=$('kind').value, reason=$('reason').value.trim(),b=branch,r=customer,g=ticket;
 if(!['customer_credit'].includes(kind)||!reason||reason.length>300){status('اكتب سبب الطلب.');return;}
 busy=true;$('submit-request').disabled=true;
 try{
  const out=await addDoc(list(b,'operationRequests'),{kind,reference:r.id,reason,actor:user.uid,at:serverTimestamp(),status:'pending',decidedBy:null,decidedAt:null,decisionReason:null});
  if(g===ticket){$('reason').value='';$('requests').replaceChildren(e('p','تم ارسال الطلب للموافقة. المرجع: '+out.id));}
 }catch(x){if(g===ticket)status(msg(x));}finally{busy=false;$('submit-request').disabled=false;}
};
$('login').onclick=()=>signInWithPopup(auth,provider).catch(x=>status(msg(x)));$('logout').onclick=()=>{if(!busy)signOut(auth).catch(x=>status(msg(x)));};
onAuthStateChanged(auth,async u=>{
 const g=++ticket;++detailsTicket;for(const id of ['wa-dialog','qr-dialog'])if($(id).open)$(id).close();$('wa-message').value='';$('qr-card').replaceChildren();cardBlob=null;cardSvg='';$('portal-link').reset();$('portal-status').textContent='';user=u;member=null;branch=null;customer=null;records=[];$('workspace').hidden=true;$('branch-form').hidden=true;$('login').hidden=!!u;$('logout').hidden=!u;
 if(!u){status('سجل الدخول عبر Google بحساب مصرح.');return;}
 try{
  const m=(await getDocFromServer(doc(db,'members',u.uid))).data();if(g!==ticket)return;
  if(m?.active!==true)throw Error('الحساب غير مفعل.');member=m;
  if(!can('branch.read')||!can('customer.read'))throw Error('لا يوجد تصريح لعرض العملاء.');
  const branches=SINGLE_BRANCH_MODE?[await getDocFromServer(branchDoc(STORE_BRANCH_ID))]:m.role==='owner'?(await getDocsFromServer(query(collection(db,...path),limit(100)))).docs:
    await Promise.all((Array.isArray(m.branchIds)?m.branchIds:[]).filter(validBranch).map(id=>getDocFromServer(branchDoc(id))));
  if(g!==ticket)return;
  const allowed=visibleStoreRows(branches.filter(v=>v.id&&validBranch(v.id)&&v.data()?.active===true));
  $('branch').replaceChildren(...allowed.map(x=>new Option(x.data().name||x.id,x.id)));
  if(!allowed.length){status('المحل غير متاح لهذا الحساب.');return;}if(SINGLE_BRANCH_MODE){bindStoreField($('branch'));$('branch-form').requestSubmit();}else{$('branch-form').hidden=false;status('اختر المحل لعرض العملاء.');}
 }catch(x){if(g===ticket)status(msg(x));}
});
const purl=()=>portalUrl(location.href);
function fillWa(){const t=whatsappTemplates[$('wa-template').value];$('wa-message').value=t.replace('{name}',customer?.displayName??'').replace('{url}',purl());}
$('whatsapp').onclick=()=>{if(!customer||customer.archived||!jordanWhatsApp(customer.mobile))return;$('wa-template').value='general';fillWa();$('wa-dialog').showModal();};
$('wa-template').onchange=fillWa;
$('wa-open').onclick=()=>{if(!customer||customer.archived)return;try{const url=whatsappLink(customer.mobile,$('wa-message').value);window.open(url,'_blank','noopener,noreferrer');$('wa-dialog').close();}catch(err){status(err.message);}};
let cardBlob=null,cardSvg='';
$('qr').onclick=async()=>{const id=customer?.id, g=ticket;if(!id||customer.archived)return;let logo='';try{const blob=await(await fetch('../assets/catch-mobile-logo.jpeg')).blob();logo=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(blob);});}catch{}if(ticket!==g||customer?.id!==id)return;cardSvg=portalCardSvg(purl(),logo);cardBlob=new Blob([cardSvg],{type:'image/svg+xml'});$('qr-card').innerHTML=cardSvg;$('qr-dialog').showModal();};
$('qr-close').onclick=()=>$('qr-dialog').close();
$('qr-download').onclick=()=>{if(!cardBlob)return;const url=URL.createObjectURL(cardBlob),a=e('a');a.href=url;a.download='CATCH-Account.svg';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('qr-print').onclick=()=>{if(!cardSvg)return;const frame=e('iframe');frame.style.position='fixed';frame.style.width='0';frame.style.height='0';frame.style.border='0';const doc=frame;frame.onload=()=>{frame.contentWindow.focus();frame.contentWindow.print();setTimeout(()=>frame.remove(),60000);};frame.srcdoc='<html><head><style>@page{margin:10mm}body{margin:0;display:grid;place-items:center}svg{width:95mm;height:auto}</style></head><body>'+cardSvg+'</body></html>';document.body.append(frame);};
$('qr-share').onclick=async()=>{if(!cardBlob)return;try{const file=new File([cardBlob],'CATCH-Account.svg',{type:'image/svg+xml'});if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:'CATCH Mobile'});return;}if(navigator.share){await navigator.share({title:'CATCH Mobile',url:purl()});return;}await navigator.clipboard.writeText(purl());status('تم نسخ رابط حساب العميل.');}catch(err){if(err.name!=='AbortError')status('تعذر المشاركة. يمكنك تنزيل البطاقة.');}};
$('portal-link').onsubmit=async event=>{event.preventDefault();if(busy||!customer||customer.archived||member?.role!=='owner'||!user)return;const r=customer,uid=$('portal-uid').value.trim(),ownerUid=user.uid,g=ticket,b=branch;busy=true;const st=$('portal-status');try{await runTransaction(db,async tx=>{if(g!==ticket||customer?.id!==r.id||auth.currentUser?.uid!==ownerUid)throw Error('تغير الحساب.');await verifiedPortalBinding({expectedContact:r.id,uid,ownerUid,ownerConfirmed:$('portal-confirm').checked,readContact:async id=>(await tx.get(doc(list(b,'crmContacts'),id))).data(),readBinding:async id=>(await tx.get(doc(list(b,'portalAccess'),id))).data(),writeBinding:async(id,data)=>tx.set(doc(list(b,'portalAccess'),id),data),now:serverTimestamp()});});if(g===ticket&&customer?.id===r.id){st.textContent='تم اعتماد الحساب. يقدر العميل الدخول من بطاقة QR.';$('portal-link').reset();}}catch(err){if(g===ticket)st.textContent=msg(err);}finally{busy=false;}};
