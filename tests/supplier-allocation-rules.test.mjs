import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,setDoc,getDoc,updateDoc,writeBatch,serverTimestamp,Timestamp} from 'firebase/firestore';
import {project,localDay} from '../finance/model.mjs';
import {payableAsOf} from '../finance/statements.mjs';
let env;const root='erp/catchmobile/branches',b='main';
const grants=['branch.read','finance.read','finance.write','purchase.read','cost.read'];
const member=(role,branches=[b],permissions=grants)=>({role,active:true,branchIds:branches,permissions});
const db=u=>env.authenticatedContext(u,{firebase:{sign_in_provider:'google.com'}}).firestore();
const at=(d,k,id)=>doc(d,root,b,k,id);
const seed=fn=>env.withSecurityRulesDisabled(c=>fn(c.firestore()));
const earlier=Timestamp.fromMillis(Date.now()-100000);
const received=(supplierId,qty=10)=>({supplierId,supplierInvoice:'INV',sku:'cable',qty,costFils:1000,totalFils:qty*1000,actor:'purchase',at:earlier});
const base=[{receiptId:'r1',amount:2000,beforePaid:1000,net:8000},{receiptId:'r2',amount:4000,beforePaid:0,net:12000}];
const payload=(reference,allocations=base,extra={})=>({reference,supplierId:'s',amount:allocations.reduce((n,r)=>n+r.amount,0),method:'cash',reason:'Single actual remittance',actor:'accountant',at:serverTimestamp(),allocations,...extra});
const approval=(reference,actor='accountant')=>({kind:'supplier_payment',reference:'sup-'+reference,reason:'Single actual remittance',actor,at:serverTimestamp(),status:'pending',decidedBy:null,decidedAt:null,decisionReason:null});
before(async()=>{env=await initializeTestEnvironment({projectId:'demo-catch-supplier-allocation',firestore:{rules:readFileSync(process.env.CATCH_RULES_FILE||new URL('../firestore.publish.rules',import.meta.url),'utf8')}});await seed(async d=>{
 const batch=writeBatch(d);for(const [u,m] of Object.entries({owner:{role:'owner',active:true},accountant:member('accountant'),reader:member('auditor',[b],grants.filter(p=>p!=='finance.write')),other:member('accountant',['other'])}))batch.set(doc(d,'members',u),m);
 batch.set(doc(d,root,b),{active:true,pricing:'independent'});
 for(const [id,s,qty] of [['r1','s',10],['r2','s',12],['r3','s',10],['r4','s',10],['r5','s',10],['other-supplier','other',10]])batch.set(at(d,'procPostedReceipts',id),received(s,qty));
 batch.set(at(d,'procReturnedBalances','r1'),{qty:2,lastId:'old-return',at:earlier});
 batch.set(at(d,'procPostedReturns','old-return'),{receiptId:'r1',supplierId:'s',sku:'cable',qty:2,costFils:1000,totalFils:2000,at:earlier});
 batch.set(at(d,'supplierPaidBalances','r1'),{paid:1000,lastId:'old-single',at:earlier});
 batch.set(at(d,'supplierPaymentReceipts','old-single'),{reference:'old',receiptId:'r1',supplierId:'s',amount:1000,method:'cash',actor:'accountant',approvedBy:'owner',at:earlier});
 batch.set(at(d,'procReturnedBalances','r3'),{qty:9,lastId:'credit-return',at:earlier});
 batch.set(at(d,'supplierPaidBalances','r3'),{paid:2000,lastId:'credit-payment',at:earlier});
 await batch.commit();
});});after(async()=>env?.cleanup());
async function submit(reference,allocations=base,extra={},uid='accountant'){
 const d=db(uid),batch=writeBatch(d),id='sup-'+reference;batch.set(at(d,'supplierPaymentIntents',id),payload(reference,allocations,extra));batch.set(at(d,'supplierPaymentApprovals',id),approval(reference));return batch.commit();
}
async function decide(reference,uid='owner',status='approved'){return updateDoc(at(db(uid),'supplierPaymentApprovals','sup-'+reference),{status,decidedBy:uid,decidedAt:serverTimestamp(),decisionReason:'reviewed'});}
async function post(reference,allocations=base,{omit=[],masterOverride={},childOverride={},balanceOverride={}}={}){
 const d=db('accountant'),batch=writeBatch(d),id='sup-'+reference,atTime=serverTimestamp(),{reason,...intent}=payload(reference,allocations),master={...intent,approvedBy:'owner',at:atTime,...masterOverride};
 if(!omit.includes('master'))batch.set(at(d,'supplierAllocatedPayments',id),master);
 for(const [index,r] of allocations.entries()){
  const child='spa-'+reference+'-'+(index+1);if(!omit.includes('child'+index))batch.set(at(d,'supplierPaymentReceipts',child),{reference,receiptId:r.receiptId,supplierId:'s',amount:r.amount,method:'cash',actor:'accountant',approvedBy:'owner',at:atTime,allocationId:id,allocationIndex:index,...(childOverride[index]??{})});
  if(!omit.includes('balance'+index))batch.set(at(d,'supplierPaidBalances',r.receiptId),{paid:r.beforePaid+r.amount,lastId:child,at:atTime,...(balanceOverride[index]??{})});
 }
 return batch.commit();
}
test('scope, exact source and atomic master/children, independent approval and historic cash',async()=>{
 await assertFails(submit('duplicate',[base[0],base[0]]));
 await assertFails(submit('wrong-supplier',[base[0],{...base[1],receiptId:'other-supplier',net:10000}]));
 await assertFails(submit('credit-used',[base[0],{receiptId:'r3',amount:1000,net:1000,beforePaid:2000}]));
 await assertFails(submit('wrong-total',base,{amount:6001}));
 await assertFails(submit('reader',base,{},'reader'));
 await assertFails(submit('foreign',base,{},'other'));
 await assertSucceeds(submit('good'));await assertFails(post('good'));await assertFails(decide('good','accountant'));await assertSucceeds(decide('good'));
 await assertFails(post('good',base,{omit:['master']}));await assertFails(post('good',base,{omit:['child1','balance1']}));await assertFails(post('good',base,{omit:['balance1']}));
 await assertFails(post('good',base,{masterOverride:{amount:5000}}));await assertFails(post('good',base,{childOverride:{1:{amount:1}}}));await assertFails(post('good',base,{balanceOverride:{0:{paid:5000}}}));
 await assertSucceeds(post('good'));await assertFails(post('good'));
 const d=db('accountant'),master=(await getDoc(at(d,'supplierAllocatedPayments','sup-good'))).data();
 assert.equal(master.amount,6000);
 const receipts=[],payments=[];for(const id of ['r1','r2'])receipts.push({...((await getDoc(at(d,'procPostedReceipts',id))).data()),id});
 for(const id of ['old-single','spa-good-1','spa-good-2'])payments.push({...((await getDoc(at(d,'supplierPaymentReceipts',id))).data()),id});
 assert.equal((await getDoc(at(d,'supplierPaidBalances','r1'))).data().paid,3000);assert.equal((await getDoc(at(d,'supplierPaidBalances','r2'))).data().paid,4000);
 const returns=[{...((await getDoc(at(d,'procPostedReturns','old-return'))).data()),id:'old-return'}];
 assert.equal(payableAsOf(receipts,returns,payments,localDay(new Date())).totals.paid,7000);
 assert.equal(payableAsOf(receipts,returns,payments,localDay(new Date())).totals.owing,13000);
 assert.equal(project({supplierPayments:payments}).summary.supplierPaid,7000);
});
test('stale net/paid snapshots reject complete transaction; legacy single can still settle exact remainder',async()=>{
 const both=[{receiptId:'r4',amount:1000,beforePaid:0,net:10000},{receiptId:'r5',amount:1000,beforePaid:0,net:10000}];
 await assertSucceeds(submit('stale-return',both));await assertSucceeds(decide('stale-return'));
 await seed(d=>setDoc(at(d,'procReturnedBalances','r5'),{qty:1,lastId:'synthetic-return',at:earlier}));
 await assertFails(post('stale-return',both));assert.equal((await getDoc(at(db('accountant'),'supplierAllocatedPayments','sup-stale-return'))).exists(),false);
 const d=db('accountant'),reference='single',id='sup-'+reference,batch=writeBatch(d),atTime=serverTimestamp();
 batch.set(at(d,'supplierPaymentIntents',id),{reference,receiptId:'r1',supplierId:'s',amount:5000,method:'cash',reason:'Single actual remittance',actor:'accountant',at:atTime});
 batch.set(at(d,'supplierPaymentApprovals',id),approval(reference));await assertSucceeds(batch.commit());await assertSucceeds(decide(reference));
 const old=[{receiptId:'r1',amount:1000,beforePaid:3000,net:8000},{receiptId:'r2',amount:1000,beforePaid:4000,net:12000}];await assertSucceeds(submit('stale-paid',old));await assertSucceeds(decide('stale-paid'));
 const settle=writeBatch(d),when=serverTimestamp();
 settle.set(at(d,'supplierPaymentReceipts',id),{reference,receiptId:'r1',supplierId:'s',amount:5000,method:'cash',actor:'accountant',approvedBy:'owner',at:when});
 settle.set(at(d,'supplierPaidBalances','r1'),{paid:8000,lastId:id,at:when});await assertSucceeds(settle.commit());
 await assertFails(post('stale-paid',old));assert.equal((await getDoc(at(d,'supplierPaidBalances','r2'))).data().paid,4000);
 await assertFails(submit(reference,old));
});
