import {before,after,test} from 'node:test';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc,updateDoc,deleteDoc,writeBatch,serverTimestamp,getDocs,query,where,collection} from 'firebase/firestore';
let env;
const root='erp/catchmobile';
const branch={name:'Main',address:'Amman',active:true,pricing:'central',lastAudit:'old'};
const manager={role:'branch_manager',active:true,name:'Manager',branchIds:['main'],permissions:['branch.read','staff.manage','sales.read','inventory.read','customer.read'],lastAudit:'old'};
const cashier={role:'cashier',active:true,name:'Cashier',branchIds:['main'],permissions:['branch.read','sales.read','sales.write','inventory.read'],lastAudit:'old'};
before(async()=>{
 env=await initializeTestEnvironment({projectId:'demo-catchmobile',firestore:{rules:readFileSync(process.env.CATCH_RULES_FILE || new URL('../firestore.rules',import.meta.url),'utf8')}});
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

test('scoped transfer request and independent terminal decision, without posting stock',async()=>{
 await env.withSecurityRulesDisabled(async c=>{const d=c.firestore();
  await setDoc(doc(d,'members/warehouse'),{...cashier,role:'warehouse_keeper',permissions:['branch.read','inventory.read','transfer.request']});
  await setDoc(doc(d,'members/reviewer'),{...manager,branchIds:['main','other'],permissions:['branch.read','transfer.approve','sales.approve','prices.approve','sales.cancel.approve']});
  await setDoc(doc(d,'members/destination'),{...cashier,role:'warehouse_keeper',branchIds:['other'],permissions:['branch.read','transfer.request']});
  await setDoc(doc(d,root+'/branches/disabled'),{...branch,active:false});
  await setDoc(doc(d,root+'/branches/main/repairs/r1'),{status:'received'});
 });
 const warehouse=db('warehouse'),reviewer=db('reviewer'),destination=db('destination');
 const t={from:'main',to:'other',kind:'stock',itemId:'p1',quantity:1,status:'pending',actor:'warehouse',at:serverTimestamp(),reason:'Stock replenishment',decidedBy:null,decidedAt:null,decisionReason:null};
 const path=root+'/transfers/t1';
 await assertFails(setDoc(doc(warehouse,root+'/transfers/unknown'),{...t,itemId:'no-sku'}));
 await assertFails(setDoc(doc(warehouse,root+'/transfers/inactive'),{...t,to:'disabled'}));
 await assertFails(setDoc(doc(warehouse,root+'/transfers/cross'),{...t,from:'other',to:'main'}));
 await assertFails(setDoc(doc(warehouse,root+'/transfers/repair1'),{...t,kind:'repair',itemId:'r1',quantity:2}));
 await assertSucceeds(setDoc(doc(warehouse,root+'/transfers/repair2'),{...t,kind:'repair',itemId:'r1',quantity:1}));
 await assertSucceeds(setDoc(doc(warehouse,path),t));
 await assertSucceeds(getDocs(query(collection(warehouse,root+'/transfers'),where('from','==','main'))));
 await assertSucceeds(getDocs(query(collection(destination,root+'/transfers'),where('to','==','other'))));
 await assertFails(getDocs(collection(warehouse,root+'/transfers')));
 const decision={status:'approved',decidedBy:'reviewer',decidedAt:serverTimestamp(),decisionReason:'Confirmed request'};
 await assertFails(updateDoc(doc(warehouse,path),{...decision,decidedBy:'warehouse'}));
 await assertFails(updateDoc(doc(db('manager'),path),{...decision,decidedBy:'manager'}));
 await assertFails(updateDoc(doc(reviewer,path),{...decision,quantity:2}));
 await assertSucceeds(updateDoc(doc(reviewer,path),decision));
 await assertFails(updateDoc(doc(reviewer,path),{...decision,status:'cancelled'}));
 await assertFails(deleteDoc(doc(reviewer,path)));
 const qty=(await getDoc(doc(warehouse,root+'/branches/main/inventory/p1'))).data().qty;
 if(qty!==1)throw Error('Approval unexpectedly posted inventory');
});

test('separate request and approval permissions, immutable outcomes and branch isolation',async()=>{
 const d=db('cashier'),r=db('reviewer');
 const rootPath=root+'/branches/main/approvals';
 const req={kind:'discount',reference:'INV-01',reason:'Discount review',status:'pending',actor:'cashier',at:serverTimestamp(),decidedBy:null,decidedAt:null,decisionReason:null};
 const change={status:'approved',decidedBy:'reviewer',decidedAt:serverTimestamp(),decisionReason:'Authorized discount'};
 await assertSucceeds(setDoc(doc(d,rootPath+'/discount1'),req));
 await assertSucceeds(getDocs(query(collection(d,rootPath),where('actor','==','cashier'))));
 await assertSucceeds(getDocs(collection(r,rootPath)));
 await assertFails(getDocs(collection(d,rootPath)));
 await assertFails(setDoc(doc(d,rootPath+'/price'),{...req,kind:'price'}));
 await assertFails(setDoc(doc(d,root+'/branches/other/approvals/foreign'),req));
 await assertFails(updateDoc(doc(d,rootPath+'/discount1'),{...change,decidedBy:'cashier'}));
 await assertSucceeds(updateDoc(doc(r,rootPath+'/discount1'),change));
 await assertFails(updateDoc(doc(r,rootPath+'/discount1'),{...change,status:'rejected'}));
 await assertFails(deleteDoc(doc(r,rootPath+'/discount1')));
 await assertSucceeds(setDoc(doc(d,rootPath+'/return1'),{...req,kind:'return'}));
 await assertSucceeds(updateDoc(doc(d,rootPath+'/return1'),{...change,status:'cancelled',decidedBy:'cashier'}));
 await assertFails(setDoc(doc(db('owner'),root+'/branches/main/sales/INV-01'),{total:1}));
});

test('all non-owner roles default to granted reads only, without cross-branch or legacy access',async()=>{
 const {ROLE_CAPS}=await import('../foundation/model.mjs');
 const matrix={inventory:'inventory.read',costs:'cost.read',sales:'sales.read',repairs:'repair.read',customers:'customer.read',audit:'audit.read',cashBalances:'finance.read',priceLists:'inventory.read'};
 const roles=Object.entries(ROLE_CAPS).filter(([k])=>k!=='owner');
 await env.withSecurityRulesDisabled(async c=>{const d=c.firestore();
  for(const [role,permissions] of roles)await setDoc(doc(d,'members/matrix_'+role),{...cashier,role,permissions});
  for(const kind of Object.keys(matrix))for(const b of ['main','other'])await setDoc(doc(d,root+'/branches/'+b+'/'+kind+'/matrix'),{synthetic:true});
 });
 for(const [role,perms] of roles){
  const d=db('matrix_'+role);
  for(const [kind,cap] of Object.entries(matrix)){
   await (perms.includes(cap)?assertSucceeds:assertFails)(getDoc(doc(d,root+'/branches/main/'+kind+'/matrix')));
   await assertFails(getDoc(doc(d,root+'/branches/other/'+kind+'/matrix')));
  }
  await assertFails(getDoc(doc(d,'demoWorkspaces/catchmobile')));
 }
});

test('encrypted backup restores to a verified isolated copy without changing the live source',async()=>{
 const {LEGACY_KEYS}=await import('../foundation/model.mjs');
 const {sealBackup,openBackup}=await import('../foundation/backup.mjs');
 const {stageSnapshot,verifyStaged}=await import('../foundation/staging.mjs');
 const state={version:1,...Object.fromEntries(LEGACY_KEYS.map(k=>[k,[]])),
  products:[{id:'a1',sku:'sku',name:'Synthetic',qty:3,cost:11,sell:15,min:0,trackSerial:false,units:[]}],
  sales:[{id:'s1',items:[{id:'a1',cost:11}],cost:11,total:15}]};
 const pass='sandbox only passphrase';
 const decrypted=await openBackup(await sealBackup(state,pass),pass);
 const owner=db('owner'),legacy=doc(owner,'demoWorkspaces/catchmobile'),staging=root+'/imports/backupDrill';
 const original=(await getDoc(legacy)).data();
 const stage=doc(owner,staging);
 const load=async kind=>(await getDocs(collection(owner,staging+'/'+kind))).docs.map(s=>({id:s.id,data:s.data()}));
 const written=await stageSnapshot(decrypted.state,{
  actor:'owner',
  create:meta=>setDoc(stage,{...meta,createdAt:serverTimestamp()}),
  put:async rows=>{const b=writeBatch(owner);for(const row of rows)b.set(doc(owner,staging+'/'+row.kind+'/'+row.id),row.data);await b.commit();},
  load,
  seal:resultHash=>updateDoc(stage,{status:'verified',verifiedAt:serverTimestamp(),resultHash}),
  fail:()=>updateDoc(stage,{status:'failed',verifiedAt:serverTimestamp(),resultHash:''})
 });
 const manifest=(await getDoc(stage)).data();
 if(manifest.status!=='verified'||manifest.sourceHash!==decrypted.metadata.sourceHash||written.totals.inventoryValue!==33||written.totals.sales!==15)throw Error('Unexpected migration totals');
 if(await verifyStaged(manifest.counts,load)!==written.resultHash)throw Error('Unexpected restored checksum');
 if(JSON.stringify((await getDoc(legacy)).data())!==JSON.stringify(original))throw Error('Changed the operating source');
 await assertFails(getDoc(doc(db('cashier'),staging+'/inventory/a1')));
 await assertFails(setDoc(doc(owner,staging+'/inventory/late'),{branchId:'main',qty:3}));
});
