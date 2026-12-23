import {before,after,test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,setDoc,updateDoc,getDoc,writeBatch,collection,getDocs,deleteDoc,serverTimestamp,Timestamp} from 'firebase/firestore';
import {batchRows,evidence} from '../inventory/count-batch-model.mjs';
let env;const base='erp/catchmobile/branches',t=Timestamp.fromMillis(1000),stamp=Timestamp.fromMillis(2000);
const grants=['branch.read','inventory.read','inventory.write'],row=(role,branchIds=['main'],permissions=grants,active=true)=>({role,active,branchIds,permissions});
const product=(sku,trackSerial)=>({productId:sku,trackSerial,active:true,name:sku});
const stock=sku=>({productId:sku,qty:8,openedAt:t,costVersion:sku});
const dev=(sku,status='متوفر')=>({productId:sku,status,openedAt:t,costVersion:sku});
before(async()=>{
 env=await initializeTestEnvironment({projectId:'demo-catch-serial-count',firestore:{rules:readFileSync(new URL('../firestore.publish.rules',import.meta.url),'utf8')}});
 await env.withSecurityRulesDisabled(async c=>{
  const d=c.firestore(),batch=writeBatch(d);
  for(const [u,r] of Object.entries({owner:row('owner'),manager:row('branch_manager'),warehouse:row('warehouse_keeper'),cashier:row('cashier',['main'],['branch.read','inventory.read']),foreign:row('branch_manager',['other'])}))batch.set(doc(d,'members',u),r);
  for(const b of ['main','other'])batch.set(doc(d,base,b),{name:b,active:true,pricing:'independent'});
  for(const b of ['main','other'])for(const sku of ['A','B','C','D','S1','S2','S3','S4']){batch.set(doc(d,base,b,'catalog',sku),product(sku,sku.startsWith('S')));batch.set(doc(d,base,b,'inventory',sku),stock(sku));if(sku.startsWith('S'))batch.set(doc(d,base,b,'devices','SER-'+sku),dev(sku))}
  await batch.commit();
 });
});
after(async()=>await env?.cleanup());
const db=actor=>env.authenticatedContext(actor,{firebase:{sign_in_provider:'google.com'}}).firestore();
const P=(d,k,id,b='main')=>doc(d,base,b,k,id);
const q=sku=>({kind:'qty',sku,stock:stock(sku),product:product(sku,false),countedQty:7});
const serial=sku=>({kind:'serial',serial:'SER-'+sku,device:dev(sku),product:product(sku,true),observedPresent:false});
const srow=(sku,actor='warehouse')=>evidence({...serial(sku),actor,reason:'counted',at:serverTimestamp()});
const status=(actor,state='approved')=>({status:state,decidedBy:actor,decidedAt:serverTimestamp(),decisionReason:'reviewed'});
const createBatch=(actor,entries)=>{const d=db(actor),b=writeBatch(d);for(const x of entries)b.set(P(d,x.kind==='qty'?'physicalCountRequests':'physicalSerialCountRequests',x.id),x.data);return b.commit()};
test('six distinct mixed lines create atomically without changing stock or device states',async()=>{
 const rows=batchRows([q('A'),q('B'),q('C'),serial('S1'),serial('S2'),serial('S3')],'mixed','warehouse','round',serverTimestamp());
 await assertSucceeds(createBatch('warehouse',rows));
 for(const x of rows){const d=db('owner');assert.equal((await getDoc(P(d,x.kind==='qty'?'physicalCountRequests':'physicalSerialCountRequests',x.id))).data().batchId,'mixed');}
 assert.equal((await getDoc(P(db('warehouse'),'inventory','A'))).data().qty,8);
 assert.equal((await getDoc(P(db('warehouse'),'devices','SER-S1'))).data().status,'متوفر');
});
test('false source, wrong branch, unknown serial, duplicate slot and 7th slot denied',async()=>{
 const d=db('warehouse'),x=srow('S4');
 for(const [id,field] of Object.entries({unknown:{serial:'missing'},wrongsku:{sku:'A'},wrongstate:{expectedState:'مباع'},wrongtime:{beforeVersion:stamp},cost:{costFils:100},invalidtype:{observedPresent:1}}))await assertFails(setDoc(P(d,'physicalSerialCountRequests',id),{...x,...field}));
 await assertFails(setDoc(P(db('foreign'),'physicalSerialCountRequests','cross'),{...x,actor:'foreign'}));
 const a=batchRows([q('D')],'dup','warehouse','test',serverTimestamp())[0],b=batchRows([serial('S4')],'dup','warehouse','test',serverTimestamp())[0];
 await assertFails(createBatch('warehouse',[a,b]));
 assert.equal((await getDoc(P(d,'physicalCountRequests','dup-1'))).exists(),false);
 await assertFails(setDoc(P(d,'physicalSerialCountRequests','too-7'),{...x,batchId:'too',batchSlot:'7'}));
 await assertFails(setDoc(P(d,'physicalSerialCountRequests','wrong-id'),{...x,batchId:'bad',batchSlot:'1'}));
 await assertFails(setDoc(P(d,'physicalSerialCountRequests','mixed-1'),{...x,batchId:'mixed',batchSlot:'1'}));
 await assertFails(setDoc(P(d,'physicalSerialCountRequests','mixed-1'),x));
});
test('independent approval is immutable evidence only and stale snapshot rejected',async()=>{
 const d=db('warehouse'),m=db('manager'),o=db('owner'),r=P(d,'physicalSerialCountRequests','standalone');
 await assertSucceeds(setDoc(r,srow('S4')));
 await assertFails(updateDoc(r,status('warehouse')));
 await assertFails(updateDoc(P(db('cashier'),'physicalSerialCountRequests','standalone'),status('cashier')));
 await assertSucceeds(updateDoc(P(m,'physicalSerialCountRequests','standalone'),status('manager')));
 await assertFails(updateDoc(P(o,'physicalSerialCountRequests','standalone'),{observedPresent:true}));
 await assertFails(deleteDoc(P(o,'physicalSerialCountRequests','standalone')));
 assert.equal((await getDoc(P(o,'devices','SER-S4'))).data().status,'متوفر');
 assert.equal((await getDoc(P(o,'inventory','S4'))).data().qty,8);
 await assertFails(updateDoc(P(o,'devices','SER-S4'),{status:'مباع',updatedAt:serverTimestamp()}));
 await assertSucceeds(setDoc(P(d,'physicalSerialCountRequests','stale'),srow('S4')));
 await env.withSecurityRulesDisabled(async c=>updateDoc(P(c.firestore(),'devices','SER-S4'),{updatedAt:stamp}));
 await assertFails(updateDoc(P(m,'physicalSerialCountRequests','stale'),status('manager')));
 await assertSucceeds(updateDoc(P(m,'physicalSerialCountRequests','stale'),status('manager','rejected')));
 await assertSucceeds(getDocs(collection(m,base,'main','physicalSerialCountRequests')));
 await assertFails(getDocs(collection(db('foreign'),base,'main','physicalSerialCountRequests')));
});
