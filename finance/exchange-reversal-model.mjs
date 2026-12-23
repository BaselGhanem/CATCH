// Pure adapter shared by ledger, sales, cash reconciliation and tax reports.
// Fetch source sales and reversal parents independently of requested report period.
import {isExactExchange} from '../procurement/exchange-reversal.mjs';
const channels=['cash','card','cliq'];
const id=v=>typeof v==='string'&&v.length>0;
const sameTime=(a,b)=>{const n=x=>x?.toMillis?.()??+new Date(x);return Number.isFinite(n(a))&&n(a)===n(b);};
export function validatedExchangeReversal(r,s){
 if(!r||!s||!isExactExchange(s)||r.format!=='exchange-reversal-v1'||r.id!==s.id||!id(r.actor)||!id(r.approvedBy)||r.actor===r.approvedBy||!id(r.intentId))return null;
 if(!sameTime(r.saleAt,s.at)||!r.at||!Number.isFinite(r.at?.toMillis?.()??+new Date(r.at))||(r.at?.toMillis?.()??+new Date(r.at))<(s.at?.toMillis?.()??+new Date(s.at))||s.tax>s.total||!['saleNumber','sku','serial','costVersion','inSku','inImei','total','tax','tradeCredit'].every(k=>r[k]===(k==='saleNumber'?s.number:s[k]))||!channels.every(k=>r.paid?.[k]===s.paid[k]))return null;
 const cashDue=channels.reduce((n,k)=>n+r.paid[k],0);
 return {id:r.id,sku:s.sku,qty:1,originalActor:s.actor,actor:r.actor,at:r.at,total:s.total,tax:s.tax,tradeCredit:s.tradeCredit,refundDue:cashDue,paid:{...s.paid},serial:s.serial,costVersion:s.costVersion,
  debit:{returns:s.total-s.tax,tax:s.tax},credit:{inventory:s.tradeCredit,refund:cashDue}};
}
export function verifiedExchangePayout(p,reversal){
 if(!p||!reversal||p.saleId!==reversal.id||!channels.includes(p.method)||typeof p.amount!=='number'||!Number.isSafeInteger(p.amount)||p.amount<=0||p.amount!==reversal.paid[p.method]||!id(p.reference)||!id(p.actor)||!p.at)return null;
 const date=x=>x?.toMillis?.()??+new Date(x);if(!Number.isFinite(date(p.at))||date(p.at)<date(reversal.at))return null;
 return {id:reversal.id+'/'+p.method,saleId:reversal.id,method:p.method,at:p.at,actor:p.actor,amount:p.amount,reference:p.reference,debit:{refund:p.amount},credit:{[p.method]:p.amount}};
}
export function verifiedExchangeCost(reversal,cost){
 if(!reversal||!cost||cost.productId!==reversal.sku||cost.serial!==reversal.serial||!Number.isSafeInteger(cost.costFils)||cost.costFils<0)return null;
 return {amount:cost.costFils,debit:{inventory:cost.costFils},credit:{cogs:cost.costFils}};
}
export function classifyExchangeSources({reversals,payouts,originals,costs=new Map()}){
 const valid=[],payments=[],issues=[],parents=new Map(),seen=new Set(),refs=new Set(),badPayoutIds=new Set();
 for(const r of reversals??[]){const v=validatedExchangeReversal(r,originals.get(r.id));if(!v||parents.has(v.id)){issues.push('Invalid or duplicate exchange reversal '+r.id);continue;}parents.set(v.id,v);valid.push({...v,cost:verifiedExchangeCost(v,costs.get(v.costVersion))});}
 for(const p of payouts??[]){const v=verifiedExchangePayout(p,parents.get(p.saleId));if(!v){issues.push('Unmatched exchange payout '+p.saleId+'/'+p.method);continue;}if(seen.has(v.id)||refs.has(v.reference)){issues.push('Duplicate exchange payout '+v.id);badPayoutIds.add(v.id);for(const prior of payments)if(prior.reference===v.reference)badPayoutIds.add(prior.id);continue;}seen.add(v.id);refs.add(v.reference);payments.push(v);}
 return {reversals:valid,payouts:payments.filter(p=>!badPayoutIds.has(p.id)),issues};
}
