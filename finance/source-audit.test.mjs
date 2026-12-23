import {test} from 'node:test';import assert from 'node:assert/strict';
import {project} from './model.mjs';import {sourceAudit,expectedGroups} from './source-audit-model.mjs';
const at=new Date('2026-12-22T23:30:00Z');
const sale={id:'sale',format:'spark-v1',number:1,sku:'A',qty:3,unitPrice:1000,tax:100,total:3100,costVersion:'c',serial:null,at,paid:{cash:3000,card:100,cliq:0}};
const returned={id:'ret',format:'return-spark-v1',saleId:'sale',saleNumber:1,sku:'A',condition:'sellable',qty:1,beforeQty:0,total:1033,costVersion:'c',serial:null,at};
const p={id:'rp',intakeId:'job',amount:4000,method:'card',actor:'cashier',approvedBy:'owner',at};
const refund={...p,id:'rr-rp',refundOf:'rp',intentId:'intent'};
const costs=new Map([['c',{productId:'A',costFils:500}]]);
const input={sales:[sale],returns:[returned],originals:new Map([['sale',sale]]),costs,costAllowed:true,expenses:[{id:'exp-X',reference:'X',description:'Supplies',category:'supplies',method:'cash',amount:4500,actor:'a',approvedBy:'b',at}],purchases:[{id:'p',at,qty:2,costFils:500,totalFils:1000,supplierId:'SUP'}],purchaseReturns:[],parts:[{id:'part',at,qty:2,sku:'A',costVersion:'c',intakeId:'X'}],opened:[{id:'open',at,qty:1,costFils:0}],supplierPayments:[{id:'pay',receiptId:'p',supplierId:'SUP',amount:500,method:'cash',actor:'a',approvedBy:'b',at}],collections:[{id:'collection',planId:'plan',amount:200,method:'cash',actor:'a',at}],settlements:[{id:'transfer',kind:'transfer',sourceId:null,from:'cash',to:'bank',amount:300,actor:'a',approvedBy:'b',at}],payrollPayments:[{id:'payment',amount:600,method:'bank',actor:'a',approvedBy:'b',at}],repairCharges:[{id:'job',quoteId:'quote',amount:4000,actor:'owner',at}],repairPayments:[p,refund],exchangeReversals:[],exchangePayouts:[]};
test('actual projection and direct source evidence reconcile all supported records including warranty refund and zero-cost opening',()=>{
 const result=project(input),audit=sourceAudit(result,input);
 assert.equal(result.issues.length,0);assert.deepEqual(audit.exceptions,[]);assert.equal(audit.partial,false);assert.equal(audit.totals.debit,audit.totals.credit);
 assert.equal(audit.rows.find(x=>x.account==='repairWarrantyRefund').debit,4000);
 assert.equal(audit.groups.find(x=>x.label==='فتح مخزون موثق').zero,1);
 const rg=audit.groups.find(x=>x.label==='تحصيل الصيانة وبدل الكفالة');assert.equal(rg.represented,2);assert.equal(rg.sourceAmount,8000);
});
test('denied source, missing projection, altered amount/date, invalid costs and duplicate rows remain explicit',()=>{
 const result=project(input),sources={...input,expenses:null,costs:new Map()};
 const changed={...result,entries:result.entries.filter(e=>e.source!=='SALE/sale').map(e=>e.source==='SUP-PAY/pay'?{...e,date:'2026-12-24'}:e)};
 changed.entries.push(changed.entries.find(e=>e.source==='PAYROLL/payment'));
 const a=sourceAudit(changed,sources);assert.ok(a.partial);assert.equal(a.groups.find(x=>x.label==='مصروفات مدفوعة').read,null);
 assert.ok(a.exceptions.some(x=>x.reference==='SALE/sale'));assert.ok(a.exceptions.some(x=>x.reference==='SUP-PAY/pay'));assert.ok(a.exceptions.some(x=>x.reference==='COGS/sale/A'&&x.amount===null));assert.ok(a.issues.some(x=>x.includes('PAYROLL/payment')));
 assert.equal(a.totals.debit,a.totals.credit);
});
