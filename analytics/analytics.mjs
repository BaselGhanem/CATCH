import {exportXlsx} from '../exports/xlsx.mjs';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import * as fs from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {dateKey,deriveSales,stock,repairs,saleLines,DAY} from './model.mjs';
const app=initializeApp({apiKey:'AIzaSyAkLxyX9UOCk7AwwMdGiZ8ITiR_rKrFfmA',authDomain:'catch-262b5.firebaseapp.com',projectId:'catch-262b5',appId:'1:596446097181:web:d54fac69ddafa0d9273bf4'}),auth=getAuth(app),db=fs.getFirestore(app);
const $=id=>document.getElementById(id),root=['erp','catchmobile'],col=(...p)=>fs.collection(db,...root,...p),ref=(...p)=>fs.doc(db,...root,...p),ar=(a,b)=>locale==='ar'?a:b;
let locale='ar',theme='light',gen=0,member=null,branches=[],loaded=null,stop=null,report=null;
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
async function pages(collection,clauses=[],order=fs.documentId()){
 const rows=[];let previous;
 for(let i=0;i<12;i++){safe();const snap=await fs.getDocsFromServer(fs.query(collection,...clauses,fs.orderBy(order),...(previous?[fs.startAfter(previous)]:[]),fs.limit(150)));rows.push(...snap.docs.map(docrow));if(snap.size<150)return rows;previous=snap.docs.at(-1);}
 throw Error('Limit: 1800 records. Narrow the date range.');
}
const start=x=>new Date(x+'T00:00:00+03:00');
const range=(from,to)=>[fs.where('at','>=',fs.Timestamp.fromDate(start(from))),fs.where('at','<',fs.Timestamp.fromMillis(+start(to)+DAY))];
async function optional(b,key,permit,clauses=[],order){if(!permit)return null;try{return await pages(col('branches',b.id,key),clauses,order);}catch(e){b.errors.push(key+': '+(e.code??e.message));return null;}}
async function readBranch(b,from,to){
 const r={...b,errors:[]}, when=range(from,to);
 const [sales,returns,catalog,inventory,devices,costs,intakes,lifecycles,warranties]=await Promise.all([
 optional(r,'salesReceipts',grants('sales.read'),when,'at'),optional(r,'approvedReturns',grants('sales.read'),when,'at'),
 optional(r,'catalog',grants('inventory.read')),optional(r,'inventory',grants('inventory.read')),optional(r,'devices',grants('inventory.read')),
 optional(r,'costVersions',grants('cost.read')&&grants('profit.read')),optional(r,'repairIntakes',grants('repair.read'),when,'at'),
 optional(r,'repairLifecycles',grants('repair.read')),optional(r,'repairServiceWarranties',grants('repair.read'))]);
 Object.assign(r,{sales,returns,catalog:catalog&&all(catalog),inventory,devices,costs:costs&&all(costs),intakes,lifecycles:lifecycles&&all(lifecycles),warranties});
 r.originals=all(sales??[]);const missing=[...new Set((returns??[]).map(x=>x.saleId))].filter(x=>!r.originals.has(x)&&typeof x==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(x)&&!['.','..'].includes(x));
 if(missing.length>300){r.errors.push('Original invoice lookup limit');r.returns=null;}
 else for(let i=0;i<missing.length;i+=20)await Promise.all(missing.slice(i,i+20).map(async id=>{try{const d=await fs.getDocFromServer(ref('branches',b.id,'salesReceipts',id));if(d.exists())r.originals.set(id,docrow(d));}catch(e){r.errors.push('Original invoice unavailable');}}));
 return r;
}
function setOptions(id,values,old){const q=$(id),selected=old??q.value;q.replaceChildren(new Option(ar('الكل','All'),''),...values.map(([value,name])=>new Option(name,value)));if([...q.options].some(x=>x.value===selected))q.value=selected;}
function controls(){const products=new Map(),actors=new Map(),cats=new Map();for(const b of loaded?.data??[]){for(const [id,p] of b.catalog??[]){products.set(id,p.name??id);if(p.category)cats.set(p.category,p.category);}for(const s of b.originals.values()){if(s.actor)actors.set(s.actor,loaded.names.get(s.actor)??('UID '+s.actor.slice(0,8)+'…'));for(const l of saleLines(s)??[])if(!products.has(l.sku))products.set(l.sku,l.sku);}}setOptions('sku',[...products]);setOptions('actor',[...actors]);setOptions('category',[...cats]);$('category').disabled=!cats.size;}
function card(label,value,detail){const c=el('article',null,'kpi');c.append(el('p',label),el('strong',value),el('small',detail));$('kpis').append(c);}
function bars(target,rows,format){target.replaceChildren();if(!rows.length){target.append(el('p',ar('لا توجد سجلات للفترة المختارة','No records in this period')));return;}const max=Math.max(1,...rows.map(x=>Math.abs(x[1]))),wrapper=el('div',null,'bars');for(const [label,value] of rows){const item=el('div',null,'bar'),track=el('div',null,'track'),fill=el('div',null,'fill'+(value<0?' negative':''));fill.style.width=(100*Math.abs(value)/max)+'%';track.append(fill);item.append(el('span',label),track,el('b',format(value)));wrapper.append(item);}target.append(wrapper);}
const states={received:['مستلم','Received'],diagnosing:['قيد الفحص','Diagnosing'],awaiting_quote:['بانتظار الموافقة','Awaiting quote'],repairing:['قيد الصيانة','Repairing'],quality:['فحص الجودة','Quality check'],ready:['جاهز','Ready'],delivered:['تم التسليم','Delivered'],cancelled:['ملغى','Cancelled']};
function render(){
 if(!loaded)return;const opts={from:loaded.from,to:loaded.to,sku:$('sku').value,actor:$('actor').value,category:$('category').value},s=deriveSales(loaded.data,opts),i=stock(loaded.data),r=repairs(loaded.data,opts);report={s,i,r,opts};$('kpis').replaceChildren();
 const sv=x=>s.valid?x:null;
 card(ar('صافي الفواتير','Net invoiced'),fmt(sv(s.net),money),ar('شامل الضريبة بعد المرتجعات','Tax inclusive, less posted returns'));
 card(ar('الفواتير','Invoices'),fmt(sv(s.invoices)),ar('عدد الفواتير المميزة','Distinct invoices'));
 card(ar('الوحدات الصافية','Net units'),fmt(sv(s.units)),ar('المبيع ناقص المرتجع','Sold less returned'));
 card(ar('متوسط البيع','Average invoice'),fmt(sv(s.avg),money),ar('اجمالي الاسطر المباعة قبل المرتجع / الفواتير','Selected sales before returns / invoices'));
 if(grants('profit.read')&&grants('cost.read')){card(ar('هامش المبيعات قبل المرتجع','Pre-return sales margin'),fmt(sv(s.grossMargin),x=>num(x*100)+'%'),ar('دون الضريبة؛ لا يشمل المصروفات او المرتجع','Ex-tax; no expenses or returns'));card(ar('قيمة المخزون','Inventory at cost'),fmt(i.value,money),ar('الرصيد الحالي لكامل الفرع','Current entire branch'));}
 if(grants('inventory.read'))card(ar('وحدات المخزون','Stock units'),fmt(i.available?i.units:null),ar('الرصيد الحالي لكامل الفرع','Current entire branch'));
 if(grants('repair.read')){card(ar('طلبات الصيانة','Repair intakes'),fmt(r.available?r.received:null),ar('الطلبات المستلمة في الفترة','Cohort received during period'));card(ar('متوسط وقت التسليم','Average time to delivery'),fmt(r.available?r.avgHours:null,x=>num(x)+ar(' ساعة',' h')),ar('من الاستلام للتسليم المثبت','Intake to recorded delivery'));}
 if(s.valid){bars($('chart'),s.trend.slice(-31).map(([k,d])=>[k,d.net]),money);const div=el('div',null,'table'),table=el('table'),head=el('thead'),tr=el('tr');[ar('الصنف','Product'),ar('صافي القيمة','Net value'),ar('الوحدات','Units')].forEach(x=>tr.append(el('th',x)));head.append(tr);const body=el('tbody');s.groups.forEach(x=>{const tr=el('tr');tr.append(el('td',x.name),el('td',money(x.net)),el('td',num(x.units)));body.append(tr);});table.append(head,body);div.append(table);$('products').replaceChildren(div);}
 else for(const id of ['chart','products'])$(id).replaceChildren(el('p',ar('تعذر تأكيد اكتمال بيانات المبيعات او المطابقة','Sales source incomplete or reconciliation unavailable')));
 if(r.available)bars($('repair'),Object.entries(r.states).map(([k,v])=>[states[k]?.[locale==='ar'?0:1]??k,v]),num);else $('repair').replaceChildren(el('p',absent()));
 const alerts=[...i.alerts,...r.alerts];for(const b of loaded.data)for(const w of b.warranties??[]){const at=w.issuedAt?.toDate?.();if(at&&Number.isInteger(w.days)){const left=Math.ceil((+at+w.days*DAY-Date.now())/DAY);if(left>=0&&left<=30)alerts.push({branch:b.name,label:w.id,detail:ar('كفالة صيانة تنتهي خلال ','Service warranty expires in ')+left+ar(' يوم',' days')});}}
 $('alerts').replaceChildren(...(alerts.length?alerts.map(x=>el('div',x.branch+' | '+x.label+' | '+x.detail,'alert')):[el('p',ar('لا توجد تنبيهات ضمن المصادر المقروءة','No alerts in available data'))]));
 $('scope').textContent=[loaded.data.map(x=>x.name).join(' / '),loaded.from+' — '+loaded.to,ar('المخزون الحالي والصيانة لا يتاثران بفلتر الصنف او الموظف','Current stock and repair are not affected by product/actor filters'),ar('الرسم يعرض آخر 31 يوما فيها حركات','Chart shows last 31 transaction days')].join(' • ');
 $('definitions').replaceChildren(el('p',ar('المبيعات من salesReceipts والمرتجعات من approvedReturns بتاريخ التسجيل. تنسب المرتجعات لمنفذ البيع الاصلي. التكلفة من costVersions غير المعدلة. الصيانة حسب repairIntakes و repairLifecycles. لا تستخدم بيانات محلية او سجلات طلبات الاعتماد باعتبارها حركة مالية.','Sales: salesReceipts and approvedReturns by posting date; returns attributed to original actor. Immutable costVersions and repairIntakes / repairLifecycles. Approval requests are not posted transactions.')),el('p',ar('لا تتوفر حاليا قيود مالية كاملة او هدف بيع موثق او هوية فني مكلف او تواريخ دورات مخزون؛ لذلك لا يحسب صافي الربح ودوران المخزون وانتاجية الفني والاحتفاظ بالعميل. تنبيه الصيانة بعد 7 ايام معيار متابعة وليس موعد وعد العميل.','Complete accounting, targets, technician assignment and inventory aging are not yet available. Net profit, turnover, technician productivity and retention are not computed. Seven days is a review threshold, not a delivery promise.')),el('p',ar('المصادر غير المتاحة: ','Unavailable sources: ')+(loaded.data.flatMap(x=>x.errors.map(e=>x.name+' '+e)).join(' | ')||'—')));

 const brief=[];
 if(s.valid){
  const top=s.groups.find(x=>x.net>0);if(top)brief.push([ar('الصنف الاعلى بصافي الفواتير','Top item by net invoiced'),top.name+' | '+money(top.net),ar('راجع توفره وطلباته قبل زيادة المخزون.','Check availability and demand before reordering.')]);
  if(s.gross>0)brief.push([ar('حركة المرتجعات مقابل البيع','Return movement relative to sales'),num(100*s.returns/s.gross)+'%',ar('مقارنة المبالغ المسجلة في الفترة، وليست نسبة ارجاع دفعة الفواتير نفسها.','Period posting ratio, not the return rate of the identical invoice cohort.')]);
  const days=Math.round((+start(opts.to)-+start(opts.from))/DAY)+1;
  if(days>=14&&s.invoices>=10&&s.net>=0)brief.push([ar('تقدير 30 يوما - معدل الفترة','30-day run-rate estimate'),money(Math.round(s.net/days*30)),ar('صافي الفواتير ÷ عدد ايام الفترة × 30. فرضية ثبات المعدل، وليس توقعا مؤكدا.','Net invoiced / calendar days × 30; assumes the rate holds, not a confirmed forecast.')]);
 }
 if(i.available&&i.alerts.length)brief.push([ar('مراجعة المخزون','Review stock'),num(i.alerts.length),ar('اصناف نفد رصيدها ضمن الفروع المختارة. راجع سجل الطلب قبل الشراء.','Out-of-stock rows across selected branches. Review demand before purchase.')]);
 if(r.available&&r.alerts.length)brief.push([ar('متابعة الصيانة','Repair follow-up'),num(r.alerts.length),ar('طلبات مفتوحة منذ 7 ايام او اكثر. راجع موعد التسليم مع الفني.','Open at least seven days. Confirm delivery expectations with the technician.')]);
 $('decision-brief').replaceChildren(...(brief.length?brief.map(([title,value,why])=>{const box=el('article',null,'brief-card');box.append(el('small',title),el('strong',value),el('p',why));return box;}):[el('p',ar('ما في بيانات كافية لاستخلاص قرار موثوق.','Insufficient records for a supported insight.'))]));
 $('export').disabled=!s.valid;$('export-xlsx').disabled=!s.valid;
}
function applyLocale(){document.documentElement.lang=locale;document.documentElement.dir=locale==='ar'?'rtl':'ltr';$('locale').textContent=locale==='ar'?'EN':'عربي';$('title').textContent=ar('تحليلات الاداء','Performance intelligence');$('subtitle').textContent=ar('بيانات الفروع التشغيلية المؤكدة فقط','Verified operational branch data only');document.querySelectorAll('[data-ar]').forEach(e=>e.textContent=e.dataset[locale]);if(member)setOptions('branch',branches.map(b=>[b.id,b.name]));if(loaded){controls();render();}}
$('locale').onclick=()=>{locale=locale==='ar'?'en':'ar';applyLocale();};$('theme').onclick=()=>{theme=theme==='light'?'dark':'light';document.documentElement.dataset.theme=theme;};
for(const id of ['sku','actor','category'])$(id).onchange=render;
const csvCell=v=>'"'+(typeof v==='number'?String(v):String(v??'').replace(/^([=+@-])/,"'$1")).replaceAll('"','""')+'"';
$('export').onclick=()=>{if(!report?.s.valid)return;const {s,opts}=report;const csv=[['Date from',opts.from,'Date to',opts.to],['Branch',loaded.data.map(x=>x.name).join(' / '),'SKU filter',opts.sku||'All','Actor filter',opts.actor||'All','Category filter',opts.category||'All'],['SKU','Product','Gross JOD','Returns JOD','Net JOD','Net units'],...s.groups.map(x=>[x.id,x.name,x.gross/1000,x.returns/1000,x.net/1000,x.units])].map(x=>x.map(csvCell).join(',')).join('\r\n');const url=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'})),a=el('a');a.href=url;a.download='CATCH-sales-'+opts.from+'-'+opts.to+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('export-xlsx').onclick=()=>{if(!report?.s.valid)return;const {s,opts}=report,branch=loaded.data.map(x=>x.name).join(' / ');exportXlsx('CATCH-sales-'+opts.from+'-'+opts.to,'Sales',['Branch','From','To','SKU','Product','Gross JOD','Returns JOD','Net JOD','Net units','Actor filter','Category filter'],s.groups.map(x=>[branch,opts.from,opts.to,x.id,x.name,x.gross/1000,x.returns/1000,x.net/1000,x.units,opts.actor||'All',opts.category||'All']),{moneyColumns:[5,6,7],rtl:locale==='ar'});};
$('report-print').onclick=()=>{if(report)window.print();};
$('filters').onsubmit=async e=>{e.preventDefault();const g=++gen,from=$('from').value,to=$('to').value,bid=$('branch').value,selected=branches.filter(x=>!bid||x.id===bid);loaded=null;report=null;$('report').hidden=true;if(!from||!to||from>to||(+start(to)-+start(from))/DAY>366){status(ar('اختر فترة صحيحة لا تتجاوز سنة','Choose a period of at most 367 days'));return;}if(!selected.length)return;if(selected.length>3){status(ar('اختر فرعا واحدا لتقليل القراءات','Select one branch to reduce reads'));return;}
 const button=$('filters').querySelector('button');button.disabled=true;status(ar('جاري تحميل البيانات من Firebase...','Reading data from Firebase...'));
 try{const data=[];for(const b of selected){if(g!==gen)return;data.push(await readBranch(b,from,to));}if(g!==gen)return;
  const names=new Map();if(member.role==='owner'){try{const actors=[...new Set(data.flatMap(b=>[...b.originals.values()].map(v=>v.actor)))].filter(x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x));if(actors.length<=80)await Promise.all(actors.map(async id=>{try{const doc=await fs.getDocFromServer(fs.doc(db,'members',id));if(doc.exists()&&doc.data().name)names.set(id,doc.data().name);}catch{}}));}catch{}}
  if(g!==gen)return;loaded={data,from,to,names};controls();$('report').hidden=false;render();status(ar('تم تحديث البيانات من الخادم','Data refreshed from server'));
 }catch(e){if(g===gen)status(ar('تعذر تحميل البيانات. تحقق من الاتصال والصلاحيات.','Unable to load data. Check connection and permissions.'));}finally{button.disabled=false;}
};
function clear(){gen++;member=null;loaded=null;report=null;branches=[];$('workspace').hidden=true;$('report').hidden=true;for(const id of ['kpis','chart','products','repair','alerts','definitions','decision-brief'])$(id).replaceChildren();stop?.();stop=null;}
onAuthStateChanged(auth,async user=>{clear();const g=gen;if(!user){status(ar('يرجى تسجيل الدخول من مساحة CATCH','Sign in from CATCH workspace'));return;}try{const path=fs.doc(db,'members',user.uid),m=(await fs.getDocFromServer(path)).data();if(g!==gen)return;member=m;if(!m?.active||!grants('branch.read')||!any(['sales.read','inventory.read','repair.read']))throw Error('Denied');const rows=m.role==='owner'?await pages(col('branches')):await Promise.all((m.branchIds??[]).filter(branchOK).map(async id=>docrow(await fs.getDocFromServer(ref('branches',id)))));if(g!==gen)return;branches=rows.filter(b=>b.active&&branchOK(b.id)).map(b=>({id:b.id,name:b.name??b.id}));if(!branches.length)throw Error('No branch');setOptions('branch',branches.map(b=>[b.id,b.name]),branches[0].id);const now=dateKey(new Date());$('from').value=now.slice(0,7)+'-01';$('to').value=now;$('workspace').hidden=false;status(ar('حدد الفرع والفترة ثم حمل التقرير','Choose a branch and period, then load data'));stop=fs.onSnapshot(path,{includeMetadataChanges:true},snap=>{if(snap.metadata.fromCache)return;const v=snap.data();if(!v?.active||JSON.stringify([v.role,v.branchIds,v.permissions])!==JSON.stringify([m.role,m.branchIds,m.permissions])){clear();status(ar('تغيرت صلاحياتك، اعد فتح القسم','Access changed; reopen this module'));}},()=>{clear();status(absent());});}catch(e){if(g===gen){clear();status(ar('لا توجد صلاحية او فرع فعال لهذا التقرير','No permission or active branch for this report'));}}});
