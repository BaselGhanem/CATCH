import {SINGLE_BRANCH_MODE,STORE_BRANCH_ID,visibleStoreRows,bindStoreField,verifyStoreBranch,storeRoleLabel} from '../single-branch.mjs?v=single1';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,onAuthStateChanged,signOut} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {getFirestore,doc,collection,getDocFromServer,getDocsFromServer,writeBatch,serverTimestamp,runTransaction,orderBy,query,limit,onSnapshot} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {ROLE_NAMES,ROLE_CAPS,CAP_LABELS,STAFF_ROLES,can,canManage,normalize,digest} from './model.mjs';
import {sealBackup,downloadBackup,openBackup,MAX_BACKUP_FILE_BYTES} from './backup.mjs';
import {stageSnapshot,verifyStaged} from './staging.mjs';
import {inspectSingleStore} from './store-cutover-model.mjs?v=2';
import {prepareCutover,openingDocuments,exactOpening,markerFor,isCutoverMarker,matchesArchivedSource} from './store-cutover.mjs?v=1';
const config={apiKey:'AIzaSyAkLxyX9UOCk7AwwMdGiZ8ITiR_rKrFfmA',authDomain:'catch-262b5.firebaseapp.com',projectId:'catch-262b5',storageBucket:'catch-262b5.firebasestorage.app',messagingSenderId:'596446097181',appId:'1:596446097181:web:d54fac69ddafa0d9273bf4'};
const app=initializeApp(config),auth=getAuth(app),db=getFirestore(app),provider=new GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});
const $=id=>document.getElementById(id), E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const base=['erp','catchmobile'];const ref=(...p)=>doc(db,...base,...p), col=(...p)=>collection(db,...base,...p);
const memberRef=id=>doc(db,'members',id);const list=async c=>(await getDocsFromServer(c)).docs.map(d=>({id:d.id,...d.data()}));
const uid=()=>crypto.randomUUID();
let member=null,actor=null,branches=[],members=[],invites=[],showArchived=false,tab=new URLSearchParams(location.search).get('tab')==='migration'?'migration':SINGLE_BRANCH_MODE?'members':'branches',busy=false,prepared=null,session=0,watchMember=null;
const isOwner=()=>member?.role==='owner'&&member.active===true;
const notice=(s,type='')=>{$('message').textContent=s;$('message').className='notice '+type};
const required=(v,m)=>{if(!v)throw Error(m)};
function table(headers,rows){return `<div class="table-wrap"><table><thead><tr>${headers.map(h=>`<th>${E(h)}</th>`).join('')}</tr></thead><tbody>${rows.length?rows.map(row=>`<tr>${row.map(c=>`<td>${c}</td>`).join('')}</tr>`).join(''):`<tr><td colspan="${headers.length}" class="empty">لا سجلات</td></tr>`}</tbody></table></div>`}
const button=(text,action,id='',cls='mini')=>`<button type="button" class="${cls}" data-action="${E(action)}" data-id="${E(id)}">${E(text)}</button>`;
const label=(text,name,value='',extra='')=>`<label>${E(text)}<input name="${name}" value="${E(value)}" ${extra}></label>`;
const badge=(v)=>`<span class="badge ${v?'':'warn'}">${v?'فعال':'معطل'}</span>`;
const panel=(title,body)=>`<div class="panel"><h2>${E(title)}</h2>${body}</div>`;
function setBusy(v){busy=v;$('edit-save').disabled=v;$('edit-close').disabled=v;$('edit-cancel').disabled=v}
function edit(title,body,save){$('edit-title').textContent=title;$('edit-save').textContent='اعتماد';$('edit-body').innerHTML=body+'<p id="edit-error" role="alert" class="notice error" hidden></p>';$('edit-form').onsubmit=async e=>{e.preventDefault();if(busy)return;setBusy(true);try{const result=await save(new FormData(e.target));$('edit-dialog').close();await refresh();notice(typeof result==='string'?result:'تمت العملية.','ok')}catch(e){const er=$('edit-error');if(er){er.hidden=false;er.textContent='لم يتم الحفظ: '+e.message;}notice('لم يتم الحفظ: '+e.message,'error')}finally{setBusy(false)}};$('edit-dialog').showModal()}
$('edit-close').onclick=$('edit-cancel').onclick=()=>{if(!busy)$('edit-dialog').close()};$('edit-dialog').addEventListener('cancel',e=>{if(busy)e.preventDefault()});
async function refresh(){
 if(!actor)return;
 const current=session,uid=actor.uid;
 const s=await getDocFromServer(memberRef(uid)); if(current!==session||actor?.uid!==uid)return; member=s.exists()?s.data():null;
 required(member?.active===true,'الحساب غير مفعل. UID: '+actor.uid);
 let visibleBranches,visibleMembers,visibleInvites=[];
 if(isOwner()){[visibleBranches,visibleMembers,visibleInvites]=await Promise.all([SINGLE_BRANCH_MODE?getDocFromServer(ref('branches',STORE_BRANCH_ID)).then(d=>d.exists()?[{id:d.id,...d.data()}]:[]):list(col('branches')),list(collection(db,'members')),list(collection(db,'staffInvites'))])}
 else {visibleBranches=(await Promise.all((SINGLE_BRANCH_MODE?(member.branchIds||[]).filter(id=>id===STORE_BRANCH_ID):(member.branchIds||[])).map(async id=>{const x=await getDocFromServer(ref('branches',id));return x.exists()?{id:x.id,...x.data()}:null}))).filter(Boolean);visibleMembers=[]}
 if(current!==session||actor?.uid!==uid||!member?.active)return;
 branches=visibleStoreRows(visibleBranches);members=visibleMembers;invites=visibleInvites;
 $('overview').innerHTML=[['حساب الدخول',ROLE_NAMES[member.role]||member.role],...(SINGLE_BRANCH_MODE?[]:[['الفروع المتاحة',branches.length]]),['الموظفون',isOwner()?members.filter(m=>!m.archived).length:'—'],['قاعدة البيانات',branches.some(b=>b.active)?'المتجر':'السجل الحالي']].map(([l,v])=>`<div class="kpi"><div class="kpi-label">${E(l)}</div><div class="kpi-value">${E(v)}</div></div>`).join('');
 document.querySelectorAll('[data-tab]').forEach(b=>{if(SINGLE_BRANCH_MODE&&b.dataset.tab==='branches')b.hidden=true;b.disabled=(['audit','migration'].includes(b.dataset.tab)&&!isOwner())||(b.dataset.tab==='members'&&!isOwner()&&!can(member,'staff.manage'));});
 if(!isOwner()&&(['audit','migration'].includes(tab)||(tab==='members'&&!can(member,'staff.manage'))))tab=SINGLE_BRANCH_MODE?'members':'branches';
 await render();
}
async function pairedWrite(kind,id,path,data,createOnly=false){
 required(actor&&member?.active,'الحساب غير مفعل');
 const auditId=uid();
 await runTransaction(db,async tx=>{
   const snap=await tx.get(path);const before=snap.exists()?snap.data():null;
   required(!createOnly||!snap.exists(),'السجل موجود مسبقا. استخدم التعديل');
   const after={...(typeof data==='function'?data(before):data),lastAudit:auditId};
   if(kind==='member')required(canManage(member,before,after),'لا تملك صلاحية تعيين هذه الصلاحيات');
   tx.set(path,after);
   tx.set(ref('audit',auditId),{actor:actor.uid,kind,target:id,before,after,at:serverTimestamp()});
 });
}
function branchForm(id){required(!SINGLE_BRANCH_MODE,'ادارة الفروع غير مفعلة حاليا.');required(isOwner(),'هذه العملية للمالك فقط');let b=branches.find(v=>v.id===id)||{};edit(id?'تعديل الفرع':'اضافة فرع',`<div class="fields">${id?'':label('رمز الفرع','id','', 'required pattern="[A-Za-z0-9_-]{1,40}"')}${label('الاسم','name',b.name,'required maxlength="100"')}${label('العنوان','address',b.address,'maxlength="250"')}<label>التسعير<select name="pricing"><option value="central" ${b.pricing==='central'?'selected':''}>موحد</option><option value="independent" ${b.pricing==='independent'?'selected':''}>مستقل</option></select></label><label>الحالة<select name="active"><option value="yes" ${b.active!==false?'selected':''}>فعال</option><option value="no" ${b.active===false?'selected':''}>معطل</option></select></label></div>`,async data=>{const code=id||String(data.get('id')||'').trim();required(/^[A-Za-z0-9_-]{1,40}$/.test(code),'رمز الفرع غير صالح');const name=String(data.get('name')).trim();required(name,'اسم الفرع مطلوب');if(!id){required(!(await getDocFromServer(ref('branches',code))).exists(),'رمز الفرع موجود مسبقا')}await pairedWrite('branch',code,ref('branches',code),{name,address:String(data.get('address')).trim(),pricing:data.get('pricing'),active:data.get('active')==='yes'},!id)})}
function memberForm(old=null){required(isOwner()||can(member,'staff.manage'),'لا تملك الصلاحية');const opts=STAFF_ROLES.filter(r=>isOwner()||r!=='branch_manager');if(SINGLE_BRANCH_MODE&&!old)required(branches.some(b=>b.id===STORE_BRANCH_ID&&b.active),'المحل غير فعال.');edit(old?'تعديل صلاحيات الموظف':'اعتماد موظف',`<div class="fields">${old?`<input type="hidden" name="uid" value="${E(old.id)}">`:label('معرف الحساب','uid','','required')} ${label('الاسم','name',old?.name||'','required maxlength="100"')}<label>الدور<select name="role" id="staff-role">${opts.map(r=>`<option value="${E(r)}" ${old?.role===r?'selected':''}>${E(storeRoleLabel(r,ROLE_NAMES[r]))}</option>`).join('')}</select></label><label>الحالة<select name="active"><option value="yes">فعال</option><option value="no" ${old?.active===false?'selected':''}>معطل</option></select></label></div>${SINGLE_BRANCH_MODE?'':`<p class="field-label">الفروع المسموحة</p><div class="permission-grid">${branches.filter(b=>b.active!==false||(old?.branchIds||[]).includes(b.id)).map(b=>`<label><input type="checkbox" name="branchIds" value="${E(b.id)}" ${(old?.branchIds||[]).includes(b.id)?'checked':''}>${E(b.name)}</label>`).join('')||'<p>انشئ فرعا اولا</p>'}</div>`}<p class="field-label">صلاحيات الدور</p><div id="perm-list" class="permission-grid"></div><p class="muted">لا يمكن منح دور المالك من هذه الشاشة.</p>`,async data=>{const id=String(data.get('uid')).trim();required(/^[A-Za-z0-9_-]{1,128}$/.test(id),'UID غير صالح');required(id!==actor.uid,'لا يمكن تعديل حسابك');const profile={name:String(data.get('name')).trim(),role:data.get('role'),active:data.get('active')==='yes',branchIds:SINGLE_BRANCH_MODE?(old?[...(old.branchIds||[])]:[STORE_BRANCH_ID]):data.getAll('branchIds'), ...(old?.googleEmail?{googleEmail:old.googleEmail}:{}),...(old?.archived?{archived:true}:{}),permissions:[...new Set([...data.getAll('permissions'),...(SINGLE_BRANCH_MODE?(old?.permissions||[]).filter(x=>x.startsWith('transfer.')&&ROLE_CAPS[data.get('role')]?.includes(x)):[])])]};await pairedWrite('member',id,memberRef(id),profile,!old)});
 const draw=initial=>{const role=$('staff-role').value,available=ROLE_CAPS[role].filter(c=>(isOwner()||can(member,c))&&(!SINGLE_BRANCH_MODE||!c.startsWith('transfer.')));$('perm-list').innerHTML=available.map(c=>`<label><input type="checkbox" name="permissions" value="${E(c)}" ${c==='payroll.review'?(initial&&old?.permissions?.includes(c)?'checked':''):(!initial||!old||old.permissions?.includes(c)?'checked':'')}>${E(CAP_LABELS[c])}</label>`).join('')};draw(true);$('staff-role').onchange=()=>draw(false)}
function emailKey(value){const v=String(value??'').trim().toLowerCase();required(v.length<=254&&/^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/.test(v),'ادخل بريد Google صحيحا');return v;}
function inviteForm(old=null){
 required(isOwner(),'المالك فقط');required(branches.some(b=>b.id===STORE_BRANCH_ID&&b.active),'المحل غير فعال.');
 const p=old?.profile||{};
 edit(old?'تعديل دعوة المستخدم':'اضافة مستخدم',`<p>ادخل حساب Google للموظف وحدد صلاحياته. عند اول تسجيل دخول بالحساب نفسه، يتم تفعيله تلقائيا دون الحاجة الى Firebase.</p><div class="fields">${label('حساب Google','email',old?.id||'','type="email" required maxlength="254" '+(old?'readonly':''))}${label('الاسم','name',p.name||'','required maxlength="100"')}<label>الدور<select name="role" id="invite-role">${STAFF_ROLES.map(r=>`<option value="${E(r)}" ${(p.role||'cashier')===r?'selected':''}>${E(storeRoleLabel(r,ROLE_NAMES[r]))}</option>`).join('')}</select></label></div><p class="field-label">الصلاحيات</p><div id="invite-perms" class="permission-grid"></div>`,async data=>{
   const email=emailKey(data.get('email')),name=String(data.get('name')||'').trim();required(name&&name.length<=100,'الاسم مطلوب');required(email!==String(actor.email||'').toLowerCase(),'حسابك محمي');
   required(!members.some(m=>m.googleEmail===email),'هذا الحساب معرف مسبقا. عدل المستخدم الموجود او استعده من المحذوفين.');
   const profile={name,role:String(data.get('role')),active:true,branchIds:[STORE_BRANCH_ID],permissions:[...new Set(data.getAll('permissions'))],googleEmail:email};required(canManage(member,null,profile)&&profile.permissions.includes('branch.read'),'حدد صلاحيات صحيحة تتضمن الوصول للمحل.');
   await runTransaction(db,async tx=>{const path=doc(db,'staffInvites',email),snap=await tx.get(path);required(!snap.exists()||snap.data().state==='revoked'||(old&&snap.data().state==='pending'),'البريد مسجل مسبقا. عدل الدعوة الموجودة.');tx.set(path,{profile,by:actor.uid,at:serverTimestamp(),state:'pending',uid:null,claimedAt:null});});
   return 'تمت اضافة المستخدم. يسجل الدخول مباشرة بحساب Google المحدد.';
 });
 const draw=initial=>{const role=$('invite-role').value;$('invite-perms').innerHTML=ROLE_CAPS[role].filter(c=>!c.startsWith('transfer.')).map(c=>`<label><input type="checkbox" name="permissions" value="${E(c)}" ${c==='payroll.review'?(initial&&p.permissions?.includes(c)?'checked':''):(!initial||!old||p.permissions?.includes(c)?'checked':'')}>${E(CAP_LABELS[c])}</label>`).join('');};draw(true);$('invite-role').onchange=()=>draw(false);
}
function revokeInvite(id){required(isOwner(),'المالك فقط');edit('حذف دعوة المستخدم',`<p>سيتم الغاء دعوة ${E(id)} ومنع تفعيلها. هل تريد المتابعة؟</p>`,async()=>{await runTransaction(db,async tx=>{const path=doc(db,'staffInvites',id),snap=await tx.get(path);required(snap.data()?.state==='pending','الدعوة لم تعد معلقة.');tx.update(path,{state:'revoked'});});return 'تم الغاء الدعوة.';});$('edit-save').textContent='حذف الدعوة';}
function archiveMember(id,restore=false){required(isOwner(),'المالك فقط');const m=members.find(x=>x.id===id);required(m&&m.role!=='owner'&&id!==actor.uid,'هذا الحساب محمي');edit(restore?'استعادة مستخدم':'حذف مستخدم',`<p>${E(m.name||id)}</p><p>${restore?'سيتم اعادة تفعيل الحساب بصلاحياته السابقة.':'سيتم الغاء الدخول فورا واخفاء المستخدم من القائمة. فواتيره وحركاته وسجل الرقابة لن تحذف.'}</p>`,async()=>{await pairedWrite('member',id,memberRef(id),before=>{required(before&&before.role!=='owner'&&id!==actor.uid,'الحساب محمي');required(restore?before.archived===true:before.archived!==true,'الحالة تغيرت، حدث القائمة.');return {...before,active:restore,archived:!restore};});return restore?'تمت استعادة المستخدم.':'تم حذف صلاحية المستخدم مع حفظ سجلاته.';});$('edit-save').textContent=restore?'استعادة وتفعيل':'حذف المستخدم';}
async function render(){
 if(!member?.active)return;
 document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
 if(tab==='branches'&&!SINGLE_BRANCH_MODE)$('view').innerHTML=panel('ادارة الفروع',(isOwner()?`<div class="toolbar">${button('اضافة فرع','branch-new','','primary')}</div>`:'')+table(['الرمز','الاسم','العنوان','التسعير','الحالة','اجراء'],branches.map(b=>[E(b.id),E(b.name),E(b.address),b.pricing==='independent'?'مستقل':'موحد',badge(b.active),isOwner()?button('تعديل','branch-edit',b.id):'—']))+`<p class="muted">هذا السجل يحدد نطاق الوصول. تعرض لوحة تشغيل الفروع بيانات V2 عند توفرها. لا ترحل الطلبات الارصدة تلقائيا.</p>`);
 if(tab==='members'){
   const visible=members.filter(m=>showArchived||!m.archived),pending=invites.filter(x=>x.state==='pending');
   $('view').innerHTML=panel('المستخدمون والصلاحيات',`<div class="toolbar">${isOwner()?button('اضافة مستخدم','invite-new','','primary'):button('اعتماد حساب UID','member-new','','primary')}${isOwner()?button(showArchived?'اخفاء المحذوفين':'عرض المحذوفين','member-archived'):button('بحث UID','member-lookup')}${button('تحديث القائمة','member-refresh')}</div>`+(isOwner()?table(['الموظف','حساب Google','الدور','الحالة','اجراء'],visible.map(m=>[E(m.name||(m.id===actor.uid?'مالك النظام':m.id)),E(m.googleEmail||(m.id===actor.uid?actor.email:'—')),E(storeRoleLabel(m.role,ROLE_NAMES[m.role]||m.role)),m.archived?'<span class="badge warn">محذوف</span>':badge(m.active),m.role==='owner'?'محمي':m.archived?button('استعادة','member-restore',m.id):button('تعديل','member-edit',m.id)+' '+button('حذف','member-remove',m.id,'mini danger')])):'<p>يمكن ادارة الموظفين وفق صلاحيات الحساب.</p>'));
   if(isOwner())$('view').insertAdjacentHTML('beforeend',panel('دعوات بانتظار اول تسجيل دخول',table(['الاسم','حساب Google','الدور','الحالة','اجراء'],pending.map(x=>[E(x.profile.name),E(x.id),E(storeRoleLabel(x.profile.role,ROLE_NAMES[x.profile.role])), '<span class="badge warn">بانتظار الدخول</span>',button('تعديل','invite-edit',x.id)+' '+button('حذف','invite-remove',x.id,'mini danger')]))));
 }

 if(tab==='audit'){required(isOwner(),'غير مصرح');const logs=await list(query(col('audit'),orderBy('at','desc'),limit(100)));if(tab!=='audit')return;$('view').innerHTML=panel('اخر 100 عملية ادارية',table(['الوقت','المستخدم','النوع','الهدف','التفاصيل'],logs.map(a=>[E(a.at?.toDate?.().toLocaleString('ar-JO')||'—'),E(a.actor),E(a.kind),E(a.target),button('قبل / بعد','audit-details',a.id)])));window.auditCache=logs}
 if(tab==='migration'){$('view').innerHTML=panel('تجهيز نقل السجل الحالي',`<p>لا حذف ولا تسجيل فواتير تاريخية كبيع جديد. نفحص المصدر ونحفظ نسخة موثقة مطابقة، ثم نطابق ارصدة افتتاح المتجر قبل التفعيل.</p><div class="actions">${button('فحص المصدر والمطابقة','inspect','','primary')}${button('نسخة احتياطية مشفرة','backup','','secondary')}<a href="foundation/backup.html" class="secondary">اختبار الاستعادة محليا</a>${button('حفظ السجل الموثق','migrate','','secondary')}${button('مطابقة وتهيئة المتجر الموحد','cutover','','primary')}${button('استعادة نسخة للتجهيز','restore','','secondary')}</div><div id="migration-result" class="progress-status"></div>`);const runs=await list(query(col('imports'),orderBy('createdAt','desc'),limit(15)));if(tab!=='migration')return;$('view').insertAdjacentHTML('beforeend',panel('عمليات الترحيل',table(['المعرف','الحالة','البصمة','اجراء'],runs.map(r=>[E(r.id),E(r.status),E(r.sourceHash.slice(0,16)),r.status==='verified'?button('تحقق من النسخة','verify',r.id):'—']))))}
}
async function getSource(){const snap=await getDocFromServer(doc(db,'demoWorkspaces','catchmobile'));required(snap.exists(),'لا توجد بيانات سحابية محفوظة للفحص.');return snap.data().state}
function progress(msg){const el=$('migration-result');if(el)el.textContent=msg}
async function inspect(){const source=await getSource(),map=normalize(source),readiness=await inspectSingleStore(source);prepared={source,map,hash:readiness.sourceHash,readiness};const target=$('migration-result');if(target){const p=document.createElement('p');p.textContent='تم الفحص دون تغيير بيانات. البصمة: '+prepared.hash.slice(0,16)+' | الاصناف: '+map.sourceCounts.products+' | الفواتير: '+map.sourceCounts.sales;target.replaceChildren(p);for(const [label,v] of [['وحدات المخزون',readiness.totals.units??'غير متاح'],['قيمة المخزون',readiness.totals.stockValue==null?'غير متاح':readiness.totals.stockValue/1000],['اجمالي البيع',readiness.totals.sales==null?'غير متاح':readiness.totals.sales/1000],['المرتجعات',readiness.totals.returns==null?'غير متاح':readiness.totals.returns/1000],['ذمم العملاء',readiness.totals.receivables==null?'غير متاح':readiness.totals.receivables/1000],['ذمم الموردين',readiness.totals.payables==null?'غير متاح':readiness.totals.payables/1000]]){const row=document.createElement('p');row.textContent=label+': '+v;target.append(row);}for(const msg of readiness.blockers){const row=document.createElement('p');row.className='notice warn';row.textContent=msg;target.append(row);}if(readiness.readyForOpening){const row=document.createElement('p');row.textContent='فحص الافتتاح مبدئيا مطابق. لا يعني هذا انه تم تفعيل التشغيل.';target.append(row);}}return prepared;}
const loadStaged=(id,kind)=>getDocsFromServer(col('imports',id,kind)).then(s=>s.docs.map(d=>({id:d.id,data:d.data()})));
async function verifyRun(id,manifest){return verifyStaged(manifest.counts,kind=>loadStaged(id,kind));}
async function migrate(restored=null){
 required(isOwner(),'المالك فقط');
 const generation=session,source=restored?.state??(await inspect()).source,readiness=await inspectSingleStore(source),id=restored?uid():readiness.archiveId,root=ref('imports',id);
 if(!restored){const existing=await getDocFromServer(root);if(existing.exists()){const d=existing.data();required(d.status==='verified'&&d.sourceHash===readiness.sourceHash,'هناك تجهيز غير مكتمل للمصدر نفسه؛ لم نكتب نسخة مكررة.');required(await verifyRun(id,d)===d.resultHash,'بصمة النسخة السابقة غير مطابقة.');required(await digest(await getSource())===readiness.sourceHash,'تغير السجل اثناء المطابقة.');return 'السجل الموثق موجود ومطابق مسبقا، لم ننشئ نسخة مكررة.';}}
 required(confirm('سيتم حفظ السجل التاريخي والتحقق منه دون تغيير الحركات الحالية. هل تريد المتابعة؟'),'تم الالغاء');
 const finish=async(status,resultHash)=>{const b=writeBatch(db);b.update(root,{status,verifiedAt:serverTimestamp(),resultHash});await b.commit();};
 await stageSnapshot(source,{
  actor:actor.uid,currentSource:restored?null:getSource,
  check:()=>required(session===generation&&isOwner(),'انتهت جلسة المالك'),
  create:async doc=>{const b=writeBatch(db);b.set(root,{...doc,createdAt:serverTimestamp()});await b.commit();},
  put:async rows=>{const b=writeBatch(db);for(const r of rows)b.set(ref('imports',id,r.kind,r.id),r.data);await b.commit();},
  load:kind=>loadStaged(id,kind),seal:hash=>finish('verified',hash),fail:()=>finish('failed',''),
  progress:(done,all)=>progress('تم نسخ '+done+' من '+all+' سجل')
 });
 await render();const message='تم التحقق من السجل '+id+' دون تعديل المصدر. لا يوجد تفعيل تلقائي قبل مطابقة الارصدة.';progress(message);return message;
}
async function cutoverForm(){
 required(isOwner(),'المالك فقط');const source=await getSource();
 if(source.cutover){required(await matchesArchivedSource(source,source.cutover),'بصمة السجل بعد التفعيل غير مطابقة.');notice('المتجر مفعل مسبقا؛ لا تكرر الترحيل.','ok');return;}
 const p=await inspectSingleStore(source),row=p.opening[0];
 required(p.opening.length===1&&row&&!row.trackSerial,'الافتتاح الحالي يدعم صنفا واحدا غير مسلسل فقط.');
 edit('تفعيل المتجر الموحد بعد المطابقة',`<p>نقل الرصيد المتبقي الى المتجر دون اعادة تسجيل فواتير قديمة. يحفظ المصدر التاريخي للقراءة فقط بعد التفعيل.</p><p>الصنف: ${E(row.name)} | الكود: ${E(row.sku)} | الكمية: ${E(row.qty)} | التكلفة للوحدة: ${E(row.costFils/1000)} JOD | السعر: ${E(row.sellFils/1000)} JOD</p><label>نسبة الضريبة للمبيعات الجديدة %<input name="tax" type="number" min="0" max="100" step="0.01" required value="${row.taxBps==null?'':E(row.taxBps/100)}"></label><label><input type="checkbox" name="confirmed" required>تمت مطابقة الرصيد ولن تسجل حركة في المصدر خلال التفعيل</label>`,async form=>{
  required(form.get('confirmed'),'تاكيد المطابقة مطلوب');const text=String(form.get('tax')??'');const tax=Number(text)*100;required(text!==''&&Number.isInteger(tax)&&tax>=0&&tax<=10000,'حدد الضريبة المعتمدة.');
  const g=session,cur=()=>required(session===g&&isOwner(),'انتهت جلسة المالك');
  cur();const original=await getSource();required(await digest(original)===p.sourceHash,'تغير المصدر منذ المعاينة. اعد المطابقة.');
  const archived=await getDocFromServer(ref('imports',p.archiveId));required(archived.exists(),'احفظ السجل الموثق اولا');
  const plan=await prepareCutover({state:original,taxBySku:{[row.sku]:tax},manifest:archived.data(),loadArchive:k=>loadStaged(p.archiveId,k)});
  cur();const main=ref('branches',STORE_BRANCH_ID),existing=await getDocFromServer(main);
  if(!existing.exists())await pairedWrite('branch',STORE_BRANCH_ID,main,{name:String(original.settings?.name||'CATCH MOBILE').slice(0,100),address:'',pricing:'independent',active:true},true);
  else required(existing.data().active===true&&existing.data().pricing==='independent','سجل التشغيل الحالي غير مناسب للتفعيل؛ لا تغييره آليا.');
  cur();required(await digest(await getSource())===plan.sourceHash,'تغير المصدر؛ لم نفعل البيع.');
  const sku=plan.opening[0].sku,opening=openingDocuments(plan.opening[0],actor.uid,serverTimestamp()),path=k=>ref('branches',STORE_BRANCH_ID,k,sku),sref=doc(db,'demoWorkspaces','catchmobile'),pref=ref('branches',STORE_BRANCH_ID,'settings','pos');
  // Guard the prepare stage: existing openings may only be resumed if identical.
  await runTransaction(db,async tx=>{
   const entries=await Promise.all(Object.keys(opening).map(async k=>[k,await tx.get(path(k))]));const docs=Object.fromEntries(entries.map(([k,v])=>[k,v.exists()?v.data():null]));
   if(Object.values(docs).some(Boolean)){required(exactOpening(docs,opening),'الرصيد الافتتاحي موجود بقيم اخرى؛ لن نستبدله.');return;}
   for(const [k,v] of Object.entries(opening))tx.set(path(k),v);
  });
  cur();const [sold,returned,stockRows]=await Promise.all([getDocsFromServer(query(col('branches',STORE_BRANCH_ID,'salesReceipts'),limit(1))),getDocsFromServer(query(col('branches',STORE_BRANCH_ID,'approvedReturns'),limit(1))),getDocsFromServer(query(col('branches',STORE_BRANCH_ID,'inventory'),limit(2)))]);
  required(sold.empty&&returned.empty&&stockRows.size===1&&stockRows.docs[0].id===sku,'وجدت حركات او ارصدة اخرى؛ لم نفعل النقل.');
  const marker=markerFor(plan,new Date().toISOString()),staff=members.filter(x=>x.active&&x.role!=='owner'&&!(x.branchIds?.length===1&&x.branchIds[0]===STORE_BRANCH_ID));required(staff.length<=1,'نطاق التفعيل الحالي يتطلب مطابقة حسابات الموظفين قبل الانتقال.');const staffAudit=staff.map(m=>({id:m.id,auditId:uid(),before:Object.fromEntries(Object.entries(m).filter(([k])=>k!=='id'))}));
  // This final transaction compares the exact immutable archived prefix, opening balances,
  // and enables new sales with the source freeze marker atomically in the SAME database.
  await runTransaction(db,async tx=>{
   const [sourceSnap,arc,branch,pos,...allDocs]=await Promise.all([tx.get(sref),tx.get(ref('imports',plan.archiveId)),tx.get(main),tx.get(pref),...Object.keys(opening).map(k=>tx.get(path(k))),...staffAudit.map(m=>tx.get(memberRef(m.id)))]);const docs=allDocs.slice(0,Object.keys(opening).length),staffDocs=allDocs.slice(docs.length);
   cur();required(sourceSnap.exists()&&!sourceSnap.data().state.cutover&&await digest(sourceSnap.data().state)===plan.sourceHash,'تغير المصدر؛ لا تفعيل.');
   required(arc.data()?.status==='verified'&&arc.data().sourceHash===plan.sourceHash&&arc.data().resultHash===plan.archiveResultHash,'الارشيف غير مطابق.');
   required(branch.data()?.active===true&&branch.data()?.pricing==='independent'&&(!pos.exists()||pos.data().enabled===false),'تم تغيير تهيئة التشغيل.');
   required(exactOpening(Object.fromEntries(Object.keys(opening).map((k,i)=>[k,docs[i].data()])),opening),'فرق في الافتتاح؛ لا تفعيل.');
   for(let i=0;i<staffAudit.length;i++){const x=staffAudit[i],before=staffDocs[i].data();required(before&&await digest(before)===await digest(x.before)&&before.active===true&&before.role!=='owner','تغير حساب الموظف؛ لم نفعل النقل.');const after={...before,branchIds:[STORE_BRANCH_ID],lastAudit:x.auditId};required(canManage(member,before,after),'صلاحية الموظف غير مطابقة');tx.set(memberRef(x.id),after);tx.set(ref('audit',x.auditId),{actor:actor.uid,kind:'member',target:x.id,before,after,at:serverTimestamp()});}
   tx.update(sref,{state:{...sourceSnap.data().state,cutover:marker},updatedBy:actor.uid});
   tx.set(pref,{enabled:true,openingSku:sku,updatedBy:actor.uid,updatedAt:serverTimestamp()});
  });
  cur();const final=await getSource();required(final.cutover?.archiveId===plan.archiveId&&await matchesArchivedSource(final,final.cutover),'تعذر التحقق من المصدر بعد التفعيل.');
  return 'تم تفعيل المتجر الواحد بعد مطابقة الافتتاح وحفظ التاريخ. تم ابقاء الفاتورة التاريخية دون تعديل.';
 });$('edit-save').textContent='اعتماد التفعيل والمطابقة';
}
function restoreForm(){
 required(isOwner(),'المالك فقط');
 edit('استعادة نسخة مشفرة الى التجهيز',`<p>ينشئ هذا الاختبار نسخة منفصلة غير نشطة. لا يحذف ولا يستبدل قاعدة التشغيل.</p><div class="fields"><label>الملف المشفر<input name="file" type="file" accept=".json,application/json" required></label><label>عبارة المرور<input name="phrase" type="password" autocomplete="off" maxlength="512" required></label></div>`,async data=>{
  const file=data.get('file');required(file?.size>0&&file.size<=MAX_BACKUP_FILE_BYTES,'حدد ملف نسخة بحجم صالح');
  const restored=await openBackup(JSON.parse(await file.text()),String(data.get('phrase')));
  return migrate(restored);
 });
 $('edit-save').textContent='استعادة معزولة';
}
function backupForm(){
 required(isOwner(),'المالك فقط');
 edit('نسخة احتياطية مشفرة',`<p>احتفظ بالملف خارج GitHub. احفظ عبارة المرور بمكان منفصل؛ لا يمكن استرجاع الملف بدونها.</p><div class="fields"><label>عبارة مرور جديدة<input type="password" name="phrase" autocomplete="new-password" minlength="14" maxlength="512" required></label><label>تاكيد عبارة المرور<input type="password" name="confirm" autocomplete="new-password" minlength="14" maxlength="512" required></label></div>`,async data=>{
   const phrase=String(data.get('phrase'));required(phrase.length>=14&&phrase===data.get('confirm'),'عبارتا المرور لا تتطابقان او اقل من 14 خانة');
   const current=session,payload=await sealBackup(await getSource(),phrase);
   required(current===session&&isOwner(),'انتهت جلسة المالك');
   downloadBackup(payload,'CatchMobile-private-backup.cmx.json');return 'تم تنزيل النسخة المشفرة. اختبرها من رابط الاستعادة المحلية.';
 });
 $('edit-save').textContent='تشفير وتنزيل';
}
$('edit-dialog').addEventListener('close',()=>{$('edit-body').replaceChildren();});
function clearWorkspace(){
 member=null;branches=[];members=[];invites=[];showArchived=false;prepared=null;window.auditCache=[];
 $('workspace').hidden=true;$('overview').replaceChildren();$('view').replaceChildren();
 if($('edit-dialog').open)$('edit-dialog').close();
}

document.addEventListener('click',async e=>{const t=e.target.closest('[data-tab]'),a=e.target.closest('[data-action]');if(!member?.active)return;try{if(t&&!t.disabled&&(!SINGLE_BRANCH_MODE||t.dataset.tab!=='branches')){tab=t.dataset.tab;await render()}if(a){const id=a.dataset.id;switch(a.dataset.action){case 'branch-new':branchForm();break;case 'branch-edit':branchForm(id);break;case 'invite-new':inviteForm();break;case 'invite-edit':inviteForm(invites.find(x=>x.id===id));break;case 'invite-remove':revokeInvite(id);break;case 'member-refresh':await refresh();break;case 'member-archived':showArchived=!showArchived;await render();break;case 'member-remove':archiveMember(id);break;case 'member-restore':archiveMember(id,true);break;case 'member-new':memberForm();break;case 'member-edit':memberForm(members.find(m=>m.id===id));break;case 'member-lookup':{const id=prompt('Firebase Auth UID');if(id){const x=await getDocFromServer(memberRef(id));required(x.exists(),'الحساب غير موجود');memberForm({id:x.id,...x.data()})}break}case 'audit-details':{const x=window.auditCache.find(a=>a.id===id);edit('سجل قبل وبعد',`<pre>${E(JSON.stringify({before:x.before,after:x.after},null,2))}</pre>`,async()=>{});$('edit-save').textContent='اغلاق';break}case 'inspect':await inspect();break;case 'cutover':await cutoverForm();break;case 'backup':backupForm();break;case 'restore':restoreForm();break;case 'migrate':a.disabled=true;try{notice(await migrate(),'ok')}finally{a.disabled=false}break;case 'verify':{const m=await getDocFromServer(ref('imports',id));const hash=await verifyRun(id,m.data());required(hash===m.data().resultHash,'البصمة غير متطابقة');notice('تمت مطابقة بصمة النسخة المعزولة.','ok');break}}}}catch(err){notice(err.message,'error')}});
$('login').onclick=()=>signInWithPopup(auth,provider).catch(e=>notice(e.message,'error'));$('logout').onclick=()=>signOut(auth);
onAuthStateChanged(auth,user=>{
 const current=++session;watchMember?.();watchMember=null;actor=user;clearWorkspace();
 $('logout').hidden=!user;$('login').hidden=!!user;$('identity').textContent=user?.email||'';
 if(!user){notice('سجل الدخول بحساب معتمد.');return;}
 notice('جاري التحقق من صلاحيات الحساب...');
 watchMember=onSnapshot(memberRef(user.uid),{includeMetadataChanges:true},async snap=>{
  if(current!==session)return;
  if(snap.metadata.fromCache){clearWorkspace();notice('بانتظار التحقق من الحساب من Firebase.');return;}
  if(!snap.exists()||snap.data()?.active!==true){clearWorkspace();notice('الحساب غير مفعل. UID: '+user.uid,'error');return;}
  try{await refresh();if(current!==session||!member?.active)return;$('workspace').hidden=false;notice('تم التحقق من اتصال Firebase وصلاحيات الحساب.','ok');}
  catch(e){if(current!==session)return;clearWorkspace();notice('تعذر التفعيل. UID: '+user.uid+' | '+e.message,'error');}
 },e=>{if(current!==session)return;clearWorkspace();notice('تعذر التحقق من صلاحيات الحساب: '+e.message,'error');});
});
