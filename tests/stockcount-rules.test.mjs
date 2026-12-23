import {before,after,test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,setDoc,updateDoc,getDoc,writeBatch,collection,getDocs,deleteDoc,serverTimestamp,Timestamp} from 'firebase/firestore';
import {makeCount,posting} from '../inventory/count-model.mjs';
let env;const base='erp/catchmobile/branches',t=Timestamp.fromMillis(1000);
const stock=sku=>({productId:sku,qty:8,openedAt:t,costVersion:sku});
const product=(sku,trackSerial=false)=>({productId:sku,trackSerial,active:true,name:sku});
const grants=['branch.read','inventory.read','inventory.write'],row=(role,branchIds=['main'],permissions=grants,active=true)=>({role,active,branchIds,permissions});
let seq=0;
before(async()=>{
 env=await initializeTestEnvironment({projectId:'demo-catch-stockcount',firestore:{rules:readFileSync(new URL('../firestore.publish.rules',import.meta.url),'utf8')}});
 await env.withSecurityRulesDisabled(async c=>{
  const d=c.firestore(),batch=writeBatch(d);
  for(const [u,r] of Object.entries({owner:row('owner'),manager:row('branch_manager'),warehouse:row('warehouse_keeper'),cashier:row('cashier',['main'],['branch.read','inventory.read']),foreign:row('branch_manager',['other']),disabled:row('branch_manager',['main'],grants,false)}))batch.set(doc(d,'members',u),r);
  for(const b of ['main','other','disabled'])batch.set(doc(d,base,b),{name:b,active:b!=='disabled',pricing:'independent'});
  for(const b of ['main','other','disabled'])for(const sku of ['A','B','C','D','E','F','SERIAL']){batch.set(doc(d,base,b,'catalog',sku),product(sku,sku==='SERIAL'));batch.set(doc(d,base,b,'inventory',sku),stock(sku))}
  await batch.commit();
 });
});
after(async()=>await env?.cleanup());
const db=actor=>env.authenticatedContext(actor,{firebase:{sign_in_provider:'google.com'}}).firestore();
const r=(d,b,id)=>doc(d,base,b,'physicalCountRequests',id),i=(d,b,sku)=>doc(d,base,b,'inventory',sku),m=(d,b,id)=>doc(d,base,b,'physicalCountMovements',id);
const request=(sku,actor='warehouse',n=4)=>makeCount({sku,stock:stock(sku),product:product(sku),countedQty:n,reason:'counted',actor,at:serverTimestamp()});
async function post(actor,id,sku,b='main',over={},omit=[]){
 const d=db(actor),req=(await getDoc(r(d,b,id))).data();const s=(await getDoc(i(d,b,sku))).data();
 // intentionally permit malicious test payloads without using UI model as a security gate:
 const at=serverTimestamp(),changes={status:'posted',decidedBy:actor,decidedAt:at,decisionReason:'reviewed'},inv={qty:req.countedQty,lastStockCountId:id,updatedAt:at},move={sku,beforeQty:req.beforeQty,countedQty:req.countedQty,delta:req.countedQty-req.beforeQty,requestActor:req.actor,approvedBy:actor,at};
 const batch=writeBatch(d);if(!omit.includes('request'))batch.update(r(d,b,id),{...changes,...over.change});if(!omit.includes('stock'))batch.update(i(d,b,sku),{...inv,...over.inventory});if(!omit.includes('movement'))batch.set(m(d,b,id),{...move,...over.movement});return batch.commit();
}
test('authorized request is exact, read scoped, no stock change',async()=>{
 const d=db('warehouse'),x=request('A');
 await assertFails(setDoc(r(db('cashier'),'main','wrong-role'),{...x,actor:'cashier'}));
 await assertFails(setDoc(r(d,'other','wrong-branch'),x));
 await assertFails(setDoc(r(d,'disabled','inactive-branch'),x));
 await assertFails(setDoc(r(d,'main','wrong-quantity'),{...x,beforeQty:7}));
 await assertFails(setDoc(r(d,'main','wrong-timestamp'),{...x,beforeVersion:Timestamp.fromMillis(999)}));
 await assertFails(setDoc(r(d,'main','negative'),{...x,countedQty:-1}));
 await assertFails(setDoc(r(d,'main','serial'),{...x,sku:'SERIAL'}));
 await assertFails(setDoc(r(d,'main','inject-cost'),{...x,costFils:50}));
 await assertSucceeds(setDoc(r(d,'main','countA'),x));
 assert.equal((await getDoc(i(d,'main','A'))).data().qty,8);
 await assertSucceeds(getDocs(collection(db('cashier'),base,'main','physicalCountRequests')));
 await assertFails(getDocs(collection(db('foreign'),base,'main','physicalCountRequests')));
 await assertFails(getDocs(collection(db('disabled'),base,'main','physicalCountRequests')));
});
test('independent atomic approval only; all three documents required and immutable',async()=>{
 await assertFails(post('warehouse','countA','A'));
 await assertFails(post('manager','countA','A','main',{},['movement']));
 await assertFails(post('manager','countA','A','main',{},['stock']));
 await assertFails(post('manager','countA','A','main',{},['request']));
 await assertFails(post('manager','countA','A','main',{inventory:{qty:12}}));
 await assertFails(post('manager','countA','A','main',{inventory:{costVersion:'fake'}}));
 await assertFails(post('manager','countA','A','main',{movement:{delta:100}}));
 await assertSucceeds(post('manager','countA','A'));
 assert.equal((await getDoc(i(db('warehouse'),'main','A'))).data().qty,4);
 assert.equal((await getDoc(m(db('warehouse'),'main','countA'))).data().delta,-4);
 assert.equal((await getDoc(r(db('warehouse'),'main','countA'))).data().status,'posted');
 await assertFails(post('manager','countA','A'));
 await assertFails(updateDoc(m(db('owner'),'main','countA'),{delta:123}));
 await assertFails(deleteDoc(m(db('owner'),'main','countA')));
 await assertFails(updateDoc(r(db('owner'),'main','countA'),{countedQty:123}));
});
test('stale net-zero movement invalidates old count; rejected/cancelled leave balance unchanged',async()=>{
 const d=db('warehouse');await assertSucceeds(setDoc(r(d,'main','countB'),request('B', 'warehouse',10)));
 // Simulate a distinct committed movement that returns quantity to the same value.
 await env.withSecurityRulesDisabled(async c=>updateDoc(i(c.firestore(),'main','B'),{updatedAt:Timestamp.fromMillis(2000)}));
 await assertFails(post('manager','countB','B'));
 await assertSucceeds(updateDoc(r(db('owner'),'main','countB'),{status:'rejected',decidedBy:'owner',decidedAt:serverTimestamp(),decisionReason:'stale'}));
 assert.equal((await getDoc(i(d,'main','B'))).data().qty,8);
 await assertSucceeds(setDoc(r(d,'main','countC'),request('C')));
 await assertFails(updateDoc(r(db('manager'),'main','countC'),{status:'cancelled',decidedBy:'manager',decidedAt:serverTimestamp(),decisionReason:'cancel'}));
 await assertSucceeds(updateDoc(r(d,'main','countC'),{status:'cancelled',decidedBy:'warehouse',decidedAt:serverTimestamp(),decisionReason:'cancel'}));
 assert.equal((await getDoc(i(d,'main','C'))).data().qty,8);
});
test('zero difference still creates immutable movement; owner cannot approve own request',async()=>{
 const d=db('owner');await assertSucceeds(setDoc(r(d,'main','countD'),request('D','owner',8)));
 await assertFails(post('owner','countD','D'));
 await assertSucceeds(post('manager','countD','D'));
 assert.equal((await getDoc(m(d,'main','countD'))).data().delta,0);
});
test('concurrent independent counts on same snapshot settle at most once',async()=>{
 const d=db('warehouse');await assertSucceeds(setDoc(r(d,'main','countE1'),request('E','warehouse',11)));await assertSucceeds(setDoc(r(d,'main','countE2'),request('E','warehouse',12)));
 const out=await Promise.allSettled([post('owner','countE1','E'),post('manager','countE2','E')]);assert.equal(out.filter(x=>x.status==='fulfilled').length,1);
});
