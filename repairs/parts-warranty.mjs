import {mountInlineMaster} from '../shared/inline-master.mjs?v=delivery2';
const $e=(tag,text)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;};
const validId=s=>/^[A-Za-z0-9_.-]{1,128}$/.test(s)&&s!=='.'&&s!=='..';
const labels={pending:'قيد المراجعة',approved:'معتمد',rejected:'مرفوض',cancelled:'ملغى'};
export async function mountRepairParts({container,fs,db,branch,intakeId,uid,write,lead,owner,masterMember,pricing,isCurrent=()=>true}){
 if(!/^[A-Za-z0-9_-]{1,40}$/.test(branch)||!validId(intakeId))throw Error('المرجع غير صالح.');
 const root=['erp','catchmobile','branches',branch], col=k=>fs.collection(db,...root,k), doc=(k,id)=>fs.doc(col(k),id);
 const status=$e('p','جاري التحميل...'), body=$e('div');status.setAttribute('role','status');
 container.replaceChildren($e('h3','القطع والكفالة'),status,body);
 const current=()=>isCurrent()&&container.contains(body);
 const time=()=>fs.serverTimestamp();
 const shape=reason=>({reason,actor:uid,at:time(),status:'pending',decidedBy:null,decidedAt:null,decisionReason:null});
 let busy=false;
 async function run(f){
  if(busy||!current())return;busy=true;
  try{const msg=await f();if(current()){status.textContent=msg;await render();}}
  catch(e){if(current())status.textContent=e.code==='permission-denied'?'Firebase رفض العملية. راجع حالة الطلب والصلاحية والقواعد.':e.message;}
  finally{busy=false;}
 }
 function form(parent,title,fields,onSubmit){
  const f=$e('form');
  for(const [name,label,max] of fields){const l=$e('label',label),i=$e('input');i.name=name;i.required=true;i.maxLength=max;l.append(i);f.append(l);}
  f.append($e('button',title));f.onsubmit=e=>{e.preventDefault();run(()=>{
   const values=Object.fromEntries([...new FormData(f)].map(([k,v])=>[k,v.trim()]));
   for(const [name,,max] of fields)if(!values[name]||values[name].length>max)throw Error('راجع البيانات.');
   return onSubmit(values);
  });};parent.append(f);
  if(f.elements.sku&&masterMember)mountInlineMaster({db,field:f.elements.sku,kind:'item',context:()=>current()?{uid,branch,member:masterMember,pricing}:null,isBusy:()=>busy});
 }
 function asInt(s,min,max){const n=Number(s);if(!/^\d+$/.test(s)||n<min||n>max||!Number.isSafeInteger(n))throw Error('الرقم المدخل غير صالح.');return n;}
 function reason(parent,record,choices){
  if(record.data().status!=='pending')return;
  if(record.data().actor===uid)choices=[['cancelled','الغاء الطلب']];else if(!lead)return;
  for(const [code,label] of choices)form(parent,label,[['why','سبب القرار',300]],async data=>{
   await fs.updateDoc(record.ref,{status:code,decidedBy:uid,decidedAt:time(),decisionReason:data.why});
   return 'تم حفظ القرار.';
  });
 }
 async function post(issue){
  const intentId=issue.id;
  const outcome=await fs.runTransaction(db,async tx=>{
   if(!current())throw Error('تغير الحساب او الفرع.');
   const p=doc('repairPartIssues',intentId);
   const [already,actual]=await Promise.all([tx.get(p),tx.get(issue.ref)]);
   if(already.exists())return false;
   const d=actual.data();
   if(!d||d.status!=='approved'||d.intakeId!==intakeId)throw Error('اعتماد نهائي مطلوب.');
   const stock=doc('inventory',d.sku), s=(await tx.get(stock)).data();
   if(!s||!Number.isSafeInteger(s.qty)||s.qty<d.qty||!validId(s.costVersion))throw Error('الكمية او مرجع التكلفة غير متاح.');
   tx.update(stock,{qty:s.qty-d.qty,lastRepairIssueId:intentId,updatedAt:time()});
   tx.set(p,{intakeId,sku:d.sku,qty:d.qty,costVersion:s.costVersion,actor:uid,at:time()});return true;
  });
  return outcome?'خصمت القطعة وسجل مرجع التكلفة.':'تم تسجيل الصرف مسبقا.';
 }
 async function render(){
  const q=k=>fs.query(col(k),fs.where('intakeId','==',intakeId),fs.limit(50));
  const [state,intents,posted,warranty,claim]=await Promise.all([
   fs.getDocFromServer(doc('repairLifecycles',intakeId)),fs.getDocsFromServer(q('repairPartIntents')),fs.getDocsFromServer(q('repairPartIssues')),
   fs.getDocFromServer(doc('repairServiceWarranties',intakeId)),fs.getDocFromServer(doc('repairWarrantyClaims',intakeId))
  ]);
  if(!current())return;
  const stage=state.data()?.state, postedIds=new Set(posted.docs.map(x=>x.id));
  const parts=$e('section'), warr=$e('section');
  parts.append($e('h4','قطع الغيار'),$e('p','صلاحية القطعة يحددها المالك. اعتماد طلب الصرف لا يخصم المخزون حتى يسجل المسؤول الصرف.'));
  if(owner)form(parts,'تعديل سماح استخدام SKU في الصيانة',[['sku','SKU',128],['enabled','اكتب 1 للسماح او 0 للمنع',1]],async d=>{
   if(!validId(d.sku))throw Error('راجع كود القطعة.');
   await fs.setDoc(doc('repairEligibleParts',d.sku),{enabled:asInt(d.enabled,0,1)===1,actor:uid,at:time()});
   return 'تم حفظ سماح القطعة.';
  });
  if(write&&stage==='repairing')form(parts,'طلب صرف قطعة',[['sku','SKU القطعة',128],['qty','الكمية',3],['why','سبب الصرف',300]],async d=>{
   if(!validId(d.sku))throw Error('راجع كود القطعة.');
   await fs.setDoc(doc('repairPartIntents',crypto.randomUUID()),{...shape(d.why),intakeId,sku:d.sku,qty:asInt(d.qty,1,100)});
   return 'تم حفظ طلب الصرف.';
  });
  for(const item of intents.docs){
   const d=item.data(), row=$e('article');
   row.append($e('p',d.sku+' × '+d.qty+' | '+(postedIds.has(item.id)?'تم خصم المخزون':labels[d.status])+' | '+d.reason));
   if(write)reason(row,item,[['approved','اعتماد الكمية'],['rejected','رفض الطلب']]);
   if(lead&&write&&stage==='repairing'&&d.status==='approved'&&!postedIds.has(item.id)){
    const button=$e('button','صرف الكمية المعتمدة');button.type='button';button.onclick=()=>run(()=>post(item));row.append(button);
   }
   parts.append(row);
  }
  warr.append($e('h4','كفالة خدمة الصيانة'),$e('p','القبول يسجل قرار المطالبة فقط. للصرف المالي افتح قبض وصرف الصيانة في المالية بعد اعتماد المطالبة وتسديد الصيانة بالكامل.'));
  if(!warranty.exists()&&lead&&write&&stage==='delivered')form(warr,'اصدار كفالة الخدمة',[['service','الخدمة المغطاة',300],['terms','شروط التغطية',300],['days','عدد الايام',3]],async d=>{
   await fs.setDoc(warranty.ref,{service:d.service,terms:d.terms,days:asInt(d.days,1,365),actor:uid,issuedAt:time()});return 'تم اصدار الكفالة.';
  });
  if(warranty.exists()){
   const w=warranty.data();warr.append($e('p',w.service+' | '+w.days+' يوم | '+w.terms));
   const expiry=w.issuedAt?.toMillis?.()+w.days*86400000;
   if(!claim.exists()&&write&&Date.now()<=expiry)form(warr,'تسجيل مطالبة',[['why','سبب المطالبة',300]],async d=>{await fs.setDoc(claim.ref,shape(d.why));return 'تم تسجيل المطالبة.';});
   if(!claim.exists()&&Date.now()>expiry)warr.append($e('p','انتهت الكفالة.'));
  }
  if(claim.exists()){
   const c=claim.data();warr.append($e('p',labels[c.status]+' | '+c.reason),...(c.decisionReason?[$e('p',c.decisionReason)]:[]));
   if(write)reason(warr,claim,[['approved','اعتماد المطالبة'],['rejected','رفض المطالبة']]);
  }
  body.replaceChildren(parts,warr);
 }
 await run(async()=> 'طلبات الصيانة والكفالة للمرجع '+intakeId);
}
