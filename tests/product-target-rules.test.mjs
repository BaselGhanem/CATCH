import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,getDoc,writeBatch,setDoc,updateDoc,deleteDoc,serverTimestamp} from 'firebase/firestore';
let env;
const db=u=>env.authenticatedContext(u,{firebase:{sign_in_provider:'google.com'}}).firestore(),p=(d,...path)=>doc(d,'erp','catchmobile','branches','main',...path),caps=['branch.read','finance.read','sales.read','cost.read','profit.read'];
before(async()=>{env=await initializeTestEnvironment({projectId:'demo-catch-product-target',firestore:{rules:readFileSync(new URL('../firestore.publish.rules',import.meta.url),'utf8')}});await env.withSecurityRulesDisabled(async ctx=>{
 const d=ctx.firestore(),b=writeBatch(d); for(const [uid,role,branchIds,permissions] of [['owner','owner',['main'],[]],['reader','branch_manager',['main'],caps],['cashier','cashier',['main'],['branch.read','sales.read']],['foreign','branch_manager',['other'],caps]])b.set(doc(d,'members',uid),{role,active:true,branchIds,permissions,name:uid});
 b.set(p(d),{name:'Main',active:true});b.set(p(d,'catalog','A'),{active:true,name:'A'});b.set(p(d,'catalog','inactive'),{active:false,name:'Inactive'});await b.commit();
});});
after(async()=>await env?.cleanup());
const record=(sku='A',over={})=>({key:'sku_'+sku+'_2026-12',kind:'product',month:'2026-12',sku,employee:null,employeeName:null,values:{sales:0,units:4},version:1,revisionId:'r1',previousId:null,actor:'owner',at:serverTimestamp(),...over});
async function put(u,r,omit=''){const d=db(u),b=writeBatch(d);if(omit!=='head')b.set(p(d,'planningHeads',r.key),r);if(omit!=='revision')b.set(p(d,'planningRevisions',r.revisionId),r);return b.commit();}
test('product targets use immutable paired versions and owner-only scoped policy',async()=>{
 for(const r of [record('missing'),record('inactive'),record('A',{values:{sales:null,units:null}}),record('A',{values:{sales:0,units:-1}}),record('A',{values:{sales:0,units:1.5}}),record('A',{key:'unbound'}),record('A',{values:{sales:1,units:2,gross:1}})])await assertFails(put('owner',r));
 await assertFails(put('reader',record('A',{actor:'reader'})));
 await assertFails(put('owner',record(),'head'));await assertFails(put('owner',record(),'revision'));
 await assertSucceeds(put('owner',record()));
 const d=db('owner');
 await assertSucceeds(getDoc(p(db('reader'),'planningHeads','sku_A_2026-12')));
 await assertFails(getDoc(p(db('cashier'),'planningHeads','sku_A_2026-12')));
 await assertFails(getDoc(p(db('foreign'),'planningHeads','sku_A_2026-12')));
 await assertFails(put('owner',record('A',{version:2,revisionId:'r2',previousId:'bad'})));
 await assertSucceeds(put('owner',record('A',{version:2,revisionId:'r2',previousId:'r1',values:{sales:null,units:0}})));
 assert.equal((await getDoc(p(d,'planningRevisions','r1'))).data().values.units,4);
 await assertFails(updateDoc(p(d,'planningRevisions','r1'),{'values.units':2}));await assertFails(deleteDoc(p(d,'planningHeads','sku_A_2026-12')));
 const legacy={key:'budget_2026-12',kind:'branch',month:'2026-12',employee:null,employeeName:null,values:{sales:10,gross:null,expenses:null,payroll:null},revisionId:'budget1',previousId:null,version:1,actor:'owner',at:serverTimestamp()};
 await assertSucceeds(put('owner',legacy));
});
