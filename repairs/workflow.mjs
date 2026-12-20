// Isolated sandbox. A local event is not an approval from an authenticated customer.
const key = "catch.sandbox.repair-workflows.v1";
const states = {
 received:"مستلم", diagnosis:"قيد الفحص", approval:"بانتظار الموافقة", parts:"بانتظار القطع",
 repair:"قيد الصيانة", quality:"فحص الجودة", ready:"جاهز للتسليم", delivered:"تم التسليم",
 unrepairable:"غير قابل للاصلاح", cancelled:"ملغي",
};
const edges = {
 received:["diagnosis","cancelled"], diagnosis:["approval","unrepairable","cancelled"],
 approval:["parts","repair","cancelled"], parts:["repair","cancelled"],
 repair:["quality","unrepairable","cancelled"], quality:["repair","ready"],
 ready:["delivered","quality"], delivered:[], unrepairable:[], cancelled:[],
};
const $=id=>document.getElementById(id), el=(tag,value)=>{const x=document.createElement(tag);if(value!==undefined)x.textContent=value;return x;};
const date=new Intl.DateTimeFormat("ar-JO",{dateStyle:"short",timeStyle:"short",timeZone:"Asia/Amman"});
const fmt=x=>date.format(new Date(x)), money=x=>(x/1000).toFixed(3)+" د.ا";
function read(){const raw=localStorage.getItem(key), items=raw?JSON.parse(raw):[];if(!Array.isArray(items))throw Error("سجل الصيانة المحلي غير صالح.");return items;}
function field(form,name,max,required=true){const v=String(new FormData(form).get(name)??"").trim();if((required&&!v)||v.length>max)throw Error("راجع البيانات المدخلة.");return v;}
function cents(value){if(!/^\d{1,6}(?:\.\d{1,3})?$/.test(value))throw Error("ادخل المبلغ بالدينار حتى ثلاث خانات عشرية.");const [a,b=""]=value.split(".");return Number(a)*1000+Number(b.padEnd(3,"0"));}
function days(value){if(!/^\d{1,3}$/.test(value)||Number(value)>365)throw Error("ادخل مدة كفالة من 0 الى 365 يوم.");return Number(value);}
function apply(r,action,data){
 const at=Date.now(),before=r.status;
 if(action==="technician"){
  if(!["received","diagnosis","parts","repair"].includes(before))throw Error("لا يمكن تغيير الفني بهذه الحالة.");
  r.technician=data;
 }else if(action==="estimate"){
  if(before!=="diagnosis")throw Error("التقدير متاح اثناء الفحص فقط.");
  if(!r.technician)throw Error("عين فنيا قبل ارسال التقدير.");
  r.estimate=data;r.status="approval";
 }else if(action==="accept"){
  if(before!=="approval"||!r.estimate||r.approval)throw Error("لا يوجد تقدير بانتظار الموافقة.");
  r.approval={at,channel:data,mills:r.estimate.mills};
 }else if(action==="qc"){
  if(before!=="quality")throw Error("نتيجة الجودة تسجل في مرحلة الفحص.");
  r.qc={at,passed:data==="pass"};
 }else if(action==="claim"){
  if(before!=="delivered"||!r.warranty||at>r.warranty.until||r.claim)throw Error("المطالبة غير متاحة لهذه الكفالة.");
  r.claim={description:data,at,status:"pending"};
 }else if(action==="resolve"){
  if(r.claim?.status!=="pending"||!["approved","rejected"].includes(data.status))throw Error("لا توجد مطالبة معلقة.");
  r.claim={...r.claim,...data,closedAt:at};
 }else if(action==="step"){
  const target=data.target;
  if(!edges[before]?.includes(target))throw Error("الانتقال غير متاح.");
  if(["parts","repair"].includes(target)&&!r.approval)throw Error("سجل موافقة العميل على التقدير قبل التنفيذ.");
  if(target==="quality")r.qc=null;
  if(target==="ready"&&!r.qc?.passed)throw Error("اجتز فحص الجودة اولا.");
  if(target==="delivered"){
   if(!r.qc?.passed)throw Error("اجتز فحص الجودة اولا.");
   r.delivery={at,reference:data.reason};
   r.warranty=data.days>0?{service:data.service,until:at+data.days*86400000}:null;
  }
  r.status=target;
 }else throw Error("عملية غير معروفة.");
 r.events.push({at,action,before,after:r.status,detail:typeof data==="string"?data:data?.reason??data?.reference??""});
}
function transaction(id,action,data){
 const list=read(), item=list.find(x=>x.id===id);
 if(!item)throw Error("الطلب غير موجود.");
 apply(item,action,data);
 localStorage.setItem(key,JSON.stringify(list));
}
function run(fn){try{fn();$("message").textContent="تم الحفظ على هذا المتصفح.";render();}catch(e){$("message").textContent=e.message;}}
const labels={technician:"تعيين فني",estimate:"تسجيل تقدير",accept:"توثيق موافقة",qc:"نتيجة الجودة",claim:"فتح مطالبة",resolve:"قرار المطالبة",step:"تغيير حالة"};
function addForm(card,title,fields,submit){
 const f=el("form");
 for(const [name,label,opts] of fields){
  const l=el("label",label), c=el(opts.options?"select":"input"); c.name=name;c.required=true;
  if(opts.options)for(const [code,caption] of opts.options){const option=el("option",caption);option.value=code;c.append(option);}
  else {c.type=opts.type??"text";c.maxLength=opts.max??80;if(opts.value!==undefined)c.value=opts.value;}
  l.append(c);f.append(l);
 }
 f.append(el("button",title)); f.onsubmit=e=>{e.preventDefault();run(()=>submit(f));};card.append(f);
}
function control(c,r){
 const act=(name,value)=>transaction(r.id,name,value), t=r.status;
 if(["received","diagnosis","parts","repair"].includes(t))
  addForm(c,"حفظ الفني",[["name","اسم او رمز الفني",{max:80,value:r.technician??""}]],f=>act("technician",field(f,"name",80)));
 if(t==="diagnosis")addForm(c,"ارسال التقدير داخليا",[["cost","التقدير بالدينار",{max:10}],["eta","موعد التسليم المتوقع",{type:"date"}],["work","ملخص العمل",{max:120}]],f=>{
  const eta=field(f,"eta",10);if(!/^\d{4}-\d{2}-\d{2}$/.test(eta))throw Error("راجع تاريخ التسليم.");
  act("estimate",{mills:cents(field(f,"cost",10)),eta,work:field(f,"work",120)});
 });
 if(t==="approval"&&!r.approval)addForm(c,"تسجيل الموافقة المحلية",[["via","مرجع الموافقة التجريبي",{max:120}]],f=>act("accept",field(f,"via",120)));
 if(t==="quality")addForm(c,"حفظ نتيجة الفحص",[["qc","نتيجة اختبار الوظائف والسلامة ونظافة الجهاز",{options:[["","اختر"],["pass","اجتاز كل البنود"],["fail","لم يجتز"]]}]],f=>act("qc",field(f,"qc",4)));
 if(edges[t]?.some(k=>k!=="delivered"))addForm(c,"تحديث الحالة",[["next","الحالة التالية",{options:[["","اختر"],...edges[t].filter(k=>k!=="delivered").map(k=>[k,states[k]])]}],["reason","السبب او ملاحظة الانتقال",{max:180}]],f=>act("step",{target:field(f,"next",30),reason:field(f,"reason",180)}));
 if(t==="ready")addForm(c,"تسجيل التسليم",[["ref","مرجع محضر التسليم",{max:100}],["service","الخدمة المشمولة",{max:100}],["days","عدد ايام الكفالة (0 = بدون كفالة)",{max:3,value:"30"}]],f=>act("step",{target:"delivered",reason:field(f,"ref",100),service:field(f,"service",100),days:days(field(f,"days",3))}));
 if(t==="delivered"&&r.warranty&&Date.now()<=r.warranty.until&&!r.claim)addForm(c,"فتح مطالبة كفالة",[["fault","سبب المطالبة",{max:180}]],f=>act("claim",field(f,"fault",180)));
 if(r.claim?.status==="pending")addForm(c,"اغلاق المطالبة",[["status","القرار",{options:[["","اختر"],["approved","مقبولة"],["rejected","مرفوضة"]]}],["reason","سبب القرار",{max:180}]],f=>act("resolve",{status:field(f,"status",10),reason:field(f,"reason",180)}));
}
function view(r){
 const c=el("section");
 c.append(el("h3",r.ref+" | "+r.model),el("p",r.device+" | "+states[r.status]+" | "+fmt(r.created)));
 if(r.technician)c.append(el("p","الفني: "+r.technician));
 const faults=el("p",r.faults);faults.className="faults";c.append(faults,el("p",r.condition));
 if(r.estimate)c.append(el("p","التقدير "+money(r.estimate.mills)+" | الموعد "+r.estimate.eta+" | "+r.estimate.work));
 if(r.approval)c.append(el("p","موافقة مسجلة: "+r.approval.channel+" | "+fmt(r.approval.at)));
 if(r.qc)c.append(el("p","الجودة: "+(r.qc.passed?"مجتاز":"لم يجتز")));
 if(r.delivery)c.append(el("p","محضر التسليم: "+r.delivery.reference+" | "+fmt(r.delivery.at)));
 if(r.warranty)c.append(el("p","كفالة "+r.warranty.service+" حتى "+fmt(r.warranty.until)));
 if(r.claim)c.append(el("p","المطالبة: "+r.claim.description+" | "+({pending:"معلقة",approved:"مقبولة",rejected:"مرفوضة"}[r.claim.status])+(r.claim.reason?" | "+r.claim.reason:"")));
 const details=el("details"), history=el("ol");
 for(const x of r.events)history.append(el("li",fmt(x.at)+" | "+labels[x.action]+" | "+states[x.before]+" ← "+states[x.after]+(x.detail?" | "+x.detail:"")));
 details.append(el("summary","سجل الاجراءات"),history);c.append(details);control(c,r);return c;
}
function render(){const list=read();$("repairs").replaceChildren(...(list.length?list.slice().reverse().map(view):[el("p","لا توجد طلبات محفوظة.")]));}
$("intake").onsubmit=e=>{e.preventDefault();run(()=>{
 const f=e.currentTarget, items=read(),id=crypto.randomUUID(),created=Date.now();
 const r={id,ref:"R-"+id,created,device:field(f,"device",40),model:field(f,"model",80),faults:field(f,"faults",500),condition:field(f,"condition",300),status:"received",events:[]};
 items.push(r);localStorage.setItem(key,JSON.stringify(items));f.reset();
});};
try{render();}catch(e){$("message").textContent=e.message;}
