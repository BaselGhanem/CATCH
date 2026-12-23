import {cashFormats,exactCashCustomerLink} from '../pos/cash-customer-model.mjs';
import {validatedExchangeReversal} from '../finance/exchange-reversal-model.mjs';
// Read-only operational intelligence. All quantity and customer claims are scoped to verified posted sources.
import {dateKey,deriveSales,saleLines,DAY} from './model.mjs?v=basket3';
const int=x=>Number.isSafeInteger(x)&&x>=0;
const good=x=>typeof x==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(x)&&!['.','..'].includes(x);
const epoch=x=>x==null?NaN:+(x?.toDate?.()??new Date(x));
const day=x=>+new Date(x+'T00:00:00Z');
const shift=(x,n)=>new Date(day(x)+n*DAY).toISOString().slice(0,10);
const ageDays=(stamp,today)=>{const k=dateKey(stamp);return k&&k<=today?Math.round((day(today)-day(k))/DAY):null;};
export function previousPeriod({from,to}){
 const days=Math.round((day(to)-day(from))/DAY)+1;
 return {from:shift(from,-days),to:shift(from,-1)};
}
const inventoryKeys=new Set(['id','productId','qty','costVersion','openedAt','updatedAt','lastSaleId','lastReturnId']);
const knownInventoryHistory=i=>Object.keys(i).every(k=>inventoryKeys.has(k))&&good(i.productId)&&(!i.id||i.id===i.productId)&&good(i.costVersion);
const bins=()=>({young:0,medium:0,old:0,unknown:0,dated:0,maxAge:null});
function addAge(a,qty,age){
 if(!int(qty)||!qty)return;
 if(age==null){a.unknown+=qty;return;}
 a.dated+=qty;a.maxAge=a.maxAge==null?age:Math.max(a.maxAge,age);
 a[age<=30?'young':age<=90?'medium':'old']+=qty;
}
// This is acquisition/opening age, never "time since last sale". Returned stock retains acquisition age.
function itemAge(b,i,p,today){
 const a=bins();if(i.qty===0)return a;
 if(p.trackSerial===true){
  const available=(b.devices??[]).filter(d=>d.productId===i.productId&&d.status==='متوفر');
  if(!b.devices||available.length!==i.qty||new Set(available.map(d=>d.id)).size!==available.length||available.some(d=>!good(d.id)))addAge(a,i.qty,null);
  else for(const d of available)addAge(a,1,ageDays(d.openedAt,today));
 }else if(p.trackSerial===false&&knownInventoryHistory(i)&&i.updatedAt==null&&i.lastSaleId==null&&i.lastReturnId==null){
  addAge(a,i.qty,ageDays(i.openedAt,today));
 }else addAge(a,i.qty,null);
 return a;
}
function branchFlows(b,opts){
 const s=deriveSales([b],{...opts,actor:'',sku:'',category:''});
 const rows=new Map(), ids=new Set();
 let valid=s.valid;
 function row(sku){if(!rows.has(sku))rows.set(sku,{sold:0,returned:0,sellable:0,latestSale:null,latestReturn:null,ambiguous:false});return rows.get(sku);}
 function latest(r,key,event){
  if(!Number.isFinite(epoch(event.at))||!good(event.id)){valid=false;return;}
  const old=r[key];
  if(old&&epoch(old.at)===epoch(event.at)&&old.id!==event.id)r.ambiguous=true;
  if(!old||epoch(event.at)>epoch(old.at))r[key]=event;
 }
 for(const sale of b.sales??[]){
  const k=dateKey(sale.at);if(!k||k<opts.from||k>opts.to||ids.has('s/'+sale.id)){valid=false;continue;}
  ids.add('s/'+sale.id);
  const lines=saleLines(sale);if(!lines){valid=false;continue;}
  for(const line of lines){const r=row(line.sku);r.sold+=line.qty;latest(r,'latestSale',sale);}
 }
 for(const ret of b.returns??[]){
  const k=dateKey(ret.at);
  if(!k||k<opts.from||k>opts.to||ids.has('r/'+ret.id)||!['sellable','damaged'].includes(ret.condition)||!int(ret.qty)||ret.qty===0){valid=false;continue;}
  ids.add('r/'+ret.id);const r=row(ret.sku);r.returned+=ret.qty;
  if(ret.condition==='sellable'){r.sellable+=ret.qty;latest(r,'latestReturn',ret);}
 }
 for(const ret of b.exchangeReversals??[]){
  const k=dateKey(ret.at),v=validatedExchangeReversal(ret,b.originals?.get(ret.id));
  if(!k||k<opts.from||k>opts.to||ids.has('x/'+ret.id)||!v){valid=false;continue;}
  ids.add('x/'+ret.id);const r=row(v.sku);r.returned+=1;r.sellable+=1;latest(r,'latestReturn',ret);
  // Incoming trade-in physically returned; not sold, and serial turnover is not reconstructed.
 }
 return {valid,rows};
}
function verifiedQuantityTurnover(i,p,flow,valid,opts,today){
 // Original opening row, only sale/sellable-return mutation fields detected; other workflows
 // leave separate markers. New/unknown fields conservatively disqualify reconstruction.
 // We do not attempt a historical closing balance. Current-day report is intraday.
 const opened=dateKey(i.openedAt);
 if(!valid||opts.to!==today||p.trackSerial!==false||!knownInventoryHistory(i)||!opened||opened>=opts.from||flow.ambiguous)return null;
 const lastSale=flow.latestSale,lastReturn=flow.latestReturn,updated=dateKey(i.updatedAt);
 if(i.updatedAt!=null&&(!updated||updated>today))return null;
 if(lastSale&&i.lastSaleId!==lastSale.id||lastReturn&&i.lastReturnId!==lastReturn.id)return null;
 const latest=Math.max(epoch(lastSale?.at)||0,epoch(lastReturn?.at)||0);
 if(latest>0&&epoch(i.updatedAt)!==latest)return null;
 if(!latest&&updated&&updated>=opts.from)return null;
 if(!updated&&(i.lastSaleId!=null||i.lastReturnId!=null))return null;
 const opening=i.qty+flow.sold-flow.sellable, net=flow.sold-flow.returned;
 if(!int(opening)||!int(net))return null;
 // Return movements can be from before the period. Negative net or nonpositive mean is not a ratio.
 const average=(opening+i.qty)/2;
 if(average<=0)return null;
 return {opening,closing:i.qty,average,net,turns:net/average};
}
// Cost-valued boundary ratio, restricted to original nonserialized stock with one immutable
// positive acquisition cost and exclusively matched sales/sellable returns. No damaged,
// exchanges, landed-cost or mixed acquisition inventory is treated as exact.
function costTurnover(b,i,t,opts){
 if(!t||!b.costs||!Array.isArray(b.sales)||!Array.isArray(b.returns)||!Array.isArray(b.exchangeReversals))return null;
 const c=b.costs.get(i.costVersion);
 if(!c||c.productId!==i.productId||c.serial!=null||!int(c.costFils)||c.costFils===0||c.capitalizedExpense===true)return null;
 if(!dateKey(c.openedAt??c.at)||dateKey(c.openedAt??c.at)>opts.from)return null;
 for(const s of b.sales){for(const l of saleLines(s)??[]){if(l.sku===i.productId&&(s.format==='spark-exchange-v1'||l.costVersion!==i.costVersion||l.serial!=null))return null;}}
 for(const r of b.returns){if(r.sku!==i.productId)continue;const l=saleLines(b.originals?.get(r.saleId)??{})?.find(x=>x.sku===i.productId);
  if(r.condition!=='sellable'||!l||l.costVersion!==i.costVersion||r.costVersion!==i.costVersion||l.serial!=null)return null;}
 if(b.exchangeReversals.some(r=>saleLines(b.originals?.get(r.id)??{})?.some(l=>l.sku===i.productId)))return null;
 const opening=t.opening*c.costFils,closing=t.closing*c.costFils,netCost=t.net*c.costFils;
 if(![opening,closing,netCost,opening+closing].every(int)||opening+closing===0)return null;
 return {opening,closing,average:(opening+closing)/2,netCost,turns:2*netCost/(opening+closing)};
}
export function inventoryIntelligence(branches,opts,today=dateKey(new Date())){
 const days=Math.round((day(opts.to)-day(opts.from))/DAY)+1, rows=[], age=bins();
 let available=true, units=0, knownTurnover=0, unavailableRows=0;
 for(const b of branches){
  if(!b.inventory||!b.catalog){available=false;unavailableRows++;continue;}
  const flows=branchFlows(b,opts);
  for(const i of b.inventory){
   const sku=i.productId,p=b.catalog.get(sku);
   if(opts.sku&&sku!==opts.sku)continue;
   if(!p||!int(i.qty)){available=false;unavailableRows++;continue;}
   if(opts.category&&p.category!==opts.category)continue;
   const a=itemAge(b,i,p,today),f=flows.rows.get(sku)??{sold:0,returned:0,sellable:0,latestSale:null,latestReturn:null,ambiguous:false};
   const net=flows.valid?f.sold-f.returned:null,
    daily=net!=null&&net>0&&days>0&&opts.to<=today?net/days:null,
    cover=daily!=null?i.qty/daily:null,
    turnover=verifiedQuantityTurnover(i,p,f,flows.valid,opts,today);
   if(turnover)knownTurnover++;
   units+=i.qty;for(const key of ['young','medium','old','unknown','dated'])age[key]+=a[key];
   if(a.maxAge!=null)age.maxAge=age.maxAge==null?a.maxAge:Math.max(age.maxAge,a.maxAge);
   rows.push({branch:b.name,branchId:b.id,sku,name:p.name||sku,qty:i.qty,net,daily,cover,turnover,age:a,lastMovement:dateKey(i.updatedAt),...(b.costs?{costTurnover:costTurnover(b,i,turnover,opts)}:{})});
  }
 }
 return {available,units:available?units:null,age:available?age:null,rows,knownTurnover,unavailableRows,today,days};
}
function linkedSchedule(s,p){
 const principal=s.total-['cash','card','cliq'].reduce((sum,k)=>sum+(int(s.paid?.[k])?s.paid[k]:NaN),0);
 return good(s.creditId)&&p&&p.id===s.creditId&&good(p.customerId)&&p.receiptId===s.id&&p.state==='open'&&p.actor===s.actor&&Number.isFinite(epoch(s.at))&&epoch(p.at)===epoch(s.at)&&int(principal)&&principal>0&&p.principal===principal;
}
function linkedWholesale(s,q){
 const lines=saleLines(s);
 if(!q||q.id!==s.id||q.kind!=='wholesale'||q.status!=='approved'||q.actor!==s.actor||!good(q.customerId)||!good(q.decidedBy)||q.decidedBy===q.actor||!Number.isFinite(epoch(q.decidedAt))||epoch(q.decidedAt)>epoch(s.at)||!lines)return false;
 const terms=[q.a,q.b,q.c].filter(Boolean);
 return terms.length===lines.length&&lines.every(l=>terms.some(t=>t.sku===l.sku&&t.qty===l.qty&&t.serial===l.serial&&t.unitPrice===l.unitPrice));
}
function customersFor(b,sales,schedules,quotes,opts,cashLinks){
 const counts=new Map(),values=new Map(),seen=new Set();let verifiedInvoices=0,allInvoices=0,creditInvoices=0,allValue=0,linkedValue=0,complete=Array.isArray(sales)&&cashLinks!==null;
 function add(customer,s){const value=saleLines(s).reduce((n,l)=>n+l.total-l.tax,0);verifiedInvoices++;linkedValue+=value;const k=JSON.stringify([b.id,customer]);counts.set(k,(counts.get(k)??0)+1);values.set(k,(values.get(k)??0)+value);}
 for(const s of sales??[]){
  const k=dateKey(s.at),lines=saleLines(s);
  if(!k||k<opts.from||k>opts.to||!good(s.id)||seen.has(s.id)||!lines){complete=false;continue;}
  seen.add(s.id);allInvoices++;allValue+=lines.reduce((n,l)=>n+l.total-l.tax,0);
  if(cashFormats.includes(s.format)&&cashLinks?.has(s.id)){const l=cashLinks.get(s.id);if(!exactCashCustomerLink(s,l)){complete=false;continue;}
   const q=quotes?.get(s.id);if(q?.kind==='wholesale'&&(!linkedWholesale(s,q)||q.customerId!==l.customerId)){complete=false;continue;}
   add(l.customerId,s);continue;}
  // Existing verified wholesale approval is retained for historical sales with no explicit link.
  if(s.format!=='spark-credit-v1'){
   if(quotes!==undefined&&s.pricingQuote===true){
    const q=quotes?.get(s.id);
    if(!q){complete=false;continue;}
    if(q.kind==='discount')continue;
    if(!linkedWholesale(s,q)){complete=false;continue;}
    add(q.customerId,s);
   }
   continue;
  }
  creditInvoices++;
  const p=schedules?.get(s.creditId);
  if(!linkedSchedule(s,p)){complete=false;continue;}
  add(p.customerId,s);
 }
 if(cashLinks&&[...cashLinks.keys()].some(id=>!seen.has(id)))complete=false;
 return {complete,allInvoices,creditInvoices,verifiedInvoices,counts,values,allValue,linkedValue};
}
function aggregateCustomer(rows,previous){
 const current=rows.map(x=>x.current),prior=rows.map(x=>x.prior);
 const complete=current.every(x=>x.complete),priorComplete=previous&&prior.every(x=>x?.complete);
 const sum=(arr,key)=>arr.reduce((n,x)=>n+x[key],0);
 const unique=complete?sum(current.map(x=>({size:x.counts.size})),'size'):null;
 const repeat=complete?current.reduce((n,x)=>n+[...x.counts.values()].filter(v=>v>=2).length,0):null;
 const priorCustomers=priorComplete?prior.reduce((n,x)=>n+x.counts.size,0):null;
 const retained=complete&&priorComplete?rows.reduce((n,x)=>n+[...x.prior.counts.keys()].filter(k=>x.current.counts.has(k)).length,0):null;
 const allInvoices=complete?sum(current,'allInvoices'):null,linked=complete?sum(current,'verifiedInvoices'):null;
 const allValue=complete?sum(current,'allValue'):null,linkedValue=complete?sum(current,'linkedValue'):null;
 const values=current.flatMap(x=>[...x.values.values()]).sort((a,b)=>b-a),repeatValue=complete?current.reduce((n,x)=>n+[...x.values].filter(([id])=>x.counts.get(id)>=2).reduce((z,[,v])=>z+v,0),0):null;
 const priorLinkedValue=priorComplete?sum(prior,'linkedValue'):null;
 return {complete,priorComplete:!!priorComplete,allInvoices,linked,creditInvoices:complete?sum(current,'creditInvoices'):null,coverage:allInvoices>0?linked/allInvoices:null,
  allValue,linkedValue,valueCoverage:allValue>0?linkedValue/allValue:null,averageInvoice:linked>0?linkedValue/linked:null,averageCustomer:unique>0?linkedValue/unique:null,repeatValue,repeatValueShare:linkedValue>0?repeatValue/linkedValue:null,top5ValueShare:linkedValue>0?values.slice(0,5).reduce((a,b)=>a+b,0)/linkedValue:null,priorLinkedValue,linkedValueChange:complete&&priorLinkedValue>0?(linkedValue-priorLinkedValue)/priorLinkedValue:null,
 unique,repeat,repeatRate:unique>0?repeat/unique:null,priorCustomers,retained,retentionRate:priorCustomers>0&&retained!=null?retained/priorCustomers:null};
}
export function customerIntelligence(branches,opts,{compare=false,previous=previousPeriod(opts)}={}){
 const rows=branches.map(b=>({branch:b.name,id:b.id,current:customersFor(b,b.sales,b.creditSchedules,b.customerQuotes,opts,b.cashLinks),prior:compare?customersFor(b,b.priorSales,b.priorCreditSchedules,b.priorCustomerQuotes,previous,b.priorCashLinks):null}));
 const summarize=x=>aggregateCustomer(x,compare);
 return {...summarize(rows),rows:rows.map(x=>({branch:x.branch,...summarize([x])})),previous:compare?previous:null,includesWholesale:branches.every(b=>b.customerQuotes!==undefined)};
}
