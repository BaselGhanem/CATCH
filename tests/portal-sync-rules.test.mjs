import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {doc,getDocFromServer,getDocsFromServer,collection,query,where,orderBy,documentId,limit,writeBatch,runTransaction,Timestamp,serverTimestamp} from 'firebase/firestore';
import {SOURCE_QUERIES,inspectCandidates,reconcileDocument} from '../portal/document-sync.mjs';
let env;const P=['erp','catchmobile','branches','b'],issued=Timestamp.fromMillis(1700000000000);
const path=(d,...p)=>doc(d,...P,...p),proj=(d,u,k,id)=>path(d,'portalUsers',u,k,id);
before(async()=>{
 env=await initializeTestEnvironment({projectId:'demo-catch-portal-sync',firestore:{rules:readFileSync(process.env.CATCH_RULES_FILE||new URL('../firestore.publish.rules',import.meta.url),'utf8')}});
 await env.withSecurityRulesDisabled(async c=>{const d=c.firestore(),b=writeBatch(d);
  const vals={
   'members/owner':{active:true,role:'owner',branchIds:['b'],permissions:[]},
   'members/cashier':{active:true,role:'cashier',branchIds:['b'],permissions:['branch.read','sales.read','sales.write','customer.read']},
   [P.join('/')]:{active:true,pricing:'central'},
   [P.join('/')+'/crmContacts/customer']:{displayName:'Synthetic A',archived:false},
   [P.join('/')+'/crmContacts/other']:{displayName:'Synthetic B',archived:false},
   [P.join('/')+'/portalAccess/u']:{active:true,customerRef:'customer',verifiedAt:issued,verifiedBy:'owner'},
   [P.join('/')+'/portalAccess/v']:{active:true,customerRef:'other',verifiedAt:issued,verifiedBy:'owner'},
   [P.join('/')+'/salesReceipts/cash']:{format:'spark-v1',number:1,actor:'cashier',at:issued,total:5000,paid:{cash:5000,card:0,cliq:0}},
   [P.join('/')+'/saleCustomerLinks/cash']:{customerId:'customer',actor:'cashier',at:issued,receiptNo:1,total:5000},
   [P.join('/')+'/saleCustomerLinks/other-cash']:{customerId:'other',actor:'cashier',at:issued,receiptNo:3,total:5000},
   [P.join('/')+'/salesReceipts/credit']:{format:'spark-credit-v1',creditId:'credit',number:2,actor:'cashier',at:issued,total:7000,paid:{cash:1000,card:0,cliq:0}},
   [P.join('/')+'/installmentSchedules/credit']:{receiptId:'credit',customerId:'customer',state:'open',principal:6000},
   [P.join('/')+'/installmentBalances/credit']:{paid:2000},
   [P.join('/')+'/repairIntakes/job']:{customerRef:'customer'},[P.join('/')+'/repairLifecycles/job']:{state:'delivered'},
   [P.join('/')+'/repairServiceWarranties/job']:{issuedAt:issued,service:'Screen',terms:'Technical warranty',days:30},
   [P.join('/')+'/repairIntakes/unready']:{customerRef:'customer'},[P.join('/')+'/repairLifecycles/unready']:{state:'ready'}
  };
  for(const [p,data] of Object.entries(vals))b.set(doc(d,p),data);await b.commit();
 });
});after(()=>env?.cleanup());
const db=u=>env.authenticatedContext(u).firestore(),stampExpiry=(t,days)=>new Timestamp(t.seconds+days*86400,t.nanoseconds);
async function scan(d,kind,u='u',customerRef='customer'){
 const q=SOURCE_QUERIES[kind],snap=await getDocsFromServer(query(collection(d,...P,q.collection),where(q.field,'==',customerRef),orderBy(documentId()),limit(26)));
 return inspectCandidates({kind,customerRef,candidates:snap.docs.map(x=>({id:x.id,data:x.data()})),read:async(k,id)=>(await getDocFromServer(path(d,k,id))).data(),readProjection:async(k,id)=>(await getDocFromServer(proj(d,u,k,id))).data(),timestamp:stampExpiry,publishedAt:serverTimestamp()});
}
const reconcile=(d,kind,id,basis,u='u',customerRef='customer')=>runTransaction(d,async tx=>{
 const read=async(k,id)=>(await tx.get(path(d,k,id))).data();
 return reconcileDocument({kind,id,customerRef,readBinding:async()=>(await tx.get(path(d,'portalAccess',u))).data(),readContact:key=>read('crmContacts',key),read,readProjection:async(k,id)=>(await tx.get(proj(d,u,k,id))).data(),write:async(k,id,data)=>tx.set(proj(d,u,k,id),data),timestamp:stampExpiry,publishedAt:serverTimestamp(),expectedBasis:basis});
});
test('owner selection source queries and exact transactional projections respect current rules; no account enumeration',async()=>{
 const d=db('owner'),u=db('u'),v=db('v');
 await assertFails(getDocsFromServer(collection(d,...P,'portalAccess')));
 const [cash,credit,warranty]=await Promise.all([scan(d,'cash'),scan(d,'credit'),scan(d,'warranty')]);
 assert.deepEqual(cash.map(x=>x.id),['cash']);assert.equal(cash[0].status,'new');assert.equal(credit[0].status,'new');
 assert.deepEqual(warranty.map(x=>x.status),['new','ineligible']);
 await assertSucceeds(reconcile(d,'cash','cash',cash[0].basis));await assertSucceeds(reconcile(d,'credit','credit',credit[0].basis));await assertSucceeds(reconcile(d,'warranty','job',warranty[0].basis));
 assert.equal(await reconcile(d,'credit','credit',credit[0].basis),'current');
 await assertSucceeds(getDocFromServer(proj(u,'u','invoiceSummaries','credit')));await assertFails(getDocFromServer(proj(v,'u','invoiceSummaries','credit')));
 await assert.rejects(reconcile(d,'cash','cash',cash[0].basis,'v','other'));
 await assert.rejects(reconcile(db('cashier'),'credit','credit',credit[0].basis));
 // Change only synthetic balance using privileged emulator fixture, then owner refreshes exact source.
 await env.withSecurityRulesDisabled(async c=>{const s=c.firestore(),b=writeBatch(s);b.update(path(s,'installmentBalances','credit'),{paid:3000});await b.commit();});
 assert.equal(await reconcile(d,'credit','credit',credit[0].basis),'changed');
 const updated=(await scan(d,'credit'))[0];assert.equal(updated.status,'refresh');assert.equal(await reconcile(d,'credit','credit',updated.basis),'updated');
 assert.equal((await getDocFromServer(proj(u,'u','invoiceSummaries','credit'))).data().balanceMills,3000);
});
