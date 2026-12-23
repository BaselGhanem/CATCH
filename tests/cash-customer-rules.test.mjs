import {before,after,test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,getDoc,getDocs,collection,setDoc,updateDoc,deleteDoc,writeBatch,serverTimestamp,Timestamp} from 'firebase/firestore';
let env;const root='erp/catchmobile/branches',b='main';
const db=uid=>env.authenticatedContext(uid).firestore(),at=(d,...p)=>doc(d,root,b,...p);
const grants=['branch.read','inventory.read','sales.read','sales.write','finance.write','customer.read'];
const member=(role,branchIds,permissions)=>({role,active:true,branchIds,permissions});
const terms=(s,serial=null,price=9000)=>({sku:s,qty:serial?1:2,serial,retailPrice:9000,unitPrice:price,taxBps:1600});
before(async()=>{
 env=await initializeTestEnvironment({projectId:'demo-catchcashcustomer',firestore:{rules:readFileSync(new URL('../firestore.publish.rules',import.meta.url),'utf8')}});
 await env.withSecurityRulesDisabled(async c=>{
 const d=c.firestore(),batch=writeBatch(d);
 for(const [id,r] of Object.entries({owner:member('owner',[b],[]),cashier:member('cashier',[b],grants),manager:member('branch_manager',[b],['branch.read','sales.approve']),foreign:member('cashier',['elsewhere'],grants),nocustomer:member('cashier',[b],grants.filter(k=>k!=='customer.read')),auditor:member('auditor',[b],['branch.read','sales.read'])}))batch.set(doc(d,'members',id),r);
 batch.set(at(d),{name:b,active:true,pricing:'central'});batch.set(at(d,'settings','pos'),{enabled:true});batch.set(at(d,'counters','pos'),{seq:0,lastId:''});
 for(const [sku,serial] of [['A',null],['B',null],['C',null],['PHONE','IMEI1']]){
  batch.set(at(d,'catalog',sku),{productId:sku,trackSerial:!!serial,active:true,warrantyDays:365,name:sku});
  batch.set(at(d,'inventory',sku),{productId:sku,qty:serial?1:20,costVersion:sku});
  batch.set(at(d,'costVersions',sku),{productId:sku,serial,costFils:5000});
  batch.set(doc(d,'erp','catchmobile','centralPrices',sku),{productId:sku,active:true,sellFils:9000,taxBps:1600});
  if(serial)batch.set(at(d,'devices',serial),{productId:sku,status:'متوفر',costVersion:sku});
 }
 batch.set(at(d,'crmContacts','wholesale'),{displayName:'Wholesale',archived:false,wholesale:true});
 batch.set(at(d,'crmContacts','retail'),{displayName:'Retail',archived:false});
 batch.set(at(d,'crmContacts','archived'),{displayName:'Archived',archived:true});
 batch.set(at(d,'portalAccess','customer'),{active:true,customerRef:'retail',verifiedAt:Timestamp.fromMillis(1000)});
 batch.set(at(d,'portalAccess','otherCustomer'),{active:true,customerRef:'wholesale',verifiedAt:Timestamp.fromMillis(1000)});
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
 const format='spark-v'+ps.length,items=ps.length===1?ps[0]:ps.length===2?{a:ps[0],b:ps[1],pricing:'central'}:{a:ps[0],b:ps[1],c:ps[2],pricing:'central',pricingQuote:opts.special??false};
 batch.set(at(d,'salesReceipts',id),{format,actor:opts.uid??'cashier',at:now,number:seq,total,paid:{cash:total,card:0,cliq:0},...items,...opts.override});
 if(opts.customer)batch.set(at(d,'saleCustomerLinks',id),{customerId:opts.customer,actor:opts.uid??'cashier',at:now,receiptNo:seq,total,...opts.linkOverride});
 if(!opts.omitCounter)batch.set(counter,{seq,lastId:id,at:now});
 for(const l of ps){
  const stock=at(d,'inventory',l.sku),s=(await getDoc(stock)).data();
  if(opts.omit!==l.sku)batch.update(stock,{qty:s.qty-l.qty,lastSaleId:id,updatedAt:now});
  if(l.serial&&!opts.omitDevice)batch.update(at(d,'devices',l.serial),{status:'مباع',saleId:id,updatedAt:now});
 }
 return batch.commit();
}

test('cash receipt formats unchanged, active customer exact link, authorization and immutable history',async()=>{
 const lines=['A','B','C'].map(s=>terms(s));
 await assertFails(post('archived',lines.slice(0,1),{customer:'archived'}));await assertFails(post('missing',lines.slice(0,1),{customer:'missing'}));await assertFails(post('nocustomer',lines.slice(0,1),{uid:'nocustomer',customer:'retail'}));
 await assertFails(post('badtotal',lines.slice(0,1),{customer:'retail',linkOverride:{total:111}}));
 await assertSucceeds(post('v1',lines.slice(0,1),{customer:'retail'}));await assertSucceeds(post('v2',lines.slice(0,2),{customer:'retail'}));await assertSucceeds(post('v3',lines,{customer:'retail'}));await assertSucceeds(post('anonymous',lines.slice(0,1),{uid:'nocustomer'}));
 await assertFails(setDoc(at(db('owner'),'saleCustomerLinks','anonymous'),{customerId:'retail',actor:'owner',at:serverTimestamp(),receiptNo:4,total:20880}));
 await assertFails(updateDoc(at(db('owner'),'saleCustomerLinks','v1'),{customerId:'wholesale'}));await assertFails(deleteDoc(at(db('owner'),'saleCustomerLinks','v1')));
 await assertSucceeds(getDoc(at(db('cashier'),'saleCustomerLinks','v1')));await assertFails(getDoc(at(db('auditor'),'saleCustomerLinks','v1')));await assertFails(getDoc(at(db('foreign'),'saleCustomerLinks','v1')));await assertFails(getDocs(collection(db('auditor'),root,b,'saleCustomerLinks')));
 const d=db('owner'),sale=(await getDoc(at(d,'salesReceipts','v1'))).data();assert.equal(sale.customerId,undefined);
});
test('wholesale wrong customer denied and verified portal snapshot only bound customer',async()=>{
 const lines=[terms('A',null,8000),terms('B',null,8000),terms('PHONE','IMEI1',8000)];
 await assertSucceeds(setDoc(at(db('cashier'),'posPriceQuotes','mixed'),quote(lines,'wholesale')));await assertSucceeds(approve('mixed'));
 await assertFails(post('mixed',lines,{special:true,customer:'retail'}));await assertSucceeds(post('mixed',lines,{special:true,customer:'wholesale'}));
 const d=db('owner'),s=(await getDoc(at(d,'salesReceipts','v1'))).data(),data={kind:'cash_invoice_issued_summary',receiptId:'v1',invoiceNo:s.number,issuedAt:s.at,totalMills:s.total,paidMills:s.total,balanceMills:0,publishedAt:serverTimestamp()};
 await assertFails(setDoc(at(d,'portalUsers','otherCustomer','invoiceSummaries','v1'),data));
 await assertSucceeds(setDoc(at(d,'portalUsers','customer','invoiceSummaries','v1'),data));await assertSucceeds(getDoc(at(db('customer'),'portalUsers','customer','invoiceSummaries','v1')));await assertFails(getDoc(at(db('otherCustomer'),'portalUsers','customer','invoiceSummaries','v1')));
});
