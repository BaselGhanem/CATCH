import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,setDoc,updateDoc,getDoc,writeBatch,serverTimestamp,Timestamp} from 'firebase/firestore';
let env;const b='main',root='erp/catchmobile/branches';
const member=(role,branchIds=[b],permissions=[])=>({role,active:true,branchIds,permissions});
const grants=['branch.read','inventory.read','sales.read','sales.write','finance.write','customer.read'];
const db=uid=>env.authenticatedContext(uid,{firebase:{sign_in_provider:'google.com'}}).firestore(),at=(d,...p)=>doc(d,root,b,...p);
const stamp=Timestamp.fromDate(new Date('2025-01-01Z'));
before(async()=>{env=await initializeTestEnvironment({projectId:'demo-catch-credit-refund',firestore:{rules:readFileSync(process.env.CATCH_RULES_FILE,'utf8')}});await env.withSecurityRulesDisabled(async c=>{
 const d=c.firestore(),batch=writeBatch(d);
 for(const [u,r] of Object.entries({cashier:member('cashier',[b],grants),manager:member('branch_manager',[b],['branch.read','sales.approve','sales.read','finance.read']),foreign:member('cashier',['elsewhere'],grants)}))batch.set(doc(d,'members',u),r);
 batch.set(at(d),{active:true,pricing:'central'});batch.set(at(d,'inventory','cable'),{qty:20,productId:'cable',costVersion:'cost'});
 for(const id of ['sale','damaged','stale','zero']){const cash=id==='zero'?0:1000,principal=7000-cash;batch.set(at(d,'salesReceipts',id),{format:'spark-credit-v1',actor:'cashier',at:stamp,sku:'cable',qty:2,serial:null,costVersion:'cost',number:17,unitPrice:3500,tax:0,total:7000,paid:{cash,card:0,cliq:0},creditId:id});batch.set(at(d,'installmentSchedules',id),{receiptId:id,customerId:'customer',principal,months:2,firstDue:stamp,actor:'cashier',at:stamp,state:'open'});
 if(id==='sale'){batch.set(at(d,'installmentBalances',id),{paid:2000,lastPaymentId:'past',at:stamp});batch.set(at(d,'installmentPayments','past'),{planId:id,actor:'cashier',at:stamp,method:'cash',amount:2000,beforePaid:0});}}
 await batch.commit();
});});after(async()=>env?.cleanup());
function terms(saleId,extra={}){const paid=saleId==='sale'?2000:0,cancelled=(saleId==='zero'?7000:6000)-paid;return {saleId,qty:2,sku:'cable',total:7000,paid,cancelled,refundDue:7000-cancelled,refundMethod:'cash',condition:'sellable',...extra};}
async function submit(id,terms,uid='cashier'){const d=db(uid),batch=writeBatch(d),atTime=serverTimestamp();batch.set(at(d,'returnIntents',id),{...terms,reason:'synthetic',actor:uid,at:atTime});batch.set(at(d,'operationRequests',id),{kind:'sale_return',reference:id,reason:'synthetic',actor:uid,at:atTime,status:'pending',decidedBy:null,decidedAt:null,decisionReason:null});return batch.commit();}
const decide=(id,uid='manager')=>updateDoc(at(db(uid),'operationRequests',id),{status:'approved',decidedBy:uid,decidedAt:serverTimestamp(),decisionReason:'reviewed'});
async function post(id,t,extra={},stock=true){const d=db('cashier'),batch=writeBatch(d),time=serverTimestamp(),{saleId,...x}=t;
 if(stock&&t.condition==='sellable'){const s=at(d,'inventory','cable'),qty=(await getDoc(s)).data().qty;batch.update(s,{qty:qty+x.qty,lastCreditReturnId:saleId,updatedAt:time});}
 batch.set(at(d,'approvedReturns',saleId),{format:'return-spark-v1',actor:'cashier',at:time,saleId,saleNumber:17,beforeQty:0,serial:null,costVersion:'cost',...x,approval:id,approvedBy:'manager',...extra});return batch.commit();}
const payout=(sid,amount,extra={})=>setDoc(at(db('cashier'),'settlementReceipts',sid),{kind:'refund',sourceId:sid,actor:'cashier',approvedBy:'manager',amount,at:serverTimestamp(),from:'cash',to:'customer',...extra});
async function pay(sid,past,amount,id){const d=db('cashier'),batch=writeBatch(d),time=serverTimestamp();batch.set(at(d,'installmentBalances',sid),{paid:past+amount,lastPaymentId:id,at:time});batch.set(at(d,'installmentPayments',id),{planId:sid,actor:'cashier',at:time,method:'cash',amount,beforePaid:past});return batch.commit();}
test('refundable amount and cancellation exact, independent approval, no partial or duplicate, no later collections',async()=>{
 const t=terms('sale');await assertFails(submit('partial',{...t,qty:1}));await assertFails(submit('over',{...t,refundDue:7000}));await assertFails(submit('foreign',t,'foreign'));await assertSucceeds(submit('ok',t));await assertFails(decide('ok','cashier'));await assertFails(post('ok',t));await assertSucceeds(decide('ok'));await assertFails(post('ok',t,{refundDue:7000}));await assertFails(post('ok',t,{},false));await assertFails(payout('sale',3000));
 await assertSucceeds(post('ok',t));assert.equal((await getDoc(at(db('cashier'),'inventory','cable'))).data().qty,22);await assertFails(post('ok',t));await assertFails(pay('sale',2000,100,'after-return'));await assertFails(payout('sale',3001));await assertFails(payout('sale',3000,{from:'card'}));await assertSucceeds(payout('sale',3000));await assertFails(payout('sale',3000));
});
test('damaged return leaves inventory unchanged; stale approved amount rejected; no payout on zero',async()=>{
 const d=terms('damaged',{condition:'damaged'}),s=terms('stale'),z=terms('zero',{condition:'damaged'});
 for(const [id,t] of [['dam',d],['st',s],['zz',z]]){await assertSucceeds(submit(id,t));await assertSucceeds(decide(id));}
 await assertSucceeds(post('dam',d));assert.equal((await getDoc(at(db('cashier'),'inventory','cable'))).data().qty,22);await assertSucceeds(pay('stale',0,500,'before-return'));await assertFails(post('st',s));await assertSucceeds(post('zz',z));await assertFails(payout('zero',1));
});
