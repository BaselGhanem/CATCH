import {before,after,test} from 'node:test';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc,updateDoc,deleteDoc,writeBatch,serverTimestamp,Timestamp} from 'firebase/firestore';
let env;
const root='erp/catchmobile',B=(db,k,i,b='main')=>doc(db,root,'branches',b,k,i),D=(db,k,i)=>doc(db,root,k,i),db=id=>env.authenticatedContext(id).firestore();
const deliveredAt=Timestamp.fromDate(new Date('2025-10-31T21:01:00Z')),evidenceAt=Timestamp.fromDate(new Date('2025-11-01T08:00:00Z')),month='2025-11',employee='tech';
before(async()=>{
 env=await initializeTestEnvironment({projectId:'demo-catchrepairincentive',firestore:{rules:readFileSync(process.env.CATCH_RULES_FILE??new URL('../firestore.rules',import.meta.url),'utf8')}});
 await env.withSecurityRulesDisabled(async c=>{
 const d=c.firestore(),b=writeBatch(d);
 for(const [id,m] of Object.entries({owner:{active:true,role:'owner'},accountant:{active:true,role:'accountant',branchIds:['main'],permissions:['branch.read','finance.read','payroll.review']},foreign:{active:true,role:'accountant',branchIds:['other'],permissions:['branch.read','finance.read','payroll.review']},tech:{active:true,role:'technician',name:'Tech',branchIds:['main'],permissions:['branch.read','repair.read','repair.write']}}))b.set(doc(d,'members',id),m);
 for(const branch of ['main','other'])b.set(doc(d,root,'branches',branch),{active:true});
 b.set(D(d,'payrollProfiles',employee),{branch:'main',mode:'repair',base:300000,rateBps:0,jobRate:1000});
 for(const id of ['r1','r2','r3'])b.set(B(d,'repairTechnicianEvidence',id),{technicianUid:employee,deliveredAt,at:evidenceAt});
 b.set(B(d,'repairTechnicianEvidence','wrong'),{technicianUid:'another',deliveredAt,at:evidenceAt});
 await b.commit();
 });
});
after(()=>env?.cleanup());
function claim(actor,id,jobs,opts={}){
 const d=db(actor),b=writeBatch(d),at=serverTimestamp(),v={employee,month,jobRate:1000,deliveredAt,evidenceAt,actor,at,...opts};
 b.set(B(d,'repairIncentiveClaims',id),v);b.set(B(d,'repairIncentiveMonths',v.employee+'_'+v.month),{employee:v.employee,month:v.month,jobRate:v.jobRate,jobs,total:jobs*v.jobRate,lastId:id,updatedAt:at});return b.commit();
}
function draft(id,jobs,extra={}){
 const d=db('owner');return setDoc(B(d,'payrollDrafts',id),{employee,employeeName:'Tech',branch:'main',month,mode:'repair',base:300000,rateBps:0,jobRate:1000,salesBasis:0,sold:0,returned:0,invoiceCount:0,returnCount:0,jobs,repairSourceVersion:jobs,allowance:0,deduction:0,social:0,tax:0,commission:jobs*1000,gross:300000+jobs*1000,net:300000+jobs*1000,evidence:'Reviewed',actor:'owner',at:serverTimestamp(),status:'pending',decidedBy:null,decidedAt:null,decisionReason:null,...extra});
}
function approve(actor,id){
 const d=db(actor),b=writeBatch(d),at=serverTimestamp();
 b.set(D(d,'payrollMonthLocks',employee+'_'+month),{branch:'main',draftId:id,employee,month,approvedBy:actor,at});b.update(B(d,'payrollDrafts',id),{status:'approved',decidedBy:actor,decidedAt:at,decisionReason:'Checked sources'});return b.commit();
}
test('exact source and Amman month, one claim, monotonic aggregate, reviewer visibility',async()=>{
 await assertFails(claim('tech','r1',1));await assertFails(claim('owner','wrong',1));await assertFails(claim('owner','r1',1,{month:'2025-10'}));await assertFails(claim('owner','r1',1,{jobRate:2000}));await assertFails(claim('owner','r1',4));
 await assertFails(setDoc(B(db('owner'),'repairIncentiveMonths',employee+'_'+month),{employee,month,jobRate:1000,jobs:1,total:1000,lastId:'r1',updatedAt:serverTimestamp()}));
 await assertSucceeds(claim('owner','r1',1));await assertFails(claim('owner','r1',2));await assertSucceeds(getDoc(B(db('accountant'),'repairTechnicianEvidence','r1')));await assertFails(getDoc(B(db('foreign'),'repairTechnicianEvidence','r1')));
 await assertFails(deleteDoc(B(db('owner'),'repairIncentiveClaims','r1')));
});
test('payroll cannot invent repair count; stale pending draft cannot approve; approved month freezes claims',async()=>{
 await assertFails(draft('fake',2));await assertSucceeds(draft('stale',1));await assertSucceeds(claim('owner','r2',2));await assertFails(approve('accountant','stale'));
 await assertSucceeds(draft('valid',2));await assertFails(approve('owner','valid'));await assertFails(approve('foreign','valid'));await assertSucceeds(approve('accountant','valid'));await assertFails(claim('owner','r3',3));await assertFails(draft('duplicate',2));
});
