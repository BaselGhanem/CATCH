import {exportXlsx} from '../exports/xlsx.mjs';
// Assignment and delivered attribution are independent from billing and payroll.
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const date=new Intl.DateTimeFormat('ar-JO',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Amman'});
const stamp=v=>v?.toDate?date.format(v.toDate()):'';
const validUid=v=>/^[A-Za-z0-9_.-]{1,128}$/.test(v)&&v!=='.'&&v!=='..';
const base=(branch)=>['erp','catchmobile','branches',branch];
export function finalQualityEvidence(head,life,events){
 if(!head||life?.state!=='delivered')return null;
 const q=events.find(e=>e.from==='repairing'&&e.to==='quality'&&e.version+2===life.version
  &&e.actor===head.technicianUid&&e.at?.toMillis()>head.at?.toMillis());
 const d=events.find(e=>e.id===life.lastEventId&&e.from==='ready'&&e.to==='delivered'&&e.version===life.version);
 return q&&d?{technicianUid:head.technicianUid,assignmentVersion:head.version,qualityEventId:q.id,qualityAt:q.at,deliveryEventId:d.id,deliveredAt:d.at}:null;
}
export function mountTechnician({container,fs,db,branch,intakeId,uid,lead,owner,isCurrent}){
 const path=base(branch),headRef=fs.doc(db,...path,'repairTechnicianAssignments',intakeId);
 const lifeRef=fs.doc(db,...path,'repairLifecycles',intakeId),proofRef=fs.doc(db,...path,'repairTechnicianEvidence',intakeId);
 const msg=el('p'),body=el('div'),reload=el('button','تحديث التعيين');reload.type='button';
 const details=el('details');details.append(el('summary','الفني المسؤول والتسليم الموثق'),msg,reload,body);container.replaceChildren(details);
 const active=()=>isCurrent()&&container.contains(body);
 let busy=false,loaded=false;
 const fail=e=>{if(active())msg.textContent=e.code==='permission-denied'?'لا توجد صلاحية لهذه العملية او تغيرت الحالة.':e.message;};
 const execute=async fn=>{if(busy||!active())return;busy=true;try{await fn();}catch(e){fail(e);}finally{busy=false;}};
 async function render(){
  const [h,l,history]=await Promise.all([fs.getDocFromServer(headRef),fs.getDocFromServer(lifeRef),fs.getDocsFromServer(fs.query(fs.collection(headRef,'events'),fs.orderBy('version','desc'),fs.limit(100)))]);
  if(!active())return;
  const head=h.data(),life=l.data();
  body.replaceChildren(el('p',head?'الفني المسؤول: '+head.technicianUid+' | النسخة '+head.version:'لم يعين فني لهذه الصيانة بعد.'));
  if(history.size){const log=el('ol');for(const x of history.docs){const d=x.data();log.append(el('li',[stamp(d.at),d.previousUid?'من '+d.previousUid:'تعيين اول', 'الى '+d.technicianUid,d.reason,'بواسطة '+d.actor].join(' | ')));}body.append(log);}
  if(head?.technicianUid===uid)body.append(el('p','انت الفني المعين. نفذ الصيانة ثم سجل التحويل الى فحص الجودة من متابعة الطلب؛ لا يحتسب التعيين وحده كعمل مكتمل.'));
  if(lead&&(!life||['diagnosing','awaiting_quote','repairing'].includes(life.state))){
   const f=el('form'),person=el('input'),reason=el('input'),button=el('button',head?'اعادة تعيين':'تعيين الفني');
   person.required=true;person.maxLength=128;person.dir='ltr';person.autocomplete='off';reason.required=true;reason.maxLength=300;
   for(const [label,value] of [['UID الفني الفعال في الفرع',person],['سبب التعيين او التغيير',reason]]){const wrap=el('label',label);wrap.append(value);f.append(wrap);}
   if(owner){
    const choose=el('select');choose.append(new Option('اختر فني فعال من القائمة',''));choose.onchange=()=>{person.value=choose.value;};
    const wrap=el('label','قائمة الفنيين');wrap.append(choose);f.prepend(wrap);
    try{const members=await fs.getDocsFromServer(fs.query(fs.collection(db,'members'),fs.where('role','==','technician')));
     if(!active())return;
     for(const x of members.docs){const m=x.data();if(m.active&&m.branchIds?.includes(branch)&&['branch.read','repair.read','repair.write'].every(k=>m.permissions?.includes(k)))choose.append(new Option(m.name||x.id,x.id));}
    }catch{/* UID form remains available */}
   }
   f.append(button);body.append(f);
   f.onsubmit=e=>{e.preventDefault();execute(async()=>{
    const technicianUid=person.value.trim(),why=reason.value.trim();
    if(!validUid(technicianUid)||!why||technicianUid===head?.technicianUid)throw Error('اختر UID فني مختلف واكتب السبب.');
    const eventId=crypto.randomUUID();
    button.disabled=true;
    try{await fs.runTransaction(db,async tx=>{
     if(!active())throw Error('تغير الفرع او الحساب.');
     const old=(await tx.get(headRef)).data(),current=(await tx.get(lifeRef)).data();
     if((old?.version??0)!==(head?.version??0)||current&&!['diagnosing','awaiting_quote','repairing'].includes(current.state))throw Error('تغيرت حالة الطلب. حدث التعيين.');
     const version=(old?.version??0)+1,at=fs.serverTimestamp(),data={technicianUid,version,reason:why,actor:uid,at};
     tx.set(headRef,{...data,eventId});tx.set(fs.doc(headRef,'events',eventId),{...data,previousUid:old?.technicianUid??''});
    });if(active()){await render();msg.textContent='تم حفظ التعيين وسجله.';}}finally{button.disabled=false;}
   });};
  }
  if(life?.state==='delivered'&&(lead||head?.technicianUid===uid)){
   try{
    // Only the branch lead may create the independent proof; the technician can read their own.
    const p=await fs.getDocFromServer(proofRef);
    if(!active())return;
    if(p.exists()){body.append(el('p','تسليم موثق للفني '+p.data().technicianUid+' | '+stamp(p.data().deliveredAt)));return;}
   }catch(e){if(!lead){body.append(el('p','لم يتوفر اثبات تسليم شخصي بعد.'));return;}throw e;}
   if(!lead)return;
   const events=await fs.getDocsFromServer(fs.query(fs.collection(lifeRef,'events'),fs.orderBy('version','desc'),fs.limit(3)));
   if(!active())return;
   const evidence=finalQualityEvidence(head,life,events.docs.map(s=>({...s.data(),id:s.id})));
   if(!evidence){body.append(el('p','هذا التسليم غير قابل للنسبة لفني محدد من السجل الموثق. لا يحتسب ضمن انتاجيته.'));return;}
   const b=el('button','اعتماد اثبات التسليم للفني');b.type='button';body.append(b);
   b.onclick=()=>execute(async()=>{b.disabled=true;try{await fs.setDoc(proofRef,{...evidence,verifiedBy:uid,at:fs.serverTimestamp()});if(active()){await render();msg.textContent='تم توثيق التسليم. لم تتغير الرواتب او العمولات.';}}finally{b.disabled=false;}});
  }
 }
 details.ontoggle=()=>{if(details.open&&!loaded){loaded=true;execute(render);}};
 reload.onclick=()=>execute(render);
}
export function mountTechnicianReport({container,fs,db,branch,uid,lead,role,isCurrent}){
 if(!lead&&role!=='technician'){container.hidden=true;return;}
 container.hidden=false;
 const status=el('p','اعرض كل التعيينات الحالية للفنيين والتسليمات المثبتة من دورة الصيانة.'),output=el('div'),load=el('button','تحديث انتاجية الصيانة'),exportButton=el('button','Excel ملخص الفنيين'),detailButton=el('button','Excel اثباتات التسليم');
 load.type='button';exportButton.type='button';detailButton.type='button';exportButton.disabled=true;detailButton.disabled=true;
 container.replaceChildren(el('h2','انتاجية الفنيين الموثقة'),status,load,exportButton,detailButton,output);
 let rows=[],details=[];
 const active=()=>isCurrent()&&container.contains(output);
 load.onclick=async()=>{
  load.disabled=true;exportButton.disabled=true;detailButton.disabled=true;rows=[];details=[];output.replaceChildren();
  try{
   const root=base(branch),heads=fs.collection(db,...root,'repairTechnicianAssignments'),proofs=fs.collection(db,...root,'repairTechnicianEvidence');
   const own=lead?[]:[fs.where('technicianUid','==',uid)];
   // Complete query, no arbitrary limit or fake estimates. Only immutable source evidence is counted.
   const [h,p]=await Promise.all([fs.getDocsFromServer(fs.query(heads,...own)),fs.getDocsFromServer(fs.query(proofs,...own))]);
   if(!active())return;
   const summary=new Map();
   const get=u=>{if(!summary.has(u))summary.set(u,{uid:u,assigned:0,delivered:0});return summary.get(u);};
   h.docs.forEach(s=>get(s.data().technicianUid).assigned++);
   p.docs.forEach(s=>get(s.data().technicianUid).delivered++);
   details=p.docs.map(s=>({intakeId:s.id,...s.data()}));
   rows=[...summary.values()].sort((a,b)=>b.delivered-a.delivered||a.uid.localeCompare(b.uid));
   const t=el('table'),thead=el('thead'),tr=el('tr');['UID الفني','التعيينات الحالية (تشمل المسلمة)','تسليم مثبت'].forEach(v=>tr.append(el('th',v)));thead.append(tr);t.append(thead);
   const tbody=el('tbody');for(const r of rows){const tr=el('tr');[r.uid,r.assigned,r.delivered].forEach(v=>tr.append(el('td',String(v))));tbody.append(tr);}t.append(tbody);output.append(t);
   status.textContent='كامل السجل المتاح للفرع: '+h.size+' تعيين حالي، '+p.size+' تسليم مثبت. التعيين ليس انجازا؛ لا يشمل صيانة لم يعتمد اثبات تسليمها.';
   exportButton.disabled=false;detailButton.disabled=false;
  }catch(e){if(active())status.textContent='تعذر جلب التقرير الكامل: '+e.message;}finally{load.disabled=false;}
 };
 exportButton.onclick=()=>{if(active())exportXlsx('repair-technicians-'+branch,'Technicians',['Branch','Technician UID','Current assignments (including delivered)','Verified deliveries'],rows.map(r=>[branch,r.uid,r.assigned,r.delivered]));};
 detailButton.onclick=()=>{if(active())exportXlsx('repair-evidence-'+branch,'Verified deliveries',['Branch','Intake','Technician UID','Assignment version','Quality event','Quality time (Amman)','Delivery event','Delivery time (Amman)','Verified by','Verified time (Amman)'],details.map(r=>[branch,r.intakeId,r.technicianUid,r.assignmentVersion,r.qualityEventId,stamp(r.qualityAt),r.deliveryEventId,stamp(r.deliveredAt),r.verifiedBy,stamp(r.at)]));};
}
