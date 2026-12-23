import {test,before,after} from 'node:test';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {doc,setDoc,updateDoc,getDoc,serverTimestamp,Timestamp,writeBatch,deleteDoc} from 'firebase/firestore';
let env;
const P=['erp','catchmobile','branches','b'];
const ref=(db,...path)=>doc(db,...P,...path),projected=(db,u,k,id)=>ref(db,'portalUsers',u,k,id);
const issued=Timestamp.fromMillis(Date.now()-86400000);
before(async()=>{
 env=await initializeTestEnvironment({projectId:'demo-catchmobile',firestore:{rules:readFileSync(new URL('../firestore.publish.rules',import.meta.url),'utf8')}});
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async c=>{const db=c.firestore();
  const seed=(...args)=>setDoc(args[0],args[1]);
  await Promise.all([
    seed(doc(db,'members','owner1'),{active:true,role:'owner',permissions:[],branchIds:['b']}),
    seed(doc(db,'members','cash1'),{active:true,role:'cashier',permissions:['branch.read','sales.read','sales.write'],branchIds:['b']}),
    seed(doc(db,...P),{active:true,pricing:'independent'}),
    seed(ref(db,'crmContacts','c1'),{displayName:'Synthetic A',archived:false}),
    seed(ref(db,'crmContacts','c2'),{displayName:'Synthetic B',archived:false}),
    seed(ref(db,'portalAccess','u1'),{active:true,customerRef:'c1',verifiedAt:issued}),
    seed(ref(db,'portalAccess','u2'),{active:true,customerRef:'c2',verifiedAt:issued}),
    seed(ref(db,'salesReceipts','i1'),{format:'spark-credit-v1',creditId:'i1',number:5,at:issued,total:4700,paid:{cash:1000,card:200,cliq:0}}),
    seed(ref(db,'installmentSchedules','i1'),{receiptId:'i1',customerId:'c1',state:'open',principal:3500}),
    seed(ref(db,'installmentBalances','i1'),{paid:500}),
    seed(ref(db,'repairIntakes','r1'),{customerRef:'c1'}),
    seed(ref(db,'repairLifecycles','r1'),{state:'delivered'}),
    seed(ref(db,'repairServiceWarranties','r1'),{issuedAt:issued,service:'screen',terms:'terms',days:30}),
    seed(projected(db,'u1','inbox','req1'),{kind:'appointment',comment:'synthetic',at:issued}),
    seed(projected(db,'u1','inbox','req2'),{kind:'feedback',comment:'synthetic',at:issued}),
    seed(projected(db,'u2','inbox','req3'),{kind:'appointment',comment:'synthetic',at:issued}),
    seed(projected(db,'u2','appointments','legacy'),{kind:'appointment_confirmation',requestId:'legacy',status:'confirmed',scheduledAt:issued,confirmedAt:issued,cancelledAt:null,reason:null})
  ]);
 });
});
after(async()=>{await env?.cleanup();});
const db=u=>env.authenticatedContext(u).firestore();
const C=()=>({kind:'credit_invoice_summary',receiptId:'i1',invoiceNo:5,issuedAt:issued,totalMills:4700,paidMills:1700,balanceMills:3000,publishedAt:serverTimestamp()});
test('credit projection matches exact CRM account, source totals and owner only',async()=>{
 const owner=db('owner1'),cust=db('u1'),other=db('u2'),cash=db('cash1');
 await assertFails(setDoc(projected(owner,'u2','invoiceSummaries','i1'),C()));
 await assertFails(setDoc(projected(owner,'u1','invoiceSummaries','i1'),{...C(),paidMills:1800,balanceMills:2900}));
 await assertFails(setDoc(projected(cash,'u1','invoiceSummaries','i1'),C()));
 await assertSucceeds(setDoc(projected(owner,'u1','invoiceSummaries','i1'),C()));
 await assertSucceeds(getDoc(projected(cust,'u1','invoiceSummaries','i1')));
 await assertFails(getDoc(projected(other,'u1','invoiceSummaries','i1')));
 await assertFails(setDoc(projected(cust,'u1','invoiceSummaries','i1'),C()));
});
test('repair warranty only exact delivered customer, exact source terms/date',async()=>{
 const owner=db('owner1'),cust=db('u1'),w={kind:'repair_warranty_summary',intakeId:'r1',productName:'screen',terms:'terms',issuedAt:issued,expiresAt:Timestamp.fromMillis(issued.toMillis()+30*86400000),publishedAt:serverTimestamp()};
 await assertFails(setDoc(projected(owner,'u2','warrantyStatus','r1'),w));
 await assertFails(setDoc(projected(owner,'u1','warrantyStatus','r1'),{...w,terms:'changed'}));
 await assertSucceeds(setDoc(projected(owner,'u1','warrantyStatus','r1'),w));
 await assertSucceeds(getDoc(projected(cust,'u1','warrantyStatus','r1')));
});
test('appointment slots are exact, atomic, owner only, single capacity across customers, and reusable only on cancellation',async()=>{
 const owner=db('owner1'),cust=db('u1'),cash=db('cash1');
 const ms=Math.ceil((Date.now()+86400000)/1800000)*1800000, slotId=String(ms);
 const when=Timestamp.fromMillis(ms), data=id=>({kind:'appointment_confirmation',requestId:id,status:'confirmed',scheduledAt:when,confirmedAt:serverTimestamp(),cancelledAt:null,reason:null,slotId});
 const path=projected(owner,'u1','appointments','req1'), other=projected(owner,'u2','appointments','req3'), lock=ref(owner,'appointmentSlots',slotId);
 const pair=(db,u,id,when=Timestamp.fromMillis(ms),slot=slotId)=>{const batch=writeBatch(db);batch.set(projected(db,u,'appointments',id),{...data(id),scheduledAt:when,slotId:slot});batch.set(ref(db,'appointmentSlots',slot),{uid:u,requestId:id,scheduledAt:when});return batch.commit();};
 await assertFails(setDoc(path,data('req1')));
 await assertFails(setDoc(lock,{uid:'u1',requestId:'req1',scheduledAt:when}));
 await assertFails(pair(cust,'u1','req1'));
 await assertFails(pair(cash,'u1','req1'));
 await assertFails(pair(owner,'u1','req2'));
 await assertFails(pair(owner,'u1','req1',Timestamp.fromMillis(ms+1000),String(ms+1000)));
 await assertFails(pair(owner,'u1','req1',when,'arbitrary'));
 await assertSucceeds(pair(owner,'u1','req1'));
 await assertFails(pair(owner,'u2','req3'));
 await assertFails(pair(owner,'u1','req1'));
 await assertFails(getDoc(ref(cust,'appointmentSlots',slotId)));
 await assertFails(deleteDoc(lock));
 const cancel={status:'cancelled',cancelledAt:serverTimestamp(),reason:'test'};
 await assertFails(updateDoc(path,cancel));
 const batch=writeBatch(owner);batch.update(path,cancel);batch.delete(lock);await assertSucceeds(batch.commit());
 await assertSucceeds(getDoc(projected(cust,'u1','appointments','req1')));
 await assertSucceeds(pair(owner,'u2','req3'));
 const retry=writeBatch(owner);retry.update(path,cancel);retry.delete(lock);await assertFails(retry.commit());
 await assertSucceeds(updateDoc(projected(owner,'u2','appointments','legacy'),cancel));
 await assertFails(setDoc(path,data('req1')));
});
