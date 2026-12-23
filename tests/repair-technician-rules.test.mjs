import {before,after,test} from 'node:test';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,collection,query,where,getDoc,getDocs,setDoc,updateDoc,deleteDoc,writeBatch,serverTimestamp,Timestamp} from 'firebase/firestore';
let env;
const root='erp/catchmobile/branches',path=(db,k,i,b='main')=>doc(db,root,b,k,i);
const t0=Timestamp.fromMillis(1000),t1=Timestamp.fromMillis(2000),t2=Timestamp.fromMillis(3000);
const db=id=>id?env.authenticatedContext(id).firestore():env.unauthenticatedContext().firestore();
const member=(role,branches=['main'],active=true)=>({role,branchIds:branches,active,permissions:['branch.read','repair.read','repair.write']});
const head=(d,i)=>path(d,'repairTechnicianAssignments',i);
before(async()=>{
 env=await initializeTestEnvironment({projectId:'demo-catchtech',firestore:{rules:readFileSync(process.env.CATCH_RULES_FILE??new URL('../firestore.rules',import.meta.url),'utf8')}});
 await env.withSecurityRulesDisabled(async c=>{
  const d=c.firestore(),batch=writeBatch(d);
  for(const [i,m] of Object.entries({owner:{role:'owner',active:true},manager:member('branch_manager'),tech:member('technician'),tech2:member('technician'),foreign:member('technician',['other']),otherLead:member('branch_manager',['other']),inactive:member('technician',['main'],false),cashier:member('cashier')}))batch.set(doc(d,'members',i),m);
  for(const branch of ['main','other'])batch.set(doc(d,root,branch),{active:true});
  for(const i of ['intake','proof','wrong','repeat','late'])batch.set(path(d,'repairIntakes',i),{state:'received'});
  for(const [i,actor,qualityVersion,assignedAt] of [['proof','tech',7,t0],['wrong','manager',7,t0],['repeat','tech',6,t0],['late','tech',7,t2]]){
   batch.set(head(d,i),{technicianUid:'tech',version:1,eventId:'a',actor:'manager',at:assignedAt,reason:'Initial'});
   batch.set(path(d,'repairLifecycles',i),{state:'delivered',version:9,lastEventId:'delivery',updatedAt:t2});
   batch.set(doc(d,root,'main','repairLifecycles',i,'events','quality'),{from:'repairing',to:'quality',version:qualityVersion,actor,at:t1});
   batch.set(doc(d,root,'main','repairLifecycles',i,'events','delivery'),{from:'ready',to:'delivered',version:9,actor:'manager',at:t2});
  }
  await batch.commit();
 });
});
after(()=>env?.cleanup());
function assign(actor,target,i='intake',version=1,previousUid=''){
 const d=db(actor),h=head(d,i),b=writeBatch(d),eventId='v'+version,at=serverTimestamp(),data={technicianUid:target,version,actor,at,reason:'Assignment'};
 b.set(h,{...data,eventId});b.set(doc(h,'events',eventId),{...data,previousUid});
 return b.commit();
}
function proof(actor,i,technicianUid='tech'){
 return setDoc(path(db(actor),'repairTechnicianEvidence',i),{technicianUid,assignmentVersion:1,qualityEventId:'quality',qualityAt:t1,deliveryEventId:'delivery',deliveredAt:t2,verifiedBy:actor,at:serverTimestamp()});
}
test('assignment requires lead, existing intake, active technician and same branch; exact atomic history',async()=>{
 for(const actor of ['tech','cashier','otherLead'])await assertFails(assign(actor,'tech'));
 for(const target of ['foreign','inactive','cashier','missing'])await assertFails(assign('manager',target));
 await assertFails(assign('manager','tech','missing'));
 await assertFails(setDoc(head(db('manager'),'intake'),{technicianUid:'tech',version:1,eventId:'v1',actor:'manager',at:serverTimestamp(),reason:'Unpaired'}));
 await assertSucceeds(assign('manager','tech'));
 await assertFails(assign('manager','tech2','intake',2,'wrong'));
 await assertSucceeds(assign('manager','tech2','intake',2,'tech'));
 await assertFails(assign('manager','tech2','intake',3,'tech2'));
 await assertFails(deleteDoc(head(db('manager'),'intake')));
 await assertFails(updateDoc(doc(head(db('manager'),'intake'),'events','v1'),{reason:'Rewrite'}));
 await assertFails(assign('manager','tech2','proof',2,'tech'));
});
test('proof only credits final assigned actor from actual delivery source, once, and scoped reads',async()=>{
 for(const id of ['wrong','repeat','late','intake'])await assertFails(proof('manager',id));
 await assertFails(proof('manager','proof','tech2'));
 await assertFails(proof('tech','proof'));
 await assertSucceeds(proof('manager','proof'));
 await assertFails(proof('manager','proof'));
 await assertSucceeds(getDoc(path(db('tech'),'repairTechnicianEvidence','proof')));
 await assertFails(getDoc(path(db('tech2'),'repairTechnicianEvidence','proof')));
 await assertFails(getDoc(path(db('otherLead'),'repairTechnicianEvidence','proof')));
 await assertFails(getDoc(path(db(null),'repairTechnicianEvidence','proof')));
 const c=collection(db('tech'),root,'main','repairTechnicianEvidence');
 await assertSucceeds(getDocs(query(c,where('technicianUid','==','tech'))));
 await assertFails(getDocs(c));
 await assertFails(deleteDoc(path(db('manager'),'repairTechnicianEvidence','proof')));
});
