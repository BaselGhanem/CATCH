import {mountInlineMaster} from '../shared/inline-master.mjs?v=delivery2';
import {SINGLE_BRANCH_MODE,STORE_BRANCH_ID,visibleStoreRows,bindStoreField,verifyStoreBranch,storeRoleLabel} from '../single-branch.mjs?v=single1';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {getFirestore,doc,collection,getDocFromServer,getDocsFromServer,onSnapshot,query,where,orderBy,limit,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {can} from '../foundation/model.mjs';
import {eligible,isCurrent,validQty,decision,posting,sameVersion} from './count-model.mjs';
import {MAX_BATCH,serialEligible,serialCurrent,evidenceSummary,batchRows,sourceMatches,evidenceDecision} from './count-batch-model.mjs?v=ops2';
const app=initializeApp({apiKey:'AIzaSyAkLxyX9UOCk7AwwMdGiZ8ITiR_rKrFfmA',authDomain:'catch-262b5.firebaseapp.com',projectId:'catch-262b5',appId:'1:596446097181:web:d54fac69ddafa0d9273bf4'});
const auth=getAuth(app),db=getFirestore(app),provider=new GoogleAuthProvider();
provider.setCustomParameters({prompt:'select_account'});
const $=id=>document.getElementById(id),root=['erp','catchmobile'];
const B=(b,...p)=>doc(db,...root,'branches',b,...p),C=(b,k)=>collection(db,...root,'branches',b,k);
const read=async q=>(await getDocsFromServer(q)).docs.map(d=>({id:d.id,data:d.data()}));
const real=b=>typeof b==='string'&&/^[A-Za-z0-9_-]{1,40}$/.test(b)&&!b.startsWith('pos-test-');
const date=x=>x?.toDate?.().toLocaleString('en-GB',{timeZone:'Asia/Amman'})??'—';
const number=x=>Number.isSafeInteger(x)?x.toLocaleString('en-JO'):'—';
const delta=x=>Number.isSafeInteger(x)?(x>0?'+':'')+x.toLocaleString('en-JO'):'—';
const statuses={pending:'بانتظار الاعتماد',posted:'معتمد - تم تحديث الرصيد',approved:'معتمد كدليل فقط',rejected:'مرفوض',cancelled:'ملغى'};
const make=(tag,text,cls)=>{const e=document.createElement(tag);e.textContent=text??'';if(cls)e.className=cls;return e;};
const tell=(t,error=false)=>{$('status').textContent=t;$('status').dataset.error=String(error)};
let user=null,member=null,watch=null,epoch=0,generation=0,busy=false,stocks=new Map(),catalog=new Map(),counts=[],movementRows=[],pendingRows=[],serialPending=[],serialHistory=[],draft=[],selectedSerial=null,attempt=null,selectedDecision=null,loading=false,readComplete=false;
let branchPrices=new Map();
const master=mountInlineMaster({db,field:$('sku'),kind:'item',context:()=>({uid:user?.uid,branch:$('branch').value,member,pricing:branchPrices.get($('branch').value)}),isBusy:()=>busy||loading,search:false,onSelect:x=>{if(x.stock){stocks.set(x.id,x.stock);catalog.set(x.id,x);$('search').value='';chooseItems();$('sku').value=x.id;showStock();updateButtons();}}});
const writable=b=>can(member,'branch.read',b)&&can(member,'inventory.read',b)&&can(member,'inventory.write',b);
const reviewer=b=>writable(b)&&['owner','branch_manager'].includes(member?.role);
const current=t=>t.user===user?.uid&&t.epoch===epoch&&t.generation===generation&&t.branch===$('branch').value&&!!member;
const token=()=>({user:user?.uid,epoch,generation,branch:$('branch').value});
const permission=e=>e?.code==='permission-denied'?'العملية غير مسموحة. تحقق من الصلاحيات والقواعد وحالة الفرع.':e?.message||'تعذر اكمال العملية.';
function resetForm(){draft=[];selectedSerial=null;attempt=null;$('batch-rows').replaceChildren();$('serial-result').textContent=''; $('count-form').reset();$('serial-picker').replaceChildren(new Option('اختر جهازا او امسح السيريال',''));$('serial-sku').replaceChildren(new Option('اختر الصنف المسلسل',''));$('sku').replaceChildren(new Option('اختر الصنف',''));$('before').value='';$('difference').textContent='اكتب العدد الفعلي لتظهر نتيجة الفرق.';$('difference').removeAttribute('data-tone');}
function clear(){++generation;stocks.clear();catalog.clear();counts=[];pendingRows=[];serialPending=[];serialHistory=[];movementRows=[];selectedDecision=null;readComplete=false;loading=false;resetForm();if($('decision').open)$('decision').close();$('requests').replaceChildren();$('serial-requests').replaceChildren();$('movements').replaceChildren();for(const id of ['eligible','pending','posted'])$(id).textContent='—';$('count-panel').hidden=true;}
function lock(){member=null;master.refresh();clear();$('work').hidden=true;$('branch').replaceChildren();}
function updateButtons(){
 $('branch').disabled=busy||loading;$('refresh').disabled=busy||loading;
 const ready=!busy&&!loading&&readComplete&&writable($('branch').value);
 $('submit').disabled=!ready||draft.length===0;
 $('add-qty').disabled=!ready||draft.length>=MAX_BATCH||!$('sku').value;
 $('serial-lookup').disabled=!ready||!$('serial-search').value.trim();
 $('known-devices').disabled=!ready||!$('serial-sku').value;$('serial-picker').disabled=!ready||$('serial-picker').options.length<2;
 $('add-serial').disabled=!ready||draft.length>=MAX_BATCH||!selectedSerial||!$('observed').value;
 for(const n of document.querySelectorAll('#requests button,#serial-requests button,#batch-rows button'))n.disabled=busy||loading;
 $('confirm-decision').disabled=busy||loading;
}
function productLabel(sku){const p=catalog.get(sku);return p?.name||sku;}
function chooseItems(){
 const prior=$('sku').value,term=$('search').value.trim().toLowerCase(),rows=[...stocks].filter(([sku,s])=>eligible(sku,s,catalog.get(sku))&&(!term||[sku,productLabel(sku),catalog.get(sku)?.barcode].some(x=>String(x??'').toLowerCase().includes(term))));
 rows.sort((a,b)=>productLabel(a[0]).localeCompare(productLabel(b[0]),'ar'));
 $('sku').replaceChildren(new Option('اختر الصنف',''),...rows.map(([id,s])=>new Option(productLabel(id)+' | '+id+' | '+number(s.qty),id)));
 if(rows.some(([id])=>id===prior))$('sku').value=prior;
 showStock();updateButtons();
}
function showStock(){
 const s=stocks.get($('sku').value);
 $('before').value=s?number(s.qty):'';
 const n=$('counted').valueAsNumber,diff=s&&validQty(n)?n-s.qty:null;
 $('difference').textContent=diff===null?'اكتب العدد الفعلي لتظهر نتيجة الفرق.':diff===0?'مطابق للرصيد':(diff>0?'زيادة فعلية: ':'نقص فعلي: ')+delta(diff)+' وحدة';
 $('difference').dataset.tone=diff>0?'plus':diff<0?'minus':'';
}
function buildTable(target,heads,rows){
 const t=$(target);t.replaceChildren();if(!rows.length){t.append(make('p','لا توجد سجلات ضمن النطاق المعروض.','count-empty'));return;}
 const table=make('table'),thead=make('thead'),tr=make('tr');heads.forEach(h=>{const e=make('th',h);e.scope='col';tr.append(e);});thead.append(tr);table.append(thead);
 const tbody=make('tbody');for(const cells of rows){const r=make('tr');for(const cell of cells){const td=make('td');if(cell instanceof Node)td.append(cell);else td.textContent=cell??'—';if(cell instanceof Node&&cell.classList.contains('cell-wrap'))td.className='wrap';r.append(td);}tbody.append(r);}table.append(tbody);t.append(table);
}
function actions(r,kind='qty'){
 const wrap=make('div'),b=$('branch').value,d=r.data;
 if(d.status!=='pending')return wrap;
 const add=(type,label)=>{const n=make('button',label,type==='posted'?'primary':'');n.type='button';n.dataset.id=r.id;n.dataset.kind=kind;n.dataset.decision=type;wrap.append(n);};
 if(d.actor===user?.uid&&writable(b))add('cancelled','الغاء الطلب');
 if(d.actor!==user?.uid&&reviewer(b)){
  if(kind==='serial')add('approved','اعتماد الدليل');
  else if(isCurrent(d,stocks.get(d.sku),catalog.get(d.sku)))add('posted','اعتماد وترحيل');
  else wrap.append(make('span','تغير الرصيد - يلزم جرد جديد','minus'));
  add('rejected','رفض');
 }
 return wrap;
}
const wrap=x=>make('span',x,'cell-wrap');
function render(){
 $('eligible').textContent=number([...stocks].filter(([k,v])=>eligible(k,v,catalog.get(k))).length);
 $('pending').textContent=number(pendingRows.length+serialPending.length);
 $('posted').textContent=number(counts.filter(r=>r.data.status==='posted').length+serialHistory.filter(r=>r.data.status==='approved').length);
 const all=new Map([...pendingRows,...counts].map(r=>[r.id,r])),arr=[...all.values()].sort((a,b)=>(b.data.at?.seconds||0)-(a.data.at?.seconds||0));
 buildTable('requests',['الصنف / SKU','الرصيد','العد الفعلي','الفرق','الطلب / تاريخ','الحالة','القرار','اجراء'],arr.map(r=>{const d=r.data,n=d.countedQty-d.beforeQty;return [
  wrap(productLabel(d.sku)+' | '+d.sku),number(d.beforeQty),number(d.countedQty),make('strong',delta(n),n<0?'minus':'plus'),
  wrap((d.batchId?'دفعة '+d.batchId+' / بند '+d.batchSlot+' | ':'')+r.id+' | '+date(d.at)+' | '+d.actor+' | '+d.reason),make('span',statuses[d.status]||d.status,d.status),
  wrap(d.decidedAt?date(d.decidedAt)+' | '+d.decidedBy+' | '+d.decisionReason:'—'),actions(r)
 ];}));
 const serials=[...new Map([...serialPending,...serialHistory].map(r=>[r.id,r])).values()].sort((a,b)=>(b.data.at?.seconds||0)-(a.data.at?.seconds||0));
 buildTable('serial-requests',['الجهاز / SKU','السيريال','حالة النظام عند العد','المشاهدة','الملاحظة','الطلب / الدفعة','القرار','اجراء'],serials.map(r=>{const d=r.data;return [
 wrap(productLabel(d.sku)+' | '+d.sku),wrap(d.serial),d.expectedState,d.observedPresent?'موجود فعليا':'لم يعثر عليه',wrap(evidenceSummary(d)),wrap((d.batchId?'دفعة '+d.batchId+' / بند '+d.batchSlot+' | ':'')+r.id+' | '+date(d.at)+' | '+d.actor+' | '+d.reason),
 wrap((statuses[d.status]||d.status)+(d.decidedAt?' | '+date(d.decidedAt)+' | '+d.decidedBy+' | '+d.decisionReason:'')),actions(r,'serial')
 ];}));
 buildTable('movements',['الصنف / SKU','قبل','بعد','فرق الكمية','وقت الترحيل','مقدم الجرد','المعتمد','مرجع الطلب'],
 movementRows.map(r=>{const d=r.data;return [wrap(productLabel(d.sku)+' | '+d.sku),number(d.beforeQty),number(d.countedQty),make('strong',delta(d.delta),d.delta<0?'minus':'plus'),date(d.at),wrap(d.requestActor),wrap(d.approvedBy),r.id];}));
 $('serial-sku').replaceChildren(new Option('اختر الصنف المسلسل',''),...[...catalog].filter(([sku,p])=>p?.productId===sku&&p.trackSerial===true&&p.active!==false).sort((a,b)=>productLabel(a[0]).localeCompare(productLabel(b[0]),'ar')).map(([sku])=>new Option(productLabel(sku)+' | '+sku,sku)));
 chooseItems();renderDraft();
}
async function load(){
 clear();const b=$('branch').value,t=token();
 if(!member||!real(b)||!can(member,'inventory.read',b))return;
 loading=true;updateButtons();tell('جاري قراءة رصيد الفرع والطلبات من الخادم...');
 try{
  const [ss,cc,pending,latest,moves,sp,sh]=await Promise.all([
   read(query(C(b,'inventory'),limit(1001))),read(query(C(b,'catalog'),limit(1001))),
   read(query(C(b,'physicalCountRequests'),where('status','==','pending'),limit(301))),
   read(query(C(b,'physicalCountRequests'),orderBy('at','desc'),limit(100))),
   read(query(C(b,'physicalCountMovements'),orderBy('at','desc'),limit(100))),
   read(query(C(b,'physicalSerialCountRequests'),where('status','==','pending'),limit(301))),
   read(query(C(b,'physicalSerialCountRequests'),orderBy('at','desc'),limit(100)))
  ]);
  if(!current(t))return;
  if(ss.length>1000||cc.length>1000||pending.length>300||sp.length>300)throw Error('عدد السجلات يتجاوز نطاق القراءة المسموح (1000 صنف او 300 طلب معلق). لم يتم تحميل رصيد ناقص.');
  stocks=new Map(ss.map(s=>[s.id,s.data]));catalog=new Map(cc.map(s=>[s.id,s.data]));pendingRows=pending;counts=latest;movementRows=moves;serialPending=sp;serialHistory=sh;readComplete=true;
  $('count-panel').hidden=!writable(b);render();
  tell(writable(b)?'اقرأ الرصيد من الشاشة وسجل الكمية الفعلية.':'عرض الجرد فقط حسب صلاحيات الحساب.');
 }catch(e){if(current(t))tell(permission(e),true);}
 finally{if(current(t)){loading=false;updateButtons();}}
}
async function run(fn){
 if(busy||loading||!readComplete)return;const t=token();busy=true;updateButtons();let result;
 try{result=await fn(t);if(!current(t))return;await load();if(result&&t.user===user?.uid&&t.epoch===epoch&&t.branch===$('branch').value&&member)tell(result);}
 catch(e){if(current(t))tell(permission(e),true);}
 finally{busy=false;updateButtons();}
}
$('search').oninput=chooseItems;$('sku').onchange=()=>{$('counted').value='';showStock();updateButtons()};$('counted').oninput=showStock;$('counted').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('add-qty').click()}};$('search').onkeydown=e=>{if(e.key==='Enter')e.preventDefault()};
$('branch').onchange=()=>{master.refresh();load();};$('refresh').onclick=()=>{if(!draft.length||window.confirm('سيتم مسح البنود غير المرسلة عند تحديث القراءة. تتابع؟'))load();};$('login').onclick=()=>signInWithPopup(auth,provider).catch(e=>tell(permission(e),true));$('logout').onclick=()=>signOut(auth);
function renderDraft(){
 buildTable('batch-rows',['النوع','الصنف / المعرف','الرصيد المتوقع','العد / المشاهدة','اجراء'],draft.map((r,i)=>{
 const btn=make('button','ازالة');btn.type='button';btn.dataset.remove=String(i);
 return r.kind==='qty'?['كمية',wrap(productLabel(r.sku)+' | '+r.sku),number(r.stock.qty),number(r.countedQty),btn]:
 ['سيريال',wrap(productLabel(r.device.productId)+' | '+r.serial),r.device.status,r.observedPresent?'موجود':'لم يعثر عليه',btn];
 }));
 updateButtons();
}
function addDraft(row){
 if(busy||loading||!readComplete||!writable($('branch').value))return;
 if(draft.length>=MAX_BATCH)throw Error('الحد الاعلى ستة بنود بالدفعة.');
 const key=x=>x.kind+'|'+(x.kind==='qty'?x.sku:x.serial);
 if(draft.some(x=>key(x)===key(row)))throw Error('هذا الصنف او السيريال مضاف بالفعل.');
 draft.push(row);attempt=null;renderDraft();
}
$('add-qty').onclick=()=>{try{
 const sku=$('sku').value,stock=stocks.get(sku),product=catalog.get(sku),countedQty=$('counted').valueAsNumber;
 if(!eligible(sku,stock,product)||!validQty(countedQty))throw Error('اختر صنفا صالحا وادخل كمية صحيحة.');
 addDraft({kind:'qty',sku,stock,product,countedQty});$('counted').value='';$('sku').value='';showStock();updateButtons();
 }catch(e){tell(permission(e),true);}};
$('batch-rows').onclick=e=>{const button=e.target.closest('[data-remove]');if(!button||busy||loading)return;const i=Number(button.dataset.remove);if(i>=0&&i<draft.length){draft.splice(i,1);attempt=null;renderDraft();}};
$('serial-sku').onchange=()=>{$('serial-picker').replaceChildren(new Option('اختر جهازا او امسح السيريال',''));updateButtons();};
$('known-devices').onclick=async()=>{
 if(busy||loading||!readComplete||!writable($('branch').value))return;
 const t=token(),sku=$('serial-sku').value;if(!sku)return;
 busy=true;updateButtons();$('serial-result').textContent='جاري قراءة الاجهزة المعروفة...';
 try{
  const rows=await read(query(C(t.branch,'devices'),where('productId','==',sku),limit(201)));
  if(!current(t)||sku!==$('serial-sku').value)return;
  if(rows.length>200)throw Error('اكثر من 200 جهاز لهذا الصنف. استخدم البحث المباشر او المسح بالسيريال.');
  $('serial-picker').replaceChildren(new Option('اختر جهازا او امسح السيريال',''),...rows.filter(r=>serialEligible(r.id,r.data,catalog.get(sku))).sort((a,b)=>a.id.localeCompare(b.id)).map(r=>new Option(r.id+' | '+r.data.status,r.id)));
  $('serial-result').textContent=rows.length?'اختر جهازا معروفا من القائمة او امسح السيريال.':'لا توجد سجلات اجهزة لهذا الصنف.';
 }catch(e){if(current(t))$('serial-result').textContent=permission(e);}
 finally{busy=false;updateButtons();}
};
$('serial-picker').onchange=()=>{if(!$('serial-picker').value)return;$('serial-search').value=$('serial-picker').value;$('serial-search').oninput();$('serial-lookup').click();};
$('serial-search').oninput=()=>{selectedSerial=null;$('serial-result').textContent='';$('observed').value='';updateButtons();};
$('serial-search').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('serial-lookup').click()}};
$('observed').onchange=updateButtons;
$('serial-lookup').onclick=async()=>{
 if(busy||loading||!readComplete||!writable($('branch').value))return;
 const t=token(),serial=$('serial-search').value.trim();
 if(!/^[A-Za-z0-9_.-]{1,128}$/.test(serial)||serial==='.'||serial==='..'){tell('ادخل معرف سيريال صحيح.',true);return;}
 busy=true;selectedSerial=null;updateButtons();$('serial-result').textContent='جاري التحقق من سجل الجهاز...';
 try{
  const d=(await getDocFromServer(B(t.branch,'devices',serial))).data();
  if(!d)throw Error('السيريال غير معروف في المتجر. لا يمكن انشاء جهاز من الجرد.');
  const p=(await getDocFromServer(B(t.branch,'catalog',d.productId))).data();
  if(!current(t)||$('serial-search').value.trim()!==serial)return;
  if(!serialEligible(serial,d,p))throw Error('السجل غير مؤهل لجرد السيريال او لا يحمل نسخة زمنية صالحة.');
  selectedSerial={serial,device:d,product:p};$('serial-result').textContent=(p.name||d.productId)+' | '+serial+' | حالة النظام: '+d.status;
 }catch(e){if(current(t))$('serial-result').textContent=permission(e);}
 finally{busy=false;updateButtons();}
};
$('add-serial').onclick=()=>{try{
 if(!selectedSerial||!['yes','no'].includes($('observed').value))throw Error('تحقق من السيريال واختر نتيجة المشاهدة.');
 addDraft({kind:'serial',...selectedSerial,observedPresent:$('observed').value==='yes'});$('serial-search').value='';$('observed').value='';selectedSerial=null;$('serial-result').textContent='';updateButtons();
 }catch(e){tell(permission(e),true);}};
function sameSubmitted(entry,old){
 const d=entry.data;
 if(!old||old.batchId!==d.batchId||old.batchSlot!==d.batchSlot||old.sku!==d.sku||old.actor!==d.actor||old.reason!==d.reason||!sameVersion(old.beforeVersion,d.beforeVersion))return false;
 return entry.kind==='qty'?old.beforeQty===d.beforeQty&&old.countedQty===d.countedQty:old.serial===d.serial&&old.expectedState===d.expectedState&&old.observedPresent===d.observedPresent;
}
$('count-form').onsubmit=e=>{
 e.preventDefault();run(async t=>{
  if(!writable(t.branch))throw Error('لا توجد صلاحية تسجيل الجرد.');
  const reason=$('reason').value.trim();
  if(!attempt||attempt.reason!==reason)attempt={id:doc(C(t.branch,'physicalCountRequests')).id,reason};
  const entries=batchRows(draft,attempt.id,t.user,reason,serverTimestamp());
  await runTransaction(db,async tx=>{
   const paths=entries.map(x=>B(t.branch,x.kind==='qty'?'physicalCountRequests':'physicalSerialCountRequests',x.id));
   const existing=await Promise.all(paths.map(p=>tx.get(p)));
   if(existing.some(s=>s.exists())){
    if(existing.every((s,i)=>s.exists()&&sameSubmitted(entries[i],s.data())))return;
    throw Error('مرجع الدفعة مستخدم. تحقق من سجل الطلبات قبل التكرار.');
   }
   const source=await Promise.all(entries.map(x=>Promise.all([tx.get(B(t.branch,x.kind==='qty'?'inventory':'devices',x.kind==='qty'?x.data.sku:x.data.serial)),tx.get(B(t.branch,'catalog',x.data.sku))])));
   if(!current(t))throw Error('انتهت جلسة العمل.');
   for(let i=0;i<entries.length;i++)if(!sourceMatches(entries[i],source[i][0].data(),source[i][1].data()))throw Error('تغير مصدر البند '+(i+1)+'، لم ترسل الدفعة. حدث البيانات واعد العد.');
   entries.forEach((x,i)=>tx.set(paths[i],x.data));
  });
  return 'تم حفظ دفعة الجرد '+attempt.id+' ('+entries.length+' بند) بانتظار الاعتماد المستقل. الرصيد لم يتغير.';
 });
};
function chooseDecision(e){
 const btn=e.target.closest('button[data-decision]');if(!btn||busy||loading)return;if(draft.length){tell('ارسل دفعة الجرد او ازل بنودها قبل مراجعة طلب آخر.',true);return;}const kind=btn.dataset.kind||'qty',r=(kind==='serial'?[...serialPending,...serialHistory]:[...pendingRows,...counts]).find(x=>x.id===btn.dataset.id);if(!r)return;
 selectedDecision={r,kind,type:btn.dataset.decision,token:token()};$('decision-title').textContent=btn.textContent;
 $('decision-summary').textContent=kind==='serial'?productLabel(r.data.sku)+' | '+r.data.serial+' | '+evidenceSummary(r.data)+' | توثيق فقط؛ لن يتم تعديل الجهاز او الرصيد.':productLabel(r.data.sku)+' | رصيد '+number(r.data.beforeQty)+' | عد فعلي '+number(r.data.countedQty)+' | فرق '+delta(r.data.countedQty-r.data.beforeQty)+(selectedDecision.type==='posted'?' | التاكيد سيعدل الرصيد ويسجل الحركة نهائيا.':' | لن يتم تعديل الرصيد.');
 $('decision-reason').value='';$('decision').showModal();$('decision-reason').focus();
}
$('requests').onclick=chooseDecision;$('serial-requests').onclick=chooseDecision;
$('cancel-decision').onclick=()=>{$('decision').close();selectedDecision=null;};
$('decision').addEventListener('close',()=>{selectedDecision=null});
$('decision-form').onsubmit=e=>{
 e.preventDefault();const selection=selectedDecision;if(!selection||!current(selection.token))return;
 const reason=$('decision-reason').value,kind=selection.type,id=selection.r.id,isSerial=selection.kind==='serial';$('decision').close();selectedDecision=null;
 run(async t=>{
  if(kind==='cancelled'?!writable(t.branch):!reviewer(t.branch))throw Error('لا توجد صلاحية القرار.');
  const ref=B(t.branch,isSerial?'physicalSerialCountRequests':'physicalCountRequests',id);
  await runTransaction(db,async tx=>{
   const r=(await tx.get(ref)).data();if(!r)throw Error('الطلب غير موجود.');
   const at=serverTimestamp();
   if(isSerial){
    if(kind==='approved'){
     const [s,p]=await Promise.all([tx.get(B(t.branch,'devices',r.serial)),tx.get(B(t.branch,'catalog',r.sku))]);
     if(!serialCurrent(r,s.data(),p.data()))throw Error('تغير سجل الجهاز بعد العد. ارفض الطلب ثم سجل مشاهدة جديدة.');
    }
    const change=evidenceDecision(r,t.user,kind,reason,at);if(!current(t))throw Error('انتهت جلسة العمل.');tx.update(ref,change);
   }else if(kind==='posted'){
    const inv=B(t.branch,'inventory',r.sku),cat=B(t.branch,'catalog',r.sku),move=B(t.branch,'physicalCountMovements',id);
    const [s,p,m]=await Promise.all([tx.get(inv),tx.get(cat),tx.get(move)]);
    if(m.exists())throw Error('الحركة موجودة مسبقا ولا يمكن تكرارها.');
    const out=posting({request:r,id,stock:s.data(),product:p.data(),actor:t.user,reason,at});
    if(!current(t))throw Error('انتهت جلسة العمل.');
    tx.update(ref,out.change);tx.update(inv,out.inventory);tx.set(move,out.movement);
   }else{
    const change=decision(r,t.user,kind,reason,at);if(!current(t))throw Error('انتهت جلسة العمل.');tx.update(ref,change);
   }
  });
  return kind==='posted'?'تم اعتماد الجرد وترحيل فرق الكمية وتسجيل الحركة.':kind==='approved'?'تم اعتماد دليل السيريال فقط، ولم يتغير الجهاز او المخزون.':'تم تحديث حالة الطلب بدون تغيير المخزون.';
 });
};
onAuthStateChanged(auth,u=>{
 watch?.();watch=null;const turn=++epoch;user=u;lock();$('login').hidden=!!u;$('logout').hidden=!u;
 if(!u){tell('سجل الدخول بحساب معتمد.');return;}
 tell('جاري التحقق من الحساب...');
 watch=onSnapshot(doc(db,'members',u.uid),{includeMetadataChanges:true},async snap=>{
  if(turn!==epoch)return;
  const previous=$('branch').value;lock();const gen=generation;
  if(snap.metadata.fromCache){tell('بانتظار تحقق الصلاحيات من الخادم.');return;}
  const profile=snap.data();if(!can(profile,'inventory.read')||!can(profile,'branch.read')){tell('لا توجد صلاحية عرض الجرد.');return;}
  try{
   const rows=SINGLE_BRANCH_MODE?[await getDocFromServer(B(STORE_BRANCH_ID)).then(d=>({id:d.id,data:d.data()}))]:profile.role==='owner'?await read(query(collection(db,...root,'branches'),limit(301))):await Promise.all([...new Set(profile.branchIds||[])].filter(real).map(async b=>{const d=await getDocFromServer(B(b));return {id:b,data:d.data()}}));
   if(turn!==epoch||gen!==generation)return;
   if(rows.length>300)throw Error('عدد الفروع يتجاوز حد القراءة.');
   member=profile;branchPrices=new Map(rows.map(r=>[r.id,r.data?.pricing]));const branches=visibleStoreRows(rows.filter(r=>real(r.id)&&r.data?.active===true&&can(profile,'branch.read',r.id)&&can(profile,'inventory.read',r.id)));
   $('branch').replaceChildren(...branches.map(r=>new Option((r.data.name||r.id)+' | '+r.id,r.id)));
   if(branches.some(r=>r.id===previous))$('branch').value=previous;
   if(!branches.length){tell('لا توجد فروع فعالة ضمن صلاحيات الحساب.');return;}
   if(SINGLE_BRANCH_MODE)bindStoreField($('branch'));master.refresh();$('work').hidden=false;await load();
  }catch(e){if(turn===epoch&&gen===generation){lock();tell(permission(e),true);}}
 },e=>{if(turn===epoch){lock();tell(permission(e),true);}});
});
