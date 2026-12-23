import {test} from 'node:test';
import assert from 'node:assert/strict';
import {exchangeCoverage,dayBounds} from './exchange-coverage.mjs';
import {project} from './model.mjs';
import {reconcile} from './cash-model.mjs';
import {registeredTax} from './tax-evidence.mjs';
import {deriveSales} from '../analytics/model.mjs';
import {inventoryIntelligence} from '../analytics/stock-customer-model.mjs';
const saleAt=new Date('2026-12-20T09:00:00Z'),rAt=new Date('2026-12-21T09:00:00Z'),pAt=new Date('2026-12-22T09:00:00Z');
const s={id:'x',number:7,actor:'seller',format:'spark-exchange-v1',qty:1,sku:'new',serial:'o',inSku:'used',inImei:'i',costVersion:'cost',total:100,unitPrice:95,tax:5,tradeCredit:70,paid:{cash:10,card:20,cliq:0},at:saleAt};
const r={id:'x',saleNumber:7,saleAt,actor:'owner',approvedBy:'manager',intentId:'a',at:rAt,format:'exchange-reversal-v1',sku:s.sku,serial:s.serial,inSku:s.inSku,inImei:s.inImei,costVersion:s.costVersion,total:s.total,tax:s.tax,tradeCredit:s.tradeCredit,paid:s.paid};
const p={saleId:'x',method:'card',amount:20,reference:'e',actor:'owner',at:pAt};
const originals=new Map([['x',s]]),costs=new Map([['cost',{productId:'new',serial:'o',costFils:40}]]);
const loader=(from,to,opts={})=>{const [low,high]=dayBounds(from,to);return exchangeCoverage({low,high,readParents:async()=>[r],readOriginal:async()=>s,readPayout:async(id,method)=>method==='card'?p:null,...opts});};
const data=x=>({exchangeReversals:x.reversals,exchangeParents:x.parents,exchangePayouts:x.payouts,exchangeIssues:x.issues,originals:x.originals,costAllowed:true,costs,settlements:[]});
test('reversal day books full sale/tax and outgoing cost return, not monetary payout',async()=>{
 const x=await loader('2026-12-21','2026-12-21'),f=project(data(x));assert.equal(x.reversals.length,1);assert.equal(x.payouts.length,0);
 assert.equal(f.summary.returns,100);assert.equal(f.summary.returnTax,5);assert.equal(f.summary.net,-95);assert.equal(f.summary.returnedCost,40);assert.equal(f.summary.gross,-55);assert.equal(f.summary.exchangeTradeReturned,70);assert.equal(f.summary.refundsToReconcile,30);assert.equal(f.summary.refundPaid,0);
 const tax=registeredTax([],[],x.originals,x.reversals,x.issues);assert.deepEqual(tax.totals,{base:-95,tax:-5,total:-100});
 const cash=reconcile({actor:'owner',openingCash:0},{...data(x),exchangeOriginals:x.originals});assert.equal(cash.refundReview,30);assert.equal(cash.refundOut.card,0);
});
test('payout next day loads original and prior reversal but does not backdate stock/revenue/tax',async()=>{
 const x=await loader('2026-12-22','2026-12-22');assert.equal(x.reversals.length,0);assert.equal(x.parents.length,1);assert.equal(x.payouts.length,1);
 const f=project(data(x));assert.equal(f.summary.returns,0);assert.equal(f.summary.refundPaid,20);assert.equal(f.summary.exchangeRefundPaid,20);assert.equal(f.summary.net,0);
 const cash=reconcile({actor:'owner',openingCash:0},{...data(x),exchangeOriginals:x.originals});assert.equal(cash.refundOut.card,20);assert.equal(cash.expected.card,-20);assert.equal(cash.refundReview,0);
 assert.equal(reconcile({actor:'seller',openingCash:0},{...data(x),exchangeOriginals:x.originals}).refundOut.card,0);
});
test('sales filters attribute reversal to original actor and outgoing item only, stock demand uses net sold',()=>{
 const b={id:'main',name:'Main',sales:[],returns:[],exchangeReversals:[r],originals,costs,catalog:new Map([['new',{name:'new',trackSerial:true}],['used',{name:'used',trackSerial:true}]]),inventory:[{productId:'new',qty:1}],devices:[{id:'o',productId:'new',status:'متوفر',openedAt:saleAt}]};
 const opts={from:'2026-12-21',to:'2026-12-21',actor:'seller'},a=deriveSales([b],opts);
 assert.equal(a.net,-100);assert.equal(a.units,-1);assert.equal(deriveSales([b],{...opts,actor:'owner'}).net,0);assert.equal(deriveSales([b],{...opts,sku:'used'}).net,0);assert.equal(inventoryIntelligence([b],opts,'2026-12-21').rows[0].net,-1);
});
test('invalid original or permission-denied exact payout fails closed; no fabricated sums',async()=>{
 const x=await loader('2026-12-22','2026-12-22',{readOriginal:async()=>null});assert.ok(x.issues.length);
 const f=project(data(x));assert.equal(f.summary.net,null);assert.equal(f.summary.refundPaid,null);assert.equal(f.summary.returns,null);
 assert.throws(()=>reconcile({actor:'owner',openingCash:0},{...data(x),exchangeOriginals:x.originals}));
 await assert.rejects(loader('2026-12-22','2026-12-22',{readPayout:async()=>{throw Error('permission-denied');}}));
 await assert.rejects(loader('2026-12-22','2026-12-22',{maxParents:0}));
});
