import {validatedExchangeReversal} from '../finance/exchange-reversal-model.mjs';
export const DAY=86400000;
export const dateKey=value=>{
 if(value==null)return null; const d=value?.toDate?.()??new Date(value);
 if(!Number.isFinite(+d))return null;
 const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Amman',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d);
 const o=Object.fromEntries(p.map(x=>[x.type,x.value]));return `${o.year}-${o.month}-${o.day}`;
};
const nonnegative=x=>Number.isSafeInteger(x)&&x>=0;
export function saleLines(s){
 const lines=s.format==='spark-v3'?[s.a,s.b,s.c]:s.format==='spark-v2'?[s.a,s.b]:['spark-v1','spark-credit-v1','spark-exchange-v1'].includes(s.format)?[s]:[];
 if(!lines.length||!lines.every(x=>x&&typeof x.sku==='string'&&nonnegative(x.qty)&&x.qty>0&&nonnegative(x.total)&&nonnegative(x.unitPrice)&&nonnegative(x.tax)&&x.total===x.qty*x.unitPrice+x.tax)||!nonnegative(s.total)||lines.reduce((a,x)=>a+x.total,0)!==s.total)return null;
 return lines;
}
export function deriveSales(branches,{from,to,sku='',actor='',category=''}){
 const groups=new Map(), trend=new Map(), invoices=new Set();let valid=true,costKnown=true, gross=0,returns=0,units=0,soldExTax=0,saleCost=0,unmatched=0,unknown=0;
 const within=x=>{const k=dateKey(x.at);return k&&k>=from&&k<=to};
 const bump=(map,k,amount,sold=0,returned=0)=>{const x=map.get(k)||{gross:0,returns:0,net:0,units:0};x.gross+=amount>0?amount:0;x.returns+=amount<0?-amount:0;x.net+=amount;x.units+=sold-returned;map.set(k,x)};
 for(const b of branches){
  if(!b.sales||!b.returns||b.exchangeReversals===null){valid=false;continue;}
  const matches=(skuId,employee)=> (!sku||sku===skuId)&&(!actor||actor===employee)&&(!category||category===(b.catalog?.get(skuId)?.category??''));
  const productKey=id=>b.catalog?.get(id)?.name||id;
  for(const sale of b.sales){if(!within(sale))continue;const lines=saleLines(sale);if(!lines){unknown++;valid=false;continue;}
   for(const l of lines){if(!matches(l.sku,sale.actor))continue;invoices.add(b.id+'/'+sale.id);gross+=l.total;units+=l.qty;soldExTax+=l.total-l.tax;
    const c=b.costs?.get(l.costVersion);if(!c||c.productId!==l.sku||!nonnegative(c.costFils)||(l.serial&&c.serial!==l.serial))costKnown=false;else saleCost+=l.qty*c.costFils;
    bump(groups,l.sku,l.total,l.qty);groups.get(l.sku).name=productKey(l.sku);bump(trend,dateKey(sale.at),l.total,l.qty);
   }
  }
  for(const r of b.returns){if(!within(r))continue;const original=b.originals?.get(r.saleId);const line=original&&saleLines(original)?.find(x=>x.sku===r.sku);
   if(r.format!=='return-spark-v1'||!nonnegative(r.total)||!nonnegative(r.qty)||!r.qty||!nonnegative(r.beforeQty)||!line||line.qty<r.beforeQty+r.qty||r.total!==Math.floor(line.total*(r.beforeQty+r.qty)/line.qty)-Math.floor(line.total*r.beforeQty/line.qty)){unmatched++;valid=false;continue;}
   if(!matches(r.sku,original.actor))continue;returns+=r.total;units-=r.qty;bump(groups,r.sku,-r.total,0,r.qty);groups.get(r.sku).name=productKey(r.sku);bump(trend,dateKey(r.at),-r.total,0,r.qty);
  }
  const seenExchange=new Set();
  for(const r of b.exchangeReversals??[]){if(!within(r))continue;const v=validatedExchangeReversal(r,b.originals?.get(r.id));
   if(!v||seenExchange.has(v.id)){unmatched++;valid=false;continue;}seenExchange.add(v.id);
   if(!matches(v.sku,v.originalActor))continue;returns+=v.total;units-=1;bump(groups,v.sku,-v.total,0,1);groups.get(v.sku).name=productKey(v.sku);bump(trend,dateKey(v.at),-v.total,0,1);
  }
 }
 return {valid,gross,returns,net:gross-returns,units,invoices:invoices.size,avg:invoices.size?gross/invoices.size:null,soldExTax,saleCost:costKnown?saleCost:null,grossMargin:costKnown&&soldExTax?(soldExTax-saleCost)/soldExTax:null,groups:[...groups.entries()].map(([id,x])=>({id,...x})).sort((a,b)=>b.net-a.net),trend:[...trend.entries()].sort(([a],[b])=>a.localeCompare(b)),unmatched,unknown};
}
export function stock(branches){
 let units=0,total=0,known=true,available=true;const alerts=[];
 for(const b of branches){if(!b.inventory||!b.catalog){available=false;continue;}
  for(const i of b.inventory){const p=b.catalog.get(i.productId);if(!p||!nonnegative(i.qty)){known=false;available=false;continue;}units+=i.qty;
   if(p.active!==false&&i.qty===0)alerts.push({branch:b.name,label:p.name||i.productId,detail:'نفد المخزون'});
   if(i.qty===0)continue;
   if(p.trackSerial){const devices=b.devices?.filter(d=>d.productId===i.productId&&d.status==='متوفر')??[];if(devices.length!==i.qty){known=false;continue;}
    for(const d of devices){const c=b.costs?.get(d.costVersion);if(!c||c.productId!==i.productId||c.serial!==d.id||!nonnegative(c.costFils))known=false;else total+=c.costFils;}
   }else{const c=b.costs?.get(i.costVersion);if(!c||c.productId!==i.productId||!nonnegative(c.costFils))known=false;else total+=i.qty*c.costFils;}
  }
 }
 return {available,units,value:known&&available?total:null,alerts};
}
export function repairs(branches,{from,to},today=new Date()){
 let available=true,received=0,done=0,cancelled=0,duration=0,durations=0;const states={},alerts=[];
 for(const b of branches){if(!b.intakes||!b.lifecycles){available=false;continue;}
  for(const i of b.intakes){const k=dateKey(i.at);if(!k||k<from||k>to)continue;
   received++;const lc=b.lifecycles.get(i.id), state=lc?.state??'received';states[state]=(states[state]||0)+1;
   if(state==='delivered'){done++;const end=lc.updatedAt?.toDate?.()??new Date(lc.updatedAt),start=i.at?.toDate?.()??new Date(i.at);if(Number.isFinite(+end)&&Number.isFinite(+start)&&end>=start){duration+=(end-start)/3600000;durations++;}}
   else if(state==='cancelled')cancelled++;
   else {const start=i.at?.toDate?.()??new Date(i.at);if(Number.isFinite(+start)&&today-start>=7*DAY)alerts.push({branch:b.name,label:i.id,detail:'طلب مفتوح منذ 7 ايام او اكثر'});}
  }
 }
 return {available,received,done,cancelled,avgHours:durations===done&&durations?duration/durations:null,states,alerts};
}
