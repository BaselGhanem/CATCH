import {SINGLE_BRANCH_MODE,STORE_BRANCH_ID,visibleStoreRows,bindStoreField,verifyStoreBranch,storeRoleLabel} from '../single-branch.mjs?v=single1';
import {exportXlsx} from '../exports/xlsx.mjs';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import * as fs from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {isCutoverMarker,matchesArchivedSource} from '../foundation/store-cutover.mjs?v=1';
import {currentStoreReport} from './current-store-model.mjs?v=history-detail1';
import {renderCurrentStore} from './current-store-ui.mjs?v=history-detail1';
import {salesProfitability} from './profitability-model.mjs?v=1';
import {renderProfitability} from './profitability-ui.mjs?v=1';
import {recordedValuation} from './valuation-model.mjs?v=valuation1';
import {renderValuation} from './valuation-ui.mjs?v=valuation1';
import {dateKey,deriveSales,stock,repairs,saleLines,DAY} from './model.mjs?v=basket3';
import {inventoryIntelligence,customerIntelligence,previousPeriod} from './stock-customer-model.mjs?v=customer-value1';
import {technicianIntelligence} from './technician-model.mjs?v=duration3';
import {renderTechnicianDetail} from './technician-ui.mjs?v=duration3';
import {renderInventoryDetail,renderCustomerDetail} from './stock-customer-ui.mjs?v=customer-value1';
const app=initializeApp({apiKey:'AIzaSyAkLxyX9UOCk7AwwMdGiZ8ITiR_rKrFfmA',authDomain:'catch-262b5.firebaseapp.com',projectId:'catch-262b5',appId:'1:596446097181:web:d54fac69ddafa0d9273bf4'}),auth=getAuth(app),db=fs.getFirestore(app);
const $=id=>document.getElementById(id),root=['erp','catchmobile'],col=(...p)=>fs.collection(db,...root,...p),ref=(...p)=>fs.doc(db,...root,...p),ar=(a,b)=>locale==='ar'?a:b;
let locale='ar',theme='light',gen=0,member=null,branches=[],loaded=null,stop=null,report=null,currentStoreMode=false,currentStoreData=null,archivedStoreState=null;
const el=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt!=null)e.textContent=txt;if(cls)e.className=cls;return e;};
const status=s=>$('status').textContent=s;
const grants=k=>member?.role==='owner'||member?.permissions?.includes(k);
const branchOK=id=>/^[A-Za-z0-9_-]{1,40}$/.test(id)&&!id.startsWith('pos-test-');
const money=x=>new Intl.NumberFormat(locale==='ar'?'ar-JO':'en-JO',{style:'currency',currency:'JOD',maximumFractionDigits:3}).format(x/1000);
const num=x=>new Intl.NumberFormat(locale==='ar'?'ar-JO':'en-JO',{maximumFractionDigits:1}).format(x);
const absent=()=>ar('غير متاح','Unavailable');
const fmt=(x,f=num)=>x==null?absent():f(x);
const all=ar=>new Map(ar.map(x=>[x.id,x]));
const docrow=d=>({...d.data(),id:d.id});
const safe=()=>{if(!auth.currentUser||!member?.active)throw Error('Session ended');};
const any=keys=>keys.some(grants);
const valuationAllowed=()=>grants('finance.read')&&grants('cost.read');
const valuationStockAllowed=()=>valuationAllowed()&&grants('inventory.read');
const customerAnalyticsAllowed=()=>['sales.read','customer.read','finance.read'].every(grants);
async function pages(collection,clauses=[],order=fs.documentId()){
 const rows=[];let previous;
 for(let i=0;i<12;i++){safe();const snap=await fs.getDocsFromServer(fs.query(collection,...clauses,fs.orderBy(order),...(previous?[fs.startAfter(previous)]:[]),fs.limit(150)));rows.push(...snap.docs.map(docrow));if(snap.size<150)return rows;previous=snap.docs.at(-1);}
 throw Error('Limit: 1800 records. Narrow the date range.');
}
const technicianAnalyticsAllowed=()=>member?.role==='owner'||(member?.role==='branch_manager'&&grants('repair.read')&&grants('repair.write'));
const start=x=>new Date(x+'T00:00:00+03:00');
const range=(from,to)=>[fs.where('at','>=',fs.Timestamp.fromDate(start(from))),fs.where('at','<',fs.Timestamp.fromMillis(+start(to)+DAY))];
async function optional(b,key,permit,clauses=[],order){if(!permit)return null;try{return await pages(col('branches',b.id,key),clauses,order);}catch(e){b.errors.push(key+': '+(e.code??e.message));return null;}}
async function creditSchedules(b,sales,label){
 if(!customerAnalyticsAllowed()||!sales)return null;
 const ids=[...new Set(sales.filter(s=>s.format==='spark-credit-v1').map(s=>s.creditId))].filter(id=>typeof id==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(id)&&!['.','..'].includes(id));
 if(ids.length>300){b.errors.push(label+': 300 exact CRM link lookup limit; narrow the period.');return null;}
 const found=new Map();
 // Read only the already linked schedule, never the customer directory/name/phone.
 for(let i=0;i<ids.length;i+=20){safe();await Promise.all(ids.slice(i,i+20).map(async id=>{try{const d=await fs.getDocFromServer(ref('branches',b.id,'installmentSchedules',id));if(d.exists())found.set(id,docrow(d));else b.errors.push(label+': missing linked schedule');}catch{b.errors.push(label+': linked schedule unavailable');}}));}
 return found;
}
async function customerQuotes(b,sales,label){
 if(!customerAnalyticsAllowed()||member.role!=='owner')return undefined;
 if(!sales)return null;
 const ids=[...new Set(sales.filter(s=>s.pricingQuote===true).map(s=>s.id))];
 if(ids.length>300){b.errors.push(label+': quote lookup limit');return null;}
 const found=new Map();
 for(let i=0;i<ids.length;i+=20){safe();await Promise.all(ids.slice(i,i+20).map(async id=>{try{const d=await fs.getDocFromServer(ref('branches',b.id,'posPriceQuotes',id));if(d.exists())found.set(id,docrow(d));else b.errors.push(label+': missing sales quote');}catch{b.errors.push(label+': quote unavailable');}}));}
 return found;
}
const validSourceId=id=>typeof id==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(id)&&!['.','..'].includes(id);
async function exactMap(b,key,ids,found=new Map(),limit=600){
 const pending=[...new Set(ids)].filter(id=>validSourceId(id)&&!found.has(id));
 if(pending.length+found.size>limit){b.errors.push(key+': exact source lookup limit '+limit);return false;}
 for(let i=0;i<pending.length;i+=20){safe();await Promise.all(pending.slice(i,i+20).map(async id=>{
  try{const d=await fs.getDocFromServer(ref('branches',b.id,key,id));if(d.exists())found.set(id,docrow(d));else b.errors.push(key+': missing exact source');}catch{b.errors.push(key+': exact source unavailable');}
 }));}
 return true;
}
async function loadValuationSources(r,when){
 const wantCost=(grants('profit.read')&&grants('cost.read'))||valuationStockAllowed();
 r.costs=wantCost?new Map():null;
 r.costMovements=valuationAllowed()?new Map():null;
 if(wantCost){
  // Exact references instead of scanning every immutable cost version ever created.
  const refs=[...[...(r.originals?.values()??r.sales??[])].flatMap(s=>(saleLines(s)??[]).map(l=>l.costVersion)),
   ...(r.inventory??[]).filter(i=>i.qty>0).map(i=>i.costVersion),
   ...(r.devices??[]).filter(d=>d.status==='متوفر').map(d=>d.costVersion)];
  if(!await exactMap(r,'costVersions',refs,r.costs)){r.costs=null;}
  else if(valuationStockAllowed()){
   // Walk only valid immutable prior-version chains, capped independently of historical sales count.
   const visited=new Set();
   for(let depth=0;depth<25;depth++){
    const next=[...r.costs.values()].filter(c=>c.capitalizedExpense===true&&!visited.has(c.id));
    if(!next.length)break;next.forEach(c=>visited.add(c.id));
    if(!await exactMap(r,'costVersions',next.map(c=>c.priorCostVersion),r.costs))break;
   }
  }
 }
 if(valuationAllowed()){
  r.landedVersions=await optional(r,'landedReceiptVersions',true,when,'at');
  const refs=[...(r.landedVersions??[]).map(v=>v.id),...[...(r.costs?.values()??[])].filter(c=>c.capitalizedExpense===true).map(c=>c.refurbishMovementId)];
  if(!await exactMap(r,'costAdjustmentMovements',refs,r.costMovements))r.costMovements=null;
 }
}
async function readBranch(b,from,to,compare){
 const r={...b,errors:[]}, when=range(from,to);
 r.technicianEvidence=await optional(r,'repairTechnicianEvidence',technicianAnalyticsAllowed(),[fs.where('deliveredAt','>=',fs.Timestamp.fromDate(start(from))),fs.where('deliveredAt','<',fs.Timestamp.fromMillis(+start(to)+DAY))],'deliveredAt');
 const [sales,returns,exchangeReversals,catalog,inventory,devices,intakes,lifecycles,warranties]=await Promise.all([
 optional(r,'salesReceipts',grants('sales.read'),when,'at'),optional(r,'approvedReturns',grants('sales.read'),when,'at'),optional(r,'exchangeReversals',grants('sales.read'),when,'at'),
 optional(r,'catalog',grants('inventory.read')),optional(r,'inventory',grants('inventory.read')),optional(r,'devices',grants('inventory.read')),
 optional(r,'repairIntakes',grants('repair.read'),when,'at'),
 optional(r,'repairLifecycles',grants('repair.read')),optional(r,'repairServiceWarranties',grants('repair.read'))]);
 Object.assign(r,{sales,returns,exchangeReversals,catalog:catalog&&all(catalog),inventory,devices,intakes,lifecycles:lifecycles&&all(lifecycles),warranties});
 r.originals=all(sales??[]);const missing=[...new Set([...(returns??[]).map(x=>x.saleId),...(exchangeReversals??[]).map(x=>x.id)])].filter(x=>!r.originals.has(x)&&typeof x==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(x)&&!['.','..'].includes(x));
 if(missing.length>300){r.errors.push('Original invoice lookup limit');r.returns=null;r.exchangeReversals=null;}
 else for(let i=0;i<missing.length;i+=20)await Promise.all(missing.slice(i,i+20).map(async id=>{try{const d=await fs.getDocFromServer(ref('branches',b.id,'salesReceipts',id));if(d.exists())r.originals.set(id,docrow(d));}catch(e){r.errors.push('Original invoice unavailable');}}));
 await loadValuationSources(r,when);
 if(customerAnalyticsAllowed()){
  r.creditSchedules=await creditSchedules(r,sales,'Current CRM links');const links=await optional(r,'saleCustomerLinks',true,when,'at');r.cashLinks=links&&all(links);
  r.customerQuotes=await customerQuotes(r,sales,'Current wholesale links');
  if(compare){const prev=previousPeriod({from,to});r.priorSales=await optional(r,'salesReceipts',true,range(prev.from,prev.to),'at');r.priorCreditSchedules=await creditSchedules(r,r.priorSales,'Prior CRM links');const priorLinks=await optional(r,'saleCustomerLinks',true,range(prev.from,prev.to),'at');r.priorCashLinks=priorLinks&&all(priorLinks);r.priorCustomerQuotes=await customerQuotes(r,r.priorSales,'Prior wholesale links');}
 }
 return r;
}
function setOptions(id,values,old){const q=$(id),selected=old??q.value;q.replaceChildren(new Option(ar('الكل','All'),''),...values.map(([value,name])=>new Option(name,value)));if([...q.options].some(x=>x.value===selected))q.value=selected;}
function renderCurrent(){if(!currentStoreData)return;const opts={from:currentStoreData.from,to:currentStoreData.to,sku:$('current-sku').value,category:$('current-category').value};const title=$('current-store-title');title.textContent=currentStoreData.archived?ar('الفواتير التاريخية المحفوظة عند توحيد المتجر','Historical invoices preserved at cutover'):ar('تحليل المبيعات والمخزون','Sales and inventory analysis');renderCurrentStore(currentStoreReport(currentStoreData.state,opts),{ar,num,money,absent,opts,locale,archived:!!currentStoreData.archived});}
function currentOptions(){if(!currentStoreData)return;const x=currentStoreReport(currentStoreData.state,{from:currentStoreData.from,to:currentStoreData.to});setOptions('current-sku',x.products.map(p=>[p.id,p.name]));setOptions('current-category',[...new Set(x.products.map(p=>p.category).filter(Boolean))].map(c=>[c,c]));}
for(const id of ['current-sku','current-category'])$(id).onchange=renderCurrent;
$('current-print').onclick=()=>window.print();
function controls(){const products=new Map(),actors=new Map(),cats=new Map();for(const b of loaded?.data??[]){for(const [id,p] of b.catalog??[]){products.set(id,p.name??id);if(p.category)cats.set(p.category,p.category);}for(const s of b.originals.values()){if(s.actor)actors.set(s.actor,loaded.names.get(s.actor)??('UID '+s.actor.slice(0,8)+'…'));for(const l of saleLines(s)??[])if(!products.has(l.sku))products.set(l.sku,l.sku);}}setOptions('sku',[...products]);setOptions('actor',[...actors]);setOptions('category',[...cats]);$('category').disabled=!cats.size;}
function card(label,value,detail){const c=el('article',null,'kpi');c.append(el('p',label),el('strong',value),el('small',detail));$('kpis').append(c);}
function bars(target,rows,format){target.replaceChildren();if(!rows.length){target.append(el('p',ar('لا توجد سجلات للفترة المختارة','No records in this period')));return;}const max=Math.max(1,...rows.map(x=>Math.abs(x[1]))),wrapper=el('div',null,'bars');for(const [label,value] of rows){const item=el('div',null,'bar'),track=el('div',null,'track'),fill=el('div',null,'fill'+(value<0?' negative':''));fill.style.width=(100*Math.abs(value)/max)+'%';track.append(fill);item.append(el('span',label),track,el('b',format(value)));wrapper.append(item);}target.append(wrapper);}
const states={received:['مستلم','Received'],diagnosing:['قيد الفحص','Diagnosing'],awaiting_quote:['بانتظار الموافقة','Awaiting quote'],repairing:['قيد الصيانة','Repairing'],quality:['فحص الجودة','Quality check'],ready:['جاهز','Ready'],delivered:['تم التسليم','Delivered'],cancelled:['ملغى','Cancelled']};
function render(){
 if(!loaded)return;const opts={from:loaded.from,to:loaded.to,sku:$('sku').value,actor:$('actor').value,category:$('category').value},s=deriveSales(loaded.data,opts),i=stock(loaded.data),r=repairs(loaded.data,opts);report={s,i,r,opts};$('kpis').replaceChildren();
 const sv=x=>s.valid?x:null;
 const inv=grants('inventory.read')?inventoryIntelligence(loaded.data,opts,loaded.asOf):null;
 const customers=customerAnalyticsAllowed()?customerIntelligence(loaded.data,opts,{compare:loaded.compare}):null;
 $('stock-insight-panel').hidden=!inv;$('customer-insight-panel').hidden=!customers;
 const valuation=valuationAllowed()?recordedValuation(loaded.data,opts):null;
 $('valuation-panel').hidden=!valuation;if(valuation)renderValuation(valuation,{ar,num,money,absent,opts,locale,asOf:loaded.asOf,stockAllowed:valuationStockAllowed()});
 if(inv)renderInventoryDetail(inv,{ar,num,absent,opts,locale,costAllowed:grants('cost.read')&&grants('profit.read'),money});
 if(customers)renderCustomerDetail(customers,{ar,num,absent,opts,locale,compare:loaded.compare,money});
 const profitability=grants('sales.read')&&grants('profit.read')&&grants('cost.read')?salesProfitability(loaded.data,opts):null;
 $('profitability-panel').hidden=!profitability;if(profitability)renderProfitability(profitability,{ar,num,money,absent,opts,locale});
 const tech=technicianAnalyticsAllowed()?technicianIntelligence(loaded.data,opts):null;
 $('technician-insight-panel').hidden=!tech;if(tech)renderTechnicianDetail(tech,{ar,num,absent,opts,locale,names:loaded.names});
 if(archivedStoreState){
  const historicalId=opts.sku?(archivedStoreState.products??[]).find(p=>String(p.sku??'').trim().toUpperCase()===opts.sku)?.id??'__not_in_archive__':'';
  const previous=opts.actor?null:currentStoreReport(archivedStoreState,{from:opts.from,to:opts.to,sku:historicalId,category:opts.category});
  const valid=s.valid&&previous?.valid;
  card(ar('صافي الفواتير مع السجل التاريخي','Recorded net invoices including history'),fmt(valid?s.net+previous.total.net:null,money),ar('القيمة المسجلة قبل وبعد النقل؛ الضريبة غير مفصولة في الفواتير السابقة','Recorded before and after cutover; prior invoice tax not separately recorded'));
  card(ar('عدد الفواتير مع التاريخ','Invoices including history'),fmt(valid?s.invoices+previous.invoices:null),ar('تحتسب كل فاتورة مرة واحدة. فلتر الموظف لا يطبق على التاريخ غير المنسوب','Each invoice once. Actor filter cannot be applied to unattributed history'));
 }
 card(archivedStoreState?ar('صافي الفواتير بعد التفعيل','Post-cutover net invoiced'):ar('صافي الفواتير','Net invoiced'),fmt(sv(s.net),money),ar('شامل الضريبة بعد المرتجعات','Tax inclusive, less posted returns'));
 card(archivedStoreState?ar('الفواتير بعد التفعيل','Post-cutover invoices'):ar('الفواتير','Invoices'),fmt(sv(s.invoices)),ar('عدد الفواتير المميزة','Distinct invoices'));
 card(ar('الوحدات الصافية','Net units'),fmt(sv(s.units)),ar('المبيع ناقص المرتجع','Sold less returned'));
 card(ar('متوسط البيع','Average invoice'),fmt(sv(s.avg),money),ar('اجمالي الاسطر المباعة قبل المرتجع / الفواتير','Selected sales before returns / invoices'));
 if(grants('profit.read')&&grants('cost.read')){card(ar('هامش المبيعات قبل المرتجع','Pre-return sales margin'),fmt(sv(s.grossMargin),x=>num(x*100)+'%'),ar('دون الضريبة؛ لا يشمل المصروفات او المرتجع','Ex-tax; no expenses or returns'));card(ar('قيمة المخزون','Inventory at cost'),fmt(valuation?.value,money),ar('تكلفة مسجلة حسب فلتر الصنف والفئة؛ لا تشمل الشحن غير المرسمل','Recorded cost for selected SKU/category; excludes uncapitalized freight'));}
 if(grants('inventory.read'))card(ar('وحدات المخزون','Stock units'),fmt(i.available?i.units:null),ar('الرصيد الحالي لكامل الفرع','Current entire branch'));
 if(grants('repair.read')){card(ar('طلبات الصيانة','Repair intakes'),fmt(r.available?r.received:null),ar('الطلبات المستلمة في الفترة','Cohort received during period'));card(ar('متوسط وقت التسليم','Average time to delivery'),fmt(r.available?r.avgHours:null,x=>num(x)+ar(' ساعة',' h')),ar('من الاستلام للتسليم المثبت','Intake to recorded delivery'));}
 if(s.valid){bars($('chart'),s.trend.slice(-31).map(([k,d])=>[k,d.net]),money);const div=el('div',null,'table'),table=el('table'),head=el('thead'),tr=el('tr');[ar('الصنف','Product'),ar('صافي القيمة','Net value'),ar('الوحدات','Units')].forEach(x=>tr.append(el('th',x)));head.append(tr);const body=el('tbody');s.groups.forEach(x=>{const tr=el('tr');tr.append(el('td',x.name),el('td',money(x.net)),el('td',num(x.units)));body.append(tr);});table.append(head,body);div.append(table);$('products').replaceChildren(div);}
 else for(const id of ['chart','products'])$(id).replaceChildren(el('p',ar('تعذر تأكيد اكتمال بيانات المبيعات او المطابقة','Sales source incomplete or reconciliation unavailable')));
 if(r.available)bars($('repair'),Object.entries(r.states).map(([k,v])=>[states[k]?.[locale==='ar'?0:1]??k,v]),num);else $('repair').replaceChildren(el('p',absent()));
 const alerts=[...i.alerts,...r.alerts];for(const b of loaded.data)for(const w of b.warranties??[]){const at=w.issuedAt?.toDate?.();if(at&&Number.isInteger(w.days)){const left=Math.ceil((+at+w.days*DAY-Date.now())/DAY);if(left>=0&&left<=30)alerts.push({branch:b.name,label:w.id,detail:ar('كفالة صيانة تنتهي خلال ','Service warranty expires in ')+left+ar(' يوم',' days')});}}
 $('alerts').replaceChildren(...(alerts.length?alerts.map(x=>el('div',x.branch+' | '+x.label+' | '+x.detail,'alert')):[el('p',ar('لا توجد تنبيهات ضمن المصادر المقروءة','No alerts in available data'))]));
 $('scope').textContent=[loaded.data.map(x=>x.name).join(' / '),loaded.from+' — '+loaded.to,ar('بطاقات المخزون والصيانة الحالية لا تتاثر بفلتر الصنف او الموظف؛ تفاصيل المخزون تتاثر بالصنف والفئة، والعملاء والفنيون حسب الفرع والفترة فقط','Current stock and repair summary cards ignore product/actor filters; stock detail honors product/category, customer and technician detail use branch/date only'),ar('الرسم يعرض آخر 31 يوما فيها حركات','Chart shows last 31 transaction days')].join(' • ');
 $('definitions').replaceChildren(el('p',ar('المبيعات من salesReceipts والمرتجعات من approvedReturns والغاء الاستبدال من exchangeReversals بتاريخ التسجيل. تنسب المرتجعات لمنفذ البيع الاصلي. التكلفة من costVersions غير المعدلة. الصيانة حسب repairIntakes و repairLifecycles. لا تستخدم بيانات محلية او سجلات طلبات الاعتماد باعتبارها حركة مالية.','Sales: salesReceipts, approvedReturns, exchangeReversals by posting date; returns attributed to original actor. Immutable costVersions and repairIntakes / repairLifecycles. Approval requests are not posted transactions.')),el('p',ar('صافي الربح الرسمي غير متاح. تعرض التسليمات المثبتة للفنيين ودوران المخزون بالقيمة عند توفر الدليل فقط. دوران الكمية وعمر المخزون يحسبان فقط عند وجود رصيد او تاريخ موثق، واحتفاظ العملاء يقتصر على الفواتير المرتبطة بهوية موثقة. تنبيه الصيانة بعد 7 ايام معيار متابعة وليس موعد وعد العميل.','Certified net profit is not available here. Verified technician deliveries and narrowly supported cost-valued inventory turnover are shown separately. Quantity turnover and inventory age require verified balances and dates; retention is limited to verified customer-linked invoices. Seven days is a review threshold, not a delivery promise.')),el('p',ar('المصادر غير المتاحة: ','Unavailable sources: ')+(loaded.data.flatMap(x=>x.errors.map(e=>x.name+' '+e)).join(' | ')||'—')));

 const brief=[];
 if(s.valid){
  const top=s.groups.find(x=>x.net>0);if(top)brief.push([ar('الصنف الاعلى بصافي الفواتير','Top item by net invoiced'),top.name+' | '+money(top.net),ar('راجع توفره وطلباته قبل زيادة المخزون.','Check availability and demand before reordering.')]);
  if(s.gross>0)brief.push([ar('حركة المرتجعات مقابل البيع','Return movement relative to sales'),num(100*s.returns/s.gross)+'%',ar('مقارنة المبالغ المسجلة في الفترة، وليست نسبة ارجاع دفعة الفواتير نفسها.','Period posting ratio, not the return rate of the identical invoice cohort.')]);
  const days=Math.round((+start(opts.to)-+start(opts.from))/DAY)+1;
  if(days>=14&&s.invoices>=10&&s.net>=0)brief.push([ar('تقدير 30 يوما - معدل الفترة','30-day run-rate estimate'),money(Math.round(s.net/days*30)),ar('صافي الفواتير ÷ عدد ايام الفترة × 30. فرضية ثبات المعدل، وليس توقعا مؤكدا.','Net invoiced / calendar days × 30; assumes the rate holds, not a confirmed forecast.')]);
 }
 if(inv?.available&&inv.age?.old>0)brief.push([ar('مخزون قديم بعمر موثق','Verified old stock'),num(inv.age.old),ar('راجع الاصناف التي تجاوز عمر اقتنائها 90 يوما، ولا تعامل العمر المجهول كمخزون حديث.','Review acquisition age over 90 days; unknown age is not recent stock.')]);
 if(i.available&&i.alerts.length)brief.push([ar('مراجعة المخزون','Review stock'),num(i.alerts.length),ar('اصناف نفد رصيدها ضمن المخزون الحالي. راجع سجل الطلب قبل الشراء.','Out-of-stock rows across selected branches. Review demand before purchase.')]);
 if(r.available&&r.alerts.length)brief.push([ar('متابعة الصيانة','Repair follow-up'),num(r.alerts.length),ar('طلبات مفتوحة منذ 7 ايام او اكثر. راجع موعد التسليم مع الفني.','Open at least seven days. Confirm delivery expectations with the technician.')]);
 $('decision-brief').replaceChildren(...(brief.length?brief.map(([title,value,why])=>{const box=el('article',null,'brief-card');box.append(el('small',title),el('strong',value),el('p',why));return box;}):[el('p',ar('ما في بيانات كافية لاستخلاص قرار موثوق.','Insufficient records for a supported insight.'))]));
 $('export').disabled=!s.valid;$('export-xlsx').disabled=!s.valid;
}
function applyLocale(){document.documentElement.lang=locale;document.documentElement.dir=locale==='ar'?'rtl':'ltr';$('locale').textContent=locale==='ar'?'EN':'عربي';$('title').textContent=ar('تحليلات الاداء','Performance intelligence');$('subtitle').textContent=ar('بيانات المحل التشغيلية المؤكدة فقط','Verified operational store data only');document.querySelectorAll('[data-ar]').forEach(e=>e.textContent=e.dataset[locale]);if(member){setOptions('branch',currentStoreMode?[[STORE_BRANCH_ID,ar('المتجر','Store')]]:branches.map(b=>[b.id,b.name]),SINGLE_BRANCH_MODE?STORE_BRANCH_ID:undefined);if(SINGLE_BRANCH_MODE)bindStoreField($('branch'));}if(loaded){controls();render();}if(currentStoreData){currentOptions();renderCurrent();}}
$('locale').onclick=()=>{locale=locale==='ar'?'en':'ar';applyLocale();};$('theme').onclick=()=>{theme=theme==='light'?'dark':'light';document.documentElement.dataset.theme=theme;};
for(const id of ['sku','actor','category'])$(id).onchange=render;
const csvCell=v=>'"'+(typeof v==='number'?String(v):String(v??'').replace(/^([=+@-])/,"'$1")).replaceAll('"','""')+'"';
$('export').onclick=()=>{if(!report?.s.valid)return;const {s,opts}=report;const csv=[['Date from',opts.from,'Date to',opts.to],['Branch',loaded.data.map(x=>x.name).join(' / '),'SKU filter',opts.sku||'All','Actor filter',opts.actor||'All','Category filter',opts.category||'All'],['SKU','Product','Gross JOD','Returns JOD','Net JOD','Net units'],...s.groups.map(x=>[x.id,x.name,x.gross/1000,x.returns/1000,x.net/1000,x.units])].map(x=>x.map(csvCell).join(',')).join('\r\n');const url=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'})),a=el('a');a.href=url;a.download='CATCH-sales-'+opts.from+'-'+opts.to+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('export-xlsx').onclick=()=>{if(!report?.s.valid)return;const {s,opts}=report,branch=loaded.data.map(x=>x.name).join(' / ');exportXlsx('CATCH-sales-'+opts.from+'-'+opts.to,'Sales',['Branch','From','To','SKU','Product','Gross JOD','Returns JOD','Net JOD','Net units','Actor filter','Category filter'],s.groups.map(x=>[branch,opts.from,opts.to,x.id,x.name,x.gross/1000,x.returns/1000,x.net/1000,x.units,opts.actor||'All',opts.category||'All']),{moneyColumns:[5,6,7],rtl:locale==='ar'});};
$('report-print').onclick=()=>{if(report)window.print();};
$('filters').onsubmit=async e=>{e.preventDefault();const g=++gen,from=$('from').value,to=$('to').value,bid=$('branch').value,selected=branches.filter(x=>!bid||x.id===bid),compare=customerAnalyticsAllowed()&&$('compare-customers').checked;loaded=null;report=null;currentStoreData=null;$('report').hidden=true;$('current-store-report').hidden=true;if(!from||!to||from>to||(+start(to)-+start(from))/DAY>366){status(ar('اختر فترة صحيحة لا تتجاوز سنة','Choose a period of at most 367 days'));return;}if(currentStoreMode){
  const button=$('filters').querySelector('button');button.disabled=true;status(ar('جاري تحميل بيانات المتجر...','Reading store records...'));
  try{if(member?.role!=='owner'||!member.active)throw Error('Denied');const snap=await fs.getDocFromServer(fs.doc(db,'demoWorkspaces','catchmobile'));if(g!==gen)return;if(!snap.exists())throw Error('No saved store records');currentStoreData={state:snap.data().state,from,to};currentOptions();$('current-store-report').hidden=false;renderCurrent();status(ar('تم تحديث بيانات المتجر من الخادم','Store records refreshed from server'));}catch(e){if(g===gen)status(ar('تعذر تحميل بيانات المتجر المحفوظة. حاول مرة اخرى.','Unable to load stored store records; retry.'));}finally{button.disabled=false;}return;
 }if(!selected.length)return;if(selected.length>3){status(ar('اختر فرعا واحدا لتقليل القراءات','Select one branch to reduce reads'));return;}
 const button=$('filters').querySelector('button');button.disabled=true;status(ar('جاري تحميل البيانات من Firebase...','Reading data from Firebase...'));
 try{const data=[];for(const b of selected){if(g!==gen)return;data.push(await readBranch(b,from,to,compare));}if(g!==gen)return;
  const names=new Map();if(member.role==='owner'){try{const actors=[...new Set(data.flatMap(b=>[...[...b.originals.values()].map(v=>v.actor),...(b.technicianEvidence??[]).map(v=>v.technicianUid)]))].filter(x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x));if(actors.length<=80)await Promise.all(actors.map(async id=>{try{const doc=await fs.getDocFromServer(fs.doc(db,'members',id));if(doc.exists()&&doc.data().name)names.set(id,doc.data().name);}catch{}}));}catch{}}
  if(g!==gen)return;loaded={data,from,to,names,compare,asOf:dateKey(new Date())};controls();$('report').hidden=false;render();if(archivedStoreState){currentStoreData={state:archivedStoreState,from,to,archived:true};currentOptions();$('workspace').append($('current-store-report'));$('current-store-report').hidden=false;renderCurrent();}status(ar('تم تحديث البيانات من الخادم','Data refreshed from server'));
 }catch(e){if(g===gen)status(ar('تعذر تحميل البيانات. تحقق من الاتصال والصلاحيات.','Unable to load data. Check connection and permissions.'));}finally{button.disabled=false;}
};
function clear(){gen++;member=null;loaded=null;report=null;currentStoreMode=false;currentStoreData=null;archivedStoreState=null;branches=[];$('current-store-report').hidden=true;$('current-store-content').replaceChildren();$('export-current-store').disabled=true;$('export-current-store').onclick=null;$('workspace').hidden=true;$('report').hidden=true;for(const id of ['kpis','chart','products','repair','alerts','definitions','decision-brief','inventory-intelligence','customer-intelligence','technician-intelligence','valuation-content','profitability-content'])$(id).replaceChildren();$('stock-insight-panel').hidden=true;$('customer-insight-panel').hidden=true;$('technician-insight-panel').hidden=true;$('valuation-panel').hidden=true;$('profitability-panel').hidden=true;$('customer-comparison').hidden=true;for(const id of ['export-stock-detail','export-customer-detail','export-technician-detail','export-valuation','export-valuation-details','export-freight-evidence','export-profitability']){$(id).disabled=true;$(id).onclick=null;}stop?.();stop=null;}
onAuthStateChanged(auth,async user=>{clear();const g=gen;if(!user){status(ar('يرجى تسجيل الدخول من مساحة CATCH','Sign in from CATCH workspace'));return;}try{const path=fs.doc(db,'members',user.uid),m=(await fs.getDocFromServer(path)).data();if(g!==gen)return;member=m;if(!m?.active||!grants('branch.read')||!any(['sales.read','inventory.read','repair.read']))throw Error('Denied');const rows=SINGLE_BRANCH_MODE?[docrow(await fs.getDocFromServer(ref('branches',STORE_BRANCH_ID)))]:m.role==='owner'?await pages(col('branches')):await Promise.all((m.branchIds??[]).filter(branchOK).map(async id=>docrow(await fs.getDocFromServer(ref('branches',id)))));if(g!==gen)return;branches=visibleStoreRows(rows.filter(b=>b.active&&branchOK(b.id))).map(b=>({id:b.id,name:b.name??b.id}));if(SINGLE_BRANCH_MODE&&m.role==='owner'){const source=await fs.getDocFromServer(fs.doc(db,'demoWorkspaces','catchmobile'));if(g!==gen)return;const state=source.data()?.state;if(state?.cutover){if(!branches.length||!isCutoverMarker(state.cutover)||!await matchesArchivedSource(state,state.cutover))throw Error('Historical source unavailable');const archive=await fs.getDocFromServer(ref('imports',state.cutover.archiveId));if(g!==gen)return;if(archive.data()?.status!=='verified'||archive.data().sourceHash!==state.cutover.sourceHash||archive.data().resultHash!==state.cutover.resultHash)throw Error('Historical archive not verified');archivedStoreState=state;}else if(source.exists()||!branches.length)currentStoreMode=true;}
 if(currentStoreMode)setOptions('branch',[[STORE_BRANCH_ID,ar('المتجر','Store')]],STORE_BRANCH_ID);else{if(!branches.length)throw Error('Store not active or not assigned');setOptions('branch',branches.map(b=>[b.id,b.name]),branches[0].id);}if(SINGLE_BRANCH_MODE)bindStoreField($('branch'));const now=dateKey(new Date());$('from').value=now.slice(0,7)+'-01';$('to').value=now;$('customer-comparison').hidden=currentStoreMode||!customerAnalyticsAllowed();$('compare-customers').checked=false;$('workspace').hidden=false;status(SINGLE_BRANCH_MODE?ar('حدد الفترة ثم حمل التقرير','Choose a period, then load data'):ar('حدد الفرع والفترة ثم حمل التقرير','Choose a branch and period, then load data'));stop=fs.onSnapshot(path,{includeMetadataChanges:true},snap=>{if(snap.metadata.fromCache)return;const v=snap.data();if(!v?.active||JSON.stringify([v.role,v.branchIds,v.permissions])!==JSON.stringify([m.role,m.branchIds,m.permissions])){clear();status(ar('تغيرت صلاحياتك، اعد فتح القسم','Access changed; reopen this module'));}},()=>{clear();status(absent());});}catch(e){if(g===gen){clear();status(ar('تعذر فتح التقرير لهذا الحساب. تحقق من الاتصال وصلاحية المحل.','Report unavailable for this account. Check connection and store access.'));}}});
