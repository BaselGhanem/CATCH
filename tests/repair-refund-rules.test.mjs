import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc,updateDoc,deleteDoc,writeBatch,serverTimestamp,Timestamp} from 'firebase/firestore';
let env;const b='main',root='erp/catchmobile/branches';
const db=uid=>uid?env.authenticatedContext(uid).firestore():env.unauthenticatedContext().firestore(),at=(d,k,id)=>doc(d,root,b,k,id),time=Timestamp.fromMillis(1000);
const staff=(role,permissions,branchIds=[b],active=true)=>({role,permissions,branchIds,active});
before(async()=>{
 env=await initializeTestEnvironment({projectId:'demo-catch-repair-refund',firestore:{rules:readFileSync(process.env.CATCH_RULES_FILE||new URL('../firestore.publish.rules',import.meta.url),'utf8')}});
 await env.withSecurityRulesDisabled(async ctx=>{
  const d=ctx.firestore(),batch=writeBatch(d);
  for(const [u,m] of Object.entries({cashier:staff('cashier',['branch.read','finance.write']),cashier2:staff('cashier',['branch.read','finance.write']),manager:staff('branch_manager',['branch.read','finance.read','repair.read','repair.write']),accountant:staff('accountant',['branch.read','finance.read','finance.write']),owner:staff('owner',[]),reader:staff('auditor',['branch.read','finance.read']),foreign:staff('cashier',['branch.read','finance.write'],['other']),disabled:staff('cashier',['branch.read','finance.write'],[b],false)}))batch.set(doc(d,'members',u),m);
  batch.set(doc(d,root,b),{active:true,pricing:'central'});
  for(const [id,paid,claim] of [['job',10000,'approved'],['unpaid',4000,'approved'],['unapproved',10000,'pending']]){
   batch.set(at(d,'repairCharges',id),{quoteId:'q-'+id,amount:10000,actor:'manager',at:time});
   batch.set(at(d,'repairPaymentBalances',id),{paid,lastId:id+'-2',at:time});
   batch.set(at(d,'repairWarrantyClaims',id),{status:claim,actor:'manager',decidedBy:claim==='approved'?'owner':null,at:time});
   batch.set(at(d,'repairPaymentReceipts',id+'-1'),{intakeId:id,amount:4000,method:'cash',actor:'cashier',approvedBy:'manager',at:time});
   if(paid===10000)batch.set(at(d,'repairPaymentReceipts',id+'-2'),{intakeId:id,amount:6000,method:'card',actor:'cashier',approvedBy:'manager',at:time});
  }
  await batch.commit();
 });
});after(()=>env?.cleanup());
function intent(uid,terms={}){return {intakeId:'job',amount:4000,method:'cash',refundOf:'job-1',reason:'Warranty approved, actual cash refund',actor:uid,at:serverTimestamp(),status:'pending',decidedBy:null,decidedAt:null,decisionReason:null,...terms};}
const request=(id,uid='cashier',terms={})=>setDoc(at(db(uid),'repairPaymentIntents',id),intent(uid,terms));
const review=(id,uid='manager',status='approved',extra={})=>updateDoc(at(db(uid),'repairPaymentIntents',id),{status,decidedBy:uid,decidedAt:serverTimestamp(),decisionReason:'Verified source and claim',...extra});
function approve(id,source='job-1',uid='manager'){
 const d=db(uid),batch=writeBatch(d),t=serverTimestamp();
 batch.update(at(d,'repairPaymentIntents',id),{status:'approved',decidedBy:uid,decidedAt:t,decisionReason:'Verified source and claim'});
 batch.set(at(d,'repairRefundAuthorizations',source),{intentId:id,approvedBy:uid,at:t});return batch.commit();
}
function payout(id,uid='cashier',over={},key='rr-job-1'){return setDoc(at(db(uid),'repairPaymentReceipts',key),{intakeId:'job',amount:4000,method:'cash',refundOf:'job-1',intentId:id,actor:uid,approvedBy:'manager',at:serverTimestamp(),...over});}
test('approved warranty, fully paid original exact receipt, independent approval, one authorization and payout per receipt',async()=>{
 await assertFails(request('bad-partial','cashier',{amount:2000}));await assertFails(request('bad-over','cashier',{amount:4001}));await assertFails(request('bad-method','cashier',{method:'card'}));
 await assertFails(request('bad-claim','cashier',{intakeId:'unapproved',refundOf:'unapproved-1'}));await assertFails(request('bad-due','cashier',{intakeId:'unpaid',refundOf:'unpaid-1'}));await assertFails(request('bad-source','cashier',{refundOf:'missing'}));
 await assertFails(request('foreign','foreign'));await assertFails(request('disabled','disabled'));await assertFails(request('reader','reader'));
 await assertSucceeds(request('rf-first'));await assertSucceeds(request('rf-second','accountant'));
 await assertFails(review('rf-first','cashier'));await assertFails(review('rf-first','reader'));await assertFails(review('rf-first','manager','approved',{amount:1}));
 await assertFails(payout('rf-first'));await assertFails(review('rf-first'));await assertFails(setDoc(at(db('manager'),'repairRefundAuthorizations','job-1'),{intentId:'rf-first',approvedBy:'manager',at:serverTimestamp()}));
 const approvals=await Promise.allSettled([approve('rf-first'),approve('rf-second')]);assert.equal(approvals.filter(x=>x.status==='fulfilled').length,1);
 await assertFails(request('after-approval'));const winner=(await getDoc(at(db('owner'),'repairRefundAuthorizations','job-1'))).data().intentId;assert.ok(['rf-first','rf-second'].includes(winner));
 await assertFails(payout('rf-first','cashier',{amount:4001}));await assertFails(payout('rf-first','cashier',{method:'card'}));await assertFails(payout('rf-first','cashier',{},'wrong-key'));
 const results=await Promise.allSettled([payout('rf-first'),payout('rf-second','accountant')]);assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
 assert.equal((await getDoc(at(db('owner'),'repairPaymentReceipts','rr-job-1'))).data().intentId,winner);
 const receipts=at(db('owner'),'repairPaymentReceipts','rr-job-1');
 await assertFails(payout('rf-first'));await assertFails(updateDoc(receipts,{amount:1}));await assertFails(deleteDoc(receipts));
 await assertFails(deleteDoc(at(db('owner'),'repairRefundAuthorizations','job-1')));
 await assertFails(request('rf-late'));await assertFails(request('refund-refund','cashier',{refundOf:'rr-job-1'}));
 await assertSucceeds(getDoc(at(db('cashier'),'repairPaymentReceipts','rr-job-1')));await assertFails(getDoc(at(db('cashier2'),'repairPaymentReceipts','rr-job-1')));
 await assertSucceeds(request('rf-last','cashier',{amount:6000,method:'card',refundOf:'job-2'}));await assertSucceeds(approve('rf-last','job-2'));
 const d=db('cashier'),batch=writeBatch(d),t=serverTimestamp();
 batch.set(at(d,'repairPaymentReceipts','rr-job-2'),{intakeId:'job',amount:6000,method:'card',refundOf:'job-2',intentId:'rf-last',actor:'cashier',approvedBy:'manager',at:t});
 batch.set(at(d,'repairPaymentBalances','job'),{paid:16000,lastId:'rr-job-2',at:t});await assertFails(batch.commit());
 await assertSucceeds(payout('rf-last','cashier',{amount:6000,method:'card',refundOf:'job-2'},'rr-job-2'));
 assert.equal((await getDoc(at(db('owner'),'repairPaymentBalances','job'))).data().paid,10000);
 assert.equal((await getDoc(at(db('owner'),'repairCharges','job'))).data().amount,10000);
});
