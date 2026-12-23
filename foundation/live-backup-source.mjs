import {LIVE_MAX_BYTES,LIVE_MAX_DOCS,LIVE_READ_BUDGET,encodeValue,sizeOf,documentPathOk} from './live-backup-model.mjs';
const root='erp/catchmobile',branch=root+'/branches/main';
const groupCollections={
 sales:['salesReceipts','salesReceiptLines','saleCustomerLinks','returnIntents','approvedReturns','creditIntents','creditTermsProofs','installmentSchedules','installmentPayments','exchangeOffers','exchangeReversalIntents','exchangeReversals','exchangeRefundEvidence','tradeInIntents','tradeInReceiptsPrivate','posPriceQuotes','posDrafts','operationRequests','approvals'],
 inventory:['catalog','inventory','devices','priceLists','costVersions','openingRecords','physicalCountRequests','physicalCountMovements','physicalSerialCountRequests','stockCounts','movements','costs','wholesalePrices','wholesalePriceVersions','repairEligibleParts','costAdjustmentIntents','costAdjustmentMovements','landedReceiptVersions'],
 purchasing:['suppliers','purchaseDrafts','procOrderLines','procReceiveIntents','procPostedReceipts','procReturnIntents','procPostedReturns','supplierReceiptTerms','supplierPaymentIntents','supplierPaymentApprovals','supplierPaymentReceipts','supplierAllocatedPayments'],
 repairs:['repairIntakes','repairLifecycles','repairLifecycleQuotes','repairPartIntents','repairPartIssues','repairServiceWarranties','repairWarrantyClaims','repairTechnicianAssignments','repairTechnicianEvidence','repairCharges','repairPaymentIntents','repairPaymentReceipts','repairPaymentBalances'],
 finance:['cashSessions','expenseIntents','expenseReceipts','settlementIntents','settlementApprovals','settlementReceipts','tenderReconciliations','planningHeads','planningRevisions','payrollDrafts','payrollCashMovements','repairIncentiveClaims','repairIncentiveMonths'],
 customers:['crmContacts','portalAccess'],
 admin:['audit']
};
export const BACKUP_GROUPS=[
 ['sales','المبيعات والمرتجعات والاقساط'],
 ['inventory','المخزون والاصناف والتسعير'],
 ['purchasing','الموردون والمشتريات'],
 ['repairs','الصيانة والكفالات والصور الخاصة'],
 ['finance','المالية والصندوق والرواتب (حساس)'],
 ['customers','العملاء وربط البوابة (حساس)'],
 ['admin','الموظفون والرقابة والاعدادات (حساس)']
];
export const EXCLUSIONS=[
 'Firebase Authentication (حسابات Google وكلمات السر والرموز)، IAM، مفاتيح API الخاصة، اعدادات المشروع وقواعده والفهارس والنشر: ليست ضمن هذا الملف.',
 'الملفات الخارجية، اي خدمة تخزين اخرى، البيانات المحلية غير المرفوعة والنسخ التجريبية القديمة: ليست ضمن هذا الملف. لا تسحب مجموعات التشغيل للفروع الاخرى؛ الاعدادات المركزية قد تحتوي مراجع لفروع اخرى.',
 'تفضيلات المستخدمين الخاصة ومحتوى رسائل العميل وموافقات التواصل ومواعيد البوابة واقفال المواعيد ذات المعرفات غير المعروفة لا يتم سحبها جماعيا؛ استجابات عروض الصيانة المعروفة تحاول القراءة وفق قواعدها الحالية.',
 'المجموعات غير المذكورة او المضافة لاحقا والمستندات الفرعية ذات المعرفات المجهولة ليست مكتشفة تلقائيا؛ تفحص قائمة التغطية.',
 'القراءات متتابعة وليست لقطة لحظة واحدة. يفضل وقت توقف الادخال، والحدود المجانية وحالة الصلاحيات قد تمنع اكتمال النسخة.'
];
const validId=x=>typeof x==='string'&&x.length>0&&!x.includes('/')&&x!=='.'&&x!=='..';
const unique=xs=>[...new Set(xs.filter(x=>x&&documentPathOk(x)))].sort();
const planList=(group,path)=>({id:'list:'+path,group,path,kind:'list'});
const planKnown=(group,id,paths,note)=>({id:'known:'+id,group,paths:unique(paths),kind:'known',basis:note});
const salesLines=r=>r?.format==='spark-v3'?[r.a,r.b,r.c].filter(Boolean):r?.format==='spark-v2'?[r.a,r.b].filter(Boolean):r?[r]:[];
function initialTasks(selected){
 const tasks=[];
 for(const g of selected){
  for(const k of groupCollections[g]||[])tasks.push(planList(g,branch+'/'+k));
  if(g==='inventory')tasks.push(planList(g,root+'/centralPrices'));
  if(g==='finance'){
   tasks.push(planList(g,root+'/payrollProfiles'));
  }
  if(g==='admin'){
   tasks.push(planList(g,'members'),planList(g,root+'/audit'));
   tasks.push(planKnown(g,'store-settings',[branch,branch+'/settings/pos',branch+'/counters/pos',branch+'/releaseCapabilities/posThreeLines',branch+'/releaseCapabilities/posBasketAndReturn'],'مفاتيح اعدادات تشغيل معروفة'));
  }
 }
 return tasks;
}
function linkedTasks(selected,raw){
 const out=[],records=k=>raw.get(branch+'/'+k)||[],ids=k=>records(k).map(r=>r.id);
 const known=(g,label,paths,basis)=>{if(selected.includes(g))out.push(planKnown(g,label,paths,basis));};
 const sub=(col,id,...rest)=>validId(id)&&rest.every(validId)?[branch,col,id,...rest].join('/'):null;
 const sales=records('salesReceipts');
 known('sales','sale-return-balances',sales.flatMap(x=>salesLines(x.data).map(l=>sub('salesReceipts',x.id,'returnBalances',l.sku))),'من الاصناف الموجودة في الفواتير المقروءة فقط');
 known('sales','sale-warranties',sales.filter(x=>salesLines(x.data).some(l=>l.serial)).flatMap(x=>['entitlement','claim'].map(k=>sub('salesReceipts',x.id,'warranty',k))),'من فواتير الاجهزة المسلسلة المقروءة فقط');
 known('sales','installment-balances',ids('installmentSchedules').map(id=>sub('installmentBalances',id)),'من خطط الاقساط المقروءة فقط');
 known('sales','mixed-refund-balances',sales.filter(x=>['cash','card','cliq'].filter(k=>x.data.paid?.[k]>0).length>1).map(x=>sub('mixedRefundBalances',x.id)),'من فواتير الدفع المختلط المقروءة فقط');
 known('sales','refund-locks',ids('approvedReturns').map(id=>sub('refundDisbursementLocks',id)),'من المردودات المقروءة فقط');
 known('sales','exchange-payouts',ids('exchangeReversals').flatMap(id=>['cash','card','cliq'].map(method=>sub('exchangeReversals',id,'payouts',method))),'دفعات الاستبدال من المردودات المقروءة فقط');
 known('purchasing','purchase-received-balances',ids('procOrderLines').map(id=>sub('procReceivedBalances',id)),'من سطور الشراء المقروءة فقط');
 known('purchasing','purchase-returned-balances',ids('procPostedReceipts').map(id=>sub('procReturnedBalances',id)),'من سندات الاستلام المقروءة فقط');
 known('purchasing','supplier-paid-balances',ids('procPostedReceipts').map(id=>sub('supplierPaidBalances',id)),'من سندات الاستلام المقروءة فقط');
 known('repairs','repair-photos',ids('repairIntakes').flatMap(id=>['front','back','after'].map(slot=>sub('repairIntakes',id,'photos',slot))),'من الاستلامات المقروءة، الخانات الثلاث المعروفة فقط');
 known('repairs','repair-refund-authorizations',records('repairPaymentReceipts').filter(x=>!x.data.refundOf).map(x=>sub('repairRefundAuthorizations',x.id)),'من سندات القبض المقروءة فقط');
 known('repairs','repair-quote-responses',records('repairLifecycleQuotes').map(x=>sub('portalUsers',x.data.customerUid,'quoteResponses',x.id)),'ردود عروض الصيانة المعروفة فقط؛ قد ترفض قواعد خصوصية البوابة قراءة المالك');
 if(selected.includes('repairs'))for(const id of ids('repairLifecycles'))if(validId(id))out.push(planList('repairs',sub('repairLifecycles',id,'events')));
 known('finance','cash-session-heads',[...new Set(records('cashSessions').map(x=>x.data.actor))].map(id=>sub('cashSessionHeads',id)),'من الجلسات المقروءة فقط');
 known('finance','payroll-month-locks',records('payrollDrafts').map(x=>validId(x.data.employee)&&validId(x.data.month)?root+'/payrollMonthLocks/'+x.data.employee+'_'+x.data.month:null),'مفاتيح الرواتب المحتملة؛ لا يضمن اكتشاف كل الاقفال');
 // For get-only IMEI registry, derive only known device IDs. Registry can hold former/other branch devices not discoverable here.
 known('inventory','cost-expense-locks',records('costAdjustmentMovements').filter(x=>validId(x.data.expenseId)).map(x=>sub('costExpenseLocks',x.data.expenseId)),'من حركات التكلفة المقروءة فقط');
 known('inventory','landed-receipt-locks',records('costAdjustmentMovements').filter(x=>x.data.kind==='freight'&&validId(x.data.sourceId)).map(x=>sub('landedReceiptLocks',x.data.sourceId)),'من حركات مصروفات الاستلام المقروءة فقط');
 known('inventory','imei-registry',ids('devices').filter(x=>/^\d{15}$/.test(x)).map(x=>root+'/imeiRegistry/'+x),'من ارقام الاجهزة المقروءة فقط');
 return out;
}
const denied=e=>e?.code==='permission-denied'||e?.code==='firestore/permission-denied';
const errorLabel=e=>denied(e)?'الصلاحية الحالية لا تسمح بالقراءة.':e?.code==='resource-exhausted'?'حد استخدام Firebase او التخزين.':'تعذر اكمال قراءة المصدر.';
/** Adapter read-only contract: list(path,afterId,pageSize) returns ordered [{id,data}], get(path) returns {id,data} or null. */
export async function captureLiveSnapshot({selected,adapter,types={},check=()=>{},progress=()=>{},readBudget=LIVE_READ_BUDGET,maxDocs=LIVE_MAX_DOCS,maxBytes=LIVE_MAX_BYTES}){
 const groups=BACKUP_GROUPS.map(x=>x[0]);selected=[...new Set(selected)];if(!selected.length||selected.some(k=>!groups.includes(k)))throw Error('اختر نطاق النسخة.');
 if(!Number.isInteger(readBudget)||readBudget<1||readBudget>LIVE_READ_BUDGET||maxDocs<1||maxDocs>LIVE_MAX_DOCS||maxBytes<1000||maxBytes>LIVE_MAX_BYTES)throw Error('حدود النسخة غير صالحة.');
 const snapshot={schema:1,project:'catch-262b5',branch:'main',selected,startedAt:new Date().toISOString(),endedAt:'',coverage:[],records:[],exclusions:EXCLUSIONS};
 const raw=new Map(),seen=new Set();let reads=0,bytes=0,stop=false;
 const record=(scope,path,data)=>{
  if(seen.has(path))throw Error('تكرار مسار مستند.');
  let value;try{value=encodeValue(data,types);}catch{scope.note+=' | سجل ذو نوع غير مدعوم لم يحفظ.';return false;}
  const row={scope:scope.id,path,value},n=sizeOf(row);
  if(snapshot.records.length>=maxDocs||bytes+n>maxBytes-500000){stop=true;scope.note+=' | بلغ حد حجم او عدد السجلات.';return false;}
  snapshot.records.push(row);scope.count++;bytes+=n;seen.add(path);return true;
 };
 async function perform(task){
  const scope={id:task.id,group:task.group,kind:task.kind,path:task.path??'',...(task.kind==='known'?{paths:task.paths}:{}),expected:task.kind==='known'?task.paths.length:0,count:0,missing:0,status:'skipped',note:task.basis??''};
  snapshot.coverage.push(scope);check();
  if(stop||reads>=readBudget){scope.note+=' | لم يقرأ، بلغ حد النسخة.';return;}
  let partial=false;const add=(path,data)=>{const ok=record(scope,path,data);if(!ok)partial=true;return ok;};
  try{
   if(task.kind==='list'){
    const rows=[];let cursor=null,done=false;
    while(!done&&!stop&&reads<readBudget){
     check();const limit=Math.min(80,readBudget-reads),page=await adapter.list(task.path,cursor,limit);check();
     if(!Array.isArray(page)||page.length>limit)throw Error('استجابة قراءة غير صالحة.');
     reads+=Math.max(1,page.length);scope.expected+=page.length;
     for(const r of page){
      if(!validId(r.id)||cursor!==null&&r.id===cursor)throw Error('معرف مستند غير صالح.');
      if(add(task.path+'/'+r.id,r.data))rows.push(r);if(stop)break;
     }
     raw.set(task.path,rows);
     if(page.length<limit)done=true;else {const next=page.at(-1)?.id;if(!next||next===cursor)throw Error('تعذر متابعة المجموعة.');cursor=next;}
     progress({reads,count:snapshot.records.length,scope:task.path});
    }
    scope.status=done&&!partial?'complete':'partial';if(!done)scope.note+=' | لم تكتمل المجموعة بسبب حدود النسخة.';
   }else{
    let failed=0,checked=0;
    for(const path of task.paths){
     if(stop||reads>=readBudget){partial=true;break;}
     check();reads++;checked++;
     try{const r=await adapter.get(path);check();if(!r)scope.missing++;else add(path,r.data);}
     catch(e){check();failed++;partial=true;}
     progress({reads,count:snapshot.records.length,scope:task.id});
    }
    scope.status=partial?(failed===checked&&checked>0&&scope.count===0?'unavailable':'partial'):'known';
    if(failed)scope.note+=' | '+failed+' مفتاح تعذر قراءته.';
    if(checked!==scope.expected)scope.note+=' | لم تقرأ كل المفاتيح بسبب الحدود.';
   }
  }catch(e){check();scope.status=scope.count?'partial':'unavailable';scope.note+=' | '+errorLabel(e);}
 }
 for(const task of initialTasks(selected))await perform(task);
 for(const task of linkedTasks(selected,raw))await perform(task);
 snapshot.endedAt=new Date().toISOString();
 if(sizeOf(snapshot)>maxBytes)throw Error('حجم بيان التغطية يتجاوز الحد؛ اختر مجموعة اقل.');
 check();return snapshot;
}
