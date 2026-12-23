import {mountRepairPhotos} from './photos.mjs?v=photo1';
import {mountInlineMaster} from '../shared/inline-master.mjs?v=delivery2';
import {SINGLE_BRANCH_MODE,STORE_BRANCH_ID,visibleStoreRows,bindStoreField,verifyStoreBranch,storeRoleLabel} from '../single-branch.mjs?v=single1';
import {mountRepairCharge} from './charge.mjs?v=20261223-3';
import {mountRepairParts} from './parts-warranty.mjs?v=inline-master1';
import {mountTechnician,mountTechnicianReport} from './technician.mjs';
import {mountLifecycle} from './lifecycle.mjs';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,onAuthStateChanged,signOut} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import * as fs from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
const config={apiKey:'AIzaSyAkLxyX9UOCk7AwwMdGiZ8ITiR_rKrFfmA',authDomain:'catch-262b5.firebaseapp.com',projectId:'catch-262b5',storageBucket:'catch-262b5.firebasestorage.app',messagingSenderId:'596446097181',appId:'1:596446097181:web:d54fac69ddafa0d9273bf4'};
const app=initializeApp(config),auth=getAuth(app),db=fs.getFirestore(app),provider=new GoogleAuthProvider();
provider.setCustomParameters({prompt:'select_account'});
const $=id=>document.getElementById(id),el=(tag,text)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;};
const kinds={repair_assignment:'تعيين فني',repair_quote_review:'مراجعة تقدير',repair_parts_issue:'طلب صرف قطعة',repair_quality_review:'مراجعة الجودة',repair_delivery:'طلب تسليم',warranty_claim_review:'مراجعة مطالبة كفالة'};
const statuses={pending:'قيد المراجعة',approved:'معتمد للمراجعة التشغيلية - لم ينفذ',rejected:'مرفوض',cancelled:'ملغى'};
const date=new Intl.DateTimeFormat('ar-JO',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Amman'});
const time=x=>x?.toDate ? date.format(x.toDate()) : '';
let account=null,member=null,ctx=null,busy=false;
 const master=mountInlineMaster({db,field:$('intake').elements.customerRef,kind:'customer',context:()=>ctx?{uid:ctx.uid,branch:ctx.branch,member:ctx.masterMember,pricing:ctx.pricing}:null,isBusy:()=>busy});
const pending=new Map();
function status(s,error=false){$('notice').textContent=s;$('notice').dataset.error=String(error);}
function ref(v){if(!/^[a-zA-Z0-9_.-]{1,128}$/.test(v)||v==='.'||v==='..')throw Error('المرجع غير صالح.');return v;}
function field(f,k,max){const v=String(new FormData(f).get(k)??'').trim();if(!v||v.length>max)throw Error('راجع البيانات المدخلة.');return v;}
const collection=(c,name)=>fs.collection(db,'erp','catchmobile','branches',c.branch,name);
const use=c=>{if(ctx!==c||auth.currentUser?.uid!==c.uid)throw Error('تغير الحساب او الفرع.');};
const errorMessage=e=>e.code==='permission-denied'?'رفض Firebase العملية. تحقق من الفرع وصلاحيات الصيانة ونشر قواعد CATCH.':e.message;
async function work(f){if(busy)return;busy=true;$('branch-form').querySelector('button').disabled=true;$('logout').disabled=true;try{await f();}catch(e){status(errorMessage(e),true);}finally{busy=false;$('branch-form').querySelector('button').disabled=false;$('logout').disabled=false;}}
async function commit(c,name,data){
 use(c);
 const key=c.uid+':'+c.branch+':'+name,signature=JSON.stringify(data);
 const prior=pending.get(key);
 if(prior&&prior.signature!==signature)throw Error('يوجد ارسال سابق غير مؤكد لهذا النموذج. اعد نفس البيانات للتحقق من الحفظ.');
 const id=prior?.id??crypto.randomUUID();
 pending.set(key,{id,signature});
 const d=fs.doc(collection(c,name),id);
 try{await fs.setDoc(d,{...data,at:fs.serverTimestamp()});}
 catch(e){
  try{const s=await fs.getDocFromServer(d);const actual=s.data();
   if(s.exists()&&Object.entries(data).every(([k,v])=>actual[k]===v)){pending.delete(key);return id;}
  }catch{}
  if(e.code==='permission-denied'||e.code==='invalid-argument')pending.delete(key);
  throw e;
 }
 pending.delete(key);return id;
}
function selectRef(id){const x=$('request').elements.reference;x.value=id;x.focus();}
function row(title,lines){const r=el('article');r.className='queue-row';r.append(el('strong',title));for(const line of lines)r.append(el('p',line));return r;}
async function fetchIntakes(c,id=''){
 use(c);let res;
 if(id){const item=await fs.getDocFromServer(fs.doc(collection(c,'repairIntakes'),ref(id)));res=item.exists()?{empty:false,docs:[item]}:{empty:true,docs:[]};}
 else res=await fs.getDocsFromServer(fs.query(collection(c,'repairIntakes'),fs.orderBy('at','desc'),fs.limit(25)));
 use(c);
 $('intake-list').replaceChildren(...(res.empty?[el('p','لا توجد استلامات مسجلة.')]:res.docs.map(x=>{
  const d=x.data(),r=row(d.model,[d.issue,'رقم الاستلام: '+x.id,'مرجع العميل: '+d.customerRef,'مستلم | '+time(d.at)]);
  if(c.write){const b=el('button','استخدم مرجع الاستلام');b.type='button';b.onclick=()=>selectRef(x.id);r.append(b);}
  const panel=el('div');r.append(panel);
  mountLifecycle({container:panel,fs,db,branch:c.branch,intakeId:x.id,uid:c.uid,write:c.write,lead:c.review,isCurrent:()=>ctx===c});
  const tech=el('div');r.append(tech);mountTechnician({container:tech,fs,db,branch:c.branch,intakeId:x.id,uid:c.uid,lead:c.review,owner:c.owner,isCurrent:()=>ctx===c});
  const photos=el('div');r.append(photos);mountRepairPhotos({container:photos,fs,db,branch:c.branch,intakeId:x.id,uid:c.uid,write:c.write,owner:c.owner,isCurrent:()=>ctx===c});
  const parts=el('div');r.append(parts);
  mountRepairParts({container:parts,fs,db,branch:c.branch,intakeId:x.id,uid:c.uid,write:c.write,lead:c.review,owner:c.owner,masterMember:c.masterMember,pricing:c.pricing,isCurrent:()=>ctx===c});
  if(c.review&&c.write){
   const billing=el('div');r.append(billing);mountRepairCharge({container:billing,fs,db,branch:c.branch,intakeId:x.id,uid:c.uid,isCurrent:()=>ctx===c});
   const quote=el('form');
   const uid=el('input'),amount=el('input'),days=el('input');
   const fields=[[uid,'UID العميل المحقق مسبقا'],[amount,'التقدير بالدينار'],[days,'الصلاحية بالايام']];
   uid.required=true;amount.required=true;amount.type='number';amount.step='0.001';amount.min='0';days.type='number';days.min='1';days.max='29';days.value='7';days.required=true;
   for(const [field,label] of fields){const wrapper=el('label',label);wrapper.append(field);quote.append(wrapper);}
   quote.append(el('button','احفظ عرض الصيانة'));
   quote.onsubmit=e=>{e.preventDefault();work(async()=>{
    use(c);const customerUid=ref(uid.value.trim()),raw=amount.valueAsNumber,totalMills=Math.round(raw*1000),ttl=days.valueAsNumber;
    if(!Number.isSafeInteger(totalMills)||totalMills<0||totalMills>1e9||Math.abs(raw*1000-totalMills)>1e-5||!Number.isInteger(ttl)||ttl<1||ttl>29)throw Error('راجع المبلغ ومدة الصلاحية.');
    const id=crypto.randomUUID(),base=['erp','catchmobile','branches',c.branch], now=fs.serverTimestamp();
    const expiry=fs.Timestamp.fromMillis(Date.now()+ttl*86400000),revision=1;
    const batch=fs.writeBatch(db);
    batch.set(fs.doc(db,...base,'repairLifecycleQuotes',id),{intakeId:x.id,customerUid,status:'pending',totalMills,revision,issuedAt:now,expiresAt:expiry,issuedBy:c.uid});
    batch.set(fs.doc(db,...base,'portalUsers',customerUid,'repairStatus',id),{kind:'repair_quote',intakeId:x.id,status:'pending',totalMills,revision,issuedAt:now,expiresAt:expiry});
    await batch.commit();use(c);
    const link=el('a','رابط عرض السعر للعميل');link.href='./quote.html?branch='+encodeURIComponent(c.branch)+'&quote='+encodeURIComponent(id);
    r.append(el('p','معرف التقدير لدورة الصيانة: '+id),link);
   });};r.append(quote);
  }
  return r;
 })));
}
async function fetchRequests(c){
 use(c);delete $('request-list').dataset.fabPending;const review=$('scope').value==='review'&&c.review,kind=$('review-kind').value;
 const source=collection(c,'operationRequests');
 const clauses=[fs.where('kind','==',kind)];if(!review)clauses.push(fs.where('actor','==',c.uid));
 // Equality-only rule-safe queries; no composite index is required.
 const res=await fs.getDocsFromServer(fs.query(source,...clauses,fs.limit(100)));use(c);
 const docs=res.docs.filter(x=>Object.hasOwn(kinds,x.data().kind)).sort((a,b)=>(b.data().at?.toMillis()??0)-(a.data().at?.toMillis()??0));
 if(review)$('request-list').dataset.fabPending=String(docs.filter(s=>s.data().status==='pending'&&s.data().actor!==c.uid).length);
 $('request-list').replaceChildren(...(docs.length?docs.map(s=>{
  const d=s.data(),r=row(kinds[d.kind],[statuses[d.status]??d.status,'المرجع: '+d.reference,d.reason,'رقم الطلب: '+s.id,'وقت الطلب: '+time(d.at),...(d.decisionReason?[d.decisionReason]:[])]);
  if(d.status==='pending'&&(d.actor===c.uid||c.review)){
   const f=el('form'),reason=el('input'),label=el('label','سبب القرار'),choice=el('select');
   reason.required=true;reason.maxLength=300;label.append(reason);
   const options=d.actor===c.uid?[['cancelled','الغاء طلبي']]:[['approved','اعتماد الطلب دون تنفيذ'],['rejected','رفض الطلب']];
   choice.setAttribute('aria-label','القرار');for(const [value,text] of options)choice.append(new Option(text,value));
   f.append(choice,label,el('button','حفظ القرار'));
   f.onsubmit=e=>{e.preventDefault();work(async()=>{
    use(c);const decisionReason=reason.value.trim();if(!decisionReason)throw Error('اكتب سبب القرار.');
    await fs.updateDoc(s.ref,{status:choice.value,decidedBy:c.uid,decidedAt:fs.serverTimestamp(),decisionReason});
    status('تم حفظ القرار. لم تنفذ اي حركة تشغيلية.');await fetchRequests(c);
   });};r.append(f);
  }
  return r;
 }):[el('p','لا تظهر طلبات صيانة ضمن النتائج المتاحة.')]));
}
for(const [code,label] of Object.entries(kinds)){ $('kind').append(new Option(label,code));$('review-kind').append(new Option(label,code));}

$('login').onclick=()=>signInWithPopup(auth,provider).catch(e=>status(errorMessage(e),true));
$('logout').onclick=()=>work(()=>signOut(auth));
onAuthStateChanged(auth,async user=>{
 account=user;member=null;ctx=null;master.refresh();$('workspace').hidden=true;$('branch-form').hidden=true;
 $('login').hidden=!!user;$('logout').hidden=!user;
 if(!user){pending.clear();status('سجل الدخول بحساب الفريق عبر Google.');return;}
 try{
  const s=await fs.getDocFromServer(fs.doc(db,'members',user.uid));if(auth.currentUser?.uid!==user.uid)return;
  const d=s.data(),owner=d?.role==='owner',grants=Array.isArray(d?.permissions)?d.permissions:[];
  if(d?.active!==true||!owner&&!(grants.includes('branch.read')&&grants.includes('repair.read')))throw Error('لا توجد صلاحية لقراءة الصيانة لهذا الحساب.');
  member={raw:d,owner,role:d.role,write:owner||grants.includes('repair.write'),review:owner||d.role==='branch_manager'&&grants.includes('repair.write'),branches:Array.isArray(d.branchIds)?d.branchIds:[]};
  const field=$('branch-form').elements.branch;field.value=member.owner?'':member.branches[0]??'';
  $('assigned').textContent=owner?'ادخل رمز فرع فعال.':'الفروع: '+member.branches.join('، ');
  if(SINGLE_BRANCH_MODE){const b=await verifyStoreBranch(db,fs.doc,fs.getDocFromServer,d);if(auth.currentUser?.uid!==user.uid)return;bindStoreField(field,b);$('branch-form').requestSubmit();}else{$('branch-form').hidden=false;status('اختر الفرع.');}
 }catch(e){status(errorMessage(e),true);}
});
$('branch-form').onsubmit=e=>{e.preventDefault();work(async()=>{
 const uid=account?.uid,profile=member,branch=field(e.currentTarget,'branch',40);
 if(!profile||!uid||!/^[a-zA-Z0-9_-]{1,40}$/.test(branch)||!profile.owner&&!profile.branches.includes(branch))throw Error('اختر فرعا مصرحا.');
 const snap=await fs.getDocFromServer(fs.doc(db,'erp','catchmobile','branches',branch));if(auth.currentUser?.uid!==uid)return;
 if(!snap.exists()||snap.data().active!==true)throw Error('الفرع غير فعال.');
 ctx={uid,branch,masterMember:profile.raw,pricing:snap.data().pricing,role:profile.role,write:profile.write,review:profile.review,owner:profile.owner};master.refresh();$('workspace').hidden=false;
 $('branch-label').textContent=snap.data().name||branch;$('branch-label').hidden=SINGLE_BRANCH_MODE;$('intake').reset();$('request').reset();
 $('intake').hidden=!ctx.write;$('intake-readonly').hidden=ctx.write;$('request').hidden=!ctx.write;
 $('scope').value='mine';$('scope').options[1].hidden=!ctx.review;
 delete $('request-list').dataset.fabPending;$('request-list').replaceChildren();$('intake-list').replaceChildren();
 $('technician-report')?.remove();const report=el('section');report.id='technician-report';$('workspace').append(report);
 const c=ctx;mountTechnicianReport({container:report,fs,db,branch,uid,lead:c.review,role:c.role,isCurrent:()=>ctx===c});
 status('تعرض الطلبات حتى 100 نتيجة مطابقة.');await fetchIntakes(ctx);
});};
$('intake').onsubmit=e=>{e.preventDefault();const form=e.currentTarget;work(async()=>{
 const c=ctx;if(!c?.write)return;
 const id=await commit(c,'repairIntakes',{customerRef:ref(field(form,'customerRef',128)),model:field(form,'model',100),issue:field(form,'issue',300),state:'received',actor:c.uid});use(c);form.reset();
 status('تم تسجيل الاستلام: '+id);await fetchIntakes(c);
});};
$('request').onsubmit=e=>{e.preventDefault();const form=e.currentTarget;work(async()=>{
 const c=ctx;if(!c?.write)return;
 const kind=field(form,'kind',60),reference=ref(field(form,'reference',128));
 if(!Object.hasOwn(kinds,kind))throw Error('نوع الطلب غير صالح.');
 if(kind!=='warranty_claim_review'){
  const s=await fs.getDocFromServer(fs.doc(collection(c,'repairIntakes'),reference));use(c);
  if(!s.exists())throw Error('رقم الاستلام غير موجود في هذا الفرع.');
 }
 const id=await commit(c,'operationRequests',{kind,reference,reason:field(form,'reason',300),actor:c.uid,status:'pending',decidedBy:null,decidedAt:null,decisionReason:null});use(c);form.reset();
 status('تم ارسال الطلب للمراجعة: '+id);await fetchRequests(c);
});};
$('request-filter').onsubmit=e=>{e.preventDefault();if(ctx)work(()=>fetchRequests(ctx));};
$('refresh-intakes').onclick=()=>{if(ctx)work(()=>fetchIntakes(ctx));};
const findIntake=el('form'),intakeReference=el('input'),intakeLabel=el('label','البحث عن استلام برقم المرجع'),intakeSearch=el('button','فتح الاستلام');
intakeReference.required=true;intakeReference.maxLength=128;intakeReference.dir='ltr';intakeLabel.append(intakeReference);
findIntake.append(intakeLabel,intakeSearch);$('refresh-intakes').after(findIntake);
findIntake.onsubmit=e=>{e.preventDefault();if(ctx)work(()=>fetchIntakes(ctx,intakeReference.value.trim()));};
