import {before,after,test} from 'node:test';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc,updateDoc,deleteDoc,writeBatch,serverTimestamp} from 'firebase/firestore';
let env;
const root='erp/catchmobile';
const branch={name:'Main',address:'Amman',active:true,pricing:'central',lastAudit:'old'};
const manager={role:'branch_manager',active:true,name:'Manager',branchIds:['main'],permissions:['branch.read','staff.manage','sales.read','inventory.read','customer.read'],lastAudit:'old'};
const cashier={role:'cashier',active:true,name:'Cashier',branchIds:['main'],permissions:['branch.read','sales.read','sales.write','inventory.read'],lastAudit:'old'};
before(async()=>{
 env=await initializeTestEnvironment({projectId:'demo-catchmobile',firestore:{rules:readFileSync(new URL('../firestore.rules',import.meta.url),'utf8')}});
 await env.withSecurityRulesDisabled(async c=>{const d=c.firestore();for(const [p,v] of [
  ['members/owner',{role:'owner',active:true}],['members/manager',manager],['members/cashier',cashier],['members/disabled',{...cashier,active:false}],
  [root+'/branches/main',branch],[root+'/branches/other',{...branch,name:'Other'}],
  [root+'/branches/main/inventory/p1',{qty:1}],[root+'/branches/main/costs/p1',{cost:10}],
  [root+'/branches/other/inventory/p1',{qty:99}],['demoWorkspaces/catchmobile',{state:{version:1},updatedBy:'owner'}]
 ])await setDoc(doc(d,p),v)});
});
after(async()=>{await env?.cleanup()});
const db=(id)=>id?env.authenticatedContext(id,{firebase:{sign_in_provider:'google.com'}}).firestore():env.unauthenticatedContext().firestore();
async function paired(d,kind,id,path,before,after,auditId,actor){const b=writeBatch(d);const next={...after,lastAudit:auditId};b.set(doc(d,path),next);b.set(doc(d,root+'/audit/'+auditId),{kind,target:id,actor,before,after:next,at:serverTimestamp()});return b.commit()}
test('anonymous denied and non-owner cannot read legacy',async()=>{await assertFails(getDoc(doc(db(),root+'/branches/main')));await assertFails(getDoc(doc(db('cashier'),'demoWorkspaces/catchmobile')));await assertSucceeds(getDoc(doc(db('owner'),'demoWorkspaces/catchmobile')))});
test('branch access and cost isolation',async()=>{await assertSucceeds(getDoc(doc(db('cashier'),root+'/branches/main/inventory/p1')));await assertFails(getDoc(doc(db('cashier'),root+'/branches/main/costs/p1')));await assertFails(getDoc(doc(db('cashier'),root+'/branches/other/inventory/p1')));await assertFails(getDoc(doc(db('disabled'),root+'/branches/main/inventory/p1')))});
test('owner branch create requires paired immutable audit',async()=>{const d=db('owner');await assertFails(setDoc(doc(d,root+'/branches/branchA'),branch));await assertSucceeds(paired(d,'branch','branchA',root+'/branches/branchA',null,branch,'eventA','owner'));await assertFails(deleteDoc(doc(d,root+'/audit/eventA')));await assertFails(updateDoc(doc(d,root+'/audit/eventA'),{actor:'forged'}))});
test('audit cannot be fabricated without mutation',async()=>{const d=db('owner');await assertFails(setDoc(doc(d,root+'/audit/fake'),{kind:'branch',target:'main',actor:'owner',before:branch,after:branch,at:serverTimestamp()}))});
test('owner grants staff without owner escalation',async()=>{const d=db('owner');await assertSucceeds(paired(d,'member','newStaff','members/newStaff',null,cashier,'eventStaff','owner'));await assertFails(paired(d,'member','fakeOwner','members/fakeOwner',null,{...cashier,role:'owner'},'eventOwner','owner'));await assertFails(updateDoc(doc(d,'members/owner'),{active:false}))});
test('manager cannot grant broader branch or role scope',async()=>{const d=db('manager');const basic={...cashier,permissions:['branch.read','sales.read']};await assertSucceeds(paired(d,'member','managed','members/managed',null,basic,'eventManaged','manager'));await assertFails(paired(d,'member','foreign','members/foreign',null,{...basic,branchIds:['other']},'eventForeign','manager'));await assertFails(paired(d,'member','elevated','members/elevated',null,{...basic,permissions:['cost.read']},'eventElevated','manager'))});
test('live v2 business data remains deny-write',async()=>{await assertFails(updateDoc(doc(db('owner'),root+'/branches/main/inventory/p1'),{qty:100}));await assertFails(updateDoc(doc(db('cashier'),root+'/branches/main/inventory/p1'),{qty:100}))});
test('staging import owner-only, records immutable after verification',async()=>{const d=db('owner'),p=root+'/imports/runX';await assertSucceeds(setDoc(doc(d,p),{actor:'owner',status:'uploading',sourceHash:'sha',counts:{catalog:1},sourceCounts:{products:1},totals:{inventoryUnits:1},createdAt:serverTimestamp()}));await assertSucceeds(setDoc(doc(d,p+'/catalog/a'),{branchId:'main',name:'Test'}));await assertFails(getDoc(doc(db('cashier'),p+'/catalog/a')));await assertFails(updateDoc(doc(d,p+'/catalog/a'),{name:'forged'}));await assertSucceeds(updateDoc(doc(d,p),{status:'verified',verifiedAt:serverTimestamp(),resultHash:'hash'}));await assertFails(setDoc(doc(d,p+'/catalog/b'),{branchId:'main',name:'late'}))});
