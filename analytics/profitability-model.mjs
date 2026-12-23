import {dateKey,saleLines} from './model.mjs';
import {validatedExchangeReversal,verifiedExchangeCost} from '../finance/exchange-reversal-model.mjs';
import {isCreditReturn,validCreditReturn} from '../payments/credit-refund-model.mjs';
const int=x=>Number.isSafeInteger(x)&&x>=0;
const key=x=>typeof x==='string'&&x.length>0;
const inPeriod=(x,o)=>{const k=dateKey(x.at);return k&&k>=o.from&&k<=o.to;};
const blank=()=>({sales:0,returns:0,saleCost:0,recoveredCost:0,sold:0,returned:0,damaged:0,unknownCost:0});
function exactCost(costs,l){
 const c=costs?.get(l.costVersion);
 if(!c||c.productId!==l.sku||(c.serial??null)!==(l.serial??null)||!int(c.costFils)||!int(c.costFils*l.qty))return null;
 return c.costFils*l.qty;
}
function finalize(r,complete){
 const net=r.sales-r.returns,cogs=r.saleCost-r.recoveredCost;
 const valid=complete&&!r.unknownCost&&[net,cogs,r.sales,r.returns].every(Number.isSafeInteger);
 return {...r,net:complete?net:null,cogs:valid?cogs:null,profit:valid?net-cogs:null,margin:valid&&net>0?(net-cogs)/net:null};
}
// Operational contribution only: recorded invoice revenue ex tax, less immutable original
// sale-line costs, plus cost restored for verified sellable returns/exchange reversals.
// Does not include overhead, payroll, repairs, taxes, freight not capitalized or posted GL.
export function salesProfitability(branches,opts){
 const rows=new Map(),total=blank(),issues=[];let complete=true;
 const bad=(b,msg)=>{complete=false;issues.push(b.id+': '+msg);};
 const row=(b,sku)=>{const k=b.id+'/'+sku;if(!rows.has(k))rows.set(k,{branch:b.name,sku,name:b.catalog?.get(sku)?.name??sku,...blank()});return rows.get(k);};
 const sum=(r,field,n)=>{r[field]+=n;total[field]+=n;};
 for(const b of branches){
  if(![b.sales,b.returns,b.exchangeReversals].every(Array.isArray)){bad(b,'Missing sales, returns or exchange source');continue;}
  if(opts.category&&!b.catalog){bad(b,'Missing category source');continue;}
  const match=(sku,actor)=>(!opts.sku||sku===opts.sku)&&(!opts.actor||actor===opts.actor)&&(!opts.category||b.catalog?.get(sku)?.category===opts.category);
  const seen=new Set(),intervals=new Map(),reversed=new Set(),saleIds=new Set();
  for(const s of b.sales){
   if(!inPeriod(s,opts)||!key(s.id)||saleIds.has(s.id)){bad(b,'Invalid or duplicate sale');continue;}
   saleIds.add(s.id);const ls=saleLines(s);
   if(!ls||new Set(ls.map(l=>l.sku)).size!==ls.length){bad(b,'Unsupported sale');continue;}
   for(const l of ls){if(!match(l.sku,s.actor))continue;const r=row(b,l.sku);sum(r,'sales',l.total-l.tax);sum(r,'sold',l.qty);const c=exactCost(b.costs,l);if(c===null)sum(r,'unknownCost',1);else sum(r,'saleCost',c);}
  }
  for(const v of b.exchangeReversals){
   const x=validatedExchangeReversal(v,b.originals?.get(v.id));
   if(!inPeriod(v,opts)||!x||reversed.has(x.id)){bad(b,'Invalid or duplicate exchange reversal');continue;}
   reversed.add(x.id);
   if(!match(x.sku,x.originalActor))continue;
   const r=row(b,x.sku);sum(r,'returns',x.total-x.tax);sum(r,'returned',1);
   const c=verifiedExchangeCost(x,b.costs?.get(x.costVersion));if(!c)sum(r,'unknownCost',1);else sum(r,'recoveredCost',c.amount);
  }
  for(const v of b.returns){
   const s=b.originals?.get(v.saleId),ls=s&&saleLines(s),l=ls?.find(x=>x.sku===v.sku),start=v.beforeQty,end=start+v.qty;
   if(!inPeriod(v,opts)||!key(v.id)||seen.has(v.id)||!l||ls.filter(x=>x.sku===v.sku).length!==1||reversed.has(v.saleId)||s.format==='spark-exchange-v1'||v.format!=='return-spark-v1'||!['sellable','damaged'].includes(v.condition)||!int(start)||!int(v.qty)||v.qty===0||end>l.qty||!int(v.total)||v.total!==Math.floor(l.total*end/l.qty)-Math.floor(l.total*start/l.qty)||v.costVersion!==l.costVersion||(v.serial??null)!==(l.serial??null)||dateKey(s.at)==null||dateKey(s.at)>dateKey(v.at)||(s.format==='spark-credit-v1'&&!validCreditReturn(v,s))||(isCreditReturn(v)&&!validCreditReturn(v,s))){bad(b,'Unmatched or invalid return');continue;}
   seen.add(v.id);const id=v.saleId+'/'+v.sku,prior=intervals.get(id)??[];
   if(prior.some(([a,z])=>start<z&&a<end)){bad(b,'Overlapping return quantities');continue;}prior.push([start,end]);intervals.set(id,prior);
   if(!match(v.sku,s.actor))continue; const r=row(b,v.sku),tax=v.total-v.qty*l.unitPrice;
   if(!int(tax)||tax>l.tax){bad(b,'Return tax mismatch');continue;}
   sum(r,'returns',v.total-tax);sum(r,'returned',v.qty);
   if(v.condition==='damaged'){sum(r,'damaged',v.qty);continue;}
   const c=exactCost(b.costs,{...l,qty:v.qty});if(c===null)sum(r,'unknownCost',1);else sum(r,'recoveredCost',c);
  }
 }
 return {complete,issues,totals:finalize(total,complete),rows:[...rows.values()].map(r=>finalize(r,complete)).sort((a,b)=>(b.profit??-Infinity)-(a.profit??-Infinity)||a.sku.localeCompare(b.sku))};
}
