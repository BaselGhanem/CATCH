import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SOURCE_QUERIES,verifyBinding,buildCustomerDocument,classifyProjection,documentBasis,inspectCandidates,reconcileDocument} from './document-sync.mjs';
const stamp=(s=1000)=>({seconds:s,nanoseconds:0,toMillis:()=>s*1000}),now=stamp(2000),pub=stamp(1200),cash={format:'spark-v1',actor:'staff',at:stamp(),total:5000,number:1,paid:{cash:5000,card:0,cliq:0}},credit={format:'spark-credit-v1',creditId:'credit',actor:'staff',number:2,at:stamp(),total:7000,qty:1,paid:{cash:1000,card:0,cliq:0}};
const binding={active:true,customerRef:'customer',verifiedAt:stamp(),verifiedBy:'owner'},contact={archived:false};
const fixture=new Map(Object.entries({
 'salesReceipts/cash':cash,'saleCustomerLinks/cash':{customerId:'customer',actor:'staff',receiptNo:1,total:5000,at:cash.at},
 'salesReceipts/credit':credit,'installmentSchedules/credit':{receiptId:'credit',customerId:'customer',state:'open',principal:6000},
 'installmentBalances/credit':{paid:2000},'repairIntakes/job':{customerRef:'customer'},'repairLifecycles/job':{state:'delivered'},'repairServiceWarranties/job':{service:'Screen repair',terms:'Technical warranty',days:30,issuedAt:stamp(1500)}
}));
const read=async(k,id)=>fixture.get(k+'/'+id),expiry=(t,days)=>stamp(t.seconds+days*86400);
test('bound source lists only selected customer; cash issuance and warranty immutable, credit balance refresh monotonic',async()=>{
 assert.deepEqual(Object.keys(SOURCE_QUERIES),['cash','credit','warranty']);
 assert.equal(verifyBinding(binding,contact),'customer');assert.throws(()=>verifyBinding({...binding,active:false},contact));assert.throws(()=>verifyBinding(binding,{archived:true}));
 const c=await buildCustomerDocument('cash','cash','customer',read,expiry,now);assert.equal(c.data.kind,'cash_invoice_issued_summary');
 assert.equal(classifyProjection('cash','cash',c.data,{...c.data,publishedAt:pub}),'current');assert.equal(classifyProjection('cash','cash',c.data,{...c.data,totalMills:4999,publishedAt:pub}),'conflict');
 const w=await buildCustomerDocument('warranty','job','customer',read,expiry,now);assert.equal(w.data.kind,'repair_warranty_summary');
 assert.equal(classifyProjection('warranty','job',w.data,{...w.data,terms:'different',publishedAt:pub}),'conflict');
 const v=await buildCustomerDocument('credit','credit','customer',read,expiry,now);assert.equal(v.data.balanceMills,4000);
 assert.equal(classifyProjection('credit','credit',v.data,{...v.data,paidMills:1000,balanceMills:6000,publishedAt:pub}),'refresh');
 assert.equal(classifyProjection('credit','credit',v.data,{...v.data,paidMills:4000,balanceMills:3000,publishedAt:pub}),'conflict');
 assert.equal(classifyProjection('credit','credit',v.data,{...v.data,kind:'cash_invoice_issued_summary',publishedAt:pub}),'conflict');
 await assert.rejects(buildCustomerDocument('cash','cash','wrong-customer',read,expiry,now));
 const rows=await inspectCandidates({kind:'credit',customerRef:'customer',candidates:[{id:'credit',data:{customerId:'customer'}},{id:'foreign',data:{customerId:'wrong'}}],read,readProjection:async()=>null,timestamp:expiry,publishedAt:now});
 assert.deepEqual(rows.map(x=>x.status),['new','conflict']);
});
test('transaction reconciliation writes only exact current source and verified identity; duplicates skip and changed scan refuses',async()=>{
 let existing=null,writes=0,active=binding;
 const adapter={kind:'credit',id:'credit',customerRef:'customer',readBinding:async()=>active,readContact:async()=>contact,read,readProjection:async()=>existing,write:async(k,id,data)=>{writes++;existing=data;},timestamp:expiry,publishedAt:now};
 const r=await buildCustomerDocument('credit','credit','customer',read,expiry,now),basis=documentBasis(r.data);
 assert.equal(await reconcileDocument({...adapter,expectedBasis:basis,allowNew:false}),'not-published');assert.equal(writes,0);
 assert.equal(await reconcileDocument({...adapter,expectedBasis:basis}),'published');assert.equal(writes,1);
 assert.equal(await reconcileDocument({...adapter,expectedBasis:basis}),'current');assert.equal(writes,1);
 fixture.set('installmentBalances/credit',{paid:3000});
 assert.equal(await reconcileDocument({...adapter,expectedBasis:basis}),'changed');assert.equal(writes,1);
 const newBasis=documentBasis((await buildCustomerDocument('credit','credit','customer',read,expiry,now)).data);
 assert.equal(await reconcileDocument({...adapter,expectedBasis:newBasis}),'updated');assert.equal(writes,2);
 active={...binding,active:false};await assert.rejects(reconcileDocument(adapter));assert.equal(writes,2);
});
