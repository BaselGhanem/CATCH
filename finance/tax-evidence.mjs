import {validatedExchangeReversal} from './exchange-reversal-model.mjs';
import {dayOf} from './model.mjs?v=basket3';
const valid=n=>Number.isSafeInteger(n)&&n>=0;
const supported=['spark-v1','spark-v2','spark-v3','spark-credit-v1','spark-exchange-v1'];
const lines=s=>s?.format==='spark-v3'?[s.a,s.b,s.c]:s?.format==='spark-v2'?[s.a,s.b]:supported.includes(s?.format)?[s]:[];
const good=l=>l&&typeof l.sku==='string'&&valid(l.qty)&&l.qty>0&&valid(l.unitPrice)&&valid(l.tax)&&valid(l.total)&&l.total===l.qty*l.unitPrice+l.tax;
export function registeredTax(sales,returns,originals,exchangeReversals=[],exchangeIssues=[]){
 const rows=[],issues=[...exchangeIssues];
 for(const s of sales){
  const ls=lines(s);if(!ls.length||!ls.every(good)||ls.reduce((n,l)=>n+l.total,0)!==s.total){issues.push(s.id+' - فاتورة غير مكتملة');continue;}
  for(const l of ls)rows.push({kind:'sale',id:s.id,number:s.number,date:dayOf(s.at),sku:l.sku,qty:l.qty,base:l.qty*l.unitPrice,tax:l.tax,total:l.total});
 }
 for(const r of returns){
  const s=originals.get(r.saleId),l=lines(s).find(x=>x?.sku===r.sku);
  if(r.format!=='return-spark-v1'||!good(l)||!valid(r.qty)||!r.qty||!valid(r.beforeQty)||r.beforeQty+r.qty>l.qty||!valid(r.total)||r.total!==Math.floor(l.total*(r.beforeQty+r.qty)/l.qty)-Math.floor(l.total*r.beforeQty/l.qty)){issues.push(r.id+' - مرجع مردود غير مكتمل');continue;}
  const base=r.qty*l.unitPrice,tax=r.total-base;if(!valid(tax)){issues.push(r.id+' - ضريبة مردود غير مطابقة');continue;}
  rows.push({kind:'return',id:r.id,number:r.saleNumber,date:dayOf(r.at),sku:r.sku,qty:-r.qty,base:-base,tax:-tax,total:-r.total});
 }
 if(exchangeReversals===null)issues.push('Exchange reversal source unavailable');
 const seen=new Set();
 for(const r of exchangeReversals??[]){const x=validatedExchangeReversal(r,originals.get(r.id));if(!x||seen.has(r.id)){issues.push(r.id+' - مرجع الغاء استبدال غير مكتمل');continue;}seen.add(r.id);rows.push({kind:'exchange_reversal',id:r.id,number:r.saleNumber,date:dayOf(r.at),sku:r.sku,qty:-1,base:-(r.total-r.tax),tax:-r.tax,total:-r.total});}
 const totals=rows.reduce((a,r)=>{a.base+=r.base;a.tax+=r.tax;a.total+=r.total;return a;},{base:0,tax:0,total:0});
 return {rows:rows.sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id)),issues,totals:issues.length?null:totals};
}
