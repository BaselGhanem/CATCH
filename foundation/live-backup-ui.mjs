import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,onAuthStateChanged,signOut} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import * as fs from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {verifyStoreBranch} from '../single-branch.mjs?v=single1';
import {captureLiveSnapshot,BACKUP_GROUPS,EXCLUSIONS} from './live-backup-source.mjs?v=repairrefund1';
import {LIVE_FORMAT,LIVE_MAX_FILE_BYTES,sealLiveBackup,openLiveBackup,verifyLiveSnapshot} from './live-backup-model.mjs?v=live1';
import {openBackup,MAX_BACKUP_FILE_BYTES,downloadBackup} from './backup.mjs';
const app=initializeApp({apiKey:'AIzaSyAkLxyX9UOCk7AwwMdGiZ8ITiR_rKrFfmA',authDomain:'catch-262b5.firebaseapp.com',projectId:'catch-262b5',appId:'1:596446097181:web:d54fac69ddafa0d9273bf4'}),auth=getAuth(app),db=fs.getFirestore(app),google=new GoogleAuthProvider();
const $=id=>document.getElementById(id),el=(tag,msg)=>{const n=document.createElement(tag);if(msg!=null)n.textContent=String(msg);return n;};
let owner=null,epoch=0,busy=false,stored=null,unsub=null;
const labels={complete:'تمت القراءة',known:'المفاتيح المعروفة فقط',partial:'ناقص',unavailable:'غير متاح',skipped:'لم يقرأ'};
for(const [key,name] of BACKUP_GROUPS){const l=el('label'),i=el('input');i.type='checkbox';i.value=key;i.checked=!['finance','customers','admin'].includes(key);l.append(i,el('span',name));$('groups').append(l);}
$('exclusions').append(...EXCLUSIONS.map(x=>el('li',x)));
function wipe(){owner=null;stored=null;$('backup-workspace').hidden=true;$('download').hidden=true;$('pass').value=$('confirm').value=$('phrase').value='';for(const k of ['export-summary','export-cover','verify-summary','verify-cover','export-status','verify-status'])$(k).replaceChildren();}
function guard(t){if(owner!==t.uid||auth.currentUser?.uid!==t.uid||epoch!==t.epoch)throw Error('انتهت جلسة المالك او تغيرت الصلاحيات.');}
const context=()=>({uid:owner,epoch});
async function verifyOwner(t){
 guard(t);const snap=await fs.getDocFromServer(fs.doc(db,'members',t.uid));guard(t);
 if(snap.data()?.active!==true||snap.data()?.role!=='owner')throw Error('النسخ الاحتياطي للمالك المفعل فقط.');
 await verifyStoreBranch(db,fs.doc,fs.getDocFromServer,snap.data());guard(t);
}
function coverage(id,rows){
 const table=el('table'),head=el('tr');head.append(...['المصدر','التغطية','المستندات','غير موجود','شوهد / مفاتيح معروفة','ملاحظة'].map(x=>el('th',x)));table.append(head);
 for(const c of rows){const row=el('tr');row.append(...[c.id,labels[c.status],c.count,c.missing,c.expected,c.note||'—'].map(x=>el('td',x)));table.append(row);}
 $(id).replaceChildren(table);
}
function summarize(target,report,dates){
 const box=$(target);box.replaceChildren(el('h3',report.partial?'نسخة محدودة / غير مكتملة':'تم فحص النطاقات المقروءة'),el('p','النطاقات: '+report.selected.map(x=>BACKUP_GROUPS.find(y=>y[0]===x)?.[1]??x).join('، ')),el('p','عدد المستندات: '+report.documentCount+' | '+dates),el('p','بصمة SHA-256: '+report.digest),el('p','المفاتيح الفرعية المعروفة لا تعني اكتشاف جميع المستندات. راجع التغطية والاستثناءات. لا توجد استعادة مباشرة للنظام.'));
}
function setBusy(v){busy=v;$('export').disabled=$('verify').disabled=$('download').disabled=v;}
$('login').onclick=()=>signInWithPopup(auth,google).catch(e=>$('status').textContent='تعذر الدخول.');
$('logout').onclick=()=>signOut(auth);
onAuthStateChanged(auth,async u=>{
 ++epoch;unsub?.();unsub=null;wipe();$('login').hidden=!!u;$('logout').hidden=!u;
 if(!u){$('status').textContent='سجل الدخول بحساب المالك المفعل.';return;}
 const t={uid:u.uid,epoch};
 try{
  const snap=await fs.getDocFromServer(fs.doc(db,'members',u.uid));if(epoch!==t.epoch)return;
  if(snap.data()?.active!==true||snap.data()?.role!=='owner')throw Error('هذا الحساب ليس المالك المفعل.');
  owner=u.uid;await verifyOwner(t);$('backup-workspace').hidden=false;$('status').textContent='تم التحقق من حساب المالك والمحل الحالي.';
  unsub=fs.onSnapshot(fs.doc(db,'members',u.uid),{includeMetadataChanges:true},s=>{
   if(epoch!==t.epoch)return;if(s.metadata.fromCache)return;
   if(s.data()?.active!==true||s.data()?.role!=='owner'){++epoch;wipe();$('status').textContent='تم ايقاف صلاحية المالك.';}
  },()=>{if(epoch===t.epoch){++epoch;wipe();$('status').textContent='تعذر التحقق من الصلاحيات.';}});
 }catch(e){if(epoch===t.epoch){wipe();$('status').textContent=e.message;}}
});
$('export-form').onsubmit=async e=>{
 e.preventDefault();if(busy||!owner)return;const t=context(),pass=$('pass').value,selected=[...$('groups').querySelectorAll('input:checked')].map(x=>x.value);
 if(!selected.length||pass!==$('confirm').value||Array.from(pass).length<14){$('export-status').textContent='اختر نطاقا وادخل عبارتي مرور متطابقتين.';return;}
 setBusy(true);stored=null;$('download').hidden=true;$('export-summary').replaceChildren();$('export-cover').replaceChildren();$('progress').hidden=false;$('progress').value=0;
 try{
  await verifyOwner(t);
  const adapter={
   list:async(path,cursor,n)=>{
    guard(t);const clauses=[fs.orderBy(fs.documentId()),...(cursor===null?[]:[fs.startAfter(cursor)]),fs.limit(n)];
    const s=await fs.getDocsFromServer(fs.query(fs.collection(db,path),...clauses));guard(t);return s.docs.map(d=>({id:d.id,data:d.data()}));
   },
   get:async path=>{guard(t);const s=await fs.getDocFromServer(fs.doc(db,path));guard(t);return s.exists()?{id:s.id,data:s.data()}:null;}
  };
  const snapshot=await captureLiveSnapshot({selected,adapter,types:fs,check:()=>guard(t),progress:({reads,count})=>{guard(t);$('progress').value=reads;$('export-status').textContent='جاري القراءة: '+reads+' قراءة مباشرة | '+count+' مستند محفوظ في الذاكرة.';}});
  guard(t);$('export-status').textContent='جاري التحقق والتشفير محليا...';
  const report=await verifyLiveSnapshot(snapshot),envelope=await sealLiveBackup(snapshot,pass);
  await verifyOwner(t);stored={t,envelope,name:'CatchMobile-live-main-'+snapshot.startedAt.slice(0,10)+'.cmx.json'};
  summarize('export-summary',report,snapshot.startedAt+' — '+snapshot.endedAt);coverage('export-cover',report.coverage);
  $('export-status').textContent='تم تجهيز ملف مشفر. راجع التغطية ثم نزله واحفظ عبارة المرور بمكان منفصل.';$('download').hidden=false;
 }catch(e){if(epoch===t.epoch)$('export-status').textContent='لم يجهز ملف: '+e.message;}
 finally{$('pass').value=$('confirm').value='';$('progress').hidden=true;setBusy(false);}
};
$('download').onclick=async()=>{
 if(!stored||busy)return;const item=stored;setBusy(true);
 try{await verifyOwner(item.t);downloadBackup(item.envelope,item.name);stored=null;$('download').hidden=true;$('export-status').textContent='تم تنزيل الملف المشفر. تحقق منه محليا قبل الاعتماد عليه.';}
 catch(e){$('export-status').textContent=e.message;}finally{setBusy(false);}
};
$('drill').onsubmit=async e=>{
 e.preventDefault();if(busy||!owner)return;const t=context(),file=$('file').files[0],pass=$('phrase').value;
 setBusy(true);$('verify-summary').replaceChildren();$('verify-cover').replaceChildren();$('verify-status').textContent='جاري الفحص محليا...';
 try{
  guard(t);if(!file||file.size>LIVE_MAX_FILE_BYTES)throw Error('حدد ملف نسخة بحجم صالح.');
  const envelope=JSON.parse(await file.text());let report;
  if(envelope?.format===LIVE_FORMAT){report=await openLiveBackup(envelope,pass);guard(t);summarize('verify-summary',report,report.startedAt+' — '+report.endedAt);coverage('verify-cover',report.coverage);}
  else{
   if(file.size>MAX_BACKUP_FILE_BYTES)throw Error('ملف النسخة القديمة يتجاوز الحد.');
   const x=await openBackup(envelope,pass);guard(t);const b=$('verify-summary');b.append(el('h3','تم التحقق من صيغة الترحيل القديمة'),el('p','تاريخ النسخة: '+x.createdAt),el('p','بصمة المصدر: '+x.metadata.sourceHash),el('p','هذا الملف لا يمثل بيانات التشغيل الحالية ولا يشمل صور الصيانة او القيود الجديدة.'));
  }
  $('verify-status').textContent='نجح التحقق المحلي؛ لم يتم رفع او تعديل اي بيانات.';
 }catch(e){if(epoch===t.epoch)$('verify-status').textContent='لم يتم التحقق: '+e.message;}
 finally{$('phrase').value='';$('file').value='';setBusy(false);}
};
