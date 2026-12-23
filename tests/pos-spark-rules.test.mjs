import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,getDocFromServer,setDoc,updateDoc,deleteDoc,writeBatch,runTransaction,serverTimestamp} from 'firebase/firestore';

let env;
const root='erp/catchmobile/branches';
const branch='pos-test-main',other='pos-test-other',adapterBranch='pos-test-adapter';
const refs=(d,b=branch)=>({register:doc(d,root,b,'posPilotRegister','sandbox'),stock:id=>doc(d,root,b,'posPilotStock',id),receipt:id=>doc(d,root,b,'posPilotReceipts',id)});
const db=id=>env.authenticatedContext(id,{firebase:{sign_in_provider:'google.com'}}).firestore();
const status=async(d,b,id)=>{const r=refs(d,b);return Promise.all([r.register,r.stock(id)].map(async x=>(await getDocFromServer(x)).data()));};
const member={role:'cashier',active:true,name:'Cashier',branchIds:[branch],permissions:['branch.read','sales.write','finance.write'],lastAudit:'old'};
before(async()=>{
 env=await initializeTestEnvironment({projectId:'demo-catchmobile',firestore:{rules:readFileSync(process.env.CATCH_RULES_FILE || new URL('../firestore.rules',import.meta.url),'utf8')}});
 await env.withSecurityRulesDisabled(async c=>{
  const d=c.firestore(),batch=writeBatch(d);
  for(const [id,data] of Object.entries({owner:{role:'owner',active:true},cashier:member,cashier2:member,adapterCashier:{...member,branchIds:[adapterBranch]},disabled:{...member,active:false},partial:{...member,permissions:['sales.write']}}))batch.set(doc(d,'members',id),data);
  for(const id of [branch,other,adapterBranch,'main','pos-test-off'])batch.set(doc(d,root,id),{name:id,address:'',active:id!=='pos-test-off',pricing:'central',lastAudit:'old'});
  await batch.commit();
 });
});
after(async()=>env?.cleanup());

function fixture(d,b){
 const r=refs(d,b),batch=writeBatch(d);
 batch.set(r.register,{seq:0,lastId:''});
 batch.set(r.stock('cable'),{qty:12,price:3500,lastId:''});
 batch.set(r.stock('phone'),{qty:1,price:125000,lastId:''});
 return batch.commit();
}
function checkout(d,{actor,id,stockId='cable',qty=1,b=branch,split,deduct=qty}){
 const r=refs(d,b);
 return runTransaction(d,async tx=>{
  const [counter,stock]=await Promise.all([tx.get(r.register),tx.get(r.stock(stockId))]);
  const reg=counter.data(),item=stock.data();
  if(!reg||!item||qty>item.qty)throw Error('Stock unavailable');
  const total=item.price*qty,number=reg.seq+1;
  tx.update(r.register,{seq:number,lastId:id});
  tx.update(r.stock(stockId),{qty:item.qty-deduct,lastId:id});
  tx.set(r.receipt(id),{stockId,qty,unitPrice:item.price,total,...(split??{cash:total,card:0,cliq:0}),number,actor,at:serverTimestamp()});
 });
}

test('owner initializes only exact pilot fixtures in an active test branch',async()=>{
 await assertFails(fixture(db('cashier'),branch));
 await assertFails(fixture(db('owner'),'main'));
 await assertFails(fixture(db('owner'),'pos-test-off'));
 await assertFails(setDoc(refs(db('owner')).stock('cable'),{qty:13,price:3500,lastId:''}));
 await assertSucceeds(fixture(db('owner'),branch));
 await assertSucceeds(fixture(db('owner'),other));
});
test('mixed payment settles one numbered immutable receipt with stock and counter',async()=>{
 const d=db('cashier'),id='mixed-sale-01';
 await assertSucceeds(checkout(d,{actor:'cashier',id,qty:2,split:{cash:3000,card:2500,cliq:1500}}));
 const [count,stock]=await status(d,branch,'cable');
 const receipt=(await getDocFromServer(refs(d).receipt(id))).data();
 assert.deepEqual(count,{seq:1,lastId:id});
 assert.deepEqual(stock,{qty:10,price:3500,lastId:id});
 assert.deepEqual([receipt.number,receipt.total,receipt.cash,receipt.card,receipt.cliq],[1,7000,3000,2500,1500]);
 await assertFails(updateDoc(refs(db('owner')).receipt(id),{total:1}));
 await assertFails(deleteDoc(refs(db('owner')).receipt(id)));
});
test('invalid payment and inconsistent quantity fail atomically',async()=>{
 const d=db('cashier'),start=await status(d,branch,'cable');
 for(const config of [{id:'pay-bad-01',split:{cash:1,card:0,cliq:0}},{id:'qty-bad-01',deduct:2}]){
  await assertFails(checkout(d,{actor:'cashier',...config}));
  assert.deepEqual(await status(d,branch,'cable'),start);
  assert.equal((await getDocFromServer(refs(db('owner')).receipt(config.id))).exists(),false);
 }
});
test('two independent concurrent sales of the last phone settle exactly one receipt',async()=>{
 const ids=['phone-sale-01','phone-sale-02'];
 const results=await Promise.allSettled(ids.map((id,i)=>checkout(db(i?'cashier2':'cashier'),{actor:i?'cashier2':'cashier',stockId:'phone',id})));
 assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
 const d=db('owner'),[counter,stock]=await status(d,branch,'phone');
 assert.equal(counter.seq,2);assert.equal(stock.qty,0);
 const receipts=await Promise.all(ids.map(id=>getDocFromServer(refs(d).receipt(id))));
 assert.equal(receipts.filter(x=>x.exists()).length,1);
 assert.equal(counter.lastId,receipts.find(x=>x.exists()).id);
 assert.equal(stock.lastId,counter.lastId);
});
test('cross-branch, disabled, and incomplete grants cannot operate the pilot',async()=>{
 await assertFails(getDocFromServer(refs(db('cashier'),other).stock('cable')));
 await assertFails(checkout(db('cashier'),{actor:'cashier',id:'foreign-01',b:other}));
 await assertFails(checkout(db('disabled'),{actor:'disabled',id:'disabled-01'}));
 await assertFails(checkout(db('partial'),{actor:'partial',id:'partial-01'}));
 const [counter,stock]=await status(db('owner'),other,'cable');
 assert.equal(counter.seq,0);assert.equal(stock.qty,12);
});
test('application adapter retries the same receipt ID without a second inventory decrement',async()=>{
 const sdk=await import('firebase/firestore'),{openSparkRegister}=await import('../pos/spark-store.mjs');
 const args={sdk,branchId:adapterBranch};
 const owner=openSparkRegister({...args,db:db('owner'),uid:'owner'});
 assert.equal(await owner.seed(),3);
 assert.equal(await owner.seed(),0);
 const cashier=openSparkRegister({...args,db:db('adapterCashier'),uid:'adapterCashier'});
 assert.equal((await cashier.read()).ready,true);
 const sale={stockId:'cable',qty:1,cash:1000,card:2000,cliq:500},id='adapter-sale-01';
 const first=await cashier.post(id,sale),again=await cashier.post(id,sale);
 assert.equal(first.number,1);assert.equal(again.number,first.number);
 assert.equal((await cashier.lookup(id)).id,id);
 const report=await cashier.report();
 assert.deepEqual(report.map(x=>[x.id,x.number,x.total]),[[id,1,3500]]);
 const register=await cashier.read();
 assert.equal(register.register.seq,1);
 assert.equal(register.items.find(s=>s.id==='cable').qty,11);
});
