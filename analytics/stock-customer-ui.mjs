import {exportXlsx} from '../exports/xlsx.mjs';

const make=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt!=null)e.textContent=txt;if(cls)e.className=cls;return e;};
const byId=id=>document.getElementById(id);
function table(headers,rows){
 const wrap=make('div',null,'table insight-table'),t=make('table'),head=make('thead'),tr=make('tr');
 for(const h of headers){const th=make('th',h);th.scope='col';tr.append(th);}
 head.append(tr);const body=make('tbody');for(const row of rows){const rr=make('tr');for(const v of row)rr.append(make('td',v));body.append(rr);}
 t.append(head,body);wrap.append(t);return wrap;
}
function mini(label,value,detail){
 const x=make('article',null,'insight-mini');x.append(make('small',label),make('strong',value),make('p',detail));return x;
}
const percent=(x,num,absent)=>x==null?absent():num(x*100)+'%';
export function renderInventoryDetail(v,{ar,num,absent,opts,locale,costAllowed=false,money}){
 const target=byId('inventory-intelligence'),button=byId('export-stock-detail');
 target.replaceChildren();button.disabled=!v||(!v.rows.length&&!v.available);
 if(!v)return;
 const f=n=>n==null?absent():num(n),cards=make('div',null,'insight-minis');
 cards.append(
 mini(ar('وحدات بعمر موثق','Units with verified age'),f(v.age?.dated),ar('من اقتناء الجهاز او الرصيد الافتتاحي دون حركات','Device acquisition or untouched opening lot')),
 mini(ar('اقدم من 90 يوما','Older than 90 days'),f(v.age?.old),ar('وحدات عمرها مثبت، لا يشمل المجهول','Verified age only; unknowns excluded')),
 mini(ar('عمر غير معروف','Unknown age'),f(v.age?.unknown),ar('لا يستنتج عمر الدفعات من اخر حركة','No lot-age guessing from last movement')),
 mini(ar('دوران كمية قابل للحساب','Quantity turnover available'),v.available?num(v.knownTurnover)+' / '+num(v.rows.length):absent(),ar('للاصناف ذات الرصيدين المتحققين فقط','Only items with validated boundary balances')));
 if(costAllowed)cards.append(mini(ar('دوران بالقيمة موثق','Cost turnover available'),v.available?num(v.rows.filter(x=>x.costTurnover).length)+' / '+num(v.rows.length):absent(),ar('اصناف بتكلفة اقتناء واحدة مثبتة','Single verified acquisition cost only')));
 target.append(cards,make('p',ar('العمر يقاس بتاريخ اليوم '+v.today+'، والتغطية حسب صافي الوحدات في الفترة المحددة؛ لا تتاثر هذه الشاشة بفلتر منفذ البيع. دوران الكمية للفترة المنتهية اليوم يحسب من صافي البيع ÷ متوسط رصيد البداية والرصيد الحالي المتحققين، وليس دوران تكلفة المخزون.','Age measured on '+v.today+'; demand cover uses net units in the chosen period, ignoring sales actor. Quantity turnover for a period ending today is net sold / mean verified opening and current balances, not cost-based inventory turnover.'),'muted'));
 if(!v.available)target.append(make('p',ar('بعض مصادر المخزون غير متاحة او غير متطابقة؛ لا تعرض المجاميع الناقصة كأنها مكتملة.','Some inventory sources are unavailable or inconsistent; incomplete totals are not asserted.'),'insight-warning'));
 if(!v.rows.length){target.append(make('p',ar('لا توجد اصناف مطابقة ضمن البيانات المحملة.','No matching inventory records in the available data.')));return;}
 const rows=[...v.rows].sort((a,b)=>(b.age.old-a.age.old)||(b.qty-a.qty)||a.name.localeCompare(b.name));
 const headers=[ar('الفرع','Branch'),ar('الصنف','Product'),ar('المتوفر','On hand'),ar('صافي الوحدات','Net units'),ar('تغطية ايام','Cover days'),ar('رصيد البداية*','Opening*'),ar('دوران كمية*','Unit turns*'),ar('0–30 يوم','0–30 d'),ar('31–90 يوم','31–90 d'),ar('91+ يوم','91+ d'),ar('عمر مجهول','Age unknown'),ar('اخر حركة','Last move')];
 if(costAllowed)headers.push(ar('رصيد بداية بالتكلفة','Opening at cost'),ar('رصيد حالي بالتكلفة','Closing at cost'),ar('تكلفة صافي البيع','Net cost of sales'),ar('دوران بالتكلفة','Cost turns'));
 target.append(table(headers,rows.map(x=>[x.branch,x.name,f(x.qty),f(x.net),f(x.cover),f(x.turnover?.opening),f(x.turnover?.turns),f(x.age.young),f(x.age.medium),f(x.age.old),f(x.age.unknown),x.lastMovement??'—',...(costAllowed?[x.costTurnover?.opening==null?absent():money(x.costTurnover.opening),x.costTurnover?.closing==null?absent():money(x.costTurnover.closing),x.costTurnover?.netCost==null?absent():money(x.costTurnover.netCost),f(x.costTurnover?.turns)]:[])])));
 if(costAllowed)target.append(make('p',ar('دوران التكلفة = تكلفة صافي البيع ÷ متوسط قيمة رصيدي بداية ونهاية الفترة، فقط بتكلفة اقتناء واحدة مثبتة دون مرتجع تالف او استبدال او تعديل غير متحقق. لا يعد دوران المخزون الشامل او متوسطا يوميا.','Cost turnover = net cost of sales / mean opening and closing values, for one verified acquisition cost with no damaged returns, exchanges or unverified adjustments. Not whole-stock or daily average turnover.'),'muted'));
 target.append(make('p',ar('* الرصيد الافتتاحي داخل الفترة يعاد بناؤه فقط اذا تطابقت حركة البيع والمرتجع مع اخر معرف وتوقيت للمخزون الحالي ولم توجد حركات شراء او جرد او صيانة او استبدال غير محسوبة. لا يمكن اعتبار بقية الاصناف صفر دوران.','* Opening balance is reconstructed only when sale/return records agree with the current stock marker and timestamp, with no unmatched purchase, count, repair or exchange movement. Other items are unavailable, never zero turnover.'),'muted'));
 button.onclick=()=>{
  exportXlsx('CATCH-inventory-intelligence-'+opts.from+'-'+opts.to,'Inventory',
   ['Branch','From','To','Stock as of','SKU','Product','On hand','Net units','Daily net units','Demand cover days','Verified opening','Verified avg units','Unit turns','Age 0-30','Age 31-90','Age 91+','Age unknown','Last movement','Data complete',...(costAllowed?['Opening cost JOD','Closing cost JOD','Net COGS JOD','Cost turns']:[])],
   rows.map(x=>[x.branch,opts.from,opts.to,v.today,x.sku,x.name,x.qty,x.net??'Unavailable',x.daily??'Unavailable',x.cover??'Unavailable',x.turnover?.opening??'Unavailable',x.turnover?.average??'Unavailable',x.turnover?.turns??'Unavailable',x.age.young,x.age.medium,x.age.old,x.age.unknown,x.lastMovement??'Unavailable',v.available?'Yes':'Partial source',...(costAllowed?[x.costTurnover?x.costTurnover.opening/1000:'Unavailable',x.costTurnover?x.costTurnover.closing/1000:'Unavailable',x.costTurnover?x.costTurnover.netCost/1000:'Unavailable',x.costTurnover?.turns??'Unavailable']:[])]),{rtl:locale==='ar'});
 };
}
export function renderCustomerDetail(v,{ar,num,absent,opts,locale,compare,money}){
 const target=byId('customer-intelligence'),button=byId('export-customer-detail');
 target.replaceChildren();button.disabled=!v?.complete&&!v?.rows?.some(x=>x.complete);
 if(!v)return;
 const f=n=>n==null?absent():num(n),p=n=>percent(n,num,absent),m=n=>n==null?absent():money(n),cards=make('div',null,'insight-minis');
 cards.append(
 mini(ar('فواتير بهوية موثقة','Invoices linked to CRM'),f(v.linked),ar('من '+f(v.allInvoices)+' فاتورة | تغطية '+p(v.coverage),'Of '+f(v.allInvoices)+' invoices | coverage '+p(v.coverage))),
 mini(ar('عملاء موثقون','Identified customers'),f(v.unique),ar('عميل واحد لكل فرع','Distinct customer in each branch')),
 mini(ar('شراء مكرر','Repeat purchase'),p(v.repeatRate),ar(f(v.repeat)+' عميل لديه فاتورتان او اكثر','Customers with 2+ invoices: '+f(v.repeat))),
 mini(ar('احتفاظ مقارنة بالفترة السابقة','Prior-period retention'),p(v.retentionRate),ar('العملاء العائدون '+f(v.retained)+' من '+f(v.priorCustomers),'Returning '+f(v.retained)+' of '+f(v.priorCustomers))));
 const valueCards=make('div',null,'insight-minis');
 valueCards.append(
 mini(ar('قيمة فواتير العملاء الموثقين','Identified customer invoice value'),m(v.linkedValue),ar('قبل المرتجع ودون الضريبة | تغطية القيمة ','Before returns, ex tax | value coverage ')+p(v.valueCoverage)),
 mini(ar('متوسط فاتورة مرتبطة','Average linked invoice'),m(v.averageInvoice),ar('القيمة ÷ عدد الفواتير المرتبطة','Value / identified invoices')),
 mini(ar('متوسط قيمة العميل','Average customer invoice value'),m(v.averageCustomer),ar('قيمة الفواتير لكل عميل موثق','Invoice value per identified customer')),
 mini(ar('قيمة العملاء المتكررين','Repeat buyer value share'),p(v.repeatValueShare),ar('حصة من قيمة الفواتير الموثقة','Share of identified invoice value')),
 mini(ar('تركيز اكبر 5 عملاء','Top 5 customer concentration'),p(v.top5ValueShare),ar('لا تعرض الاسماء او المعرفات','No names or IDs shown')),
 mini(ar('تغير قيمة العملاء الموثقين','Identified invoice value change'),p(v.linkedValueChange),ar('مقارنة الفترة السابقة المكافئة','Against equal-length prior period')));
 target.append(cards,valueCards,make('p',ar('تحتسب فواتير الاجل المثبتة وفواتير البيع النقدي ذات ربط العميل الموثق. لا تمثل كافة عملاء المتجر؛ تستثنى الفواتير غير المربوطة والاستبدال. نحسب نشاط الفاتورة المثبتة، وليس دفعات الاقساط او الطلبات المعلقة.','Includes verified CRM-linked cash invoices and confirmed credit schedules. This is not all-store retention: unlinked cash and exchange receipts are not counted. Counts are posted invoice activity, not payments or approval requests.'),'muted'));
 if(v.includesWholesale)target.append(make('p',ar('تتضمن هذه النظرة ايضا فواتير الجملة ذات التسعيرة المعتمدة المرتبطة بهوية عميل، عند تحقق المصدر.','This owner view also includes verified customer-linked approved wholesale invoices.'),'muted'));
 if(!v.complete)target.append(make('p',ar('بيانات الفواتير او ارتباطات العملاء غير مكتملة، لذلك اخفينا ارقام النطاق غير الموثوق.','Invoice or customer link data is incomplete, so unverified aggregate values are unavailable.'),'insight-warning'));
 if(!compare)target.append(make('p',ar('للاحتفاظ، اختر مقارنة الفترة السابقة من الفلاتر ثم حمل البيانات.','To compute retention, enable previous-period comparison and reload data.'),'muted'));
 else if(!v.priorComplete)target.append(make('p',ar('الفترة السابقة غير مكتملة؛ لا يمكن حساب الاحتفاظ منها.','Previous-period sources are incomplete; retention cannot be calculated.'),'insight-warning'));
 else target.append(make('p',ar('الفترة السابقة المكافئة: ','Equal-length prior period: ')+v.previous.from+' — '+v.previous.to,'muted'));
 const headers=[ar('الفرع','Branch'),ar('الفواتير','Invoices'),ar('مرتبطة','Linked'),ar('تغطية','Coverage'),ar('العملاء','Customers'),ar('كرروا الشراء','Repeat buyers'),ar('تكرار %','Repeat %'),ar('عملاء سابقون','Prior buyers'),ar('عادوا','Returned'),ar('احتفاظ %','Retention %'),ar('قيمة مرتبطة','Linked value'),ar('تغطية القيمة','Value coverage'),ar('متوسط الفاتورة','Avg invoice'),ar('تركيز اكبر 5','Top 5 share')];
 const rows=[{branch:ar('الاجمالي','Total'),...v},...v.rows];
 target.append(table(headers,rows.map(x=>[x.branch,f(x.allInvoices),f(x.linked),p(x.coverage),f(x.unique),f(x.repeat),p(x.repeatRate),f(x.priorCustomers),f(x.retained),p(x.retentionRate),m(x.linkedValue),p(x.valueCoverage),m(x.averageInvoice),p(x.top5ValueShare)])));
 button.onclick=()=>{
  const val=x=>x==null?'Unavailable':x,rate=x=>x==null?'Unavailable':x*100;
  exportXlsx('CATCH-customer-intelligence-'+opts.from+'-'+opts.to,'Identified customers',
   ['Branch','From','To','Prior from','Prior to','Invoices','Verified CRM-linked invoices','Coverage %','Identified customers','Repeat buyers','Repeat %','Prior customers','Retained buyers','Retention %','All invoice value ex tax JOD','Linked invoice value ex tax JOD','Value coverage %','Average linked invoice JOD','Average customer invoice value JOD','Repeat buyer value share %','Top 5 value share %','Prior linked invoice value JOD','Linked value change %','Scope'],
   rows.map(x=>[x.branch,opts.from,opts.to,v.previous?.from??'Not loaded',v.previous?.to??'Not loaded',val(x.allInvoices),val(x.linked),rate(x.coverage),val(x.unique),val(x.repeat),rate(x.repeatRate),val(x.priorCustomers),val(x.retained),rate(x.retentionRate),val(x.allValue==null?null:x.allValue/1000),val(x.linkedValue==null?null:x.linkedValue/1000),rate(x.valueCoverage),val(x.averageInvoice==null?null:x.averageInvoice/1000),val(x.averageCustomer==null?null:x.averageCustomer/1000),rate(x.repeatValueShare),rate(x.top5ValueShare),val(x.priorLinkedValue==null?null:x.priorLinkedValue/1000),rate(x.linkedValueChange),'Verified CRM-linked cash/credit and authorized wholesale invoices; pre-return ex-tax invoice value; branch/customer pair; no customer IDs or names']),{rtl:locale==='ar'});
 };
}
