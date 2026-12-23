import {test,before,after} from 'node:test';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {doc,setDoc,updateDoc,getDoc,serverTimestamp,Timestamp} from 'firebase/firestore';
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
    seed(projected(db,'u1','inbox','req2'),{kind:'feedback',comment:'synthetic',at:issued})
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
test('appointment is a real requested appointment, no unapproved or duplicate booking; cancellation preserves history',async()=>{
 const owner=db('owner1'),cust=db('u1'),a={kind:'appointment_confirmation',requestId:'req1',status:'confirmed',scheduledAt:Timestamp.fromMillis(Date.now()+86400000),confirmedAt:serverTimestamp(),cancelledAt:null,reason:null};
 const path=projected(owner,'u1','appointments','req1');
 await assertFails(setDoc(projected(owner,'u1','appointments','req2'),{...a,requestId:'req2'}));
 await assertFails(setDoc(projected(cust,'u1','appointments','req1'),a));
 await assertSucceeds(setDoc(path,a));
 await assertFails(setDoc(path,{...a,scheduledAt:Timestamp.fromMillis(Date.now()+2*86400000)}));
 await assertFails(updateDoc(projected(cust,'u1','appointments','req1'),{status:'cancelled',cancelledAt:serverTimestamp(),reason:'user'}));
 await assertSucceeds(updateDoc(path,{status:'cancelled',cancelledAt:serverTimestamp(),reason:'test'}));
 await assertSucceeds(getDoc(projected(cust,'u1','appointments','req1')));
 await assertFails(setDoc(path,a));
});
