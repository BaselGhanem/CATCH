import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {project,localDay} from '../finance/model.mjs';
import {receivableAsOf} from '../finance/statements.mjs';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,setDoc,updateDoc,getDoc,writeBatch,serverTimestamp,Timestamp} from 'firebase/firestore';
let env;const b='main',root='erp/catchmobile/branches';
const member=(role,branchIds=[b],permissions=[])=>({role,active:true,branchIds,permissions});
const grants=['branch.read','inventory.read','sales.read','sales.write','finance.write','finance.read','customer.read'];
const db=uid=>env.authenticatedContext(uid,{firebase:{sign_in_provider:'google.com'}}).firestore();
const at=(d,...p)=>doc(d,root,b,...p);
const today=new Date(),first=new Date(Date.UTC(today.getUTCFullYear(),today.getUTCMonth(),today.getUTCDate()+5,9));
const due=(days)=>Timestamp.fromMillis(first.getTime()+days*86400000);
const custom=[{due:due(0),amount:2000},{due:due(15),amount:4000}];
const intent=(over={})=>({customerId:'customer',sku:'cable',qty:2,unitPrice:3500,taxBps:0,cash:1000,card:0,cliq:0,principal:6000,months:2,firstDue:due(0),custom,actor:'cashier',at:serverTimestamp(),...over});
const approval=id=>({kind:'installment_plan',reference:id,reason:'synthetic credit',actor:'cashier',at:serverTimestamp(),status:'pending',decidedBy:null,decidedAt:null,decisionReason:null});
before(async()=>{env=await initializeTestEnvironment({projectId:'demo-catch-credit',firestore:{rules:readFileSync(process.env.CATCH_RULES_FILE||new URL('../firestore.publish.rules',import.meta.url),'utf8')}});await env.withSecurityRulesDisabled(async c=>{
 const d=c.firestore(),batch=writeBatch(d);
 for(const [u,r] of Object.entries({cashier:member('cashier',[b],grants),manager:member('branch_manager',[b],['branch.read','sales.approve']),foreign:member('cashier',['elsewhere'],grants),reader:member('auditor',[b],['branch.read','finance.read','customer.read'])}))batch.set(doc(d,'members',u),r);
 batch.set(at(d),{active:true,pricing:'central'});batch.set(at(d,'settings','pos'),{enabled:true});batch.set(at(d,'catalog','cable'),{active:true,productId:'cable',trackSerial:false,name:'Cable'});
 batch.set(at(d,'inventory','cable'),{qty:20,productId:'cable',costVersion:'cost'});batch.set(at(d,'costVersions','cost'),{productId:'cable',costFils:1000,serial:null});batch.set(at(d,'counters','pos'),{seq:0,lastId:''});
 batch.set(doc(d,'erp','catchmobile','centralPrices','cable'),{productId:'cable',active:true,sellFils:3500,taxBps:0});
 batch.set(at(d,'crmContacts','customer'),{archived:false,displayName:'Synthetic',mobile:'12345678'});
 batch.set(at(d,'crmContacts','wholesale'),{archived:false,wholesale:true,displayName:'Wholesale',mobile:'12345678'});
 await batch.commit();
});});after(async()=>env?.cleanup());
async function submit(id,over={},uid='cashier'){
 const d=db(uid),batch=writeBatch(d);const data=intent(over);if(data.custom===undefined)delete data.custom;batch.set(at(d,'creditIntents',id),data);if(data.scheduleProof===true)batch.set(at(d,'creditTermsProofs',id),{actor:uid,at:serverTimestamp()});batch.set(at(d,'operationRequests',id),approval(id));return batch.commit();
}
async function decide(id,uid='manager'){return updateDoc(at(db(uid),'operationRequests',id),{status:'approved',decidedBy:uid,decidedAt:serverTimestamp(),decisionReason:'reviewed'});}
async function post(id,over={},saleOver={}){
 const d=db('cashier'),stock=at(d,'inventory','cable'),counter=at(d,'counters','pos'),[s,c]=await Promise.all([getDoc(stock),getDoc(counter)]),seq=c.data().seq+1,atTime=serverTimestamp(),batch=writeBatch(d);
 const plan={receiptId:id,customerId:'customer',principal:6000,months:2,firstDue:due(0),custom,actor:'cashier',at:atTime,state:'open',...over};if(plan.custom===undefined)delete plan.custom;batch.set(at(d,'installmentSchedules',id),plan);
 batch.set(at(d,'salesReceipts',id),{format:'spark-credit-v1',actor:'cashier',at:atTime,sku:'cable',qty:2,serial:null,costVersion:'cost',number:seq,unitPrice:3500,tax:0,total:7000,paid:{cash:1000,card:0,cliq:0},creditId:id,...saleOver});
 batch.set(counter,{seq,lastId:id,at:atTime});batch.update(stock,{qty:s.data().qty-2,lastSaleId:id,updatedAt:atTime});return batch.commit();
}
async function pay(id,before,amount,{uid='cashier',plan='good',override={},withoutBalance=false}={}){
 const d=db(uid),atTime=serverTimestamp(),batch=writeBatch(d);const payment={planId:plan,actor:uid,at:atTime,method:'cash',amount,beforePaid:before,...override};if(payment.beforePaid===undefined)delete payment.beforePaid;batch.set(at(d,'installmentPayments',id),payment);
 if(!withoutBalance)batch.set(at(d,'installmentBalances',plan),{paid:before+amount,lastPaymentId:id,at:atTime});return batch.commit();
}
test('custom due dates and exact principal, approved immutable schedule and exact partial collection',async()=>{
 await assertFails(submit('bad-sum',{custom:[{due:due(0),amount:1000},{due:due(15),amount:4000}]}));
 await assertFails(submit('bad-order',{custom:[{due:due(0),amount:2000},{due:due(0),amount:4000}]}));
 await assertFails(submit('bad-principal',{principal:7000,custom:[{due:due(0),amount:3000},{due:due(15),amount:4000}]}));
 await assertFails(submit('bad-scope',{},'foreign'));
 await assertSucceeds(submit('good'));await assertFails(post('good'));await assertFails(decide('good','cashier'));await assertSucceeds(decide('good'));
 await assertFails(post('good',{custom:[{due:due(0),amount:3000},{due:due(15),amount:3000}]}));
 await assertSucceeds(post('good'));await assertFails(updateDoc(at(db('cashier'),'installmentSchedules','good'),{custom:[]}));
 await assertFails(pay('bad-missing',0,1000,{withoutBalance:true}));
 await assertFails(pay('bad-before',500,1000));await assertFails(pay('bad-over',0,7000));await assertFails(pay('bad-read',0,1000,{uid:'reader'}));await assertFails(pay('bad-foreign',0,1000,{uid:'foreign'}));
 await assertSucceeds(pay('first',0,1000));await assertFails(pay('first',1000,1000));await assertSucceeds(pay('second',1000,2500));await assertFails(pay('bad-over2',3500,2600));await assertSucceeds(pay('third',3500,2500));await assertFails(pay('after-paid',6000,1));
 assert.equal((await getDoc(at(db('cashier'),'installmentBalances','good'))).data().paid,6000);
});
test('legacy monthly schedule and legacy receipt remain valid; wrong source or standalone payment denied',async()=>{
 await assertSucceeds(submit('legacy',{custom:undefined}));await assertSucceeds(decide('legacy'));await assertSucceeds(post('legacy',{custom:undefined}));
 await assertSucceeds(pay('legacy-first',0,1000,{plan:'legacy',override:{beforePaid:undefined}}));await assertSucceeds(pay('legacy-new-form',1000,1000,{plan:'legacy'}));await assertFails(pay('no-source',0,1000,{plan:'nonexistent'}));
 assert.equal((await getDoc(at(db('cashier'),'installmentBalances','legacy'))).data().paid,2000);
});

test('approved exact discount and wholesale credit pricing, current source/customer and cost checks',async()=>{
 const promo=[{due:due(0),amount:2000},{due:due(15),amount:2798}];
 // 2499 x 2 plus 16% is 5798, less 1000 downpayment = 4798.
 const priceRef=d=>doc(d,'erp','catchmobile','centralPrices','cable');
 const seed=fn=>env.withSecurityRulesDisabled(c=>fn(c.firestore()));
 await seed(d=>updateDoc(priceRef(d),{taxBps:1600}));
 const discount={priceKind:'discount',retailPrice:3500,pricingReason:'Customer campaign',unitPrice:2499,taxBps:1600,principal:4798,custom:promo};
 const plan={principal:4798,custom:promo};
 const receipt={unitPrice:2499,tax:800,total:5798};
 await assertFails(submit('no-quote',{unitPrice:2499,taxBps:1600,principal:4798,custom:promo}));
 await assertFails(submit('wrong-snapshot',{...discount,retailPrice:3501}));
 await assertFails(submit('wrong-tax',{...discount,taxBps:0,principal:3998,custom:[{due:due(0),amount:2000},{due:due(15),amount:1998}]}));
 await assertFails(submit('retail-customer-wholesale',{...discount,priceKind:'wholesale'}));
 await assertSucceeds(submit('discount-ok',discount));
 await assertFails(post('discount-ok',plan,receipt));
 await assertSucceeds(decide('discount-ok'));
 await assertFails(updateDoc(at(db('cashier'),'creditIntents','discount-ok'),{unitPrice:1000}));
 await assertFails(post('discount-ok',plan,{...receipt,unitPrice:2498,total:5796}));
 await assertFails(post('discount-ok',{...plan,receiptId:'another'},receipt));
 await assertFails(post('discount-ok',plan,{...receipt,creditId:'another'}));
 await assertSucceeds(post('discount-ok',plan,receipt));
 const d=db('cashier'),saved=(await getDoc(at(d,'salesReceipts','discount-ok'))).data(),schedule=(await getDoc(at(d,'installmentSchedules','discount-ok'))).data();
 assert.equal(saved.total,5798);assert.equal(saved.tax,800);assert.equal(schedule.principal,4798);
 await assertSucceeds(pay('discount-part',0,3000,{plan:'discount-ok'}));
 const payment=(await getDoc(at(d,'installmentPayments','discount-part'))).data();
 assert.equal(receivableAsOf([{...schedule,id:'discount-ok'}],[{...payment,id:'discount-part'}],localDay(new Date())).totals.outstanding,1798);
 const statement=project({sales:[{...saved,id:'discount-ok'}],collections:[{...payment,id:'discount-part'}]});
 assert.equal(statement.summary.credit,4798);assert.equal(statement.summary.collected,3000);
 const wholesale={...discount,priceKind:'wholesale',customerId:'wholesale'},wp={...plan,customerId:'wholesale'};
 await assertSucceeds(submit('wholesale-revoked',wholesale));await assertSucceeds(decide('wholesale-revoked'));
 await seed(d=>updateDoc(at(d,'crmContacts','wholesale'),{wholesale:false}));
 await assertFails(post('wholesale-revoked',wp,receipt));
 await seed(d=>updateDoc(at(d,'crmContacts','wholesale'),{wholesale:true}));
 await assertSucceeds(submit('wholesale-ok',wholesale));await assertSucceeds(decide('wholesale-ok'));await assertSucceeds(post('wholesale-ok',wp,receipt));
 await assertSucceeds(submit('discount-archived',discount));await assertSucceeds(decide('discount-archived'));
 await seed(d=>updateDoc(at(d,'crmContacts','customer'),{archived:true}));await assertFails(post('discount-archived',plan,receipt));
 await seed(d=>updateDoc(at(d,'crmContacts','customer'),{archived:false}));
 await assertSucceeds(submit('discount-stale',discount));await assertSucceeds(decide('discount-stale'));
 await seed(d=>updateDoc(priceRef(d),{sellFils:3600}));await assertFails(post('discount-stale',plan,receipt));
 await seed(d=>updateDoc(priceRef(d),{sellFils:3500,taxBps:0}));await assertFails(post('discount-stale',plan,receipt));
 await seed(d=>updateDoc(priceRef(d),{taxBps:1600}));
 await assertSucceeds(submit('discount-cost',discount));await assertSucceeds(decide('discount-cost'));
 await seed(d=>updateDoc(at(d,'costVersions','cost'),{costFils:2500}));await assertFails(post('discount-cost',plan,receipt));
 await seed(d=>updateDoc(at(d,'costVersions','cost'),{costFils:1000}));
 await assertFails(post('wholesale-ok',wp,receipt));
});
test('maximum six custom and 36 monthly schedules work for discount and wholesale',async()=>{
 const custom6=Array.from({length:6},(_,i)=>({due:due(i*15),amount:i<5?799:803}));
 const receipt={unitPrice:2499,tax:800,total:5798};
 for(const kind of ['discount','wholesale']){
  const customerId=kind==='wholesale'?'wholesale':'customer',base={priceKind:kind,retailPrice:3500,pricingReason:'Approved terms',unitPrice:2499,taxBps:1600,principal:4798,customerId};
  for(const [months,c] of [[6,custom6],[36,undefined]]){
   const id=kind+'-limit-'+months,terms={...base,months,custom:c,...(c?{scheduleProof:true}:{})},plan={principal:4798,months,custom:c,customerId};
   await assertSucceeds(submit(id,terms));await assertSucceeds(decide(id));await assertSucceeds(post(id,plan,receipt));
  }
 }
});

test('custom terms proof cannot be separated, reused, or certify invalid terms',async()=>{
 await env.withSecurityRulesDisabled(c=>updateDoc(doc(c.firestore(),'erp','catchmobile','centralPrices','cable'),{taxBps:0}));
 const d=db('cashier'),proof=id=>at(d,'creditTermsProofs',id);
 await assertFails(setDoc(proof('orphan'),{actor:'cashier',at:serverTimestamp()}));
 await assertFails(setDoc(at(d,'creditIntents','unpaired'),intent({scheduleProof:true})));
 await assertFails(submit('proof-invalid',{scheduleProof:true,custom:[{due:due(0),amount:1000},{due:due(15),amount:4000}]}));
 await assertSucceeds(submit('proof-good',{scheduleProof:true}));
 await assertFails(setDoc(proof('proof-good'),{actor:'cashier',at:serverTimestamp()}));
 await assertSucceeds(decide('proof-good'));await assertSucceeds(post('proof-good'));
});
