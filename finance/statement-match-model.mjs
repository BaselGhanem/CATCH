// Statement rows never leave this browser. Only explicit, unique source references
// with exact signed amounts and dates match automatically. Amount-only candidates
// remain unconfirmed.
import {signedFils} from './reconciliation-model.mjs';
const MAX_ROWS=10000,MAX_TEXT=2500000;
const fail=m=>{throw Error(m)};
function csv(text){
 if(typeof text!=='string'||text.length>MAX_TEXT)fail('الملف يتجاوز الحجم المسموح.');
 text=text.replace(/^\uFEFF/,'');let rows=[],row=[],field='',quoted=false,closed=false;
 function cell(){row.push(field);field='';closed=false;}
 function line(){cell();if(row.some(x=>x.trim()))rows.push(row);row=[];if(rows.length>MAX_ROWS+1)fail('اكبر من 10000 حركة؛ قسم الكشف.');}
 for(let i=0;i<text.length;i++){
  const ch=text[i];
  if(quoted){if(ch==='"'){if(text[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}else field+=ch;continue;}
  if(ch===','){cell();continue;}
  if(ch==='\r'||ch==='\n'){if(ch==='\r'&&text[i+1]==='\n')i++;line();continue;}
  if(closed)fail('CSV غير سليم بعد علامة الاقتباس.');
  if(ch==='"'){if(field)fail('CSV غير سليم.');quoted=true;}else field+=ch;
 }
 if(quoted)fail('CSV يحتوي خلية اقتباس غير مكتملة.');
 if(row.length||field||closed)line();
 return rows;
}
const dateOk=x=>/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00Z'))&&new Date(x+'T00:00Z').toISOString().slice(0,10)===x;
const refOk=x=>typeof x==='string'&&x.length<=180&&!/[\u0000-\u001F\u007F]/.test(x);
export function parseStatement(text,from,to){
 if(!dateOk(from)||!dateOk(to)||from>to)fail('حدد فترة صحيحة.');
 const rows=csv(text);if(!rows.length)fail('الكشف فارغ.');
 const header=rows.shift().map(x=>x.trim().toLowerCase().replace(/[ _-]/g,''));
 const fields=['date','reference','amount'],required=fields.map(k=>header.indexOf(k)),ledgerPos=header.indexOf('ledgerreference');
 if(required.some(x=>x<0)||new Set(header).size!==header.length||header.some(h=>![...fields,'ledgerreference'].includes(h)))fail('استخدم اعمدة Date, Reference, Amount و LedgerReference الاختياري فقط.');
 if(!rows.length)fail('الكشف لا يحتوي حركات.');
 return rows.map((cells,i)=>{
  const number=i+2;if(cells.length!==header.length)fail('عدد الاعمدة غير صحيح في السطر '+number);
  const [date,reference,value]=required.map(p=>cells[p].trim()),ledgerRef=ledgerPos<0?'':cells[ledgerPos].trim();
  if(!dateOk(date)||date<from||date>to)fail('تاريخ غير صحيح او خارج الفترة في السطر '+number);
  if(!reference||!refOk(reference)||!refOk(ledgerRef))fail('المرجع غير صالح في السطر '+number);
  let amount;try{amount=signedFils(value)}catch{fail('المبلغ غير صالح في السطر '+number+'؛ رقم موقّع بثلاث منازل عشرية كحد اقصى.');}
  if(amount===0)fail('الحركة لا يمكن ان تكون صفرا في السطر '+number);
  return {row:number,date,reference,ledgerRef,amount};
 });
}
const index=(rows,key)=>{
 const m=new Map();for(const r of rows){const k=key(r);let list=m.get(k);if(!list){list=[];m.set(k,list);}list.push(r);}return m;
};
export function matchStatement(statement,details){
 if(!Array.isArray(statement)||!Array.isArray(details)||statement.length>MAX_ROWS||details.length>MAX_ROWS)fail('عدد الحركات خارج النطاق.');
 const led=details.map((v,i)=>{
  if(!Array.isArray(v)||v.length!==4||!dateOk(v[0])||!refOk(v[1])||!v[1]||!Number.isSafeInteger(v[2])||!Number.isSafeInteger(v[3])||v[2]<0||v[3]<0||(v[2]>0)===(v[3]>0))fail('مصدر النظام غير مكتمل.');
  return {i,date:v[0],reference:v[1],amount:v[2]-v[3]};
 });
 const bankByRef=index(statement,x=>x.reference),ledgerByRef=index(led,x=>x.reference),ledgerByDateAmount=index(led,x=>x.date+'|'+x.amount);
 const intentions=index(statement,x=>x.ledgerRef||x.reference),used=new Set(),results=[];
 for(const s of statement){
  const requested=s.ledgerRef||s.reference,byRef=ledgerByRef.get(requested)||[],same=byRef.filter(x=>x.date===s.date&&x.amount===s.amount),possible=ledgerByDateAmount.get(s.date+'|'+s.amount)||[];
  let status='unmatched_statement',chosen=null,candidates=[];
  if(bankByRef.get(s.reference).length>1||intentions.get(requested).length>1){status='duplicate_statement';}
  else if(byRef.length){
   if(same.length===1&&!used.has(same[0].i)){status='matched';chosen=same[0];used.add(chosen.i);}
   else {status=same.length>1||used.has(same[0]?.i)?'ambiguous':'reference_mismatch';candidates=byRef;}
  }else if(possible.length){status=possible.length===1?'candidate_only':'ambiguous';candidates=possible;}
  results.push({statement:s,ledger:chosen,status,candidates:candidates.map(x=>x.reference)});
 }
 const unmatchedLedger=led.filter(x=>!used.has(x.i)),sums=x=>({inflow:x.filter(r=>r.amount>0).reduce((n,r)=>n+r.amount,0),outflow:-x.filter(r=>r.amount<0).reduce((n,r)=>n+r.amount,0)});
 const statementTotals=sums(statement),ledgerTotals=sums(led),matchedTotals=sums(results.filter(x=>x.status==='matched').map(x=>x.statement));
 return {results,unmatchedLedger,statementTotals,ledgerTotals,matchedTotals,matched:used.size,statementCount:statement.length,ledgerCount:led.length};
}
export async function matchFingerprint(result,branch,from,to,channel,ledgerHash){
 const data=['catch-line-reconciliation-v1',branch,from,to,channel,ledgerHash,result.results.map(r=>[r.statement.row,r.statement.date,r.statement.reference,r.statement.amount,r.statement.ledgerRef,r.status,r.ledger?.reference??'']),result.unmatchedLedger.map(x=>[x.date,x.reference,x.amount])];
 return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(data))))].map(x=>x.toString(16).padStart(2,'0')).join('');
}
