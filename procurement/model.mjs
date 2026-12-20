// Pure procurement transaction planner. Server must authenticate actors and load all
// source records in one transaction; this module alone is not an authorization layer.
const fail=m=>{throw new Error(m);};
const check=(v,m)=>{if(!v)fail(m);};
const ref=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,96}$/.test(x);
const money=x=>Number.isSafeInteger(x)&&x>=0&&x<=1e12;
const qty=x=>Number.isSafeInteger(x)&&x>=0&&x<=1e6;
const id=(x,m)=>{check(ref(x),m);return x;};
const total=(a,b)=>{const n=a+b;check(money(n),'Amount exceeds permitted range.');return n;};
const times=(a,b)=>total(0,a*b);
const ratio=(a,b,c)=>Number(BigInt(a)*BigInt(b)/BigInt(c));
const clean=(s,n)=>typeof s==='string'&&s.trim().length>0&&s.trim().length<=n;
export function createPurchaseOrder({id:orderId,branchId,supplierId,lines,actor,at}){
 for(const x of [orderId,branchId,supplierId,actor])id(x,'Invalid order, branch, supplier or actor reference.');
 check(Number.isSafeInteger(at)&&at>0,'Invalid timestamp.');
 check(Array.isArray(lines)&&lines.length>=1&&lines.length<=50,'Enter 1–50 lines.');
 const seen=new Set();
 return {id:orderId,branchId,supplierId,actor,at,status:'open',lines:lines.map(l=>{
  id(l.sku,'Invalid SKU.');check(!seen.has(l.sku),'Duplicate SKU.');seen.add(l.sku);
  check(qty(l.qty)&&l.qty>0&&money(l.unitPrice),'Invalid quantity or unit cost.');
  return {sku:l.sku,qty:l.qty,unitPrice:l.unitPrice,received:0};
 })};
}
function entries(a){
 check(Array.isArray(a)&&a.length>=1&&a.length<=50,'Enter 1–50 lines.');
 const out=new Map();
 for(const l of a){id(l.sku,'Invalid SKU.');check(!out.has(l.sku)&&qty(l.qty)&&l.qty>0,'Invalid or duplicate quantity.');out.set(l.sku,l.qty);}
 return out;
}
function eventBase(input,source){
 for(const x of [input.eventId,input.actor,source.id,source.branchId,source.supplierId])id(x,'Invalid event identity.');
 check(input.branchId===source.branchId,'Branch mismatch.');
 check(Number.isSafeInteger(input.at)&&input.at>=source.at,'Invalid event time.');
 return {id:input.eventId,actor:input.actor,at:input.at,branchId:source.branchId,supplierId:source.supplierId};
}
export function planReceipt(order,input){
 check(order?.status==='open'||order?.status==='partially_received','Purchase order does not accept a receipt.');
 const e=eventBase(input,order),counts=entries(input.lines);
 check(clean(input.supplierInvoice,100)&&money(input.landedCost),'Supplier invoice and valid landed cost required.');
 const lines=[];let goods=0,units=0;
 const next=order.lines.map(l=>{
  const n=counts.get(l.sku);if(n===undefined)return {...l};
  check(n<=l.qty-l.received,'Receipt exceeds unreceived quantity.');
  const net=times(n,l.unitPrice);goods=total(goods,net);units+=n;
  lines.push({sku:l.sku,qty:n,unitPrice:l.unitPrice,goods:net,returned:0});
  counts.delete(l.sku);return {...l,received:l.received+n};
 });
 check(counts.size===0,'SKU not present on order.');
 let prefix=0,last=0;
 for(const l of lines){
  prefix+=goods?l.goods:l.qty;
  const cumulative=ratio(input.landedCost,prefix,goods||units);
  l.landedCost=cumulative-last;last=cumulative;
 }
 const receipt={...e,kind:'purchase_receipt',orderId:order.id,supplierInvoice:input.supplierInvoice.trim(),lines,
  goods,landedCost:input.landedCost,inventoryCost:total(goods,input.landedCost),supplierPayable:goods};
 return {order:{...order,lines:next,status:next.every(l=>l.received===l.qty)?'received':'partially_received'},receipt,
  movements:lines.map(l=>({sku:l.sku,qty:l.qty,cost:total(l.goods,l.landedCost),reference:e.id})),
  supplierPosting:{reference:e.id,supplierId:e.supplierId,delta:goods}};
}
export function planPurchaseReturn(receipt,returnBalance,input,approval){
 check(receipt?.kind==='purchase_receipt','Only a posted receipt can be reversed.');
 const e=eventBase(input,receipt),counts=entries(input.lines);
 check(clean(input.reason,300),'Return reason required.');
 check(ref(approval?.id)&&ref(approval?.decidedBy)&&approval.decidedBy!==input.actor&&approval.status==='approved'&&
  approval.kind==='purchase_return'&&approval.branchId===receipt.branchId&&approval.receiptId===receipt.id&&
  approval.eventId===input.eventId&&Number.isSafeInteger(approval.at)&&approval.at>=receipt.at&&approval.at<=input.at,'Matching approval required.');
 const approved=entries(approval.lines);
 check(approved.size===counts.size&&[...counts].every(([k,n])=>approved.get(k)===n),'Return differs from approved quantities.');
 const lines=[];let goods=0,inventoryCost=0;
 const next=receipt.lines.map(l=>{
  const returned=Object.hasOwn(returnBalance??{},l.sku)?returnBalance[l.sku]:0;
  const n=counts.get(l.sku);if(n===undefined)return {...l,returned};
  check(qty(returned)&&returned<=l.qty&&n<=l.qty-returned,'Return exceeds remaining receipt quantity.');
  const net=times(n,l.unitPrice);
  const freight=ratio(l.landedCost,returned+n,l.qty)-ratio(l.landedCost,returned,l.qty);
  const cost=total(net,freight);goods=total(goods,net);inventoryCost=total(inventoryCost,cost);
  lines.push({sku:l.sku,qty:n,supplierCredit:net,inventoryCost:cost});
  counts.delete(l.sku);return {...l,returned:returned+n};
 });
 check(counts.size===0,'SKU not present on receipt.');
 const reversal={...e,kind:'purchase_return',receiptId:receipt.id,orderId:receipt.orderId,approvalId:approval.id,
  reason:input.reason.trim(),lines,supplierCredit:goods,inventoryCost};
 return {reversal,returnBalance:Object.fromEntries(next.map(l=>[l.sku,l.returned])),
  movements:lines.map(l=>({sku:l.sku,qty:-l.qty,cost:-l.inventoryCost,reference:e.id})),
  supplierPosting:{reference:e.id,supplierId:e.supplierId,delta:-goods}};
}
