import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc,updateDoc,deleteDoc,writeBatch,serverTimestamp} from 'firebase/firestore';
import {matchingWholesaleRate,wholesaleVersion} from '../pos/wholesale-model.mjs';
import {quoteBasket} from '../pos/quote-model.mjs';
let env;const root='erp/catchmobile/branches',b='main';
const db=uid=>env.authenticatedContext(uid).firestore(),at=(d,...p)=>doc(d,root,b,...p);
const grants=['branch.read','inventory.read','sales.read','sales.write','finance.write','customer.read'];
const member=(role,branchIds,permissions)=>({role,active:true,branchIds,permissions});
const retail=(d,sku)=>doc(d,'erp','catchmobile','centralPrices',sku);
before(async()=>{
 env=await initializeTestEnvironment({projectId:'demo-catch-wholesale',firestore:{rules:readFileSync(new URL('../firestore.publish.rules',import.meta.url),'utf8')}});
 await env.withSecurityRulesDisabled(async c=>{
 const d=c.firestore(),batch=writeBatch(d);
 for(const [id,r] of Object.entries({owner:member('owner',[b],[]),cashier:member('cashier',[b],grants),manager:member('branch_manager',[b],['branch.read','sales.approve']),foreign:member('cashier',['other'],grants)}))batch.set(doc(d,'members',id),r);
 batch.set(at(d),{name:b,active:true,pricing:'central'});
 batch.set(at(d,'settings','pos'),{enabled:true});batch.set(at(d,'counters','pos'),{seq:0,lastId:''});
 for(const [sku,serial,price,cost] of [['CASE',null,9000,5000],['PHONE','IMEI1',100000,80000]]){
  batch.set(at(d,'catalog',sku),{productId:sku,trackSerial:!!serial,active:true,name:sku});
  batch.set(at(d,'inventory',sku),{productId:sku,qty:serial?1:10,costVersion:sku});
  batch.set(at(d,'costVersions',sku),{productId:sku,serial,costFils:cost});
  batch.set(retail(d,sku),{productId:sku,active:true,sellFils:price,taxBps:1600});
  if(serial)batch.set(at(d,'devices',serial),{productId:sku,status:'متوفر',costVersion:sku});
 }
 batch.set(at(d,'crmContacts','wholesale'),{displayName:'Wholesale',archived:false,wholesale:true});
 await batch.commit();
 });
});
after(async()=>env?.cleanup());
const version=(id,over={})=>({sku:'CASE',version:id,unitPrice:7000,retailPrice:9000,taxBps:1600,costVersion:'CASE',active:true,actor:'owner',at:serverTimestamp(),...over});
async function save(d,r,omit=[]){
 const batch=writeBatch(d);
 if(!omit.includes('version'))batch.set(at(d,'wholesalePriceVersions',r.version),r);
 if(!omit.includes('pointer'))batch.set(at(d,'wholesalePrices',r.sku),r);
 return batch.commit();
}
test('policy requires owner, exact immutable version and atomic pointer; stale price/cost and below floor denied',async()=>{
 await assertFails(save(db('cashier'),version('illegal',{actor:'cashier'})));
 await assertFails(save(db('manager'),version('manager',{actor:'manager'})));
 await assertFails(save(db('owner'),version('partial'),['pointer']));
 await assertFails(save(db('owner'),version('partial'),['version']));
 await assertFails(save(db('owner'),version('below',{unitPrice:4999})));
 await assertFails(save(db('owner'),version('stale',{retailPrice:8000})));
 await assertFails(save(db('owner'),version('bad-tax',{taxBps:1000})));
 await assertFails(save(db('owner'),version('bad-cost',{costVersion:'PHONE'})));
 await assertSucceeds(save(db('owner'),version('first')));
 assert.equal((await getDoc(at(db('cashier'),'wholesalePrices','CASE'))).data().unitPrice,7000);
 await assertFails(getDoc(at(db('foreign'),'wholesalePrices','CASE')));
 await assertFails(updateDoc(at(db('owner'),'wholesalePriceVersions','first'),{unitPrice:7500}));
 await assertFails(updateDoc(at(db('owner'),'wholesalePrices','CASE'),{unitPrice:7500}));
 await assertFails(deleteDoc(at(db('owner'),'wholesalePrices','CASE')));
 await assertSucceeds(save(db('owner'),version('second',{unitPrice:8000})));
 assert.equal((await getDoc(at(db('owner'),'wholesalePriceVersions','first'))).data().unitPrice,7000);
 assert.equal((await getDoc(at(db('owner'),'wholesalePrices','CASE'))).data().version,'second');
 await assertFails(save(db('owner'),version('first')));
 await assertSucceeds(save(db('owner'),version('retired',{active:false,unitPrice:0,retailPrice:0,taxBps:0,costVersion:null})));
 assert.equal((await getDoc(at(db('cashier'),'wholesalePrices','CASE'))).data().active,false);
 assert.equal((await getDoc(retail(db('cashier'),'CASE'))).data().sellFils,9000);
});
test('suggestion is stale if current cost/retail/tax changes and cannot alter quote approval',()=>{
 const p={id:'CASE',price:9000,taxBps:1600,trackSerial:false,costVersion:'CASE'};
 const v=wholesaleVersion({product:p,sku:'CASE',version:'abc',unitPrice:7000,active:true,actor:'owner',at:'x'});
 assert.equal(matchingWholesaleRate(v,p),true);
 for(const change of [{price:9100},{taxBps:0},{costVersion:'new'}])assert.equal(matchingWholesaleRate(v,{...p,...change}),false);
 assert.equal(matchingWholesaleRate({...v,active:false},p),false);
});
test('serial suggestion never bypasses actual unit cost or independent approval',async()=>{
 await assertSucceeds(save(db('owner'),version('serial',{sku:'PHONE',unitPrice:70000,retailPrice:100000,costVersion:null})));
 const quote=(price)=>quoteBasket([{sku:'PHONE',qty:1,serial:'IMEI1',retailPrice:100000,unitPrice:price,taxBps:1600}],{kind:'wholesale',allocation:'wholesale',customerId:'wholesale',reason:'negotiated',actor:'cashier',at:serverTimestamp()});
 const sale=async(id,price)=>{
 const d=db('cashier'),batch=writeBatch(d),now=serverTimestamp(),tax=Math.floor((price*1600+5000)/10000),total=price+tax;
 batch.set(at(d,'salesReceipts',id),{format:'spark-v1',actor:'cashier',at:now,sku:'PHONE',qty:1,serial:'IMEI1',costVersion:'PHONE',number:1,unitPrice:price,tax,total,paid:{cash:total,card:0,cliq:0},pricing:'central',pricingQuote:true});
 batch.set(at(d,'counters','pos'),{seq:1,lastId:id,at:now});batch.update(at(d,'inventory','PHONE'),{qty:0,lastSaleId:id,updatedAt:now});
 batch.update(at(d,'devices','IMEI1'),{status:'مباع',saleId:id,updatedAt:now});return batch.commit();
 };
 const approve=id=>updateDoc(at(db('manager'),'posPriceQuotes',id),{status:'approved',decidedBy:'manager',decidedAt:serverTimestamp(),decisionReason:'reviewed'});
 await assertFails(sale('unapproved',70000));
 await assertSucceeds(setDoc(at(db('cashier'),'posPriceQuotes','below'),quote(70000)));
 await assertSucceeds(approve('below'));await assertFails(sale('below',70000));
 assert.equal((await getDoc(at(db('cashier'),'inventory','PHONE'))).data().qty,1);
 await assertSucceeds(setDoc(at(db('cashier'),'posPriceQuotes','valid'),quote(95000)));
 await assertFails(sale('valid',95000));await assertSucceeds(approve('valid'));
 await assertSucceeds(sale('valid',95000));
 assert.equal((await getDoc(at(db('cashier'),'wholesalePrices','PHONE'))).data().unitPrice,70000);
});
