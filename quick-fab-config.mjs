// Context actions never submit, approve, pay or post an operation: they open or focus existing controls.
export const CONTEXT_ACTIONS={
 'branch-sales':[['sale-search','بحث عن صنف','#search','focus','search'],['sale-receipts','عرض الفواتير','#load-receipts','click','receipt'],['sale-hold','تعليق السلة الحالية','#hold','click','pause'],['sale-resume','استرجاع سلة معلقة','#resume','click','play']],
 'branch-customers':[['customer-new','عميل جديد','#new','click','person'],['customer-search','بحث عن عميل','#search','focus','search'],['customer-edit','ملف العميل','#contact','focus','person']],
 'branch-repairs':[['repair-new','استلام جهاز للصيانة','#intake','focus','repair'],['repair-refresh','تحديث طلبات الصيانة','#refresh-intakes','click','refresh'],['repair-review','متابعة طلبات الصيانة','#request-filter','focus','receipt']],
 'branch-stock':[['stock-refresh','تحديث المخزون','#refresh-store','click','refresh'],['stock-approval','طلبات الاعتماد','#tab-approval','click','receipt']],
 'branch-stockcount':[['count-search','بحث الجرد','#search','focus','search'],['count-new','تسجيل جرد','#count-form','focus','box'],['count-refresh','تحديث الجرد','#refresh','click','refresh']],
 'branch-opening':[['opening-new','ادخال صنف ورصيد','#opening','focus','box']],
 'branch-returns':[['return-invoice','البحث عن فاتورة','#sale','focus','receipt'],['return-request','متابعة طلب مرتجع','#rid','focus','refresh']],
 'branch-purchases':[['purchase-draft','مسودة طلب شراء','#draft','focus','box'],['purchase-new','بند طلب شراء','#new-line','focus','box'],['purchase-refresh','تحديث المشتريات','#refresh','click','refresh']],
 'branch-tradein':[['tradein-new','تقييم جهاز مستعمل','#request','focus','phone'],['tradein-find','متابعة التقييم','#rid','focus','search']],
 'branch-exchange':[['exchange-find','فتح طلب استبدال','#request','focus','phone']],
 'branch-warranties':[['warranty-find','البحث عن فاتورة','#sale','focus','shield']],
 'branch-credit':[['credit-requests','متابعة الطلبات','#refresh','click','refresh'],['credit-find','فتح مرجع','#reference','focus','search']],
 'branch-credit-sale':[['credit-item','اختيار صنف للبيع بالاقساط','#sku','focus','receipt'],['credit-request','متابعة الطلب','#rid','focus','search']],
 'branch-payment':[['collect-plan','فتح خطة اقساط','#plan','focus','receipt']],
 'branch-finance':[['fin-period','اختيار فترة التقرير','#from','focus','calendar'],['fin-cash','الصندوق والجرد','[data-tab="cash"]','click','wallet'],['fin-approvals','الموافقات','[data-tab="approvals"]','click','receipt'],['fin-statement','ملخص السيولة','[data-tab="statements"]','click','chart'],['fin-reconcile','مطابقة الحسابات','#reconTab','click','receipt']],
 'branch-insights':[['insights-period','تغيير فترة التقرير','#from','focus','calendar'],['insights-export','تنزيل Excel','#export-xlsx','click','download']],
 'branch-admin':[['admin-users','الموظفون والصلاحيات','[data-tab="members"]','click','person'],['admin-audit','سجل الرقابة','[data-tab="audit"]','click','shield']],
 'branch-portal-admin':[['portal-client','فتح حساب عميل','#lookup','focus','person']],
};
export const LEGACY_ROUTES={dashboard:'branch-sales',sales:'branch-sales',products:'branch-stock',repairs:'branch-repairs',returns:'branch-returns',purchases:'branch-purchases',customers:'branch-customers',warranties:'branch-warranties',finance:'branch-finance',reports:'branch-insights',suppliers:'branch-purchases',movements:'branch-stock',audit:'branch-admin',settings:'branch-admin'};
export function allowedModules(profile,modules){if(profile?.active!==true)return [];if(profile.role==='owner')return modules;const grants=new Set(Array.isArray(profile.permissions)?profile.permissions:[]);if(!grants.has('branch.read')||!profile.branchIds?.includes('main'))return [];return modules.filter(x=>!x.owner&&(x.grants??[]).every(k=>grants.has(k))&&(!x.any||x.any.some(k=>grants.has(k))));}
export function normalizePrefs(x,ids){const unique=a=>[...new Set(Array.isArray(a)?a.filter(v=>ids.includes(v)):[])],pos=x?.position;return {order:[...new Set([...unique(x?.order),...ids])],hidden:unique(x?.hidden),contextual:x?.contextual!==false,frequent:x?.frequent!==false,position:pos&&['left','right'].includes(pos.side)&&Number.isFinite(pos.ratio)?{side:pos.side,ratio:Math.max(0,Math.min(1,pos.ratio))}:null};}
export function actionOrder(prefs,context,available,counts){const shown=prefs.order.filter(id=>available.includes(id)&&!prefs.hidden.includes(id));const safe=shown.length?shown:available.slice(0,1);const first=prefs.contextual?context.filter(id=>safe.includes(id)):[];const rest=safe.filter(id=>!first.includes(id));if(prefs.frequent)rest.sort((a,b)=>(counts.get(b)||0)-(counts.get(a)||0));return [...first,...rest];}
