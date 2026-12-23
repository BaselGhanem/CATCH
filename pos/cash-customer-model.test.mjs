import {test} from 'node:test';import assert from 'node:assert/strict';
import {exactCashCustomerLink,issuedCashSummary} from './cash-customer-model.mjs';import {customerIntelligence} from '../analytics/stock-customer-model.mjs';
const at=new Date('2026-12-20T09:00:00Z'),s={id:'sale',format:'spark-v1',actor:'rep',number:1,sku:'a',qty:1,unitPrice:100,tax:0,total:100,paid:{cash:100,card:0,cliq:0},at},link={customerId:'customer',actor:'rep',receiptNo:1,total:100,at};
test('immutable source projection exact identity and paid amount only at issue',()=>{assert.equal(exactCashCustomerLink(s,link),true);assert.equal(exactCashCustomerLink(s,{...link,total:101}),false);assert.throws(()=>issuedCashSummary('sale','wrong',s,link,at));assert.equal(issuedCashSummary('sale','customer',s,link,at).kind,'cash_invoice_issued_summary');});
test('linked and anonymous invoices remain distinct, inaccessible or mismatched link fails coverage',()=>{
 const b={id:'main',name:'Main',sales:[s,{...s,id:'anonymous',number:2}],creditSchedules:new Map(),cashLinks:new Map([['sale',link]])},opts={from:'2026-12-20',to:'2026-12-20'};
 assert.equal(customerIntelligence([b],opts).linked,1);assert.equal(customerIntelligence([b],opts).coverage,.5);
 assert.equal(customerIntelligence([{...b,cashLinks:null}],opts).complete,false);assert.equal(customerIntelligence([{...b,cashLinks:new Map([['sale',{...link,actor:'other'}]])}],opts).complete,false);
});
