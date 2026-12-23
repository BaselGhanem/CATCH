import {exportXlsx} from '../exports/xlsx.mjs';
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
export function renderProfitability(result,{ar,num,money,absent,opts,locale}){
 const root=document.getElementById('profitability-content'),btn=document.getElementById('export-profitability'),t=result.totals;
 const note=el('p',ar('مؤشر ربح تشغيلي للمبيعات فقط: صافي قيمة الفواتير دون الضريبة، ناقص تكلفة البيع المسجلة، زائد تكلفة المرتجعات الصالحة المسترجعة. المرتجع التالف لا يعيد التكلفة. لا يشمل المصروفات والرواتب والصيانة او الشحن غير المرسمل، وليس صافي الربح المحاسبي.','Recorded sales gross profit only: net ex-tax invoice value less recorded sale cost plus recovered sellable return cost. Damaged returns do not recover cost. Excludes expenses, payroll, repairs and uncapitalized freight; not statutory net profit.'));
 const kpis=el('div',null,'kpis profit-kpis'),fmt=x=>x==null?absent():money(x),pct=x=>x==null?absent():num(100*x)+'%';
 for(const [title,value,detail] of [[ar('صافي البيع دون الضريبة','Net sales ex tax'),fmt(t.net),ar('حسب تاريخ تسجيل البيع والمرتجع','By posting date')],[ar('تكلفة المبيعات الصافية','Net recorded COGS'),fmt(t.cogs),ar('ناقص تكلفة المرتجعات الصالحة','After recovered cost')],[ar('مجمل ربح المبيعات','Recorded sales gross profit'),fmt(t.profit),ar('قبل المصروفات والتكاليف غير المرسملة','Before expenses and uncapitalized costs')],[ar('هامش الربح','Gross margin'),pct(t.margin),ar('عندما تكون قيمة البيع الصافية موجبة','When net revenue is positive')]]){
  const card=el('article',null,'kpi');card.append(el('p',title),el('strong',value),el('small',detail));kpis.append(card);
 }
 const coverage=el('p',!result.complete?ar('مصدر غير مكتمل او حركة غير مطابقة: لا توجد نتيجة مؤكدة.','Incomplete source or unmatched movement; no verified result.'):t.unknownCost?ar('عدد اسطر التكلفة غير المتاحة: ','Missing exact cost lines: ')+num(t.unknownCost):ar('التكلفة متاحة لجميع الاسطر المقروءة ضمن الفلاتر.','Exact costs available for all selected source lines.'),'alert');
 const cols=[ar('الصنف','Product'),ar('المبيع','Sales ex tax'),ar('المرتجع','Returns ex tax'),ar('الصافي','Net ex tax'),ar('تكلفة صافية','Net COGS'),ar('مجمل الربح','Gross profit'),ar('الهامش','Margin'),ar('تالف (وحدة)','Damaged units'),ar('اسطر تكلفة مجهولة','Unknown cost lines')];
 const wrap=el('div',null,'table'),table=el('table'),head=el('thead'),tr=el('tr'),body=el('tbody');cols.forEach(c=>tr.append(el('th',c)));head.append(tr);
 for(const r of result.rows){const line=el('tr');[r.name+' · '+r.sku,fmt(result.complete?r.sales:null),fmt(result.complete?r.returns:null),fmt(r.net),fmt(r.cogs),fmt(r.profit),pct(r.margin),result.complete?num(r.damaged):absent(),num(r.unknownCost)].forEach(v=>line.append(el('td',v)));body.append(line);}
 table.append(head,body);wrap.append(table);
 const ranked=result.rows.filter(r=>r.profit!=null&&r.profit!==0).sort((a,b)=>Math.abs(b.profit)-Math.abs(a.profit)).slice(0,8),max=Math.max(1,...ranked.map(r=>Math.abs(r.profit)));
 const chart=el('div',null,'profit-chart');chart.append(el('h3',ar('اكثر الاصناف تاثيرا على مجمل الربح','Largest gross-profit impact')));
 for(const r of ranked){const entry=el('div',null,'profit-bar'),track=el('div',null,'profit-track'),bar=el('div',null,'profit-fill'+(r.profit<0?' profit-loss':''));bar.style.width=100*Math.abs(r.profit)/max+'%';track.append(bar);entry.append(el('span',r.name),track,el('strong',money(r.profit)));chart.append(entry);}
 root.replaceChildren(note,kpis,coverage,...(ranked.length?[chart]:[]),wrap);
 if(!result.rows.length)root.append(el('p',ar('لا توجد اصناف في الفترة والفلاتر المحددة.','No product rows within selected period and filters.')));
 btn.disabled=!result.complete||!result.rows.length;
 const value=x=>x==null?'Unavailable':x/1000;
 btn.onclick=()=>{if(btn.disabled||!result.complete)return;exportXlsx('CATCH-gross-profit-'+opts.from+'-'+opts.to,'Recorded gross profit',['From','To','Branch','SKU','Product','Sales ex tax JOD','Returns ex tax JOD','Net ex tax JOD','Net recorded COGS JOD','Gross profit JOD','Margin %','Damaged units','Unknown cost lines','Actor filter','Category filter'],result.rows.map(r=>[opts.from,opts.to,r.branch,r.sku,r.name,value(r.sales),value(r.returns),value(r.net),value(r.cogs),value(r.profit),r.margin==null?'Unavailable':r.margin*100,r.damaged,r.unknownCost,opts.actor||'All',opts.category||'All']),{moneyColumns:[5,6,7,8,9],rtl:locale==='ar'});};
}
