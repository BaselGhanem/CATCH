import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {doc,getDocFromServer,setDoc,writeBatch,runTransaction,Timestamp,serverTimestamp,updateDoc} from 'firebase/firestore';
import {recordPortalReply,templateText} from '../portal/contact-workflow.mjs';
let env;const P=['erp','catchmobile','branches','main'],t=Timestamp.fromMillis(1700000000000);
const path=(d,...x)=>doc(d,...P,...x),projected=(d,u,k,id)=>path(d,'portalUsers',u,k,id);
before(async()=>{env=await initializeTestEnvironment({projectId:'demo-catch-contact',firestore:{rules:readFileSync(process.env.CATCH_RULES_FILE||new URL('../firestore.publish.rules',import.meta.url),'utf8')}});
 await env.withSecurityRulesDisabled(async c=>{const d=c.firestore(),b=writeBatch(d);
 for(const [uid,m] of Object.entries({owner:{active:true,role:'owner'},staff:{active:true,role:'cashier',branchIds:['main'],permissions:['branch.read','customer.read','sales.read']}}))b.set(doc(d,'members',uid),m);
 b.set(doc(d,...P),{active:true});b.set(path(d,'crmContacts','c1'),{displayName:'Synthetic',mobile:'0790000000',archived:false});b.set(path(d,'crmContacts','c2'),{displayName:'Other synthetic',archived:false});
 b.set(path(d,'portalAccess','u'),{active:true,customerRef:'c1',verifiedBy:'owner',verifiedAt:t});b.set(path(d,'portalAccess','v'),{active:true,customerRef:'c2',verifiedBy:'owner',verifiedAt:t});
 b.set(projected(d,'u','inbox','req'),{kind:'message',comment:'synthetic',at:t,reference:''});
 b.set(projected(d,'u','communication','consent'),{whatsapp:true,email:false,updatedAt:t});await b.commit();
 });
});after(()=>env?.cleanup());
const db=u=>env.authenticatedContext(u).firestore();
function reply(d,u='u',customerRef='c1',message=templateText('consent','message')){
 return runTransaction(d,async tx=>recordPortalReply({requestId:'req',expectedKind:'message',customerRef,message,readBinding:async()=>(await tx.get(path(d,'portalAccess',u))).data(),readContact:async id=>(await tx.get(path(d,'crmContacts',id))).data(),readRequest:async id=>(await tx.get(projected(d,u,'inbox',id))).data(),readReply:async id=>(await tx.get(projected(d,u,'customerMessages',id))).data(),write:async(id,data)=>tx.set(projected(d,u,'customerMessages',id),data),publishedAt:serverTimestamp()}));
}
test('actual rules: private consent cannot be verified by owner/staff; scoped reply only inside verified existing inbox',async()=>{
 const owner=db('owner'),staff=db('staff'),customer=db('u'),other=db('v');
 await assertSucceeds(getDocFromServer(projected(customer,'u','communication','consent')));
 await assertFails(getDocFromServer(projected(owner,'u','communication','consent')));await assertFails(getDocFromServer(projected(staff,'u','communication','consent')));await assertFails(getDocFromServer(projected(other,'u','communication','consent')));
 await assertSucceeds(setDoc(projected(customer,'u','communication','consent'),{whatsapp:false,email:false,updatedAt:serverTimestamp()}));
 await assertFails(setDoc(projected(owner,'u','communication','consent'),{whatsapp:true,email:false,updatedAt:serverTimestamp()}));
 assert.equal(await reply(owner),'published');assert.equal(await reply(owner),'recorded');
 await assert.rejects(reply(owner,'u','c1','Different'));await assert.rejects(reply(owner,'v','c2'));await assert.rejects(reply(staff));await assertFails(getDocFromServer(projected(other,'u','customerMessages','req')));
 await assertSucceeds(getDocFromServer(projected(customer,'u','customerMessages','req')));
 await assertSucceeds(updateDoc(path(owner,'portalAccess','u'),{active:false,revokedAt:serverTimestamp(),revokedBy:'owner'}));
 await assert.rejects(reply(owner));
});
