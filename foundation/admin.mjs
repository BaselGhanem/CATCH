import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,onAuthStateChanged,signOut} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {getFirestore,doc,collection,getDocFromServer,getDocsFromServer,writeBatch,serverTimestamp,runTransaction,orderBy,query,limit} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {ROLE_NAMES,ROLE_CAPS,CAP_LABELS,STAFF_ROLES,can,canManage,normalize,digest,V2_COLLECTIONS} from './model.mjs';
const config={apiKey:'AIzaSyAkLxyX9UOCk7AwwMdGiZ8ITiR_rKrFfmA',authDomain:'catch-262b5.firebaseapp.com',projectId:'catch-262b5',storageBucket:'catch-262b5.firebasestorage.app',messagingSenderId:'596446097181',appId:'1:596446097181:web:d54fac69ddafa0d9273bf4'};
const app=initializeApp(config),auth=getAuth(app),db=getFirestore(app),provider=new GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});
const $=id=>document.getElementById(id), E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const base=['erp','catchmobile'];const ref=(...p)=>doc(db,...base,...p), col=(...p)=>collection(db,...base,...p);
const memberRef=id=>doc(db,'members',id);const list=async c=>(await getDocsFromServer(c)).docs.map(d=>({id:d.id,...d.data()}));
const uid=()=>crypto.randomUUID();
let member=null,actor=null,branches=[],members=[],tab='branches',busy=false,prepared=null,session=0;
const isOwner=()=>member?.role==='owner'&&member.active===true;
const notice=(s,type='')=>{$('message').textContent=s;$('message').className='notice '+type};
const required=(v,m)=>{if(!v)throw Error(m)};
function table(headers,rows){return `<div class="table-wrap"><table><thead><tr>${headers.map(h=>`<th>${E(h)}</th>`).join('')}</tr></thead><tbody>${rows.length?rows.map(row=>`<tr>${row.map(c=>`<td>${c}</td>`).join('')}</tr>`).join(''):`<tr><td colspan="${headers.length}" class="empty">لا سجلات</td></tr>`}</tbody></table></div>`}
const button=(text,action,id='',cls='mini')=>`<button type="button" class="${cls}" data-action="${E(action)}" data-id="${E(id)}">${E(text)}</button>`;
const label=(text,name,value='',extra='')=>`<label>${E(text)}<input name="${name}" value="${E(value)}" ${extra}></label>`;
const badge=(v)=>`<span class="badge ${v?'':'warn'}">${v?'فعال':'معطل'}</span>`;
const panel=(title,body)=>`<div class="panel"><h2>${E(title)}</h2>${body}</div>`;
function setBusy(v){busy=v;$('edit-save').disabled=v;$('edit-close').disabled=v;$('edit-cancel').disabled=v}
function edit(title,body,save){$('edit-title').textContent=title;$('edit-save').textContent='اعتماد';$('edit-body').innerHTML=body;$('edit-form').onsubmit=async e=>{e.preventDefault();if(busy)return;setBusy(true);try{await save(new FormData(e.target));$('edit-dialog').close();await refresh();notice('تم الحفظ مع سجل رقابي.','ok')}catch(e){notice('لم يتم الحفظ: '+e.message,'error')}finally{setBusy(false)}};$('edit-dialog').showModal()}
$('edit-close').onclick=$('edit-cancel').onclick=()=>{if(!busy)$('edit-dialog').close()};$('edit-dialog').addEventListener('cancel',e=>{if(busy)e.preventDefault()});
async function refresh(){
 if(!actor)return;
 const s=await getDocFromServer(memberRef(actor.uid));member=s.exists()?s.data():null;
 required(member?.active===true,'الحساب غير مفعل. UID: '+actor.uid);
 if(isOwner()){[branches,members]=await Promise.all([list(col('branches')),list(collection(db,'members'))])}
 else {branches=(await Promise.all((member.branchIds||[]).map(async id=>{const x=await getDocFromServer(ref('branches',id));return x.exists()?{id:x.id,...x.data()}:null}))).filter(Boolean);members=[]}
 $('overview').innerHTML=[['حساب الدخول',ROLE_NAMES[member.role]||member.role],['الفروع المتاحة',branches.length],['الموظفون',isOwner()?members.length:'—'],['قاعدة البيانات','V2 - تجهيز']].map(([l,v])=>`<div class="kpi"><div class="kpi-label">${E(l)}</div><div class="kpi-value">${E(v)}</div></div>`).join('');
 document.querySelectorAll('[data-tab]').forEach(b=>b.disabled=(['audit','migration'].includes(b.dataset.tab)&&!isOwner())||(b.dataset.tab==='members'&&!isOwner()&&!can(member,'staff.manage')));
 if(!isOwner()&&['audit','migration'].includes(tab))tab='branches';
 await render();
}
async function pairedWrite(kind,id,path,data,createOnly=false){
 required(actor&&member?.active,'الحساب غير مفعل');
 const auditId=uid();
 await runTransaction(db,async tx=>{
   const snap=await tx.get(path);const before=snap.exists()?snap.data():null;
   required(!createOnly||!snap.exists(),'السجل موجود مسبقا. استخدم التعديل');
   const after={...data,lastAudit:auditId};
   if(kind==='member')required(canManage(member,before,after),'لا تملك صلاحية تعيين هذه الصلاحيات');
   tx.set(path,after);
   tx.set(ref('audit',auditId),{actor:actor.uid,kind,target:id,before,after,at:serverTimestamp()});
 });
}
function branchForm(id){required(isOwner(),'هذه العملية للمالك فقط');let b=branches.find(v=>v.id===id)||{};edit(id?'تعديل الفرع':'اضافة فرع',`<div class="fields">${id?'':label('رمز الفرع','id','', 'required pattern="[A-Za-z0-9_-]{1,40}"')}${label('الاسم','name',b.name,'required maxlength="100"')}${label('العنوان','address',b.address,'maxlength="250"')}<label>التسعير<select name="pricing"><option value="central" ${b.pricing==='central'?'selected':''}>موحد</option><option value="independent" ${b.pricing==='independent'?'selected':''}>مستقل</option></select></label><label>الحالة<select name="active"><option value="yes" ${b.active!==false?'selected':''}>فعال</option><option value="no" ${b.active===false?'selected':''}>معطل</option></select></label></div>`,async data=>{const code=id||String(data.get('id')||'').trim();required(/^[A-Za-z0-9_-]{1,40}$/.test(code),'رمز الفرع غير صالح');const name=String(data.get('name')).trim();required(name,'اسم الفرع مطلوب');if(!id){required(!(await getDocFromServer(ref('branches',code))).exists(),'رمز الفرع موجود مسبقا')}await pairedWrite('branch',code,ref('branches',code),{name,address:String(data.get('address')).trim(),pricing:data.get('pricing'),active:data.get('active')==='yes'},!id)})}
function memberForm(old=null){required(isOwner()||can(member,'staff.manage'),'لا تملك الصلاحية');const opts=STAFF_ROLES.filter(r=>isOwner()||r!=='branch_manager');edit(old?'تعديل صلاحيات الموظف':'اعتماد موظف',`<div class="fields">${label('Firebase Auth UID','uid',old?.id||'',old?'readonly':'required')} ${label('الاسم','name',old?.name||'','required maxlength="100"')}<label>الدور<select name="role" id="staff-role">${opts.map(r=>`<option value="${E(r)}" ${old?.role===r?'selected':''}>${E(ROLE_NAMES[r])}</option>`).join('')}</select></label><label>الحالة<select name="active"><option value="yes">فعال</option><option value="no" ${old?.active===false?'selected':''}>معطل</option></select></label></div><p class="field-label">الفروع المسموحة</p><div class="permission-grid">${branches.filter(b=>b.active!==false||(old?.branchIds||[]).includes(b.id)).map(b=>`<label><input type="checkbox" name="branchIds" value="${E(b.id)}" ${(old?.branchIds||[]).includes(b.id)?'checked':''}>${E(b.name)}</label>`).join('')||'<p>انشئ فرعا اولا</p>'}</div><p class="field-label">صلاحيات الدور</p><div id="perm-list" class="permission-grid"></div><p class="muted">يجب ان يسجل الموظف الدخول عبر Google اولا ويحصل على UID. لا يمكن منح دور المالك من هذه الشاشة.</p>`,async data=>{const id=String(data.get('uid')).trim();required(/^[A-Za-z0-9_-]{1,128}$/.test(id),'UID غير صالح');required(id!==actor.uid,'لا يمكن تعديل حسابك');const profile={name:String(data.get('name')).trim(),role:data.get('role'),active:data.get('active')==='yes',branchIds:data.getAll('branchIds'),permissions:data.getAll('permissions')};await pairedWrite('member',id,memberRef(id),profile,!old)});
 const draw=initial=>{const role=$('staff-role').value,available=ROLE_CAPS[role].filter(c=>isOwner()||can(member,c));$('perm-list').innerHTML=available.map(c=>`<label><input type="checkbox" name="permissions" value="${E(c)}" ${!initial||!old||old.permissions?.includes(c)?'checked':''}>${E(CAP_LABELS[c])}</label>`).join('')};draw(true);$('staff-role').onchange=()=>draw(false)}
async function render(){
 if(!member?.active)return;
 document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
 if(tab==='branches')$('view').innerHTML=panel('ادارة الفروع',(isOwner()?`<div class="toolbar">${button('اضافة فرع','branch-new','','primary')}</div>`:'')+table(['الرمز','الاسم','العنوان','التسعير','الحالة','اجراء'],branches.map(b=>[E(b.id),E(b.name),E(b.address),b.pricing==='independent'?'مستقل':'موحد',badge(b.active),isOwner()?button('تعديل','branch-edit',b.id):'—']))+`<p class="muted">هذا السجل يحدد نطاق الوصول. المخزون والصندوق والتحويلات التشغيلية لا تزال على النسخة التجريبية القديمة حتى اعتماد الترحيل.</p>`);
 if(tab==='members')$('view').innerHTML=panel('الموظفون والصلاحيات',`<div class="toolbar">${button('اعتماد حساب UID','member-new','','primary')}${!isOwner()?button('بحث UID','member-lookup'):''}</div>`+ (isOwner()?table(['الموظف','UID','الدور','الفروع','الحالة','اجراء'],members.map(m=>[E(m.name||(m.id===actor.uid?'مالك النظام':m.id)),E(m.id),E(ROLE_NAMES[m.role]||m.role),E((m.branchIds||[]).join('، ')),badge(m.active),m.role==='owner'?'محمي':button('تعديل','member-edit',m.id)])):'<p>ادارة الموظفين ضمن فروعك باستخدام UID للبحث. لا يمكنك تعديل مدير فرع او مالك او منح صلاحية لا تملكها.</p>'));
 if(tab==='audit'){required(isOwner(),'غير مصرح');const logs=await list(query(col('audit'),orderBy('at','desc'),limit(100)));if(tab!=='audit')return;$('view').innerHTML=panel('اخر 100 عملية ادارية',table(['الوقت','المستخدم','النوع','الهدف','التفاصيل'],logs.map(a=>[E(a.at?.toDate?.().toLocaleString('ar-JO')||'—'),E(a.actor),E(a.kind),E(a.target),button('قبل / بعد','audit-details',a.id)])));window.auditCache=logs}
 if(tab==='migration'){$('view').innerHTML=panel('معاينة الترحيل والنسخ الاحتياطي',`<p>الترحيل ينسخ قاعدة النسخة التجريبية الى مجموعات V2 منفصلة في مساحة تجهيز غير نشطة، ولا يحذف او يعدل المصدر. لا يتم ربط العمليات التجارية بها آليا.</p><div class="actions">${button('فحص المصدر','inspect','','primary')}${button('نسخ المصدر JSON','backup','','secondary')}${button('ترحيل نسخة معزولة','migrate','','secondary')}</div><div id="migration-result" class="progress-status"></div>`);const runs=await list(query(col('imports'),orderBy('createdAt','desc'),limit(15)));if(tab!=='migration')return;$('view').insertAdjacentHTML('beforeend',panel('عمليات الترحيل',table(['المعرف','الحالة','البصمة','اجراء'],runs.map(r=>[E(r.id),E(r.status),E(r.sourceHash.slice(0,16)),r.status==='verified'?button('تحقق من النسخة','verify',r.id):'—']))))}
}
async function getSource(){const snap=await getDocFromServer(doc(db,'demoWorkspaces','catchmobile'));required(snap.exists(),'لا توجد بيانات سحابية لترحيلها. اضف بيانات اختبار بالنسخة الحالية اولا.');return snap.data().state}
function progress(msg){const el=$('migration-result');if(el)el.textContent=msg}
async function inspect(){const source=await getSource(),map=normalize(source);prepared={source,map,hash:await digest(source)};progress('تم الفحص. البصمة: '+prepared.hash.slice(0,16)+' | عدد الاصناف: '+map.sourceCounts.products+' | الفواتير: '+map.sourceCounts.sales+' | قيمة المخزون: '+map.totals.inventoryValue.toFixed(3)+' JOD');return prepared}
async function verifyRun(id,manifest){
 const collections={};for(const kind of V2_COLLECTIONS){const records=await list(col('imports',id,kind));collections[kind]=records.map(({id,...data})=>({id,data})).sort((a,b)=>a.id.localeCompare(b.id));required(collections[kind].length===manifest.counts[kind],'عدم تطابق عدد '+kind)}
 const hash=await digest(collections);return hash
}
async function migrate(){
 required(isOwner(),'المالك فقط');required(branches.some(b=>b.id==='main'&&b.active),'انشئ فرعا فعالا بالرمز main اولا');
 const p=await inspect(),id=uid(),root=ref('imports',id);
 const sorted=Object.fromEntries(Object.entries(p.map.collections).map(([k,v])=>[k,[...v].sort((a,b)=>a.id.localeCompare(b.id))]));const expectedHash=await digest(sorted);
 required(confirm('سيتم انشاء نسخة تجهيز منفصلة دون المساس بالبيانات الحالية. هل تريد المتابعة؟'),'تم الالغاء');
 let b=writeBatch(db);b.set(root,{actor:actor.uid,status:'uploading',sourceHash:p.hash,counts:p.map.counts,sourceCounts:p.map.sourceCounts,totals:p.map.totals,createdAt:serverTimestamp()});await b.commit();
 try{
   const records=Object.entries(sorted).flatMap(([kind,rows])=>rows.map(r=>({kind,...r})));
   for(let i=0;i<records.length;i+=10){b=writeBatch(db);for(const r of records.slice(i,i+10))b.set(ref('imports',id,r.kind,r.id),r.data);await b.commit();progress('تم نسخ '+Math.min(i+10,records.length)+' من '+records.length+' سجل')}
   const actualHash=await verifyRun(id,{counts:p.map.counts});required(actualHash===expectedHash,'البصمة غير متطابقة');required(await digest(await getSource())===p.hash,'تغير المصدر اثناء الترحيل. لم يتم اعتماد النسخة.');
   b=writeBatch(db);b.update(root,{status:'verified',verifiedAt:serverTimestamp(),resultHash:actualHash});await b.commit();await render();progress('تم التحقق من النسخة '+id+' دون تعديل المصدر. لا يوجد تفعيل تلقائي.')
 }catch(e){b=writeBatch(db);b.update(root,{status:'failed',verifiedAt:serverTimestamp(),resultHash:''});await b.commit().catch(()=>{});throw e}
}
function backup(data){const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='CatchMobile-private-backup-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
document.addEventListener('click',async e=>{const t=e.target.closest('[data-tab]'),a=e.target.closest('[data-action]');if(!member?.active)return;try{if(t&&!t.disabled){tab=t.dataset.tab;await render()}if(a){const id=a.dataset.id;switch(a.dataset.action){case 'branch-new':branchForm();break;case 'branch-edit':branchForm(id);break;case 'member-new':memberForm();break;case 'member-edit':memberForm(members.find(m=>m.id===id));break;case 'member-lookup':{const id=prompt('Firebase Auth UID');if(id){const x=await getDocFromServer(memberRef(id));required(x.exists(),'الحساب غير موجود');memberForm({id:x.id,...x.data()})}break}case 'audit-details':{const x=window.auditCache.find(a=>a.id===id);edit('سجل قبل وبعد',`<pre>${E(JSON.stringify({before:x.before,after:x.after},null,2))}</pre>`,async()=>{});$('edit-save').textContent='اغلاق';break}case 'inspect':await inspect();break;case 'backup':backup(await getSource());break;case 'migrate':a.disabled=true;try{await migrate()}finally{a.disabled=false}break;case 'verify':{const m=await getDocFromServer(ref('imports',id));const hash=await verifyRun(id,m.data());required(hash===m.data().resultHash,'البصمة غير متطابقة');notice('تمت مطابقة بصمة النسخة المعزولة.','ok');break}}}}catch(err){notice(err.message,'error')}});
$('login').onclick=()=>signInWithPopup(auth,provider).catch(e=>notice(e.message,'error'));$('logout').onclick=()=>signOut(auth);
onAuthStateChanged(auth,async user=>{const current=++session;actor=user;member=null;$('workspace').hidden=true;$('logout').hidden=!user;$('login').hidden=!!user;$('identity').textContent=user?.email||'';if(!user){notice('سجل الدخول بحساب معتمد.');return}try{await refresh();if(current!==session)return;$('workspace').hidden=false;notice('اتصال Firebase - مساحة تجهيز المرحلة الاولى. العمليات الفعلية ما زالت في النظام التجريبي.','ok')}catch(e){notice('تعذر التفعيل. UID: '+user.uid+' | '+e.message,'error')}});
