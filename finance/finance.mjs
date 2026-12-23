import {bindSourceAudit} from './source-audit-ui.mjs?v=accountaudit1';
import {exchangeCoverage,dayBounds} from './exchange-coverage.mjs';
import {SINGLE_BRANCH_MODE,STORE_BRANCH_ID,visibleStoreRows,bindStoreField,verifyStoreBranch,storeRoleLabel} from '../single-branch.mjs?v=single1';
import {repairReceivablesAsOf} from './repair-finance-model.mjs?v=repairrefund1';
import {bindRepairFinance} from './repair-finance.mjs?v=repairrefund1';
import {bindPlanning} from './planning.mjs?v=product-landed1';
import {registeredTax} from './tax-evidence.mjs?v=basket3';
import {bindReconciliation} from './reconciliation.mjs?v=repairrefund1';
import {bindPayroll} from './payroll.mjs?v=accountaudit1';
import {receivableAsOf,payableAsOf,periodStatement} from './statements.mjs?v=repairrefund1';
import {bindSettlements} from './settlements.mjs';
import {bindSupplier} from './supplier-payments.mjs?v=allocation1';
import {bindCash} from './cash.mjs?v=repairrefund1';
import {exportXlsx} from '../exports/xlsx.mjs';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,onAuthStateChanged,signOut} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {getFirestore,doc,collection,getDocFromServer,getDocsFromServer,query,where,limit,addDoc,runTransaction,serverTimestamp,Timestamp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {requestExpense,postExpense,expenseCategories,expenseMethods} from './expenses.mjs';
import {project,localDay,dayOf,accounts,csvCell} from './model.mjs?v=repairrefund1';
const app=initializeApp({apiKey:'AIzaSyAkLxyX9UOCk7AwwMdGiZ8ITiR_rKrFfmA',authDomain:'catch-262b5.firebaseapp.com',projectId:'catch-262b5',appId:'1:596446097181:web:d54fac69ddafa0d9273bf4'}),auth=getAuth(app),db=getFirestore(app);
const $=id=>document.getElementById(id),root=['erp','catchmobile'],D=(...p)=>doc(db,...root,...p),C=(...p)=>collection(db,...root,...p),B=(b,...p)=>D('branches',b,...p),BC=(b,...p)=>C('branches',b,...p);
const money=n=>n==null?'غير متاح':new Intl.NumberFormat('en-JO',{minimumFractionDigits:3,maximumFractionDigits:3}).format(n/1000)+' JOD';
const say=t=>$('status').textContent=t, el=(t,text)=>{const e=document.createElement(t);e.textContent=text;return e;};
const owner=()=>member?.role==='owner',has=x=>owner()||member?.permissions?.includes(x)===true;
const today=localDay(new Date());$('from').value=today.slice(0,8)+'01';$('to').value=today;
let user=null,member=null,epoch=0,reportContext=null,taxReport=null,report=null,busy=false,agingReport=null,statementReport=null;
const repairFinance=bindRepairFinance({db,identity:()=>({uid:user?.uid,b:$('branch').value}),can:p=>p==='repairfinance.review'?(owner()||(['branch_manager','accountant'].includes(member?.role)&&has('finance.read'))):has(p),run:work,notify:say});
const drawer=bindCash({db,identity:()=>({uid:user?.uid,b:$('branch').value}),can:p=>p==='reviewCash'?(owner()||(member?.role==='branch_manager'&&has('finance.read'))):has(p),run:work,notify:say});
const supplier=bindSupplier({db,identity:()=>({uid:user?.uid,b:$('branch').value}),can:p=>p==='reviewSupplier'?owner():has(p),run:work,notify:say});
const settlement=bindSettlements({db,identity:()=>({uid:user?.uid,b:$('branch').value}),can:p=>p==='reviewSettlement'?owner():has(p),run:work,notify:say});
const payroll=bindPayroll({db,identity:()=>({uid:user?.uid,b:$('branch').value}),can:p=>p==='payroll.owner'?owner():p==='payroll.view'?(owner()||(member?.role==='accountant'&&has('finance.read')&&has('payroll.review'))):false,run:work,notify:say});
const recon=bindReconciliation({db,context:()=>({uid:user?.uid,b:$('branch').value,from:$('from').value,to:$('to').value,epoch}),report:()=>reportContext,can:p=>p==='recon.read'?(has('finance.read')&&has('sales.read')&&has('purchase.read')&&has('cost.read')):p==='recon.write'?(has('finance.read')&&has('finance.write')&&has('sales.read')&&has('purchase.read')&&has('cost.read')):p==='recon.review'?(owner()||(member?.role==='accountant'&&has('finance.read')&&has('sales.read')&&has('purchase.read')&&has('cost.read'))):false,run:work,notify:say,loadReport:load});
const planning=bindPlanning({db,context:()=>({uid:user?.uid,b:$('branch').value,from:$('from').value,to:$('to').value,epoch}),can:p=>p==='planning.owner'?owner():(has('finance.read')&&has('sales.read')&&has('cost.read')&&has('profit.read')),run:work,readPeriod:(a,b)=>readPeriod(store(),a,b),notify:say,table});
const sourceAudit=bindSourceAudit({table,allowed:()=>has('finance.read')&&has('sales.read'),context:()=>({uid:user?.uid,b:$('branch').value,from:$('from').value,to:$('to').value,epoch})});
const store=()=>({uid:user?.uid,b:$('branch').value,revision:epoch});
const valid=t=>t.uid===user?.uid&&t.b===$('branch').value&&t.revision===epoch;
function clear(){sourceAudit.reset();delete $('reqRows').dataset.fabPending;report=null;reportContext=null;taxReport=null;$('taxExport').disabled=true;agingReport=null;statementReport=null;$('agingExport').disabled=true;$('statementExport').disabled=true;for(const id of ['taxSummary','taxRows','taxIssues','statementProfit','statementTender','statementCoverage','agedDetails','repairAgedRows','payableRows','payableDetails','kpis','coverage','issues','journalRows','balance','agedRows','reqRows','supplierRows','supplierDetails'])$(id).replaceChildren();$('csv').disabled=true;$('xlsx').disabled=true;}
function table(parent,headers,rows){
 parent.replaceChildren();if(!rows.length){parent.append(el('p','لا توجد سجلات مطابقة.'));return;}
 const wrap=el('div','');wrap.className='finance-table';const t=el('table',''),head=el('thead',''),hr=el('tr',''),body=el('tbody','');
 hr.append(...headers.map(h=>el('th',h)));head.append(hr);
 for(const row of rows){const r=el('tr','');r.append(...row.map(v=>el('td',v??'')));body.append(r);}
 t.append(head,body);wrap.append(t);parent.append(wrap);
}
function journal(){if(!report)return;const q=$('search').value.trim().toLowerCase();
 table($('journalRows'),['التاريخ','المرجع','الحساب','مدين','دائن'],report.entries.flatMap(e=>e.rows.map(r=>[e.date,e.source,accounts[r.account],r.debit?money(r.debit):'',r.credit?money(r.credit):''])).filter(r=>r.join(' ').toLowerCase().includes(q)));
 if(settlement.allowed()&&has('finance.write'))for(const r of $('journalRows').querySelectorAll('tbody tr')){const c=r.cells[1],id=c.textContent;if(!id.startsWith('RETURN/'))continue;const b=el('button',id);b.type='button';b.title='فتح تسوية المردود';b.onclick=()=>{document.querySelector('[data-tab=settlement]').click();$('settlementReturnId').value=id.slice(7);$('settlementReturnId').dispatchEvent(new Event('input'));};c.replaceChildren(b);}
}
function show(result,coverage){
 report=result; const s=result.summary;
 const rows=[['فواتير الفترة',s.invoiceCount],['اجمالي الفواتير شامل الضريبة',money(s.sales)],['المردودات المسجلة',money(s.returns)],['صافي المبيعات قبل الضريبة',money(s.net)],['نقد الفواتير',money(s.cash)],['بطاقات الفواتير',money(s.card)],['CliQ الفواتير',money(s.cliq)],['ذمم جديدة',money(s.credit)],['تحصيل اقساط',money(s.collected)],['مردودات الفترة (قبل التسوية)',money(s.refundsToReconcile)],['صرف مردودات موثق',money(s.refundPaid)],['تحويلات موثقة',money(s.transferred)],['قيمة الاستبدال العينية المقبوضة',money(s.trade)],['الغاء الاستبدال (قيمة الفاتورة)',money(s.exchangeReversed)],['رد الجهاز العيني للعميل',money(s.exchangeTradeReturned)],['فرق الاستبدال المستحق الرد',money(s.exchangeRefundDue)],['فرق الاستبدال المردود فعليا',money(s.exchangeRefundPaid)],['مصروفات مسجلة ومدفوعة',money(s.expenses)],['مدفوعات الموردين',money(s.supplierPaid)],['صافي رواتب مدفوعة',money(s.payrollPaid)],['مقابل صيانة موثق (دون فصل الضريبة)',money(s.repairBilled)],['قبض صيانة موثق',money(s.repairCollected)],['بدل كفالة مصروف',money(s.repairRefunded)]];
 if(has('cost.read'))rows.push(['تكلفة المبيعات المتاحة',money(s.cogs)],['تكلفة المردود الصالح المتاحة',money(s.returnedCost)]);if(has('cost.read')&&has('profit.read'))rows.push(['مجمل الربح من البيع',money(s.gross)]);if(has('cost.read')&&has('purchase.read'))rows.push(['مشتريات مستلمة',money(s.purchase)],['مردودات مشتريات',money(s.purchaseReturns)]);
 for(const [a,b] of rows){const d=el('div','');d.className='finance-kpi';d.append(el('span',a),el('strong',b));$('kpis').append(d);}
 $('coverage').replaceChildren(...coverage.map(t=>el('li',t)));
 $('issues').replaceChildren(...(result.issues.length?result.issues:['لا توجد استثناءات في المصادر المقروءة.']).map(t=>el('li',t)));
 table($('balance'),['الحساب','مدين','دائن','صافي مدين (سالب = دائن)'],Object.entries(result.totals).map(([k,r])=>[accounts[k],money(r.debit),money(r.credit),money(r.debit-r.credit)]));
 journal();$('csv').disabled=false;$('xlsx').disabled=false;
 showStatement(result);
}
const loadRows=async(b,name,from,to)=>{
 // UTC guard band; actual date selection is performed using Asia/Amman calendar day.
 const low=Timestamp.fromMillis(Date.parse(from)-86400000),high=Timestamp.fromMillis(Date.parse(to)+172800000);
 const snap=await getDocsFromServer(query(BC(b,name),where('at','>=',low),where('at','<',high),limit(501)));
 if(snap.size>500)throw Error('الفترة تتجاوز 500 سجل في '+name+'؛ اختر فترة اقصر لتجنب تقرير ناقص.');
 return snap.docs.map(x=>({...x.data(),id:x.id})).filter(d=>dayOf(d.at)>=from&&dayOf(d.at)<=to);
};
async function mapConcurrent(keys,fn){const out=new Map();for(let i=0;i<keys.length;i+=12){const chunk=keys.slice(i,i+12);const vals=await Promise.allSettled(chunk.map(fn));vals.forEach((r,j)=>{if(r.status==='fulfilled'&&r.value!==undefined)out.set(chunk[j],r.value);});}return out;}
async function load(){
 const t=store(),from=$('from').value,to=$('to').value,b=t.b;
 clear(); if(!b||!from||!to||from>to)throw Error('حدد الفترة بشكل صحيح.');
 if(!has('finance.read')||!has('sales.read')){say('عرض التقرير يحتاج صلاحيات المالية والمبيعات.');return;}
 say('جاري قراءة السجلات التشغيلية من الخادم...');
 const x=await readPeriod(t,from,to);if(!valid(t))return;
 supplierReport(x.readProc?x.purchases:null,x.readProc?x.purchaseReturns:null,x.supplierPayments);
 reportContext={b,from,to,data:x.data};show(x.data,x.coverage);showTax(registeredTax(x.sales,x.returns,x.originals,x.exchange.reversals,x.exchange.issues));try{sourceAudit.show(x.data,x.auditSources);}catch(e){sourceAudit.fail(e);}say('تم عرض سجلات الفرع الفعلية.');
}
async function readPeriod(t,from,to){
 const b=t.b;if(!b||!from||!to||from>to||!has('finance.read')||!has('sales.read'))throw Error('الفترة او الصلاحية غير صالحة.');
 const [sales,returns]=await Promise.all([loadRows(b,'salesReceipts',from,to),loadRows(b,'approvedReturns',from,to)]);
 const [expenses,collections,settlements,payrollPayments,repairCharges,repairPayments]=await Promise.all(['expenseReceipts','installmentPayments','settlementReceipts','payrollCashMovements','repairCharges','repairPaymentReceipts'].map(k=>loadRows(b,k,from,to).catch(e=>{if(e.code==='permission-denied')return null;throw e;})));
 const originals=new Map(sales.map(s=>[s.id,s]));
 const [low,high]=dayBounds(from,to);
 const exchange=await exchangeCoverage({low,high,
  readParents:async h=>{const q=await getDocsFromServer(query(BC(b,'exchangeReversals'),where('at','<',Timestamp.fromMillis(h)),limit(501)));return q.docs.map(d=>({...d.data(),id:d.id}));},
  readPayout:async(id,method)=>(await getDocFromServer(B(b,'exchangeReversals',id,'payouts',method))).data(),
  readOriginal:async id=>originals.get(id)??(await getDocFromServer(B(b,'salesReceipts',id))).data()});
 for(const [id,s] of exchange.originals)originals.set(id,s);
 const missing=[...new Set(returns.map(r=>r.saleId).filter(id=>!originals.has(id)))];
 for(const [id,d] of await mapConcurrent(missing,async id=>(await getDocFromServer(B(b,'salesReceipts',id))).data()))originals.set(id,{...d,id});
 const costAllowed=has('cost.read'),readProc=costAllowed&&has('purchase.read'),readRepair=costAllowed&&has('repair.read');
 const [purchases,purchaseReturns,parts,opened,supplierPayments]=await Promise.all([readProc?loadRows(b,'procPostedReceipts',from,to):[],readProc?loadRows(b,'procPostedReturns',from,to):[],readRepair?loadRows(b,'repairPartIssues',from,to):[],owner()?loadRows(b,'openingRecords',from,to):[],readProc?loadRows(b,'supplierPaymentReceipts',from,to).catch(e=>{if(e.code==='permission-denied')return null;throw e;}):null]);
 const refs=costAllowed?[...new Set([...sales.flatMap(s=>s.format==='spark-v3'?[s.a?.costVersion,s.b?.costVersion,s.c?.costVersion]:s.format==='spark-v2'?[s.a?.costVersion,s.b?.costVersion]:[s.costVersion]),...returns.map(r=>r.costVersion),...exchange.reversals.map(r=>r.costVersion),...parts.map(p=>p.costVersion)].filter(x=>typeof x==='string'&&x))]:[];
 const costs=await mapConcurrent(refs,async id=>(await getDocFromServer(B(b,'costVersions',id))).data());
 if(!valid(t))throw Error('تغير الفرع او الحساب اثناء القراءة');
 const coverage=['الفترة حسب توقيت عمان. عدد السجلات: فواتير '+sales.length+'، مردودات '+returns.length+'.','يشمل دفعات الفواتير وتحويلات التحصيل الموثقة المتاحة، لا يشمل تسوية البنك او المصروفات غير المثبتة.','المردود غير الصالح لا يرجع تكلفة للمخزون.','القيود لا ترحل تلقائيا؛ المستندات غير المغطاة لا تعتبر صفرا.'];
 coverage.push(settlements===null?'مصدر سندات الصرف والتحويل غير متاح.':'سندات صرف وتحويل موثقة: '+settlements.length+' (حركة الفترة، لا تمثل رصيد البنك).');
 coverage.push(collections===null?'مصدر التحصيل غير متاح.':'تحصيلات اقساط: '+collections.length+' سند محفوظ.');
 coverage.push(payrollPayments===null?'مصدر الرواتب المدفوعة غير متاح.':'صافي رواتب مدفوعة: '+payrollPayments.length+' سند؛ لا يشمل استحقاقات غير مدفوعة.');
 coverage.push(expenses===null?'مصدر المصاريف غير متاح؛ لا يعرض صفر على انه رصيد.':'مصروفات مدفوعة: '+expenses.length+' سند مستقل معتمد.');
 coverage.push(readProc?'المشتريات: '+purchases.length+' استلام، '+purchaseReturns.length+' مردود. دفعات الموردين الموثقة في مصدر مستقل.':'مصادر المشتريات لا تدخل التقرير لصلاحية الحساب.');
 coverage.push(readRepair?'صرف الصيانة: '+parts.length+' حركة تكلفة مواد، منفصل عن المقابل.':'تكاليف قطع الصيانة غير متاحة للحساب.');
 coverage.push(repairCharges===null||repairPayments===null?'مصدر المقابل والقبض للصيانة غير مكتمل؛ لا يعتبر صفرا.':'مقابل صيانة موثق: '+repairCharges.length+'، حركات قبض وصرف: '+repairPayments.length+' سند. لم تفصل الضريبة ولا يحتسب في صافي مبيعات الاجهزة.');
 coverage.push(costAllowed?'تكاليف البيع من مراجع التكلفة الثابتة.':'تكاليف وارباح غير متاحة لهذا الحساب.');
 coverage.push('الغاء استبدال في الفترة: '+exchange.reversals.length+'؛ رد فرق فعلي: '+exchange.payouts.length+' سند (بما فيها استبدالات من فترات سابقة).');
 const data=project({sales,returns,exchangeReversals:exchange.reversals,exchangeParents:exchange.parents,exchangePayouts:exchange.payouts,exchangeIssues:exchange.issues,expenses,collections,purchases,purchaseReturns,supplierPayments,settlements,payrollPayments,repairCharges,repairPayments,parts,opened,costs,originals,costAllowed});const auditSources={sales,returns,expenses,collections,settlements,payrollPayments,repairCharges,repairPayments,purchases:readProc?purchases:null,purchaseReturns:readProc?purchaseReturns:null,parts:readRepair?parts:null,opened:owner()?opened:null,supplierPayments,exchangeReversals:exchange.reversals,exchangePayouts:exchange.payouts,costAllowed,costs};return {data,coverage,sales,returns,exchange,originals,purchases,purchaseReturns,supplierPayments,readProc,auditSources};
}
const taxLabels={sale:'بيع',return:'مردود',exchange_reversal:'الغاء استبدال'};
function taxFilter(){if(!taxReport)return;const q=$('taxSearch').value.trim().toLowerCase();table($('taxRows'),['التاريخ','النوع','رقم الفاتورة','معرف المستند','الصنف','الكمية','قبل الضريبة','الضريبة المسجلة','شامل الضريبة'],taxReport.rows.filter(r=>[r.number,r.sku,r.id].join(' ').toLowerCase().includes(q)).map(r=>[r.date,taxLabels[r.kind],r.number,r.id,r.sku,r.qty,money(r.base),money(r.tax),money(r.total)]));}
function showTax(x){
 taxReport=x;
 $('taxSummary').replaceChildren();
 if(x.totals)table($('taxSummary'),['صافي قبل الضريبة','صافي ضريبة البيع والمردود المسجلة','شامل الضريبة'],[[money(x.totals.base),money(x.totals.tax),money(x.totals.total)]]);
 else $('taxSummary').append(el('p','التغطية ناقصة: يوجد '+x.issues.length+' مستند غير مكتمل. لا يعرض اجمالي غير موثوق.'));
 $('taxIssues').replaceChildren(...(x.issues.length?x.issues:['لا توجد استثناءات في الفواتير المقروءة.']).map(q=>el('li',q)));taxFilter();$('taxExport').disabled=false;
}
$('taxSearch').oninput=taxFilter;
$('taxExport').onclick=()=>{if(!taxReport)return;const x=taxReport,base=[$('branch').value,$('from').value,$('to').value],status=x.issues.length?'Partial / incomplete':'Recorded sales tax only',rows=x.rows.map(r=>[...base,status,r.date,taxLabels[r.kind],r.number,r.id,r.sku,r.qty,r.base/1000,r.tax/1000,r.total/1000]);if(x.totals)rows.unshift([...base,status,'','TOTAL','','','',null,x.totals.base/1000,x.totals.tax/1000,x.totals.total/1000]);else rows.push(...x.issues.map(i=>[...base,'Missing source','','EXCEPTION','',i]));exportXlsx('CATCH-recorded-sales-tax-'+$('to').value,'Recorded tax',['Branch','From','To','Coverage','Transaction date','Type','Invoice','Document','Item','Quantity','Base JOD','Tax JOD','Total JOD'],rows,{moneyColumns:[10,11,12]});};
function showStatement(result){
 const x=periodStatement(result,has('cost.read')&&has('profit.read'));statementReport=x;
 table($('statementProfit'),['البند','القيمة JOD'],[['صافي مبيعات قبل الضريبة',money(x.netSales)],['صافي تكلفة البيع',money(x.cost)],['مجمل ربح البيع',money(x.margin)],['مصروفات تشغيلية موثقة',money(x.expenses)],['صافي رواتب مدفوعة (منفصل)',money(x.payrollPaid)],['مساهمة البيع بعد المصروف المسجل',money(x.contribution)]]);
 $('statementCoverage').textContent=x.cashCoverage?'الحركات المسجلة في المصادر المشمولة فقط؛ ليست رصيد افتتاح او اغلاق البنك او كشفه.':'تغطية غير مكتملة: الارقام ادناه حركة المصادر المقروءة فقط، وليست كامل السيولة.';
 if(x.capitalizedCostUnreconciled)$('statementCoverage').textContent+=' احتساب المساهمة بعد المصروف غير متاح: توجد تكلفة تجهيز محملة من مصروف سابق ولم تتم تسويتها محاسبيا.';
 table($('statementTender'),['وسيلة التسوية','داخل موثق','خارج موثق','صافي الحركة الموثقة'],x.tender.map(r=>[accounts[r.account],money(r.inflow),money(r.outflow),money(r.net)]));$('statementExport').disabled=false;
}
async function through(b,name,date){
 const high=Timestamp.fromMillis(Date.parse(date)+172800000);
 const snap=await getDocsFromServer(query(BC(b,name),where('at','<',high),limit(1001)));
 if(snap.size>1000)throw Error('مصدر '+name+' يتجاوز الحد الآمن للقراءة؛ لا يعرض رصيد ناقص.');
 return snap.docs.map(d=>({...d.data(),id:d.id})).filter(d=>dayOf(d.at)<=date);
}
const arKeys=['principal','paid','outstanding','current','days30','days60','days90','over90','cancelled'],apKeys=['received','returned','paid','owing','credit','current','days30','days60','days90','over90','unknownDue'];
const arLabels=['اصل الذمة','مدفوع','متبقي','غير مستحق','1-30 يوم','31-60 يوم','61-90 يوم','+90 يوم','ملغى بالارجاع'],apLabels=['استلام','مردود','مدفوع','متبقي','رصيد لصالحنا','غير متاخر','1-30 يوم','31-60 يوم','61-90 يوم','+90 يوم','استحقاق غير محدد'];
async function loadAging(){
 const t=store(),date=$('to').value;if(!t.b||!date||date>today)throw Error('حدد تاريخا حتى اليوم.');
 if(!has('finance.read'))throw Error('صلاحية المالية مطلوبة.');
 agingReport=null;$('agingExport').disabled=true;
 for(const k of ['agedRows','agedDetails','repairAgedRows','payableRows','payableDetails'])$(k).replaceChildren();
 const ar=has('customer.read')?Promise.all(['installmentSchedules','installmentPayments','approvedReturns'].map(k=>through(t.b,k,date))).then(([p,x,r])=>receivableAsOf(p,x,date,r)):Promise.reject(Error('صلاحية العملاء مطلوبة'));
 const ap=has('purchase.read')&&has('cost.read')?Promise.all(['procPostedReceipts','procPostedReturns','supplierPaymentReceipts','supplierReceiptTerms'].map(k=>through(t.b,k,date))).then(([r,x,y,z])=>payableAsOf(r,x,y,date,z)):Promise.reject(Error('صلاحية المشتريات والتكلفة مطلوبة'));
 const repair=Promise.all(['repairCharges','repairPaymentReceipts'].map(k=>through(t.b,k,date))).then(([r,p])=>repairReceivablesAsOf(r,p,date,dayOf));
 say('جاري احتساب الارصدة حتى '+date);
 const [a,b,g]=await Promise.allSettled([ar,ap,repair]);if(!valid(t))return;
 const render=(r,head,detail,keys,labels,groupKey,detailCols)=>{
  if(r.status==='rejected'){$(head).textContent='غير متاح: '+(r.reason?.code==='permission-denied'?'صلاحية المصدر غير متاحة':r.reason?.message??'تعذر القراءة');return null;}
  const x=r.value;table($(head),[groupKey==='customer'?'العميل':'المورد',...labels], [['الاجمالي',...keys.map(k=>money(x.totals[k]))],...x.groups.map(g=>[g[groupKey],...keys.map(k=>money(g[k]))])]);
  table($(detail),[...detailCols.map(c=>c[1]),...labels],x.rows.map(g=>[...detailCols.map(c=>g[c[0]]??(c[0]==='dueDate'?'غير محدد':'')),...keys.map(k=>money(g[k]))]));return x;
 };
 agingReport={branch:t.b,date,ar:render(a,'agedRows','agedDetails',arKeys,arLabels,'customer',[['customer','العميل'],['id','مرجع الخطة'],['date','التاريخ']]),ap:render(b,'payableRows','payableDetails',apKeys,apLabels,'supplier',[['supplier','المورد'],['invoice','فاتورة المورد'],['id','السند'],['date','التاريخ'],['dueDate','تاريخ الاستحقاق']])};
 if(g.status==='fulfilled'){agingReport.repair=g.value;const z=g.value;table($('repairAgedRows'),['مرجع الاستلام','تاريخ توثيق المقابل','قيمة الصيانة','المقبوض الاجمالي','بدل كفالة مصروف','المتبقي'],[['الاجمالي','',money(z.totals.amount),money(z.totals.paid),money(z.totals.refunded),money(z.totals.remaining)],...z.rows.map(x=>[x.id,x.date,money(x.amount),money(x.paid),money(x.refunded),money(x.remaining)])]);}
 else {$('repairAgedRows').textContent='غير متاح: '+(g.reason?.code==='permission-denied'?'صلاحية المصدر غير متاحة':g.reason?.message??'تعذر القراءة');}
 $('agingExport').disabled=!(agingReport.ar||agingReport.ap||agingReport.repair);say('تم احتساب المصادر المتاحة حتى '+date+'.');
}
$('agingLoad').onclick=()=>work(loadAging);
$('agingExport').onclick=()=>{if(!agingReport)return;const {ar,ap,repair,date,branch}=agingReport;const rows=[];if(!ar)rows.push(['عميل','Unavailable']);if(!ap)rows.push(['مورد','Unavailable']);if(!repair)rows.push(['صيانة','Unavailable']);if(ar)for(const r of ar.rows)rows.push(['عميل',r.customer,r.id,r.date,r.principal/1000,r.cancelled/1000,r.paid/1000,r.outstanding/1000,0,...arKeys.slice(3,-1).map(k=>r[k]/1000)]);if(ap)for(const r of ap.rows)rows.push(['مورد',r.supplier,r.id,r.date,r.received/1000,r.returned/1000,r.paid/1000,r.owing/1000,r.credit/1000,...apKeys.slice(5).map(k=>r[k]/1000),r.dueDate??'Unavailable']);if(repair)for(const r of repair.rows)rows.push(['صيانة','مرجع الاستلام',r.id,r.date,r.amount/1000,r.refunded/1000,r.paid/1000,r.remaining/1000,0]);exportXlsx('CATCH-aging-'+date,'As of '+date,['Branch','As of','Type','Account','Document','Date','Original','Returns','Paid','Outstanding','Supplier credit','Current','1-30','31-60','61-90','90+','Unknown due amount','Contractual due date'],rows.map(r=>[branch,date,...r]),{moneyColumns:[6,7,8,9,10,11,12,13,14,15,16]});};
$('statementExport').onclick=()=>{if(!statementReport)return;const x=statementReport;exportXlsx('CATCH-activity-'+$('to').value,'Documented activity',['Branch','From','To','Category','Metric','Amount JOD','Coverage'],[['Sales','Net sales ex tax',x.netSales===null?'Unavailable':x.netSales/1000,'Sales only'],['Sales','Net cost',x.cost===null?'Unavailable':x.cost/1000,'Sales only'],['Sales','Gross margin',x.margin===null?'Unavailable':x.margin/1000,'Sales only'],['Sales','Recorded expenses',x.expenses===null?'Unavailable':x.expenses/1000,'Posted expenses only'],['Payroll','Net wages paid',x.payrollPaid===null?'Unavailable':x.payrollPaid/1000,'Cash disbursement, not accrual'],['Sales','Contribution',x.contribution===null?'Unavailable':x.contribution/1000,'Not net profit'],...x.tender.flatMap(r=>[['Tender',r.account+' inflow',r.inflow/1000,x.cashCoverage?'Documented sources':'Partial sources'],['Tender',r.account+' outflow',r.outflow/1000,x.cashCoverage?'Documented sources':'Partial sources'],['Tender',r.account+' net',r.net/1000,'Not account balance']])].map(r=>[$('branch').value,$('from').value,$('to').value,...r]),{moneyColumns:[5]});};
function supplierReport(purchases,returns,payments){
 const t=$('supplierRows'),d=$('supplierDetails');t.replaceChildren();d.replaceChildren();
 if(purchases===null||returns===null){t.append(el('p','سجلات الموردين غير متاحة لهذا الحساب.'));return;}
 const rows=new Map(),details=[];
 for(const [items,isReturn] of [[purchases,false],[returns,true]])for(const x of items){
  if(typeof x.supplierId!=='string'||!Number.isSafeInteger(x.totalFils)||x.totalFils<0||!Number.isSafeInteger(x.qty)||x.qty<1||!Number.isSafeInteger(x.costFils)||x.qty*x.costFils!==x.totalFils){t.replaceChildren(el('p','هناك سجل توريد غير مكتمل؛ لم تعرض نتيجة ناقصة.'));return;}
  const a=rows.get(x.supplierId)??{received:0,returned:0,paid:0};a[isReturn?'returned':'received']+=x.totalFils;rows.set(x.supplierId,a);
  details.push([dayOf(x.at),x.supplierId,isReturn?'مردود':'استلام',x.supplierInvoice??x.receiptId??x.id,x.receiptId??x.id,x.sku,x.qty,money(x.totalFils)]);
 }
 if(payments!==null)for(const x of payments){if(typeof x.supplierId!=='string'||!Number.isSafeInteger(x.amount)||x.amount<=0){t.replaceChildren(el('p','سند دفع غير مكتمل؛ لم تعرض نتيجة ناقصة.'));return;}const a=rows.get(x.supplierId)??{received:0,returned:0,paid:0};a.paid+=x.amount;rows.set(x.supplierId,a);}
 table(t,['المورد','استلامات الفترة','مردودات الفترة','صافي حركة التوريد','مدفوعات الفترة'], [...rows].sort((a,b)=>(b[1].received-b[1].returned)-(a[1].received-a[1].returned)).map(([id,x])=>[id,money(x.received),money(x.returned),money(x.received-x.returned),money(payments===null?null:x.paid)]));
 table(d,['التاريخ','المورد','الحركة','المستند','معرف سند الاستلام','الصنف','الكمية','القيمة'],details.sort((a,b)=>b[0].localeCompare(a[0])));
 if(supplier.allowed())for(const row of d.querySelectorAll('tbody tr')){const cell=row.cells[4],id=cell.textContent;const b=el('button',id);b.type='button';b.title='فحص رصيد سند الاستلام';b.onclick=()=>{$('supplierReceiptId').value=id;$('supplierLookup').requestSubmit();$('supplierPayPanel').scrollIntoView({behavior:'smooth',block:'start'});};cell.replaceChildren(b);}
}
const kinds={cash_open:'طلبات فتح سابقة (لا تسجل جلسة)',cash_close:'طلبات اغلاق سابقة (لا تسجل جرد)',cash_transfer:'طلبات تحويل سابقة (لا تسجل سندا)',expense_request:'اعتماد مصروف',payment_voucher:'سند قبض او صرف',account_reconcile:'مطابقة حساب',journal_adjustment:'طلب تسوية قيد',period_close:'اغلاق فترة',supplier_payment:'طلبات دفع مورد سابقة (لا تسجل سندا)',payroll_run:'مسير رواتب',commission_run:'مسير عمولات'};
const deferredKinds=new Set(['account_reconcile','journal_adjustment','period_close']);
const canOpen=k=>!deferredKinds.has(k)&&!['cash_open','cash_close','supplier_payment','cash_transfer'].includes(k)&&(owner()||(has('finance.write')&&!['payroll_run','commission_run'].includes(k)&&(k!=='supplier_payment'||has('cost.read'))));
const reviewer=k=>owner()||(member?.role==='branch_manager'&&has('finance.read')&&['cash_open','cash_close','expense_request'].includes(k));
const canList=k=>!deferredKinds.has(k)&&(reviewer(k)||canOpen(k)||(['cash_open','cash_close','cash_transfer'].includes(k)&&has('finance.write'))||(k==='supplier_payment'&&has('finance.write')&&has('cost.read')));
$('expenseCategory').replaceChildren(...Object.entries(expenseCategories).map(([k,v])=>new Option(v,k)));
$('expenseMethod').replaceChildren(...Object.entries(expenseMethods).map(([k,v])=>new Option(v,k)));
function updateKind(){const k=$('kind').value,isExpense=k==='expense_request';$('reqForm').hidden=!canOpen(k);$('expenseFields').hidden=!isExpense;$('expenseAmount').required=isExpense;$('reference').maxLength=isExpense?80:128;$('reqRows').replaceChildren();}
async function loadRequests(){
 delete $('reqRows').dataset.fabPending;const t=store(),k=$('kind').value;
 if(!canList(k)){say('لا يوجد وصول الى هذه الطلبات للحساب.');return;}
 const filter=[where('kind','==',k),...(reviewer(k)?[]:[where('actor','==',t.uid)])];
 const snap=await getDocsFromServer(query(BC(t.b,'operationRequests'),...filter,limit(100)));
 const expenseDetails=k==='expense_request'?await mapConcurrent(snap.docs.map(x=>x.id),async id=>(await getDocFromServer(B(t.b,'expenseIntents',id))).data()):new Map();
 const posted=k==='expense_request'?await mapConcurrent([...expenseDetails.keys()],async id=>(await getDocFromServer(B(t.b,'expenseReceipts',id))).data()):new Map();
 if(!valid(t)||k!==$('kind').value)return;
 const rows=snap.docs.sort((a,b)=>(b.data().at?.seconds??0)-(a.data().at?.seconds??0));
 if(reviewer(k))$('reqRows').dataset.fabPending=String(rows.filter(row=>row.data().status==='pending'&&row.data().actor!==t.uid).length);
 $('reqRows').replaceChildren();
 for(const row of rows){const d=row.data(),article=el('article',''),status={pending:'بانتظار',approved:'موافق عليه - غير مرحل',rejected:'مرفوض',cancelled:'ملغى'};
 const intent=expenseDetails.get(row.id),receipt=posted.get(row.id);
 article.append(el('strong',(intent?.reference??d.reference)+' | '+(receipt?'مصروف مسجل':status[d.status]??'غير معروف')),el('p',d.reason));
 if(k==='expense_request')article.append(el('p',intent?money(intent.amount)+' | '+expenseCategories[intent.category]+' | '+expenseMethods[intent.method]:'طلب قديم او غير مرتبط بتفاصيل مصروف ثابتة؛ لا يمكن تسجيله.'));
 if(intent&&d.actor===t.uid&&canOpen(k)&&d.status==='approved'&&!receipt){
 const button=el('button','تسجيل المصروف المدفوع');button.type='button';button.onclick=()=>work(async()=>{if(!valid(t)||k!==$('kind').value)return;if(!confirm('هل تم صرف '+money(intent.amount)+' فعليا بالطريقة المحددة؟ سيتم تسجيل المصروف مرة واحدة.'))return;await postExpense(db,t.b,t.uid,row.id);if(valid(t)){say('سجل سند المصروف. لا يتم تحويل المال من النظام.');await loadRequests();}});article.append(button);
 }
 if(d.decisionReason)article.append(el('p',d.decisionReason));
 const choose=(label,status)=>{const button=el('button',label);button.type='button';button.onclick=()=>work(async()=>{if(!valid(t)||k!==$('kind').value)return;const reason=prompt('سبب القرار (بدون بيانات حساسة)')?.trim();if(!reason||reason.length>300)return;
 await runTransaction(db,async tx=>{const ref=B(t.b,'operationRequests',row.id),x=(await tx.get(ref)).data();if(x?.status!=='pending'||x.kind!==k||x.actor!==d.actor)throw Error('حالة الطلب تغيرت.');tx.update(ref,{status,decidedBy:t.uid,decidedAt:serverTimestamp(),decisionReason:reason});});say('تم حفظ القرار فقط، دون ترحيل.');await loadRequests();});article.append(button);};
 if(d.status==='pending'){if(d.actor===t.uid)choose('الغاء الطلب','cancelled');else if(reviewer(k)){if(k!=='expense_request'||intent)choose('اعتماد الطلب','approved');choose('رفض الطلب','rejected');}}
 $('reqRows').append(article);
 }
 if(!rows.length)$('reqRows').append(el('p','لا توجد طلبات.'));
 if(snap.size===100)$('reqRows').prepend(el('p','عرض اول 100 طلب مطابق فقط.'));
}
async function work(f){if(busy)return;busy=true;const stamp=epoch;try{await f();}catch(e){if(stamp===epoch)say(e.code==='permission-denied'?'لا توجد صلاحية للسجل المطلوب. راجع اعدادات الحساب.':e.message);}finally{busy=false;}}
$('reqForm').onsubmit=e=>{e.preventDefault();work(async()=>{const t=store(),k=$('kind').value,reference=$('reference').value.trim(),reason=$('reason').value.trim();if(!canOpen(k)||!t.uid||!t.b||!/^([A-Za-z0-9_.-]){1,128}$/.test(reference)||['.','..'].includes(reference)||!reason||reason.length>300)throw Error('راجع المرجع والسبب.');
 if(k==='expense_request'){await requestExpense(db,t.b,t.uid,{reference,description:reason,amount:$('expenseAmount').value,category:$('expenseCategory').value,method:$('expenseMethod').value});}
 else await addDoc(BC(t.b,'operationRequests'),{kind:k,reference,reason,actor:t.uid,at:serverTimestamp(),status:'pending',decidedBy:null,decidedAt:null,decisionReason:null});if(valid(t)){$('reqForm').reset();say('سجل طلب الاعتماد دون ترحيل مبلغ.');await loadRequests();}
 });};
$('kind').onchange=updateKind;$('loadRequests').onclick=()=>work(loadRequests);$('period').onsubmit=e=>{e.preventDefault();work(load);};$('from').onchange=$('to').onchange=()=>{++epoch;recon.reset();planning.reset();planning.defaults();clear();say('اختر الفترة واضغط عرض التقرير.');if(!$('recon').hidden&&recon.allowed())work(recon.load);};$('branch').onchange=()=>{++epoch;drawer.reset();repairFinance.reset();supplier.reset();settlement.reset();payroll.reset();recon.reset();planning.reset();planning.defaults();clear();say('اختر الفترة واضغط عرض التقرير.');if(!$('cash').hidden)work(drawer.refresh);if(!$('supplier').hidden&&supplier.allowed())work(supplier.load);if(!$('settlement').hidden&&settlement.allowed())work(settlement.load);if(!$('repairFinance').hidden&&repairFinance.allowed())work(repairFinance.load);if(!$('payroll').hidden&&payroll.allowed())work(payroll.load);if(!$('recon').hidden&&recon.allowed())work(recon.load);};$('search').oninput=journal;
$('csv').onclick=()=>{if(!report)return;const rows=[['تقرير قيود مستنتجة غير مرحلة', $('branch').value,$('from').value,$('to').value],['Date','Source','Account','Debit JOD','Credit JOD'],...report.entries.flatMap(e=>e.rows.map(r=>[e.date,e.source,accounts[r.account],((r.debit??0)/1000).toFixed(3),((r.credit??0)/1000).toFixed(3)]))];const url=URL.createObjectURL(new Blob(['\ufeff'+rows.map(r=>r.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=el('a','');a.href=url;a.download='CATCH-finance-unposted-'+$('to').value+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('xlsx').onclick=()=>{if(!report)return;exportXlsx('CATCH-finance-unposted-'+$('to').value,'Source journal',['Branch','From','To','Date','Source','Account','Debit JOD','Credit JOD'],report.entries.flatMap(e=>e.rows.map(r=>[$('branch').value,$('from').value,$('to').value,e.date,e.source,accounts[r.account],(r.debit??0)/1000,(r.credit??0)/1000])),{moneyColumns:[6,7]});};$('finance-print').onclick=()=>{if(report)window.print();};
for(const btn of document.querySelectorAll('[data-tab]'))btn.onclick=()=>{if(btn.hasAttribute('data-delivery-hidden'))return;for(const b of document.querySelectorAll('[data-tab]')){const active=b===btn;b.setAttribute('aria-selected',String(active));$(b.dataset.tab).hidden=!active||b.hasAttribute('data-delivery-hidden');}if(btn.dataset.tab==='approvals')work(loadRequests);if(btn.dataset.tab==='cash')work(drawer.refresh);if(btn.dataset.tab==='supplier'&&supplier.allowed())work(supplier.load);if(btn.dataset.tab==='settlement')work(settlement.load);if(btn.dataset.tab==='repairFinance'&&repairFinance.allowed())work(repairFinance.load);if(btn.dataset.tab==='payroll'&&payroll.allowed())work(payroll.load);if(btn.dataset.tab==='recon'&&recon.allowed())work(recon.load);};
$('login').onclick=()=>signInWithPopup(auth,new GoogleAuthProvider()).catch(e=>say(e.message));$('logout').onclick=()=>signOut(auth);
onAuthStateChanged(auth,async u=>{++epoch;const stamp=epoch;user=u;member=null;drawer.reset();repairFinance.reset();supplier.reset();settlement.reset();payroll.reset();recon.reset();planning.reset();planning.defaults();clear();$('login').hidden=!!u;$('logout').hidden=!u;$('workspace').hidden=true;if(!u){say('سجل الدخول بحساب مصرح.');return;}
 try{const p=(await getDocFromServer(doc(db,'members',u.uid))).data();if(stamp!==epoch)return;if(p?.active!==true)throw Error('الحساب غير مفعل.');member=p;if(!has('branch.read')||!(has('finance.read')||has('finance.write')))throw Error('الحساب لا يملك صلاحية المالية.');
 const bs=SINGLE_BRANCH_MODE?[await getDocFromServer(D('branches',STORE_BRANCH_ID))]:owner()?(await getDocsFromServer(query(C('branches'),limit(100)))).docs:await Promise.all((p.branchIds??[]).map(b=>getDocFromServer(D('branches',b))));
 if(stamp!==epoch)return;$('branch').replaceChildren(...visibleStoreRows(bs.filter(r=>r.data()?.active===true&&!r.id.startsWith('pos-test-'))).map(r=>new Option(r.data().name||r.id,r.id)));
 if(!$('branch').value)throw Error('لا يوجد محل فعال لهذا الحساب.');if(SINGLE_BRANCH_MODE)bindStoreField($('branch'));$('kind').replaceChildren(...Object.entries(kinds).filter(([k])=>canList(k)).map(([k,t])=>new Option(t,k)));updateKind();$('supplierPayPanel').hidden=!supplier.allowed();settlement.update();repairFinance.update();payroll.update();$('reconTab').hidden=true;$('recon').hidden=true;sourceAudit.update();planning.update();planning.defaults();if(!(has('finance.read')&&has('sales.read'))&&!$('sourceAudit').hidden)document.querySelector('[data-tab=overview]').click();if(!planning.allowed()&&!$('planning').hidden)document.querySelector('[data-tab=overview]').click();if(!recon.allowed()&&!$('recon').hidden)document.querySelector('[data-tab=overview]').click();if(!payroll.allowed()&&!$('payroll').hidden)document.querySelector('[data-tab=overview]').click();$('workspace').hidden=false;if(!$('cash').hidden)work(drawer.refresh);if(!$('supplier').hidden&&supplier.allowed())work(supplier.load);if(!$('settlement').hidden&&settlement.allowed())work(settlement.load);if(!$('repairFinance').hidden&&repairFinance.allowed())work(repairFinance.load);if(!$('payroll').hidden&&payroll.allowed())work(payroll.load);if(!$('recon').hidden&&recon.allowed())work(recon.load);say('حدد الفترة لعرض السجلات.');
 }catch(e){if(stamp===epoch)say(e.message);}
});
