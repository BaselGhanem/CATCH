import {SINGLE_BRANCH_MODE,STORE_BRANCH_ID,visibleStoreRows,bindStoreField,verifyStoreBranch,storeRoleLabel} from '../single-branch.mjs?v=single1';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,onAuthStateChanged,signOut} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {getFirestore,doc,collection,getDocFromServer,getDocsFromServer,getCountFromServer,query,where,limit,addDoc,runTransaction,serverTimestamp,onSnapshot} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {can} from './model.mjs';
import {requestFields} from './branch-model.mjs';
const app=initializeApp({apiKey:'AIzaSyAkLxyX9UOCk7AwwMdGiZ8ITiR_rKrFfmA',authDomain:'catch-262b5.firebaseapp.com',projectId:'catch-262b5',appId:'1:596446097181:web:d54fac69ddafa0d9273bf4'}),auth=getAuth(app),db=getFirestore(app);
const provider=new GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});
const base=['erp','catchmobile'],C=(...args)=>collection(db,...base,...args),D=(...args)=>doc(db,...base,...args);
const $=id=>document.getElementById(id),fmt=x=>typeof x==='number'?x.toLocaleString('ar-JO',{maximumFractionDigits:3}):'—';
const panelIds={stock:'branch-current',transfer:'transfer-panel',approval:'approval-panel',overview:'overview-panel'};
const allTabs=[...document.querySelectorAll('[role="tab"][data-tab]')];const tabs=allTabs.filter(b=>!SINGLE_BRANCH_MODE||!['transfer','overview'].includes(b.dataset.tab));if(SINGLE_BRANCH_MODE){for(const b of allTabs.filter(b=>!tabs.includes(b))){b.hidden=true;$(panelIds[b.dataset.tab]).hidden=true;}}
let activeTab='stock';
function chooseTab(key,focus=false){
 if(!panelIds[key]||SINGLE_BRANCH_MODE&&['transfer','overview'].includes(key))return;activeTab=key;
 for(const b of tabs){
  const on=b.dataset.tab===key;b.setAttribute('aria-selected',String(on));b.tabIndex=on?0:-1;
  $(panelIds[b.dataset.tab]).hidden=!on;if(on&&focus)b.focus();
 }
}
tabs.forEach((b,i)=>{
 b.onclick=()=>chooseTab(b.dataset.tab);
 b.onkeydown=e=>{
  const n=e.key==='Home'?0:e.key==='End'?tabs.length-1:e.key==='ArrowLeft'?(i+1)%tabs.length:e.key==='ArrowRight'?(i+tabs.length-1)%tabs.length:-1;
  if(n>=0){e.preventDefault();chooseTab(tabs[n].dataset.tab,true);}
 };
});
const empty=(text)=>'<p class="branch-panel-empty">'+E(text)+'</p>';
const when=x=>x?.toDate?.().toLocaleString('ar-JO')||'—';
const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const table=(heads,rows)=>'<div class="scroll"><table><thead><tr>'+heads.map(x=>'<th>'+E(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const read=async source=>(await getDocsFromServer(source)).docs.map(s=>({...s.data(),id:s.id}));
const branch=$('branch'),form=$('transfer'),f=form.elements;
let user,member,branches=[],inventory=[],repairs=[],seq=0,authEpoch=0,watch=null;
const owner=()=>member?.role==='owner';
const approvalKinds={discount:['خصم','sales.write','sales.approve'],return:['مرتجع','sales.write','sales.approve'],price:['تعديل سعر','prices.request','prices.approve'],invoice_cancel:['الغاء فاتورة','sales.cancel.request','sales.cancel.approve']};
const aForm=$('approval'),aFields=aForm.elements;
const mayDecide=(m,b,kind)=>m?.role==='owner'||(m?.role==='branch_manager'&&approvalKinds[kind]&&can(m,approvalKinds[kind][2],b));
async function loadApprovals(b,profile,ticket){
 const kinds=Object.entries(approvalKinds),requests=kinds.filter(([,x])=>can(profile,x[1],b));
 const source=C('branches',b,'approvals'),all=kinds.some(([id])=>mayDecide(profile,b,id)),list=all?query(source,limit(100)):query(source,where('actor','==',user.uid),limit(100));
 if(!all&&!requests.length){aForm.hidden=true;$('approvals').textContent='لا توجد صلاحيات لطلبات الاعتماد.';return;}
 const rows=await read(list);if(seq!==ticket)return;
 options(aFields.kind,requests.map(([id,x])=>({id,name:x[0]})),x=>x.name);
 aForm.hidden=!requests.length;
 $('approvals').innerHTML=rows.length?table(['النوع','المرجع','السبب','الحالة','تاريخ الطلب','القرار','اجراء'],rows.map(r=>{
  const actions=r.status==='pending'?[...(r.actor!==user.uid&&mayDecide(profile,b,r.kind)?[['approved','اعتماد'],['rejected','رفض']]:[]),...(owner()||r.actor===user.uid?[['cancelled','الغاء']]:[])]:[];
  return [E(approvalKinds[r.kind]?.[0]||r.kind),E(r.reference),E(r.reason),E(({pending:'بانتظار',approved:'اعتمد الطلب دون تنفيذ المعاملة',rejected:'مرفوض',cancelled:'ملغى'})[r.status]||r.status),E(when(r.at)), E(r.decidedAt?when(r.decidedAt)+' · '+r.decisionReason:'—'),actions.map(([type,name])=>'<button type="button" data-id="'+E(r.id)+'" data-decision="'+type+'">'+name+'</button>').join(' ')];
 })):'لا توجد طلبات اعتماد.';
}
aForm.onsubmit=async e=>{e.preventDefault();const submit=aForm.querySelector('button'),kind=aFields.kind.value,reference=aFields.reference.value.trim(),reason=aFields.reason.value.trim();if(!reference||!reason)return;submit.disabled=true;try{await addDoc(C('branches',branch.value,'approvals'),{kind,reference,reason,status:'pending',actor:user.uid,at:serverTimestamp(),decidedBy:null,decidedAt:null,decisionReason:null});aFields.reference.value='';aFields.reason.value='';await safeLoad();notice('تم تسجيل طلب الاعتماد.');}catch(e){notice(e.message)}finally{submit.disabled=false}};
$('approvals').onclick=async e=>{const btn=e.target.closest('[data-decision]');if(!btn)return;const reason=prompt('سبب القرار')?.trim();if(!reason||reason.length>300)return;btn.disabled=true;try{const ref=D('branches',branch.value,'approvals',btn.dataset.id);await runTransaction(db,async tx=>{const s=await tx.get(ref);if(s.data()?.status!=='pending')throw Error('الطلب لم يعد معلقا.');tx.update(ref,{status:btn.dataset.decision,decidedBy:user.uid,decidedAt:serverTimestamp(),decisionReason:reason});});await safeLoad();notice('تم تسجيل القرار.');}catch(e){notice(e.message);btn.disabled=false}};

const notice=text=>$('message').textContent=text;
const options=(node,rows,label)=>node.replaceChildren(...rows.map(o=>new Option(label(o),o.id)));
const branchName=id=>branches.find(b=>b.id===id)?.name||id;
function chooseItem(){const repair=f.kind.value==='repair';options(f.itemId,repair?repairs:inventory.filter(r=>r.qty>0),r=>r.name||r.productId||r.id);f.quantity.value=1;f.quantity.readOnly=repair;}
async function load(){
 const ticket=++seq,b=branch.value,profile=member;if(!b||!profile)return;
 $('detail').textContent='جاري تحميل الفرع…';$('requests').textContent='';form.hidden=true;aForm.hidden=true;$('approvals').textContent='';
 const mine=(kind,cap)=>can(profile,cap,b)?read(C('branches',b,kind)):Promise.resolve(null);
 const match=branches.find(x=>x.id===b);
 const listed=can(profile,'inventory.read',b)?read(match?.pricing==='independent'?C('branches',b,'priceLists'):C('centralPrices')):Promise.resolve([]);
 const [inv,catalog,rep,cash,prices,incoming,outgoing]=await Promise.all([mine('inventory','inventory.read'),mine('catalog','inventory.read'),mine('repairs','repair.read'),mine('cashBalances','finance.read'),listed,...['to','from'].map(k=>!SINGLE_BRANCH_MODE&&(can(profile,'transfer.request',b)||can(profile,'transfer.approve',b))?read(query(C('transfers'),where(k,'==',b),limit(75))):[])]);
 if(seq!==ticket)return;
 inventory=inv||[];repairs=rep||[];
 const productsById=new Map((catalog||[]).map(p=>[p.productId||p.id,p]));
 const pricesByProduct=new Map(prices.map(p=>[p.productId||p.id,Number.isSafeInteger(p.sellFils)?p.sellFils/1000:p.sell??p.price]));
 $('branch-pricing').textContent=match?.pricing==='independent'?'تسعير مستقل':'تسعير موحد';
 let detail='';
 if(inv)detail+='<h3>المخزون</h3>'+(inv.length?table(['الصنف','SKU','المتاح','سعر البيع'],inv.map(r=>{const key=r.productId||r.id,p=productsById.get(key);return [E(p?.name||r.name||key),E(p?.sku||key),fmt(r.qty),fmt(pricesByProduct.get(key))];})):empty('لا يوجد مخزون مسجل لهذا الفرع.'));
 if(cash){detail+='<h3>حركات الصندوق</h3>'+(cash.length?table(['الصندوق','الرصيد'],cash.map(x=>[E(x.name||x.id),fmt(x.balance)])):empty('لا توجد حركات مالية لهذا الفرع.'));}
 if(rep)detail+='<h3>الصيانة</h3>'+(rep.length?table(['المرجع','الحالة'],rep.map(r=>[E(r.id),E(r.status)])):empty('لا توجد طلبات صيانة لهذا الفرع.'));
 $('detail').innerHTML=detail||empty('لا توجد بيانات متاحة ضمن صلاحية الحساب.');
 options($('destinations'),branches.filter(x=>x.id!==b&&x.active),x=>x.name||x.id);f.to.value='';const kinds=[...(inv?[{id:'stock',name:'مخزون'}]:[]),...(rep?[{id:'repair',name:'صيانة'}]:[])];options(f.kind,kinds,x=>x.name);chooseItem();
 form.hidden=SINGLE_BRANCH_MODE||!can(profile,'transfer.request',b)||!kinds.length;
 const rows=[...incoming,...outgoing].sort((a,z)=>(z.at?.seconds||0)-(a.at?.seconds||0));
 const reviewer=r=>owner()||(profile.role==='branch_manager'&&can(profile,'transfer.approve',r.from)&&can(profile,'transfer.approve',r.to));
 const approve=r=>r.status==='pending'&&r.actor!==user.uid&&reviewer(r);
 const cancel=r=>r.status==='pending'&&(reviewer(r)||(r.actor===user.uid&&can(profile,'transfer.request',r.from)));
 $('requests').innerHTML=rows.length?table(['من','الى','النوع','المرجع','الكمية','الحالة','تاريخ الطلب','القرار','اجراء'],rows.map(r=>[E(branchName(r.from)),E(branchName(r.to)),r.kind==='stock'?'مخزون':'صيانة',E(r.itemId),fmt(r.quantity),E(({pending:'بانتظار',approved:'اعتمد الطلب - لم ينقل الرصيد',cancelled:'ملغى'})[r.status]||r.status),E(when(r.at)),E(r.decidedAt?when(r.decidedAt)+' · '+r.decisionReason:'—'),[approve(r)?'<button type="button" data-decision="approved" data-id="'+E(r.id)+'">اعتماد</button>':'',cancel(r)?'<button type="button" data-decision="cancelled" data-id="'+E(r.id)+'">الغاء</button>':''].join(' ')])):empty('لا توجد طلبات تحويل مسجلة.');
 await loadApprovals(b,profile,ticket);
}
async function safeLoad(){try{await load();notice('');}catch(e){$('detail').textContent='تعذر تحميل بيانات الفرع.';notice(e.message);}}
$('compare').onclick=async()=>{
 const epoch=authEpoch,profile=member,out=$('compare-results'),button=$('compare');if(SINGLE_BRANCH_MODE||!owner())return;
 button.disabled=true;out.textContent='جاري احتساب سجلات الفروع من Firebase...';
 try{
  const rows=[];
  for(const b of branches.filter(b=>b.active)){
   if(epoch!==authEpoch||member!==profile)return;
   const counts=await Promise.all(['inventory','repairs','cashBalances'].map(async k=>(await getCountFromServer(C('branches',b.id,k))).data().count));
   if(epoch!==authEpoch||member!==profile)return;rows.push([E(b.name||b.id),...counts.map(fmt)]);
  }
  out.innerHTML=rows.length?table(['الفرع','سجلات المخزون','سجلات الصيانة','سجلات الصندوق'],rows):'<p>لا توجد فروع فعالة.</p>';
 }catch(e){if(epoch===authEpoch&&member===profile)out.textContent='تعذر جلب المقارنة.';}
 finally{button.disabled=false;}
};
f.kind.onchange=chooseItem;branch.onchange=safeLoad;$('refresh').onclick=safeLoad;$('refresh-store').onclick=safeLoad;$('refresh-store').hidden=!SINGLE_BRANCH_MODE;
form.onsubmit=async e=>{e.preventDefault();if(SINGLE_BRANCH_MODE)return;const submit=form.querySelector('button');submit.disabled=true;try{const d=requestFields({from:branch.value,to:f.to.value,kind:f.kind.value,itemId:f.itemId.value,quantity:Number(f.quantity.value),reason:f.reason.value},user.uid,serverTimestamp());await addDoc(C('transfers'),d);await safeLoad();notice('تم تسجيل الطلب.');}catch(error){notice(error.message)}finally{submit.disabled=false;}};
$('requests').onclick=async e=>{if(SINGLE_BRANCH_MODE)return;const btn=e.target.closest('[data-decision]');if(!btn)return;const reason=prompt('سبب القرار');if(!reason?.trim()||reason.trim().length>300)return;btn.disabled=true;try{await runTransaction(db,async tx=>{const ref=D('transfers',btn.dataset.id),snap=await tx.get(ref);if(snap.data()?.status!=='pending')throw Error('الطلب لم يعد معلقا.');tx.update(ref,{status:btn.dataset.decision,decidedBy:user.uid,decidedAt:serverTimestamp(),decisionReason:reason.trim()});});await safeLoad();notice('تم تحديث الطلب.');}catch(err){notice(err.message);btn.disabled=false;}};
$('login').onclick=()=>signInWithPopup(auth,provider).catch(e=>notice(e.message));$('logout').onclick=()=>signOut(auth);
function resetBranch(){
 ++seq;member=null;branches=[];inventory=[];repairs=[];$('admin-link').hidden=true;$('work').hidden=true;$('compare-panel').hidden=true;$('compare-results').replaceChildren();
 for(const k of ['overview','detail','requests','approvals','branch'])$(k).replaceChildren();
}
onAuthStateChanged(auth,u=>{
 const turn=++authEpoch;watch?.();watch=null;user=u;resetBranch();
 $('login').hidden=!!u;$('logout').hidden=!u;if(!u){notice('سجل الدخول بحساب معتمد.');return;}
 notice('جاري التحقق من صلاحيات الحساب...');
 watch=onSnapshot(doc(db,'members',u.uid),{includeMetadataChanges:true},async snap=>{
  if(turn!==authEpoch)return;
  if(snap.metadata.fromCache){resetBranch();notice('بانتظار التحقق من الحساب من Firebase.');return;}
  const previous=branch.value,previousTab=activeTab;resetBranch();const generation=seq;
  if(snap.data()?.active!==true){notice('الحساب غير مفعل.');return;}
  try{
   const profile=snap.data();
   const allowed=SINGLE_BRANCH_MODE?[await getDocFromServer(D('branches',STORE_BRANCH_ID)).then(d=>({...d.data(),id:d.id}))]:profile.role==='owner'?await read(C('branches')):can(profile,'branch.read')?(await Promise.all([...new Set(Array.isArray(profile.branchIds)?profile.branchIds:[])].filter(id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,40}$/.test(id)&&!id.startsWith('pos-test-')).map(async id=>{const s=await getDocFromServer(D('branches',id));return s.exists()?{...s.data(),id}:null;}))).filter(Boolean):[];
   if(turn!==authEpoch||generation!==seq)return;
   member=profile;
   branches=visibleStoreRows([...new Map(allowed.filter(b=>typeof b.id==='string'&&!b.id.startsWith('pos-test-')).map(b=>[b.id,b])).values()]);
   $('admin-link').hidden=SINGLE_BRANCH_MODE||profile.role!=='owner';$('compare-panel').hidden=SINGLE_BRANCH_MODE||profile.role!=='owner'||!branches.some(b=>b.active);
   const active=branches.filter(b=>b.active&&can(profile,'branch.read',b.id));
   $('overview').innerHTML=branches.length?'<h2>الفروع المتاحة</h2>'+table(['الفرع','الرمز','التسعير','الحالة'],branches.map(b=>[E(b.name||b.id),E(b.id),b.pricing==='independent'?'مستقل':'موحد',b.active?'فعال':'معطل'])):'';
   $('overview').hidden=SINGLE_BRANCH_MODE||!branches.length;
   $('branch-picker').hidden=SINGLE_BRANCH_MODE||!active.length;
   $('branch-console').hidden=!active.length;
   $('empty-state').hidden=!!active.length;
   options(branch,active,b=>(b.name&&b.name!==b.id)?b.name+' ('+b.id+')':b.id);
   if(SINGLE_BRANCH_MODE)branch.value=STORE_BRANCH_ID;else if(active.some(b=>b.id===previous))branch.value=previous;
   $('work').hidden=false;notice('');
   if(active.length){chooseTab(SINGLE_BRANCH_MODE&&['transfer','overview'].includes(previousTab)?'stock':previousTab);await safeLoad();}
  }catch(e){if(turn===authEpoch&&generation===seq){resetBranch();notice(e.message);}}
 },e=>{if(turn===authEpoch){resetBranch();notice('تعذر التحقق من الصلاحيات: '+e.message);}});
});
