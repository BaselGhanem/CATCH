import {exportXlsx} from '../exports/xlsx.mjs';
const el=(t,x)=>{const n=document.createElement(t);if(x!=null)n.textContent=x;return n;};
export function renderTechnicianDetail(v,{ar,num,absent,opts,locale,names}){
 const target=document.getElementById('technician-intelligence'),button=document.getElementById('export-technician-detail');
 target.replaceChildren();const f=x=>x==null?absent():num(x);
 button.disabled=!v.available;button.onclick=null;
 target.append(el('p',ar('حسب تاريخ التسليم المثبت، وليس تاريخ الاستلام. لا يحسب التعيين او ساعات العمل الفعلية او الراتب من هذه البيانات.','By recorded delivery date, not intake date. Assignment count, actual labor hours and payroll are not inferred.')));
 target.append(el('p',ar('تسليم كلي / مثبت للفني / غير منسوب: ','Total / technician-verified / unattributed deliveries: ')+[v.totals?.delivered,v.totals?.verified,v.totals?.unattributed].map(f).join(' / ')));
 if(!v.available){target.append(el('p',ar('المصدر غير مكتمل، المجاميع غير متاحة.','Incomplete evidence; totals unavailable.')));return;}
 const table=el('table'),head=el('thead'),h=el('tr'),body=el('tbody');[ar('الفرع','Branch'),ar('الفني','Technician'),ar('التسليم المثبت','Verified deliveries'),ar('متوسط ساعات الجودة الى التسليم','Mean quality-to-delivery hours')].forEach(t=>h.append(el('th',t)));head.append(h);
 for(const r of v.rows){const tr=el('tr');[r.branch,names?.get(r.uid)||r.uid,f(r.deliveries),f(r.avgHours)].forEach(t=>tr.append(el('td',t)));body.append(tr);}
 table.append(head,body);const wrap=el('div');wrap.className='table insight-table';wrap.append(table);target.append(wrap);
 button.onclick=()=>exportXlsx('CATCH-technicians-'+opts.from+'-'+opts.to,'Verified delivery',['From','To','Branch','Technician UID','Verified deliveries','Mean quality-to-delivery hours','All deliveries in branch','Unattributed in branch'],v.coverage.flatMap(c=>{const rows=v.rows.filter(r=>r.branch===c.branch);return rows.length?rows.map(r=>[opts.from,opts.to,r.branch,r.uid,r.deliveries,r.avgHours,c.delivered,c.unattributed]):[[opts.from,opts.to,c.branch,'No verified attribution',0,'Unavailable',c.delivered,c.unattributed]];}),{rtl:locale==='ar'});
}
