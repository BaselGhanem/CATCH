import {costAdjustment,sameBasis,costPosting} from './cost-adjustment-model.mjs?v=cost1';
export function createCostAdjustmentPanel({db,sdk,workspace,getCurrent,notify,run}){
 const {doc,collection,query,limit,getDocFromServer,getDocsFromServer,runTransaction,serverTimestamp}=sdk;
 const E=(tag,t)=>{const e=document.createElement(tag);if(t!=null)e.textContent=t;return e;};
 const add=(root,tag,t)=>{const x=E(tag,t);root.append(x);return x;};
 const panel=add(workspace,'section');panel.hidden=true;
 add(panel,'h3','تحميل تكلفة الشحن وتجهيز الاجهزة المستعملة');
 add(panel,'p','اربط مصروفا مدفوعا موثقا بوصل استلام او جهاز مسلسل متاح، واطلب اعتماد المالك المستقل. الشحن يسجل تكلفة الدفعة فقط (غير مفعل كمخزون); تجهيز الجهاز يفعل نسخة تكلفة جديدة للمبيعات اللاحقة. لا يكرر المصروف او الدفع ولا يغير الكمية او سعر البيع او الفاتورة القديمة.');
 const form=add(panel,'form'),queue=add(panel,'div'),moves=add(panel,'div'),feedback=add(panel,'p');feedback.setAttribute('role','status');
 const input=(label,name,tag='input')=>{const l=add(form,'label',label),f=add(l,tag);f.name=name;f.required=true;return f;};
 const kind=input('نوع التحميل','kind','select');
 const source=input('مرجع وصل الاستلام او IMEI للجهاز المتاح','sourceId');source.maxLength=128;
 const expense=input('معرف سند المصروف المدفوع (exp-...)','expenseId');expense.maxLength=128;
 const reason=input('سبب الربط ومطابقة المستند','reason','textarea');reason.maxLength=300;
 const submit=add(form,'button','مراجعة المستندات');submit.type='submit';
 const preview=add(form,'div');
 const postBtn=add(form,'button','ارسال طلب التحميل');postBtn.type='button';postBtn.disabled=true;
 const ref=(c,k,id)=>doc(db,'erp','catchmobile','branches',c.branch,k,id);
 const col=(c,k)=>collection(db,'erp','catchmobile','branches',c.branch,k);
 const can=(c,k)=>c.member.role==='owner'||c.member.permissions?.includes(k);
 const read=c=>c&&['branch.read','cost.read','finance.read'].every(k=>can(c,k));
 const write=(c,k)=>read(c)&&(k==='freight'?can(c,'finance.write')&&can(c,'purchase.read'):can(c,'inventory.write')&&can(c,'inventory.read'));
 const fmt=x=>Number.isSafeInteger(x)?(x/1000).toFixed(3)+' د.ا':'غير متاح';
 const isCurrent=c=>getCurrent()===c;
 const announce=t=>{feedback.textContent=t;notify(t);};
 let prepared=null,renderVersion=0;
 function clear(){renderVersion++;prepared=null;postBtn.disabled=true;preview.replaceChildren();queue.replaceChildren();moves.replaceChildren();feedback.textContent='';panel.hidden=true;form.reset();}
 function selection(c){
  const options=[['freight','تكلفة شحن لوصل استلام'],['refurbish','تجهيز جهاز مستعمل مسلسل']].filter(([k])=>write(c,k));
  const old=kind.value;kind.replaceChildren(...options.map(([k,l])=>new Option(l,k)));
  if(options.some(([k])=>k===old))kind.value=old;form.hidden=!options.length;
 }
 async function basis(c,values,get){
  const {kind,sourceId,expenseId,reason}=values;
  if(!write(c,kind))throw Error('صلاحية طلب التحميل غير متاحة.');
  const er=(await get(ref(c,'expenseReceipts',expenseId))).data(),lock=await get(ref(c,'costExpenseLocks',expenseId));
  if(lock.exists())throw Error('المصروف محمل مسبقا.');
  let receipt,device,product,baseCost;
  if(kind==='freight'){
   const [r,l]=await Promise.all([get(ref(c,'procPostedReceipts',sourceId)),get(ref(c,'landedReceiptLocks',sourceId))]);
   if(l.exists())throw Error('وصل الاستلام لديه تكلفة شحن محملة مسبقا.');receipt=r.data();
  }else{
   device=(await get(ref(c,'devices',sourceId))).data();if(!device)throw Error('الجهاز غير موجود.');
   [product,baseCost]=await Promise.all([get(ref(c,'catalog',device.productId)),get(ref(c,'costVersions',device.costVersion))]).then(x=>x.map(y=>y.data()));
  }
  return {record:costAdjustment({kind,sourceId,expenseId,receipt,device,product,baseCost,expense:er,reason,actor:c.uid,at:serverTimestamp()}),expense:er};
 }
 function describe(d){return ['الصنف '+d.sku,'الكمية '+d.quantity,'تكلفة الاساس / وحدة '+fmt(d.baseCostFils),'مصروف '+fmt(d.expenseFils),'التكلفة الكلية '+fmt(d.totalFils),'الوحدة '+fmt(d.unitFils),d.remainderFils?'وحدات بزيادة فلس واحد: '+d.remainderFils:'لا يوجد فرق تقسيم'].join(' | ');}
 form.oninput=()=>{prepared=null;postBtn.disabled=true;preview.replaceChildren();};
 form.onsubmit=e=>{e.preventDefault();run(async()=>{
  const c=getCurrent();if(!read(c)||!write(c,kind.value))return;
  const v={kind:kind.value,sourceId:source.value.trim(),expenseId:expense.value.trim(),reason:reason.value.trim()};
  if(![v.sourceId,v.expenseId].every(s=>/^[A-Za-z0-9_.-]{1,128}$/.test(s)&&!['.','..'].includes(s)))throw Error('راجع المراجع.');
  const {record,expense:er}=await basis(c,v,getDocFromServer);
  if(!isCurrent(c))return;
  prepared={c,v,record};preview.replaceChildren(E('p',describe(record)),E('p','سند المصروف: '+er.reference+' | '+er.description));postBtn.disabled=false;
 });};
 postBtn.onclick=()=>run(async()=>{
  const p=prepared;if(!p||!isCurrent(p.c))return;
  postBtn.disabled=true;const c=p.c,id=doc(col(c,'costAdjustmentIntents')).id;
  await runTransaction(db,async tx=>{
   const {record}=await basis(c,p.v,tx.get.bind(tx));
   if(!sameBasis(record,p.record))throw Error('تغير مصدر التكلفة؛ راجع المستندات من جديد.');
   tx.set(ref(c,'costAdjustmentIntents',id),record);
  });
  if(isCurrent(c)){form.reset();prepared=null;preview.replaceChildren();announce('تم تسجيل طلب التحميل '+id+' دون تغيير التكلفة حتى الاعتماد.');await render(c);}
 });
 function action(box,label,fn){const b=add(box,'button',label);b.type='button';b.onclick=()=>run(fn);}
 async function decide(c,id,status,why){
  if(!isCurrent(c)||!why.trim()||why.trim().length>300)throw Error('اكتب سبب القرار.');
  const request=ref(c,'costAdjustmentIntents',id);
  await runTransaction(db,async tx=>{
   const i=(await tx.get(request)).data();if(i?.status!=='pending')throw Error('تم البت سابقا.');
   const at=serverTimestamp();
   if(status!=='posted'){tx.update(request,{status,decidedBy:c.uid,decidedAt:at,decisionReason:why.trim()});return;}
   if(c.member.role!=='owner'||i.actor===c.uid)throw Error('موافقة مالك مستقل مطلوبة.');
   // Server rules re-read exact immutable sources and lock both sides atomically.
   const p=costPosting(i,id,c.uid,why,at);
   const expenseLock=ref(c,'costExpenseLocks',i.expenseId),move=ref(c,'costAdjustmentMovements',id);
   const target=ref(c,i.kind==='freight'?'landedReceiptVersions':'costVersions',id);
   const lock=i.kind==='freight'?ref(c,'landedReceiptLocks',i.sourceId):null;
   const prior=await Promise.all([tx.get(expenseLock),tx.get(move),tx.get(target),...(lock?[tx.get(lock)]:[])]);
   if(prior.some(x=>x.exists()))throw Error('المستند او المصروف محمل مسبقا.');
   tx.update(request,p.decision);tx.set(move,p.movement);tx.set(expenseLock,p.lock);tx.set(target,p.version);
   if(lock)tx.set(lock,p.lock);else tx.update(ref(c,'devices',i.sourceId),p.device);
  });
  if(isCurrent(c)){announce(status==='posted'?'تم اعتماد وتسجيل التحميل فعليا.':'تم تسجيل القرار.');await render(c);}
 }
 async function render(c){
  if(!isCurrent(c)||!read(c)){clear();return;}
  panel.hidden=false;selection(c);const g=++renderVersion;
  queue.replaceChildren(E('p','جار تحميل الطلبات...'));moves.replaceChildren();
  try{
   const [rs,ms]=await Promise.all(['costAdjustmentIntents','costAdjustmentMovements'].map(k=>getDocsFromServer(query(col(c,k),limit(100)))));
   if(!isCurrent(c)||g!==renderVersion)return;
   queue.replaceChildren(E('h4','طلبات تحميل التكلفة'));
   const docs=[...rs.docs].sort((a,b)=>(b.data().at?.toMillis()??0)-(a.data().at?.toMillis()??0));
   if(!docs.length)add(queue,'p','لا توجد طلبات.');
   if(docs.length===100)add(queue,'p','عرض 100 مستند فقط، وليس كشف كامل.');
   for(const doc of docs){const i=doc.data(),box=add(queue,'div');box.className='queue-row';
    add(box,'strong',(i.kind==='freight'?'شحن':'تجهيز')+' | '+({pending:'بانتظار المالك',posted:'مرحل',rejected:'مرفوض',cancelled:'ملغى'}[i.status]??i.status));
    add(box,'p',doc.id+' | '+i.sourceId+' | '+i.expenseId);add(box,'p',describe(i));add(box,'p',i.reason);
    if(i.status==='pending'){const why=add(box,'textarea');why.placeholder='سبب القرار';why.maxLength=300;
     if(i.actor===c.uid)action(box,'الغاء',()=>decide(c,doc.id,'cancelled',why.value));
     else if(c.member.role==='owner'){action(box,'اعتماد وترحيل',()=>decide(c,doc.id,'posted',why.value));action(box,'رفض',()=>decide(c,doc.id,'rejected',why.value));}
    }else if(i.decisionReason)add(box,'p','القرار: '+i.decisionReason);
   }
   moves.replaceChildren(E('h4','سجل نسخ التكلفة المثبتة'));
   if(ms.empty)add(moves,'p','لا توجد حركات.');
   if(ms.size===100)add(moves,'p','عرض 100 مستند فقط، وليس كشف كامل.');
   for(const doc of [...ms.docs].sort((a,b)=>(b.data().at?.toMillis()??0)-(a.data().at?.toMillis()??0))){const d=doc.data(),box=add(moves,'div');box.className='queue-row';add(box,'strong',doc.id+' | '+(d.kind==='freight'?'نسخة تحليل تكلفة استلام':'نسخة تكلفة جهاز فعالة عند الترحيل'));add(box,'p',describe(d));add(box,'p','مرجع المصدر '+d.sourceId+' | المصروف '+d.expenseId);}
  }catch(e){if(isCurrent(c)&&g===renderVersion){queue.replaceChildren(E('p','تعذر قراءة الطلبات: تحقق من الصلاحيات او الاتصال.'));moves.replaceChildren();}}
 }
 return {render,clear};
}
