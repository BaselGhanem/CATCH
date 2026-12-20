// Connect this panel from the signed-in repair intake page. SDK and credentials
// are reused, and every change writes exactly one lifecycle + audit event.
const states={received:'مستلم',diagnosing:'قيد الفحص',awaiting_quote:'بانتظار الموافقة',repairing:'قيد الصيانة',quality:'فحص الجودة',ready:'جاهز للتسليم',delivered:'تم التسليم',cancelled:'ملغي'};
const transitions={
 received:[['diagnosing','بدء الفحص']],
 diagnosing:[['awaiting_quote','ربط تقدير موثق'],['cancelled','الغاء الطلب']],
 awaiting_quote:[['repairing','بدء الاصلاح بعد موافقة العميل'],['diagnosing','ارجاع للفحص'],['cancelled','الغاء الطلب']],
 repairing:[['quality','تحويل لفحص الجودة']],
 quality:[['ready','الجودة ناجحة'],['repairing','الجودة لم تجتز - ارجاع للصيانة']],
 ready:[['delivered','توثيق التسليم']],delivered:[],cancelled:[]
};
const element=(tag,content)=>{const n=document.createElement(tag);if(content!==undefined)n.textContent=content;return n;};
const datetime=new Intl.DateTimeFormat('ar-JO',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Amman'});
export async function mountLifecycle({container,fs,db,branch,intakeId,uid,write,lead,isCurrent=()=>true}){
 if(!/^[a-zA-Z0-9_-]{1,40}$/.test(branch)||!/^[a-zA-Z0-9_.-]{1,128}$/.test(intakeId)||['.','..'].includes(intakeId))throw Error('المرجع غير صالح.');
 const state=fs.doc(db,'erp','catchmobile','branches',branch,'repairLifecycles',intakeId);
 const events=fs.collection(state,'events');
 const heading=element('h3','متابعة طلب الصيانة '+intakeId),status=element('p','جاري التحميل...'),body=element('div');
 status.setAttribute('role','status');container.replaceChildren(heading,status,body);
 const active=()=>isCurrent()&&container.contains(body);
 let busy=false;
 function message(e){return e.code==='permission-denied'?'Firebase رفض التغيير. تحقق من الصلاحية والقواعد؛ بدء الاصلاح يتطلب موافقة العميل الموثقة على التقدير نفسه.':e.message;}
 async function render(){
  const [doc,history]=await Promise.all([fs.getDocFromServer(state),fs.getDocsFromServer(fs.query(events,fs.orderBy('version','desc'),fs.limit(25)))]);
  if(!active())return;
  const current=doc.data()??{version:0,state:'received',quoteId:''};
  const valid=transitions[current.state]??[],choices=valid.filter(([next])=>lead||current.state!=='quality'&&next!=='delivered'&&next!=='cancelled');
  body.replaceChildren(element('p','الحالة: '+(states[current.state]??current.state)+(current.quoteId?' | مرجع التقدير: '+current.quoteId:'')));
  const list=element('ol');
  for(const item of history.docs){const e=item.data(),date=e.at?.toDate?datetime.format(e.at.toDate()):'';list.append(element('li',[date,states[e.from]+' ← '+states[e.to],e.reason].filter(Boolean).join(' | ')));}
  if(history.size){const details=element('details');details.append(element('summary','اخر اجراءات الصيانة'),list);body.append(details);}
  if(!write||!choices.length)return;
  const form=element('form'),action=element('select'),reason=element('textarea'),quote=element('input'),submit=element('button','احفظ الاجراء');
  for(const [key,label] of choices)action.append(new Option(label,key));
  action.setAttribute('aria-label','الاجراء');reason.required=true;reason.maxLength=300;reason.rows=2;quote.maxLength=128;quote.dir='ltr';
  const why=element('label','سبب الاجراء او نتيجة الفحص او مرجع التسليم');why.append(reason);
  const qlabel=element('label','رقم التقدير المنشور للعميل');qlabel.append(quote);
  const sync=()=>{qlabel.hidden=action.value!=='awaiting_quote';quote.required=!qlabel.hidden;quote.disabled=qlabel.hidden;};
  action.onchange=sync;sync();submit.type='submit';form.append(action,qlabel,why,submit);body.append(form);
  form.onsubmit=async e=>{
   e.preventDefault();if(busy||!active())return;
   const to=action.value,detail=reason.value.trim(),q=quote.value.trim();
   if(!detail){status.textContent='اكتب سبب الاجراء.';return;}
   if(to==='awaiting_quote'&&(!/^[a-zA-Z0-9_.-]{1,128}$/.test(q)||['.','..'].includes(q))){status.textContent='مرجع التقدير غير صحيح.';return;}
   const eid=crypto.randomUUID();
   busy=true;submit.disabled=true;
   try{
    await fs.runTransaction(db,async tx=>{
     if(!active())throw Error('تغير الفرع او الحساب.');
     const latest=(await tx.get(state)).data()??{version:0,state:'received',quoteId:''};
     if(latest.version!==current.version)throw Error('تغير الطلب. افتح المتابعة مرة ثانية.');
     const version=latest.version+1, quoteId=to==='awaiting_quote'?q:to==='diagnosing'?'':latest.quoteId;
     tx.set(state,{state:to,quoteId,version,lastEventId:eid,updatedBy:uid,updatedAt:fs.serverTimestamp()});
     tx.set(fs.doc(events,eid),{from:latest.state,to,reason:detail,version,actor:uid,at:fs.serverTimestamp()});
    });
    if(active()){status.textContent='تم تسجيل الاجراء. لا يسجل مخزون او مدفوعات.';await render();}
   }catch(e){if(active())status.textContent=message(e);}
   finally{busy=false;submit.disabled=false;}
  };
 }
 try{await render();if(active())status.textContent='هذه متابعة تشغيلية للصيانة؛ لا تسجل قطع او تكلفة او دفعات.';}
 catch(e){if(active())status.textContent=message(e);}
}
