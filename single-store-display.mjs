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
 'Branch':'Store','BRANCH':'STORE','Branch POS':'Point of sale','Branch operations':'Store operations'
}));
export function singleStoreLabel(text){
 const base=String(text??''),s=base.trim();if(exact.has(s))return base.replace(s,exact.get(s));
 if(/^مخزون فرع .+$/.test(s))return base.replace(s,'مخزون المتجر');
 if(/^تم تحميل فرع .+$/.test(s))return base.replace(s,'تم تحميل بيانات المتجر');
 if(/^لا توجد صلاحية او فرع فعال لهذا التقرير$/.test(s))return base.replace(s,'تعذر فتح التقرير لهذا الحساب');
 // Exact static descriptions only, never transform freeform customer names or addresses.
 if(s.startsWith('تقرير من المعاملات المسجلة على الفرع،'))return base.replace('المعاملات المسجلة على الفرع','المعاملات المسجلة في المتجر');
 if(s.startsWith('لكل موظف جلسة واحدة في الفرع.'))return base.replace('في الفرع.','في المتجر.');
 return base;
}
export function applySingleStoreDisplay(doc=document){
 if(!SINGLE_BRANCH_MODE||!doc.body)return;
 doc.title=singleStoreLabel(doc.title);
 const selector='h1,h2,h3,h4,header p,header small,header a,header span,header strong,label,button,#status,#scope,#subtitle,.notice,[role="status"]';
 for(const e of doc.querySelectorAll(selector)){
  if(e.matches('button')&&e.closest('td'))continue;
  // Text nodes only: never replace children, input values or business record content.
  const walker=doc.createTreeWalker(e,4);let n;
  while((n=walker.nextNode())){if(n.parentElement?.closest('select,input,textarea,script,style'))continue;const next=singleStoreLabel(n.nodeValue);if(next!==n.nodeValue)n.nodeValue=next;}
 }
 for(const t of doc.querySelectorAll('table')){
  const header=t.querySelector('thead tr');if(!header)continue;
  const columns=[...header.cells].flatMap((c,i)=>['الفرع','Branch'].includes(c.textContent.trim())?[i]:[]);
  if(!columns.length)continue;
  for(const row of t.rows){if([...row.cells].some(c=>c.colSpan>1))continue;for(const i of columns)if(row.cells[i])row.cells[i].hidden=true;}
 }
}
export function mountSingleStoreDisplay(doc=document){
 if(!SINGLE_BRANCH_MODE)return;
 const run=()=>applySingleStoreDisplay(doc);let pending=false;
 const schedule=()=>{if(pending)return;pending=true;requestAnimationFrame(()=>{pending=false;run();});};
 if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',schedule,{once:true});else schedule();
 new MutationObserver(schedule).observe(doc.documentElement,{childList:true,subtree:true,characterData:true});
}
