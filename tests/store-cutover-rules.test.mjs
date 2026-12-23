import {before,after,test} from 'node:test';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc,updateDoc,deleteDoc,writeBatch,serverTimestamp} from 'firebase/firestore';
let env;const root='erp/catchmobile',source='demoWorkspaces/catchmobile';
before(async()=>{env=await initializeTestEnvironment({projectId:'demo-cutover',firestore:{rules:readFileSync(new URL('../firestore.publish.rules',import.meta.url),'utf8')}});await env.withSecurityRulesDisabled(async c=>{const d=c.firestore();await setDoc(doc(d,'members','owner'),{role:'owner',active:true});await setDoc(doc(d,'members','cashier'),{role:'cashier',active:true,branchIds:['main'],permissions:['branch.read','sales.read']});await setDoc(doc(d,source),{updatedBy:'owner',state:{version:1,sales:[]}});});});
after(async()=>env?.cleanup());
test('active owner preserves historical source and immutable cutover marker; cashier denied',async()=>{const d=env.authenticatedContext('owner').firestore(),other=env.authenticatedContext('cashier').firestore(),p=doc(d,source);await assertSucceeds(updateDoc(p,{state:{version:1,sales:[{id:'s'}]}}));await assertFails(getDoc(doc(other,source)));await assertSucceeds(updateDoc(p,{state:{version:1,sales:[{id:'s'}],cutover:{archiveId:'store-hash'}}}));await assertSucceeds(getDoc(p));await assertFails(updateDoc(p,{state:{version:1,sales:[]}}));await assertFails(setDoc(p,{updatedBy:'owner',state:{version:1}}));await assertFails(deleteDoc(p));});
test('opening stock, owner historical lock, cashier scope and POS enable are exact and atomic',async()=>{
 const d=env.authenticatedContext('owner').firestore(),staff=env.authenticatedContext('cashier').firestore(),legacy=doc(d,'demoWorkspaces','cutover-fixture');
 // Real rule is only for fixed catchmobile document: reset isolated fixture under security-disabled context.
 const before={name:'Cashier',role:'cashier',active:true,branchIds:['test'],permissions:['branch.read','sales.read','sales.write','inventory.read'],lastAudit:'old'};
 await env.withSecurityRulesDisabled(async c=>{const x=c.firestore();await setDoc(doc(x,source),{state:{version:1,sales:[{id:'old'}]},updatedBy:'owner'});await setDoc(doc(x,'members','cashier'),before);});
 const bpath=root+'/branches/main',br={name:'Store',address:'',active:true,pricing:'independent',lastAudit:'branch-event'};
 let b=writeBatch(d);b.set(doc(d,bpath),br);b.set(doc(d,root+'/audit/branch-event'),{actor:'owner',kind:'branch',target:'main',before:null,after:br,at:serverTimestamp()});await assertSucceeds(b.commit());
 const sku='ABC',now=serverTimestamp(),o={name:'Item',barcode:sku,qty:30,sellFils:300000,costFils:250000,taxBps:0,actor:'owner',at:now};
 b=writeBatch(d);for(const [kind,obj] of Object.entries({openingRecords:o,catalog:{productId:sku,sku,name:o.name,barcode:sku,trackSerial:false,active:true,openedAt:now},inventory:{productId:sku,qty:30,costVersion:sku,openedAt:now},priceLists:{productId:sku,sellFils:300000,taxBps:0,active:true,openedAt:now},costVersions:{productId:sku,costFils:250000,openedAt:now}}))b.set(doc(d,bpath+'/'+kind+'/'+sku),obj);await assertSucceeds(b.commit());
 await assertFails(getDoc(doc(staff,bpath+'/inventory/'+sku)));
 const after={...before,branchIds:['main'],lastAudit:'cashier-event'},cutover={archiveId:'store-hash',version:1};
 b=writeBatch(d);b.set(doc(d,'members','cashier'),after);b.set(doc(d,root+'/audit/cashier-event'),{kind:'member',target:'cashier',actor:'owner',before,after,at:serverTimestamp()});b.update(doc(d,source),{updatedBy:'owner',state:{version:1,sales:[{id:'old'}],cutover}});b.set(doc(d,bpath+'/settings/pos'),{enabled:true,openingSku:sku,updatedBy:'owner',updatedAt:serverTimestamp()});await assertSucceeds(b.commit());
 await assertSucceeds(getDoc(doc(staff,bpath+'/inventory/'+sku)));await assertFails(getDoc(doc(staff,bpath+'/costVersions/'+sku)));await assertFails(updateDoc(doc(d,source),{state:{version:1}}));await assertFails(getDoc(doc(staff,source)));
});
