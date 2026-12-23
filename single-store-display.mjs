import {SINGLE_BRANCH_MODE} from './single-branch.mjs?v=single1';
// Presentation only. Keep routing, storage IDs, permissions, query scope and
// reports' internal identifiers branch-aware for future expansion.
const exact=new Map(Object.entries({
 'CATCH | نقطة بيع الفرع':'CATCH | نقطة البيع','CATCH / BRANCH POS':'CATCH / POS','نقطة بيع الفرع':'نقطة البيع',
 'تعرض بيانات الفرع المحدد من Firebase. عمليات البيع والمخزون للفرع المحدد.':'عمليات البيع والمخزون من بيانات المتجر السحابية.',
 'الفروع':'المخزون','الفرع':'المتجر','مخزون الفرع':'مخزون المتجر','CATCH | افتتاح مخزون الفرع':'CATCH | افتتاح المخزون',
 'افتتاح مخزون الفرع':'افتتاح المخزون','رمز فرع فعال بتسعير مستقل':'المتجر الحالي','تفعيل البيع للفرع':'تفعيل نقطة البيع',
 'CATCH | مرتجعات الفرع':'CATCH | المرتجعات','مرتجعات الفرع':'مرتجعات المبيعات','رمز الفرع':'المتجر',
 'ادارة الفروع':'المخزون والتشغيل','CATCH / BRANCH OPERATIONS':'CATCH / STORE OPERATIONS','الفرع الحالي':'المتجر الحالي',
 'ما في فرع فعال لهذا الحساب':'المتجر غير فعال لهذا الحساب',
 'اذا في فرع فعلي شغال، راجع تعيين حسابك من ادارة الفروع. فروع التجربة ما بتظهر هون.':'راجع صلاحية الحساب من ادارة المستخدمين.',
 'الفروع المتاحة':'المتجر','راجع حالة الفرع وطريقة التسعير.':'راجع حالة المتجر وطريقة التسعير.',
 'الفرع الفعال':'المتجر','فتح الفرع':'تحميل البيانات','مراجعة الفرع':'مراجعة المتجر',
 'استبدال جهاز في الفرع':'استبدال جهاز','تحديد ميزانية الفرع الشهرية (للمالك)':'تحديد الميزانية الشهرية (للمالك)',
 'نسخ رابط الفرع للعميل':'نسخ رابط البوابة للعميل',
 'بيانات الفروع التشغيلية المؤكدة فقط':'بيانات المتجر التشغيلية المؤكدة فقط',
 "الحساب ما عنده صلاحية دخول للفروع.":"الحساب ما عنده صلاحية دخول للمتجر.",
 "اختر فرعا واحدا لتقليل القراءات":"راجع صلاحيات المتجر",
 "حدد الفرع والفترة ثم حمل التقرير":"حدد الفترة ثم حمل التقرير",
 "تم عرض سجلات الفرع الفعلية.":"تم عرض سجلات المتجر الفعلية.",
 "تغير الفرع او الحساب اثناء القراءة":"تغير الحساب اثناء القراءة",
 "العملية غير مسموحة. تحقق من الصلاحيات والقواعد وحالة الفرع.":"العملية غير مسموحة. تحقق من الصلاحيات والقواعد وحالة المتجر.",
 "جاري قراءة رصيد الفرع والطلبات من الخادم...":"جاري قراءة الرصيد والطلبات من الخادم...",
 "عدد الفروع يتجاوز حد القراءة.":"عدد السجلات يتجاوز حد القراءة.",
 "لا توجد فروع فعالة ضمن صلاحيات الحساب.":"المتجر غير متاح ضمن صلاحيات الحساب.",
 "القواعد او صلاحية الفرع لا تسمح بهالعملية. ما تغيرت الذمم او المخزون.":"القواعد او صلاحية الحساب لا تسمح بهالعملية. ما تغيرت الذمم او المخزون.",
 "اختار الفرع والصنف او افتح طلب سابق.":"اختار الصنف او افتح طلب سابق.",
 "راجع الفرع والصنف.":"راجع الصنف.",
 "راجع رمز الفرع ومعرف الطلب.":"راجع معرف الطلب.",
 "راجع الفرع ورقم مرجع الخطة.":"راجع رقم مرجع الخطة.",
 "ما في مخزون فعلي محمل لهالفرع.":"ما في مخزون فعلي محمل للمتجر.",
 "عرض وتجهيز سلة فقط. الترحيل غير مفعل لهذا الفرع او الحساب.":"عرض وتجهيز سلة فقط. الترحيل غير مفعل لهذا الحساب.",
 "الفرع غير متاح.":"المتجر غير متاح.",
 "حسابك ما عنده صلاحية مخزون هالفرع.":"حسابك ما عنده صلاحية المخزون.",
 "المسودة غير مرتبطة بالحساب والفرع الحاليين.":"المسودة غير مرتبطة بالحساب الحالي.",
 "لا توجد فواتير مسجلة لهذا الفرع.":"لا توجد فواتير مسجلة.",
 "تعذر قراءة الفواتير لهذا الفرع.":"تعذر قراءة الفواتير.",
 "لم تتأكد الفاتورة. راجع نشر القواعد وتفعيل الفرع والسعر والتكلفة ثم حدث المخزون.":"لم تتأكد الفاتورة. راجع القواعد والسعر والتكلفة ثم حدث المخزون.",
 "ما في فرع فعلي فعال لهذا الحساب. الفرع التجريبي منفصل.":"المتجر غير فعال لهذا الحساب.",
 "اختر الفرع.":"راجع صلاحيات المتجر.",
 "العملية غير مسموحة. راجع القواعد والفرع والتسعير المستقل، ولا تعدل مستندات قديمة.":"العملية غير مسموحة. راجع القواعد والتسعير، ولا تعدل مستندات قديمة.",
 "راجع الفرع وSKU والكمية والتسعير والضريبة.":"راجع SKU والكمية والتسعير والضريبة.",
 "راجع رمز الفرع وSKU.":"راجع SKU.",
 "تم تفعيل تسجيل البيع للفرع.":"تم تفعيل تسجيل البيع.",
 "تم ايقاف تسجيل البيع للفرع.":"تم ايقاف تسجيل البيع.",
 "افتح فرعا مصرحا لك.":"افتح المتجر المصرح لك.",
 "رمز الفرع غير صالح.":"المتجر غير متاح.",
 "الفرع غير متاح لهذا الحساب.":"المتجر غير متاح لهذا الحساب.",
 "تم فتح الفرع.":"تم تحميل البيانات.",
 "هالشاشة للمالك او مدير الفرع المصرح.":"هالشاشة للمالك او المدير المصرح.",
 "حدد الفرع، ثم سجل تقييم الجهاز او افتح طلب سابق.":"سجل تقييم الجهاز او افتح طلب سابق.",
 "راجع الفرع ومعرف الطلب.":"راجع معرف الطلب.",
 "تغير الحساب او الفرع.":"تغير الحساب.",
 "رفض Firebase العملية. تحقق من الفرع وصلاحيات الصيانة ونشر قواعد CATCH.":"رفض Firebase العملية. تحقق من صلاحيات الصيانة ونشر قواعد CATCH.",
 "ادخل رمز فرع فعال.":"راجع صلاحية المتجر.",
 "اختر فرعا مصرحا.":"راجع صلاحية المتجر.",
 "الفرع غير فعال.":"المتجر غير فعال.",
 "رقم الاستلام غير موجود في هذا الفرع.":"رقم الاستلام غير موجود.",
 "قرارات الفرع حسب الصلاحية.":"قرارات المتجر حسب الصلاحية.",
 'Branch':'Store','BRANCH':'STORE','Branch POS':'Point of sale','Branch operations':'Store operations'
}));
export function singleStoreLabel(text){
 const base=String(text??''),s=base.trim();if(exact.has(s))return base.replace(s,exact.get(s));
 if(/^مخزون فرع .+$/.test(s))return base.replace(s,'مخزون المتجر');
 if(/^الفروع: .+$/.test(s))return base.replace(s,'المتجر الحالي');
 if(/^تم تحميل فرع .+$/.test(s))return base.replace(s,'تم تحميل بيانات المتجر');
 if(/^لا توجد صلاحية او فرع فعال لهذا التقرير$/.test(s))return base.replace(s,'تعذر فتح التقرير لهذا الحساب');
 // Exact static descriptions only, never transform freeform customer names or addresses.
 if(s.startsWith('تقرير من المعاملات المسجلة على الفرع،'))return base.replace('المعاملات المسجلة على الفرع','المعاملات المسجلة في المتجر');
 if(s.startsWith('لكل موظف جلسة واحدة في الفرع.'))return base.replace('في الفرع.','في المتجر.');
 return base;
}
export function applySingleStoreDisplay(doc=document){
 if(!SINGLE_BRANCH_MODE||!doc.body)return;
 const title=singleStoreLabel(doc.title);if(title!==doc.title)doc.title=title;
 const selector='h1,h2,h3,h4,header p,header small,header a,header span,header strong,label,button,legend,summary,dt,#assigned,.kicker,#status,#scope,#subtitle,.notice,[aria-live],[role="status"]';
 for(const e of doc.querySelectorAll(selector)){
  if(e.closest('td')||e.closest('[hidden]'))continue;
  // Text nodes only: never replace children, input values or business record content.
  const walker=doc.createTreeWalker(e,4);let n;
  while((n=walker.nextNode())){if(n.parentElement?.closest('select,input,textarea,script,style'))continue;const next=singleStoreLabel(n.nodeValue);if(next!==n.nodeValue)n.nodeValue=next;}
 }
 for(const t of doc.querySelectorAll('table')){
  const header=t.querySelector('thead tr')??(t.rows[0]?.querySelector('th')?t.rows[0]:null);if(!header)continue;
  const columns=[...header.cells].flatMap((c,i)=>{if(c.hasAttribute('data-single-store-column')||/^(?:الفرع|الفروع|رمز الفرع|Branch(?: ID| name)?|Branches)$/i.test(c.textContent.trim())){if(!c.hasAttribute('data-single-store-column'))c.setAttribute('data-single-store-column','');return [i];}return [];});
  if(!columns.length)continue;
  for(const row of t.rows){if([...row.cells].some(c=>c.colSpan>1))continue;for(const i of columns)if(row.cells[i]&&!row.cells[i].hidden)row.cells[i].hidden=true;}
 }
}
export function mountSingleStoreDisplay(doc=document){
 if(!SINGLE_BRANCH_MODE)return;
 const run=()=>applySingleStoreDisplay(doc);let pending=false;
 const schedule=()=>{if(pending)return;pending=true;requestAnimationFrame(()=>{pending=false;run();});};
 if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',schedule,{once:true});else schedule();
 new MutationObserver(schedule).observe(doc.documentElement,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['hidden']});
}
