import {exportXlsx} from '../exports/xlsx.mjs';
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
export function renderCurrentStore(result,{ar,num,money,absent,opts,locale,archived=false}){
 const target=document.getElementById('current-store-content'),button=document.getElementById('export-current-store'),t=result.total;
 const f=x=>x==null?absent():money(x),n=x=>x==null?absent():num(x);
 const cards=el('div',null,'kpis');
 const add=(label,value,detail)=>{const c=el('article',null,'kpi');c.append(el('p',label),el('strong',value),el('small',detail));cards.append(c);};
 add(ar('صافي البيع المسجل','Recorded net sales'),f(t.net),ar('ناقص قيمة المرتجع','Less returns'));
 add(ar('تكلفة البيع الصافية','Recorded net cost'),f(t.cogs),ar('ناقص التكلفة المسترجعة','Less recovered cost'));
 add(ar('مجمل ربح المبيعات','Recorded gross profit'),f(t.profit),ar('قبل المصروفات','Before expenses'));
 add(ar('هامش الربح','Gross margin'),result.valid&&t.net>0?num(t.profit/t.net*100)+'%':absent(),ar('من صافي الفواتير','Of recorded net sales'));
 add(ar('عدد الفواتير','Invoices'),n(result.invoices),ar('الفواتير المميزة بالفترة','Distinct posted invoices'));
 add(archived?ar('قيمة المخزون وقت النقل','Stock value at cutover'):ar('قيمة المخزون الحالية','Current recorded stock value'),f(result.stock?.value),ar('حسب التكلفة المحفوظة','At recorded unit cost'));
 const note=el('p',(archived?ar('سجل تاريخي محفوظ للقراءة فقط. لا يضاف رصيد اقفاله الى المخزون الحي. ','Read-only historical records. Historical closing stock is not added to live stock. '):'')+ar('يعرض التقرير حركات المتجر المحفوظة فعليا، دون دمج اي سجلات اخرى. الضريبة ليست مفصولة في هذه الفواتير. خصم الفاتورة الموزع على الاصناف هو توزيع تناسبي للمبلغ المسجل، وليس خصما محفوظا لكل صنف.','This report shows the existing store records, without joining other data. Tax is not separately recorded. Whole-invoice discount is proportionally allocated only for SKU analysis.'));
 const wrap=el('div',null,'table'),table=el('table'),thead=el('thead'),tr=el('tr'),tbody=el('tbody');
 [ar('الصنف','Product'),ar('البيع','Sales'),ar('المرتجع','Returns'),ar('صافي البيع','Net sales'),ar('التكلفة الصافية','Net cost'),ar('مجمل الربح','Gross profit'),ar('الوحدات الصافية','Net units')].forEach(x=>tr.append(el('th',x)));thead.append(tr);
 for(const r of result.rows){const x=el('tr');[r.name,f(result.valid?r.sales:null),f(result.valid?r.returns:null),f(r.net),f(r.cogs),f(r.profit),n(result.valid?r.units:null)].forEach(v=>x.append(el('td',v)));tbody.append(x);}table.append(thead,tbody);wrap.append(table);
 const chart=el('div',null,'profit-chart');chart.append(el('h3',ar('صافي المبيعات اليومي','Daily recorded net sales')));const d=result.trend.slice(-31),max=Math.max(1,...d.map(x=>Math.abs(x[1])));
 for(const [date,value] of d){const bar=el('div',null,'profit-bar'),track=el('div',null,'profit-track'),fill=el('div',null,'profit-fill'+(value<0?' profit-loss':''));fill.style.width=100*Math.abs(value)/max+'%';track.append(fill);bar.append(el('span',date),track,el('strong',f(value)));chart.append(bar);}
 target.replaceChildren(note,cards,...(!result.valid?[el('p',ar('بعض الحركات غير مكتملة او غير مطابقة؛ اخفينا المجاميع بدلا من عرض ارقام غير مؤكدة.','Some records do not reconcile; incomplete totals are unavailable.'),'alert')]:[]),...(d.length?[chart]:[]),wrap);
 button.disabled=!result.valid;button.onclick=()=>{if(button.disabled)return;exportXlsx('CATCH-current-store-'+opts.from+'-'+opts.to,'Recorded store sales',['From','To','Product','Recorded sales JOD','Recorded returns JOD','Net sales JOD','Net cost JOD','Gross profit JOD','Net units','Scope'],result.rows.map(r=>[opts.from,opts.to,r.name,r.sales/1000,r.returns/1000,r.net/1000,r.cogs/1000,r.profit/1000,r.units,'Existing store; tax not separately recorded; proportional invoice discount']),{moneyColumns:[3,4,5,6,7],rtl:locale==='ar'});};
}
