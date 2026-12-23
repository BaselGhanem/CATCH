import {parseStatement,matchStatement,matchFingerprint} from './statement-match-model.mjs';
import {exportXlsx} from '../exports/xlsx.mjs';
const $=id=>document.getElementById(id),el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const labels={matched:'مطابقة مؤكدة',duplicate_statement:'مرجع مكرر - مراجعة',ambiguous:'عدة احتمالات',reference_mismatch:'مرجع بتفاصيل مختلفة',candidate_only:'اقتراح فقط',unmatched_statement:'حركة كشف بلا مقابل',unmatched_ledger:'حركة نظام بلا مقابل'};
const fmt=n=>n.toLocaleString('en-JO',{minimumFractionDigits:3,maximumFractionDigits:3});
export function bindStatementMatch({getEvidence,valid,can,notify,run}){
 let analysis=null,generation=0,expanded=false;
 const current=()=>getEvidence(),ready=x=>!!x&&valid(x.t)&&can();
 const text=(v)=>$('statementStatus').textContent=v;
 function reset(){++generation;analysis=null;expanded=false;$('statementLinePanel').hidden=true;$('statementFile').value='';$('statementSummary').replaceChildren();$('statementRows').replaceChildren();$('statementActions').hidden=true;$('lineMatchExport').disabled=true;text('');}
 function show(){const x=current();$('statementLinePanel').hidden=!ready(x);}
 function download(filename,content){const u=URL.createObjectURL(new Blob([content],{type:'text/csv;charset=utf-8'})),a=el('a');a.href=u;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}
 function metrics(){
  const r=analysis.result,target=$('statementSummary');target.replaceChildren();
  const entries=[['سطور الكشف',r.statementCount],['حركات النظام',r.ledgerCount],['مطابقة مؤكدة',r.matched],['كشف يحتاج متابعة',r.statementCount-r.matched],['نظام بلا مقابل',r.unmatchedLedger.length],['فرق الداخل JOD',fmt((r.statementTotals.inflow-r.ledgerTotals.inflow)/1000)],['فرق الخارج JOD',fmt((r.statementTotals.outflow-r.ledgerTotals.outflow)/1000)]];
  for(const [label,value] of entries){const card=el('div',undefined,'statement-metric');card.append(el('span',label),el('strong',String(value)));target.append(card);}
 }
 function rows(filter='all'){
  if(!analysis)return [];
  const r=analysis.result,bank=r.results.map(x=>({status:x.status,row:x.statement.row,date:x.statement.date,reference:x.statement.reference,statement:x.statement.amount,ledgerRef:x.ledger?.reference??x.statement.ledgerRef,ledger:x.ledger?.amount??null,candidates:x.candidates.join(' | ')})),missing=r.unmatchedLedger.map(x=>({status:'unmatched_ledger',row:'',date:x.date,reference:'',statement:null,ledgerRef:x.reference,ledger:x.amount,candidates:''}));
  if(filter==='ledger')return missing;if(filter==='matched')return bank.filter(x=>x.status==='matched');if(filter==='unresolved')return [...bank.filter(x=>x.status!=='matched'),...missing];return [...bank,...missing];
 }
 function draw(){
  if(!analysis||!ready(analysis.evidence))return;const data=rows($('statementFilter').value),target=$('statementRows'),cap=expanded?data.length:Math.min(250,data.length);target.replaceChildren();
  $('statementShowAll').hidden=data.length<=250||expanded;
  const table=el('table'),head=el('thead'),hr=el('tr');for(const label of ['الحالة','السطر','التاريخ','مرجع الكشف','قيمة الكشف JOD','مرجع النظام','قيمة النظام JOD','مرشحات غير مؤكدة'])hr.append(el('th',label));head.append(hr);table.append(head);const body=el('tbody'),frag=document.createDocumentFragment();
  for(const x of data.slice(0,cap)){const tr=el('tr');tr.dataset.status=x.status;for(const value of [labels[x.status],x.row,x.date,x.reference,x.statement===null?'':fmt(x.statement/1000),x.ledgerRef,x.ledger===null?'':fmt(x.ledger/1000),x.candidates])tr.append(el('td',String(value??'')));frag.append(tr);}
  body.append(frag);table.append(body);if(data.length)target.append(table);else target.append(el('p','لا توجد حركات ضمن هذا الفلتر.'));
  if(cap<data.length)target.prepend(el('p','عرض '+cap+' من '+data.length+' حركة. اختر عرض كل النتائج أو Excel.'));
 }
 async function process(){
  const x=current();if(!ready(x))throw Error('اقرا مصادر الفترة اولا.');
  const file=$('statementFile').files?.[0];if(!file||file.size>2500000)throw Error('اختر CSV لا يتجاوز 2.5 MB.');
  const g=++generation;analysis=null;$('lineMatchExport').disabled=true;$('statementRows').replaceChildren();$('statementSummary').replaceChildren();$('statementActions').hidden=true;text('جاري المطابقة...');
  try{const s=parseStatement(await file.text(),x.t.from,x.t.to),result=matchStatement(s,x.details),fingerprint=await matchFingerprint(result,x.t.b,x.t.from,x.t.to,x.channel,x.hash);
   if(g!==generation||!ready(x)||x!==current())return;analysis={evidence:x,result,fingerprint};expanded=false;metrics();$('statementActions').hidden=false;$('statementFilter').value='all';$('lineMatchExport').disabled=false;draw();text('تمت المطابقة محليا. لم يسجل النظام حركة او يعدل اي رصيد.');
  }catch(e){if(g===generation)text(e.message);throw e;}
 }
 $('statementTemplate').onclick=()=>{if(ready(current()))download('CATCH-statement-template.csv','\uFEFFDate,Reference,Amount,LedgerReference\r\n');};
 $('statementLedger').onclick=()=>{const x=current();if(!ready(x))return;exportXlsx('CATCH-ledger-'+x.t.from+'-'+x.t.to,'Ledger',['Date','LedgerReference','Amount JOD','Direction'],x.details.map(v=>[v[0],v[1],(v[2]-v[3])/1000,v[2]>0?'In':'Out']),{moneyColumns:[2],rtl:false});};
 $('statementFile').onchange=()=>{++generation;analysis=null;expanded=false;$('lineMatchExport').disabled=true;$('statementActions').hidden=true;$('statementRows').replaceChildren();$('statementSummary').replaceChildren();text('اضغط مطابقة الحركات.');};
 $('statementProcess').onclick=()=>run(process);
 $('statementFilter').onchange=()=>{expanded=false;draw();};
 $('statementShowAll').onclick=()=>{expanded=true;draw();};
 $('lineMatchExport').onclick=()=>{if(!analysis||!ready(analysis.evidence)||current()!==analysis.evidence)return;exportXlsx('CATCH-statement-match-'+analysis.evidence.t.from+'-'+analysis.evidence.t.to,'Match evidence',['Status','CSV row','Date','Statement reference','Statement JOD','Ledger reference','Ledger JOD','Unconfirmed candidates','Evidence SHA256'],rows().map(x=>[labels[x.status],x.row,x.date,x.reference,x.statement===null?'':x.statement/1000,x.ledgerRef,x.ledger===null?'':x.ledger/1000,x.candidates,analysis.fingerprint]),{moneyColumns:[4,6],rtl:false});};
 $('statementNote').onclick=()=>{if(!analysis||!ready(analysis.evidence)||current()!==analysis.evidence)return;const r=analysis.result,note='مطابقة تفصيلية محلية: '+r.matched+'/'+r.statementCount+' سطر كشف مؤكد؛ '+r.unmatchedLedger.length+' حركة نظام بلا مقابل. SHA256 '+analysis.fingerprint;const input=$('reconNote'),previous=input.value.trim();if(previous.includes(analysis.fingerprint)){notify('ملخص الدليل موجود في الملاحظة.');return;}if(previous.length+note.length+2>300){notify('لا تكفي مساحة الملاحظة؛ اختصر التفسير اولا.');return;}input.value=(previous?previous+' | ':'')+note;input.dispatchEvent(new Event('input',{bubbles:true}));notify('اضيف مرجع المطابقة دون حفظ اي مستند كشف خارجي.');};
 return {reset,show};
}
