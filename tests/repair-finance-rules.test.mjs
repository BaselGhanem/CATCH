import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc} from 'firebase/firestore';
import {collection,query,where,getDocs,getDoc,setDoc,updateDoc,deleteDoc,writeBatch,runTransaction,serverTimestamp,Timestamp} from 'firebase/firestore';
let env;
const root='erp/catchmobile/branches';
const path=(d,k,id,b='main')=>doc(d,root,b,k,id);
const branch={name:'Main',active:true,pricing:'independent'};
const cashier={role:'cashier',active:true,branchIds:['main'],permissions:['branch.read','finance.write']};
const manager={role:'branch_manager',active:true,branchIds:['main'],permissions:['branch.read','repair.read','repair.write','finance.read']};
const t0=Timestamp.fromMillis(1000),t1=Timestamp.fromMillis(2000),t2=Timestamp.fromMillis(3000);
before(async()=>{
 env=await initializeTestEnvironment({projectId:'demo-catchrepair',firestore:{rules:readFileSync(process.env.CATCH_RULES_FILE??new URL('../firestore.rules',import.meta.url),'utf8')}});
 await env.withSecurityRulesDisabled(async c=>{
  const d=c.firestore(),b=writeBatch(d);
  for(const [id,m] of Object.entries({owner:{role:'owner',active:true},cashier,cashier2:cashier,manager,reader:{...manager,role:'auditor',permissions:['branch.read','finance.read']},technician:{...manager,role:'technician',permissions:['branch.read','repair.read','repair.write']},otherCashier:{...cashier,branchIds:['other']},disabled:{...cashier,active:false}})) b.set(doc(d,'members',id),m);
  for(const id of ['main','other']) b.set(doc(d,root,id),branch);
  for(const [id,state,decision,amount] of [['j','ready','accept',10000],['notready','repairing','accept',10000],['rejected','ready','decline',10000],['free','delivered','accept',0]]){
   b.set(path(d,'repairLifecycles',id),{state,quoteId:'q-'+id});
   b.set(path(d,'repairLifecycleQuotes','q-'+id),{intakeId:id,customerUid:'cust',totalMills:amount,issuedAt:t0,expiresAt:t2});
   b.set(doc(d,root,'main','portalUsers','cust','quoteResponses','q-'+id),{decision,at:t1});
  }
  await b.commit();
 });
});
after(()=>env?.cleanup());
const db=id=>id?env.authenticatedContext(id).firestore():env.unauthenticatedContext().firestore();
const charge=(id,amount,actor)=>({quoteId:'q-'+id,amount,actor,at:serverTimestamp()});
const req=(actor,amount=6000,intakeId='j')=>({intakeId,amount,method:'cliq',reason:'Actual receipt evidence',actor,at:serverTimestamp(),status:'pending',decidedBy:null,decidedAt:null,decisionReason:null});
const decide=(id,actor='manager',status='approved',changes={})=>updateDoc(path(db(actor),'repairPaymentIntents',id),{status,decidedBy:actor,decidedAt:serverTimestamp(),decisionReason:'Verified',...changes});
const post=(actor,id,amount,paid,intakeId='j',method='cliq')=>{
 const d=db(actor),batch=writeBatch(d),at=serverTimestamp();
 batch.set(path(d,'repairPaymentReceipts',id),{intakeId,amount,method,actor,approvedBy:'manager',at});
 batch.set(path(d,'repairPaymentBalances',intakeId),{paid,lastId:id,at});
 return batch.commit();
};
test('only authorized exact accepted quote may become immutable charge',async()=>{
 await assertFails(setDoc(path(db('owner'),'repairCharges','j'),charge('j',9900,'owner')));
 await assertFails(setDoc(path(db('owner'),'repairCharges','notready'),charge('notready',10000,'owner')));
 await assertFails(setDoc(path(db('owner'),'repairCharges','rejected'),charge('rejected',10000,'owner')));
 await assertFails(setDoc(path(db('cashier'),'repairCharges','j'),charge('j',10000,'cashier')));
 await assertFails(setDoc(path(db('technician'),'repairCharges','j'),charge('j',10000,'technician')));
 await assertSucceeds(setDoc(path(db('manager'),'repairCharges','j'),charge('j',10000,'manager')));
 await assertSucceeds(setDoc(path(db('owner'),'repairCharges','free'),charge('free',0,'owner')));
 await assertFails(updateDoc(path(db('owner'),'repairCharges','j'),{amount:11000}));
 await assertFails(deleteDoc(path(db('owner'),'repairCharges','j')));
});
test('payments require finance scope, a nonzero capped amount, and an independent review',async()=>{
 const c=db('cashier');
 await assertSucceeds(getDoc(path(c,'repairCharges','j')));
 await assertSucceeds(getDoc(path(c,'repairPaymentBalances','j')));
 for(const person of [null,'otherCashier','disabled','technician'])await assertFails(getDoc(path(db(person),'repairPaymentBalances','j')));
 await assertFails(setDoc(path(c,'repairPaymentIntents','free-try'),req('cashier',1,'free')));
 await assertFails(setDoc(path(c,'repairPaymentIntents','excess'),req('cashier',10001)));
 await assertFails(setDoc(path(db('otherCashier'),'repairPaymentIntents','foreign'),req('otherCashier',1000)));
 await assertSucceeds(setDoc(path(c,'repairPaymentIntents','rp-1'),req('cashier')));
 await assertSucceeds(setDoc(path(db('cashier2'),'repairPaymentIntents','rp-2'),req('cashier2')));
 await assertSucceeds(getDocs(query(collection(c,root,'main','repairPaymentIntents'),where('actor','==','cashier'))));
 await assertFails(getDocs(collection(c,root,'main','repairPaymentIntents')));
 await assertFails(getDoc(path(c,'repairPaymentIntents','rp-2')));
 await assertFails(decide('rp-1','cashier'));
 await assertFails(decide('rp-1','reader'));
 await assertFails(decide('rp-1','manager','approved',{amount:1}));
 await assertFails(post('cashier','rp-1',6000,6000));
 await assertSucceeds(decide('rp-1'));
 await assertSucceeds(decide('rp-2'));
});
test('simultaneous approved payments cannot exceed the cumulative exact charge',async()=>{
 const p1=post('cashier','rp-1',6000,6000),p2=post('cashier2','rp-2',6000,6000);
 const x=await Promise.allSettled([p1,p2]);assert.equal(x.filter(v=>v.status==='fulfilled').length,1);
 const o=db('owner'),bal=(await getDoc(path(o,'repairPaymentBalances','j'))).data();
 assert.equal(bal.paid,6000);
 const posted=(await getDoc(path(o,'repairPaymentReceipts',bal.lastId))).data();
 await assertFails(post(posted.actor,bal.lastId,6000,12000));
 await assertFails(updateDoc(path(o,'repairPaymentReceipts',bal.lastId),{amount:1}));
 await assertFails(deleteDoc(path(o,'repairPaymentReceipts',bal.lastId)));
 await assertFails(setDoc(path(o,'repairPaymentBalances','j'),{paid:1,lastId:'fake',at:serverTimestamp()}));
 await assertSucceeds(setDoc(path(db('cashier'),'repairPaymentIntents','rp-3'),req('cashier',4000)));
 await assertSucceeds(decide('rp-3'));
 await assertFails(post('cashier','rp-3',4000,10000,'j','cash'));
 await assertFails(post('cashier','rp-3',4000,9999));
 await assertSucceeds(post('cashier','rp-3',4000,10000));
 assert.equal((await getDoc(path(o,'repairPaymentBalances','j'))).data().paid,10000);
 await assertFails(setDoc(path(db('cashier'),'repairPaymentIntents','later'),req('cashier',1)));
});
