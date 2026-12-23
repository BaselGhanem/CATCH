import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reversalTerms} from './credit-refund-model.mjs';
import {project} from '../finance/model.mjs';
import {receivableAsOf} from '../finance/statements.mjs';
const sale={id:'sale',format:'spark-credit-v1',creditId:'sale',serial:null,sku:'a',qty:2,unitPrice:3000,tax:1000,total:7000,paid:{cash:1000,card:0,cliq:0},number:1,actor:'cashier',at:'2026-01-01T09:00:00Z'};
const plan={id:'sale',receiptId:'sale',customerId:'c',principal:6000,months:2,firstDue:'2026-02-01T09:00:00Z',state:'open',at:sale.at};
const pay={id:'p',planId:'sale',amount:2000,method:'cash',actor:'cashier',at:'2026-02-01T09:00:00Z'};
const r={id:'sale',format:'return-spark-v1',saleId:'sale',saleNumber:1,sku:'a',qty:2,beforeQty:0,serial:null,condition:'damaged',total:7000,paid:2000,cancelled:4000,refundDue:3000,refundMethod:'cash',approval:'approval',approvedBy:'manager',actor:'cashier',at:'2026-03-01T09:00:00Z'};
test('cancel outstanding amount first, refund exactly previously collected amount',()=>{
 assert.deepEqual(reversalTerms(sale,plan,2000),{sku:'a',qty:2,total:7000,paid:2000,cancelled:4000,refundDue:3000});
 const result=project({sales:[sale],returns:[r],originals:new Map([['sale',sale]]),collections:[pay],settlements:[{id:'sale',sourceId:'sale',kind:'refund',amount:3000,from:'cash',to:'customer',actor:'cashier',approvedBy:'manager',at:'2026-03-02T09:00:00Z'}]});
 assert.equal(result.summary.net,0);assert.equal(result.summary.refundsToReconcile,3000);assert.equal(result.summary.refundPaid,3000);assert.equal(result.totals.receivable.debit-result.totals.receivable.credit,0);assert.equal(result.totals.refund.debit-result.totals.refund.credit,0);
 assert.equal(receivableAsOf([plan],[pay],'2026-02-20',[]).totals.outstanding,4000);
 const after=receivableAsOf([plan],[pay],'2026-03-20',[r]);assert.equal(after.totals.outstanding,0);assert.equal(after.totals.cancelled,4000);
});
