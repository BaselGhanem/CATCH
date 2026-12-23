import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc,updateDoc,deleteDoc,writeBatch,serverTimestamp,Timestamp} from 'firebase/firestore';
import {costAdjustment,costPosting} from '../procurement/cost-adjustment-model.mjs';
let env;const root='erp/catchmobile/branches',t=Timestamp.fromMillis(1000),imei='123456789012345';
const grants=['branch.read','inventory.read','inventory.write','purchase.read','cost.read','finance.read'];
const member=(role,permissions=grants,branchIds=['main'])=>({role,active:true,permissions,branchIds});
const db=u=>env.authenticatedContext(u,{firebase:{sign_in_provider:'google.com'}}).firestore();
const ref=(d,k,id,b='main')=>doc(d,root,b,k,id);
const exp=(reference,category,amount)=>({reference,category,amount,description:reference,method:'cash',actor:'accountant',approvedBy:'owner',at:t});
const receipt={sku:'A',qty:3,costVersion:'cost-A',costFils:1000,totalFils:3000,at:t};
const device={productId:'PHONE',status:'متوفر',costVersion:'cost-P',openedAt:t};
const product={trackSerial:true};
const baseCost={productId:'PHONE',serial:imei,costFils:10000,openedAt:t};
const freight=(expenseId='exp-f1',sourceId='receipt1',actor='accountant',expense=exp('f1','transport',1001))=>costAdjustment({kind:'freight',sourceId,expenseId,receipt,expense,reason:'verified source',actor,at:serverTimestamp()});
const refurb=(expenseId='exp-w1',actor='manager',expense=exp('w1','maintenance',1200))=>costAdjustment({kind:'refurbish',sourceId:imei,expenseId,device,product,baseCost,expense,reason:'documented device work',actor,at:serverTimestamp()});
before(async()=>{
 env=await initializeTestEnvironment({projectId:'demo-catch-costadjustments',firestore:{rules:readFileSync(new URL('../firestore.publish.rules',import.meta.url),'utf8')}});
 await env.withSecurityRulesDisabled(async c=>{
  const d=c.firestore(),b=writeBatch(d);
  for(const [id,m] of Object.entries({owner:member('owner',[]),accountant:member('accountant',['branch.read','purchase.read','cost.read','finance.read','finance.write']),manager:member('branch_manager'),foreign:member('branch_manager',grants,['other']),cashier:member('cashier',['branch.read','inventory.read'])}))b.set(doc(d,'members',id),m);
  for(const branch of ['main','other'])b.set(doc(d,root,branch),{active:true,name:branch,pricing:'independent'});
  for(const id of ['receipt1','receipt2'])b.set(ref(d,'procPostedReceipts',id),receipt);
  b.set(ref(d,'expenseReceipts','exp-f1'),exp('f1','transport',1001));b.set(ref(d,'expenseReceipts','exp-f2'),exp('f2','transport',500));
  b.set(ref(d,'expenseReceipts','exp-w1'),exp('w1','maintenance',1200));b.set(ref(d,'expenseReceipts','exp-w2'),exp('w2','maintenance',100));
  b.set(ref(d,'devices',imei),device);b.set(ref(d,'catalog','PHONE'),product);b.set(ref(d,'costVersions','cost-P'),baseCost);
  b.set(ref(d,'inventory','PHONE'),{productId:'PHONE',qty:1,costVersion:'unused'});b.set(ref(d,'inventory','A'),{productId:'A',qty:10,costVersion:'cost-A'});
  await b.commit();
 });
});
after(async()=>await env?.cleanup());
const intent=(u,id,data)=>setDoc(ref(db(u),'costAdjustmentIntents',id),data);
async function post(id,u='owner',override={},omit=[]){
 const d=db(u),r=ref(d,'costAdjustmentIntents',id),i=(await getDoc(r)).data(),at=serverTimestamp(),p=costPosting(i,id,u,'reviewed independently',at);
 const b=writeBatch(d);if(!omit.includes('decision'))b.update(r,p.decision);
 if(!omit.includes('movement'))b.set(ref(d,'costAdjustmentMovements',id),{...p.movement,...override.move});
 if(!omit.includes('expense'))b.set(ref(d,'costExpenseLocks',i.expenseId),p.lock);
 if(!omit.includes('version'))b.set(ref(d,i.kind==='freight'?'landedReceiptVersions':'costVersions',id),{...p.version,...override.version});
 if(i.kind==='freight'){if(!omit.includes('target'))b.set(ref(d,'landedReceiptLocks',i.sourceId),p.lock);}
 else if(!omit.includes('target'))b.update(ref(d,'devices',i.sourceId),{...p.device,...override.device});
 return b.commit();
}
test('freight records exact source cost and remainder, not inventory or expense rewrite',async()=>{
 await assertFails(intent('cashier','bad-role',{...freight(),actor:'cashier'}));
 await assertFails(intent('accountant','bad-value',{...freight(),totalFils:4000}));
 await assertFails(intent('accountant','bad-qty',{...freight(),quantity:4}));
 await assertFails(intent('accountant','wrong-expense',{...freight(),expenseId:'exp-w1'}));
 await assertSucceeds(intent('accountant','F1',freight()));
 await assertFails(getDoc(ref(db('cashier'),'costAdjustmentIntents','F1')));
 await assertFails(getDoc(ref(db('foreign'),'costAdjustmentIntents','F1')));
 for(const k of ['decision','movement','expense','version','target'])await assertFails(post('F1','owner',{},[k]));
 await assertFails(post('F1','manager'));
 await assertFails(post('F1','owner',{version:{unitFils:1}}));
 await assertSucceeds(post('F1'));
 const v=(await getDoc(ref(db('owner'),'landedReceiptVersions','F1'))).data();
 assert.equal(v.totalFils,4001);assert.equal(v.unitFils,1333);assert.equal(v.remainderFils,2);
 assert.equal((await getDoc(ref(db('owner'),'inventory','A'))).data().qty,10);
 assert.equal((await getDoc(ref(db('owner'),'procPostedReceipts','receipt1'))).data().totalFils,3000);
 await assertFails(updateDoc(ref(db('owner'),'landedReceiptVersions','F1'),{unitFils:2}));
 await assertFails(deleteDoc(ref(db('owner'),'costAdjustmentMovements','F1')));
 await assertFails(intent('accountant','duplicate-expense',freight('exp-f1','receipt2')));
 await assertFails(intent('accountant','duplicate-receipt',freight('exp-f2','receipt1','accountant',exp('f2','transport',500))));
});
test('refurbishment changes only available serial cost version under independent owner posting',async()=>{
 await assertSucceeds(intent('manager','W1',refurb()));
 await assertSucceeds(intent('manager','W2',refurb('exp-w2','manager',exp('w2','maintenance',100))));
 await assertFails(post('W1','owner',{device:{status:'مباع'}}));
 await assertFails(post('W1','owner',{version:{costFils:500}}));
 await assertFails(post('W1','owner',{},['version']));
 await assertFails(post('W1','owner',{},['expense']));
 await assertFails(post('W1','owner',{},['target']));
 await assertSucceeds(post('W1'));
 const d=(await getDoc(ref(db('owner'),'devices',imei))).data(),v=(await getDoc(ref(db('owner'),'costVersions','W1'))).data();
 assert.equal(d.status,'متوفر');assert.equal(d.costVersion,'W1');assert.equal(v.costFils,11200);assert.equal(v.capitalizedExpense,true);
 assert.equal((await getDoc(ref(db('owner'),'costVersions','cost-P'))).data().costFils,10000);
 assert.equal((await getDoc(ref(db('owner'),'inventory','PHONE'))).data().qty,1);
 await assertFails(post('W2')); // stale device snapshot / prior cost
 await assertFails(updateDoc(ref(db('owner'),'costVersions','W1'),{costFils:1}));
 await assertFails(setDoc(ref(db('owner'),'costVersions','forged'),{productId:'PHONE',serial:imei,costFils:1}));
});
