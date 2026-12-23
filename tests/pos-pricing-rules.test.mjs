import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,setDoc,updateDoc,getDoc,writeBatch,serverTimestamp,Timestamp} from 'firebase/firestore';
let env;const root='erp/catchmobile/branches', b='main';
const member=(role,branchIds=[b],permissions=[])=>({role,active:true,branchIds,permissions});
const cashierGrants=['branch.read','inventory.read','sales.read','sales.write','finance.write','customer.read','customer.write'];
const db=uid=>env.authenticatedContext(uid,{firebase:{sign_in_provider:'google.com'}}).firestore();
const at=(d,...p)=>doc(d,root,b,...p);
const req=(d,id)=>at(d,'posPriceQuotes',id);
const quote=(kind='discount',over={})=>({kind,sku:'cable',qty:2,unitPrice:3000,retailPrice:3500,taxBps:1600,customerId:kind==='wholesale'?'wholesale':null,actor:'cashier',at:serverTimestamp(),status:'pending',reason:'quote',decidedBy:null,decidedAt:null,decisionReason:null,...over});
const decide=(id,uid='manager',status='approved')=>updateDoc(req(db(uid),id),{status,decidedBy:uid,decidedAt:serverTimestamp(),decisionReason:'reviewed'});
before(async()=>{
 env=await initializeTestEnvironment({projectId:'demo-catch-pricing',firestore:{rules:readFileSync(new URL('../firestore.publish.rules',import.meta.url),'utf8')}});
 await env.withSecurityRulesDisabled(async c=>{
 const d=c.firestore(),batch=writeBatch(d);
 for(const [u,r] of Object.entries({owner:member('owner'),cashier:member('cashier',[b],cashierGrants),manager:member('branch_manager',[b],['branch.read','sales.approve']),foreign:member('branch_manager',['elsewhere'],['branch.read','sales.approve']),other:member('cashier',[b],cashierGrants)}))batch.set(doc(d,'members',u),r);
 batch.set(at(d),{name:b,active:true,pricing:'central'});
 batch.set(at(d,'settings','pos'),{enabled:true});
 batch.set(at(d,'catalog','cable'),{productId:'cable',trackSerial:false,active:true,name:'Cable'});
 batch.set(at(d,'inventory','cable'),{productId:'cable',qty:20,costVersion:'cost'});
 batch.set(at(d,'costVersions','cost'),{productId:'cable',serial:null,costFils:2500});
 batch.set(at(d,'counters','pos'),{seq:0,lastId:''});
 batch.set(doc(d,'erp','catchmobile','centralPrices','cable'),{productId:'cable',active:true,sellFils:3500,taxBps:1600});
 for(const [id,wholesale,archived] of [['wholesale',true,false],['retail',false,false],['archived',true,true]])batch.set(at(d,'crmContacts',id),{displayName:id,mobile:'12345678',wholesale,archived,createdBy:'owner',createdAt:Timestamp.fromMillis(1),updatedBy:'owner',updatedAt:Timestamp.fromMillis(1)});
 await batch.commit();
 });
});
after(async()=>await env?.cleanup());
async function sell(id,over={},uid='cashier',omit=[]){
 const d=db(uid),stock=at(d,'inventory','cable'),counter=at(d,'counters','pos'),[s,c]=await Promise.all([getDoc(stock),getDoc(counter)]);
 const {price,qty,paid,stockQty,number,tax,...rest}=over;
 const n=qty??2,unitPrice=price??3000,tx=tax??Math.floor((n*unitPrice*1600+5000)/10000),total=n*unitPrice+tx,seq=number??c.data().seq+1,now=serverTimestamp();
 const batch=writeBatch(d);
 batch.set(at(d,'salesReceipts',id),{format:'spark-v1',actor:uid,at:now,sku:'cable',qty:n,serial:null,costVersion:'cost',number:seq,unitPrice,tax:tx,total,paid:paid??{cash:total,card:0,cliq:0},...rest});
 if(!omit.includes('stock'))batch.update(stock,{qty:stockQty??s.data().qty-n,lastSaleId:id,updatedAt:now});
 if(!omit.includes('counter'))batch.set(counter,{seq,lastId:id,at:now});
 return batch.commit();
}
test('ordinary retail remains available; no unapproved discount posts',async()=>{
 await assertSucceeds(sell('retail-sale',{price:3500}));
 await assertFails(sell('noquote'));
 await assertSucceeds(setDoc(req(db('cashier'),'first'),quote()));
 await assertFails(sell('first'));
 await assertFails(decide('first','cashier'));
 await assertFails(decide('first','foreign'));
 await assertFails(updateDoc(req(db('manager'),'first'),{unitPrice:100}));
 await assertSucceeds(decide('first'));
 await assertFails(sell('first',{qty:1}));
 await assertFails(sell('first',{price:2900}));
 await assertFails(sell('first',{tax:0}));
 await assertFails(sell('first',{paid:{cash:1,card:0,cliq:0}}));
 await assertFails(sell('first',{},'cashier',['stock']));
 await assertFails(sell('first',{},'cashier',['counter']));
 await assertFails(sell('first',{},'other'));
 await assertSucceeds(sell('first'));
 const r=(await getDoc(at(db('cashier'),'salesReceipts','first'))).data();
 assert.equal(r.total,6960);assert.equal(r.unitPrice,3000);assert.equal(r.qty,2);
 await assertFails(sell('first'));
 assert.equal((await getDoc(at(db('cashier'),'inventory','cable'))).data().qty,16);
});
test('wholesale must be active real owner-classified CRM customer; cost floor and stale price protect posting',async()=>{
 await assertFails(setDoc(req(db('cashier'),'retail-customer'),quote('wholesale',{customerId:'retail'})));
 await assertFails(setDoc(req(db('cashier'),'archived-customer'),quote('wholesale',{customerId:'archived'})));
 await assertFails(updateDoc(at(db('cashier'),'crmContacts','retail'),{wholesale:true,updatedBy:'cashier',updatedAt:serverTimestamp()}));
 await assertSucceeds(setDoc(req(db('cashier'),'below'),quote('wholesale',{unitPrice:2000})));
 await assertSucceeds(decide('below'));await assertFails(sell('below',{price:2000}));
 await assertSucceeds(setDoc(req(db('cashier'),'wholesale-ok'),quote('wholesale')));
 await assertSucceeds(decide('wholesale-ok'));await assertSucceeds(sell('wholesale-ok'));
 await assertSucceeds(setDoc(req(db('cashier'),'revoked'),quote('wholesale')));
 await assertSucceeds(decide('revoked'));
 await assertSucceeds(updateDoc(at(db('owner'),'crmContacts','wholesale'),{wholesale:false,updatedBy:'owner',updatedAt:serverTimestamp()}));
 await assertFails(sell('revoked'));
 await assertSucceeds(setDoc(req(db('cashier'),'stale'),quote()));
 await assertSucceeds(decide('stale'));
 await env.withSecurityRulesDisabled(async c=>updateDoc(doc(c.firestore(),'erp','catchmobile','centralPrices','cable'),{sellFils:3600}));
 await assertFails(sell('stale'));
});
import {allocateInvoiceDiscount,quoteBasket} from '../pos/quote-model.mjs';
test('integer invoice allocation exactly matches amount or clearly rejects impossible discount',()=>{
 const lines=[{sku:'x',qty:2,retailPrice:1000},{sku:'y',qty:3,retailPrice:500}];
 const out=allocateInvoiceDiscount(lines,301);
 assert.equal(out.reduce((s,l)=>s+(l.retailPrice-l.unitPrice)*l.qty,0),301);
 assert.throws(()=>allocateInvoiceDiscount([{sku:'x',qty:2,retailPrice:1000}],1));
 assert.throws(()=>allocateInvoiceDiscount(lines,99999));
});
test('approved mixed serialized wholesale invoice and two-item discount post exact stock, tax and warranty; deny substitutions and incomplete writes',async()=>{
 await env.withSecurityRulesDisabled(async c=>{
  const d=c.firestore(),batch=writeBatch(d);
  for(const [sku,serial,price,cost,tax] of [['PHONE','IMEI1',100000,80000,1600],['CASE',null,9000,5000,1000],['PLUG',null,12000,6000,1600]]){
   batch.set(at(d,'catalog',sku),{productId:sku,trackSerial:!!serial,active:true,warrantyDays:365,name:sku});
   batch.set(at(d,'inventory',sku),{productId:sku,qty:serial?1:20,costVersion:sku});
   batch.set(at(d,'costVersions',sku),{productId:sku,serial,costFils:cost});
   batch.set(doc(d,'erp','catchmobile','centralPrices',sku),{productId:sku,active:true,sellFils:price,taxBps:tax});
   if(serial)batch.set(at(d,'devices',serial),{productId:sku,status:'متوفر',costVersion:sku});
  }
  batch.update(at(d,'crmContacts','wholesale'),{wholesale:true});
  await batch.commit();
 });
 const phone={sku:'PHONE',qty:1,serial:'IMEI1',retailPrice:100000,unitPrice:95000,taxBps:1600};
 const cover={sku:'CASE',qty:2,serial:null,retailPrice:9000,unitPrice:8000,taxBps:1000};
 const plug={sku:'PLUG',qty:2,serial:null,retailPrice:12000,unitPrice:11000,taxBps:1600};
 const make=(ls,kind='wholesale')=>quoteBasket(ls,{kind,allocation:kind==='wholesale'?'wholesale':'invoice',customerId:kind==='wholesale'?'wholesale':null,actor:'cashier',reason:'reviewed exact prices',at:serverTimestamp()});
 const post=async(id,lines,opts={})=>{
  const d=db(opts.uid??'cashier'),b=writeBatch(d),now=serverTimestamp(),counter=at(d,'counters','pos'),seq=(await getDoc(counter)).data().seq+1;
  const posted=lines.map(l=>{const {sku,qty,serial,unitPrice,taxBps}=l,tax=Math.floor((qty*unitPrice*taxBps+5000)/10000);return {sku,qty,serial,costVersion:sku,unitPrice,tax,total:qty*unitPrice+tax};});
  const total=posted.reduce((n,l)=>n+l.total,0),fields=posted.length===2?{a:posted[0],b:posted[1]}:posted[0];
  b.set(at(d,'salesReceipts',id),{format:posted.length===2?'spark-v2':'spark-v1',pricingQuote:true,actor:opts.uid??'cashier',at:now,pricing:'central',number:seq,paid:{cash:total,card:0,cliq:0},...fields,total,...opts.override});
  if(!opts.omitCounter)b.set(counter,{seq,lastId:id,at:now});
  for(const l of posted){
   const stock=at(d,'inventory',l.sku),s=(await getDoc(stock)).data();
   if(opts.omitStock!==l.sku)b.update(stock,{qty:s.qty-l.qty,lastSaleId:id,updatedAt:now});
   if(l.serial&&!opts.omitDevice)b.update(at(d,'devices',l.serial),{status:'مباع',saleId:id,updatedAt:now});
  }
  return b.commit();
 };
 await assertSucceeds(setDoc(req(db('cashier'),'mixed'),make([phone,cover])));
 await assertFails(post('mixed',[phone,cover]));
 await assertFails(decide('mixed','cashier'));await assertSucceeds(decide('mixed'));
 await assertFails(post('mixed',[phone,cover],{omitDevice:true}));
 await assertFails(post('mixed',[phone,cover],{omitStock:'CASE'}));
 await assertFails(post('mixed',[phone,cover],{omitCounter:true}));
 await assertFails(post('mixed',[phone,{...cover,unitPrice:7900}]));
 await assertFails(post('mixed',[phone,plug]));
 await assertFails(post('mixed',[phone,cover],{uid:'other'}));
 await assertSucceeds(post('mixed',[phone,cover]));
 const sale=(await getDoc(at(db('cashier'),'salesReceipts','mixed'))).data();
 assert.equal(sale.total,127800);assert.equal((await getDoc(at(db('cashier'),'inventory','PHONE'))).data().qty,0);
 assert.equal((await getDoc(at(db('cashier'),'inventory','CASE'))).data().qty,18);
 assert.equal((await getDoc(at(db('cashier'),'devices','IMEI1'))).data().saleId,'mixed');
 const warranty={sku:'PHONE',serial:'IMEI1',saleNumber:sale.number,termDays:365,startsAt:sale.at,expiresAt:new Timestamp(sale.at.seconds+365*86400,sale.at.nanoseconds),actor:'cashier',at:serverTimestamp()};
 await assertSucceeds(setDoc(at(db('cashier'),'salesReceipts','mixed','warranty','entitlement'),warranty));
 await assertSucceeds(setDoc(req(db('cashier'),'two-lines'),make([cover,plug],'discount')));await assertSucceeds(decide('two-lines'));
 await assertSucceeds(post('two-lines',[cover,plug]));
 await assertSucceeds(setDoc(req(db('cashier'),'revoked-mixed'),make([cover,plug])));
 await assertSucceeds(decide('revoked-mixed'));
 await assertSucceeds(updateDoc(at(db('owner'),'crmContacts','wholesale'),{wholesale:false,updatedBy:'owner',updatedAt:serverTimestamp()}));
 await assertFails(post('revoked-mixed',[cover,plug]));
 await assertSucceeds(setDoc(req(db('cashier'),'one-line'),make([plug],'discount')));await assertSucceeds(decide('one-line'));
 await assertSucceeds(post('one-line',[plug]));
});
