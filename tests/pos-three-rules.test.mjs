import {before,after,test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc,updateDoc,writeBatch,serverTimestamp,Timestamp} from 'firebase/firestore';
let env;const root='erp/catchmobile/branches',b='main';
const db=uid=>env.authenticatedContext(uid).firestore(),at=(d,...p)=>doc(d,root,b,...p);
const grants=['branch.read','inventory.read','sales.read','sales.write','finance.write','customer.read'];
const member=(role,branchIds,permissions)=>({role,active:true,branchIds,permissions});
const terms=(s,serial=null,price=9000)=>({sku:s,qty:serial?1:2,serial,retailPrice:9000,unitPrice:price,taxBps:1600});
before(async()=>{
 env=await initializeTestEnvironment({projectId:'demo-catch-three',firestore:{rules:readFileSync(new URL('../firestore.publish.rules',import.meta.url),'utf8')}});
 await env.withSecurityRulesDisabled(async c=>{
 const d=c.firestore(),batch=writeBatch(d);
 for(const [id,r] of Object.entries({owner:member('owner',[b],[]),cashier:member('cashier',[b],grants),manager:member('branch_manager',[b],['branch.read','sales.approve']),foreign:member('cashier',['elsewhere'],grants)}))batch.set(doc(d,'members',id),r);
 batch.set(at(d),{name:b,active:true,pricing:'central'});batch.set(at(d,'settings','pos'),{enabled:true});batch.set(at(d,'counters','pos'),{seq:0,lastId:''});
 for(const [sku,serial] of [['A',null],['B',null],['C',null],['PHONE','IMEI1']]){
  batch.set(at(d,'catalog',sku),{productId:sku,trackSerial:!!serial,active:true,warrantyDays:365,name:sku});
  batch.set(at(d,'inventory',sku),{productId:sku,qty:serial?1:20,costVersion:sku});
  batch.set(at(d,'costVersions',sku),{productId:sku,serial,costFils:5000});
  batch.set(doc(d,'erp','catchmobile','centralPrices',sku),{productId:sku,active:true,sellFils:9000,taxBps:1600});
  if(serial)batch.set(at(d,'devices',serial),{productId:sku,status:'متوفر',costVersion:sku});
 }
 batch.set(at(d,'crmContacts','wholesale'),{displayName:'Wholesale',archived:false,wholesale:true});
 await batch.commit();
 });
});
after(async()=>env?.cleanup());
const quote=(lines,kind='discount')=>({version:'basket-v2',kind,allocation:kind==='wholesale'?'wholesale':'invoice',a:lines[0],b:lines[1],c:lines[2],discountMills:lines.reduce((s,l)=>s+l.qty*(l.retailPrice-l.unitPrice),0),customerId:kind==='wholesale'?'wholesale':null,actor:'cashier',at:serverTimestamp(),status:'pending',reason:'review',decidedBy:null,decidedAt:null,decisionReason:null});
const approve=id=>updateDoc(at(db('manager'),'posPriceQuotes',id),{status:'approved',decidedBy:'manager',decidedAt:serverTimestamp(),decisionReason:'reviewed'});
async function post(id,lines,opts={}){
 const d=db(opts.uid??'cashier'),batch=writeBatch(d),now=serverTimestamp(),counter=at(d,'counters','pos'),seq=(await getDoc(counter)).data().seq+1;
 const ps=lines.map(l=>{const {sku,qty,serial,unitPrice,taxBps}=l,tax=Math.floor((qty*unitPrice*taxBps+5000)/10000);return {sku,qty,serial,costVersion:sku,unitPrice,tax,total:qty*unitPrice+tax};});
 const total=ps.reduce((s,l)=>s+l.total,0);
 batch.set(at(d,'salesReceipts',id),{format:'spark-v3',actor:opts.uid??'cashier',at:now,pricing:'central',pricingQuote:opts.special??false,number:seq,a:ps[0],b:ps[1],c:ps[2],total,paid:{cash:total,card:0,cliq:0},...opts.override});
 if(!opts.omitCounter)batch.set(counter,{seq,lastId:id,at:now});
 for(const l of ps){
  const stock=at(d,'inventory',l.sku),s=(await getDoc(stock)).data();
  if(opts.omit!==l.sku)batch.update(stock,{qty:s.qty-l.qty,lastSaleId:id,updatedAt:now});
  if(l.serial&&!opts.omitDevice)batch.update(at(d,'devices',l.serial),{status:'مباع',saleId:id,updatedAt:now});
 }
 return batch.commit();
}
test('three direct retail lines settle exactly, no missing stock/tax/receipt bypass',async()=>{
 const lines=['A','B','C'].map(s=>terms(s));
 await assertFails(post('omit',lines,{omit:'C'}));
 await assertFails(post('counter',lines,{omitCounter:true}));
 await assertFails(post('underprice',[terms('A',null,8000),terms('B'),terms('C')]));
 await assertFails(post('taxwrong',[terms('A'),terms('B'),{...terms('C'),taxBps:0}]));
 await assertSucceeds(post('retail',lines));
 assert.equal((await getDoc(at(db('cashier'),'salesReceipts','retail'))).data().total,62640);
 for(const sku of ['A','B','C'])assert.equal((await getDoc(at(db('cashier'),'inventory',sku))).data().qty,18);
});
test('three approved wholesale lines including a serialized device post actual tax and stock; deny altered terms and omitted device',async()=>{
 const lines=[terms('A',null,8000),terms('B',null,8000),terms('PHONE','IMEI1',8000)];
 await assertSucceeds(setDoc(at(db('cashier'),'posPriceQuotes','mixed'),quote(lines,'wholesale')));
 await assertFails(post('mixed',lines,{special:true}));
 await assertSucceeds(approve('mixed'));
 await assertFails(post('mixed',lines,{special:true,omitDevice:true}));
 await assertFails(post('mixed',[lines[0],{...lines[1],unitPrice:8100},lines[2]],{special:true}));
 await assertSucceeds(post('mixed',lines,{special:true}));
 const sale=(await getDoc(at(db('cashier'),'salesReceipts','mixed'))).data();
 assert.equal(sale.total,46400);assert.equal((await getDoc(at(db('cashier'),'devices','IMEI1'))).data().saleId,'mixed');
 await assertSucceeds(setDoc(at(db('cashier'),'salesReceipts','mixed','warranty','entitlement'),{sku:'PHONE',serial:'IMEI1',saleNumber:sale.number,termDays:365,startsAt:sale.at,expiresAt:new Timestamp(sale.at.seconds+365*86400,sale.at.nanoseconds),actor:'cashier',at:serverTimestamp()}));
});
test('return one item of third line restores exact stock and original line value; serial third-line return restores device',async()=>{
 const d=db('cashier');
 async function returnOne(id,saleId,sku,amount,serial=null){
  const record=(await getDoc(at(d,'salesReceipts',saleId))).data(),now=serverTimestamp(),intent={saleId,sku,qty:1,condition:'sellable',reason:'return',actor:'cashier',at:now};
  const b1=writeBatch(d);b1.set(at(d,'returnIntents',id),intent);b1.set(at(d,'operationRequests',id),{kind:'sale_return',reference:id,reason:'return',actor:'cashier',at:now,status:'pending',decidedBy:null,decidedAt:null,decisionReason:null});await b1.commit();
  await updateDoc(at(db('manager'),'operationRequests',id),{status:'approved',decidedBy:'manager',decidedAt:serverTimestamp(),decisionReason:'reviewed'});
  const stock=at(d,'inventory',sku),before=(await getDoc(stock)).data().qty;
  const make=(total,omit=false)=>{const batch=writeBatch(d),t=serverTimestamp();batch.set(at(d,'approvedReturns',id),{format:'return-spark-v1',actor:'cashier',at:t,saleId,saleNumber:record.number,sku,qty:1,beforeQty:0,serial,costVersion:sku,condition:'sellable',total});batch.set(at(d,'salesReceipts',saleId,'returnBalances',sku),{qty:1,lastId:id,at:t});batch.update(stock,{qty:before+1,lastReturnId:id,updatedAt:t});if(serial&&!omit)batch.update(at(d,'devices',serial),{status:'متوفر',lastReturnId:id,updatedAt:t});return batch.commit();};
  await assertFails(make(amount+1));if(serial)await assertFails(make(amount,true));await assertSucceeds(make(amount));
  assert.equal((await getDoc(stock)).data().qty,before+1);
 }
 await returnOne('case-return','retail','C',10440);
 await returnOne('serial-return','mixed','PHONE',9280,'IMEI1');
 assert.equal((await getDoc(at(d,'devices','IMEI1'))).data().status,'متوفر');
});
