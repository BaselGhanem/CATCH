import assert from 'node:assert/strict';
import {inventoryIntelligence,customerIntelligence,previousPeriod} from './stock-customer-model.mjs';
const today='2026-12-23',opts={from:'2026-12-01',to:today};
const at='2026-12-22T12:00:00+03:00',later='2026-12-23T12:00:00+03:00',opened='2026-08-01T12:00:00+03:00';
const line={sku:'A',qty:2,total:2200,unitPrice:1000,tax:200,costVersion:'C',serial:null};
const s={...line,id:'sale1',format:'spark-v1',actor:'employee',at};
const ret={id:'r1',format:'return-spark-v1',saleId:'sale1',sku:'A',qty:1,beforeQty:0,total:1100,condition:'sellable',at:later};
const i={id:'A',productId:'A',qty:4,costVersion:'A',openedAt:opened,updatedAt:later,lastSaleId:s.id,lastReturnId:ret.id};
const base={id:'b1',name:'Branch',sales:[s],returns:[ret],originals:new Map([[s.id,s]]),catalog:new Map([['A',{name:'Cable',trackSerial:false,category:'Cable'}]]),inventory:[i],devices:[]};
let x=inventoryIntelligence([base],opts,today);
assert.equal(x.rows[0].net,1);assert.equal(x.rows[0].cover,4*23);
assert.deepEqual(x.rows[0].turnover,{opening:5,closing:4,average:4.5,net:1,turns:1/4.5});
assert.equal(x.age.unknown,4);assert.equal(x.knownTurnover,1);
for(const mutation of [{lastPurchaseId:'p'},{lastRepairIssueId:'part'},{lastStockCountId:'count'},{lastSaleId:'wrong'},{updatedAt:'2026-12-23T12:00:01+03:00'},{openedAt:at},{unexpected:'unknown'}]){
 x=inventoryIntelligence([{...base,inventory:[{...i,...mutation}]}],opts,today);assert.equal(x.rows[0].turnover,null);
}
x=inventoryIntelligence([base],{from:'2026-12-01',to:'2026-12-22'},today);
assert.equal(x.rows[0].turnover,null);assert.equal(x.rows[0].net,null); // fixture deliberately includes out-of-period return; source incomplete.
x=inventoryIntelligence([{...base,returns:null}],opts,today);assert.equal(x.rows[0].cover,null);
x=inventoryIntelligence([{...base,inventory:null}],opts,today);assert.equal(x.available,false);assert.equal(x.age,null);
const noMov={...base,sales:[],returns:[],originals:new Map(),inventory:[{id:'A',productId:'A',qty:7,costVersion:'A',openedAt:opened}]};
x=inventoryIntelligence([noMov],opts,today);assert.equal(x.age.old,7);assert.equal(x.age.dated,7);assert.equal(x.rows[0].turnover.turns,0);assert.equal(x.rows[0].cover,null);
const ser={...base,catalog:new Map([['A',{name:'Phone',trackSerial:true}]]),inventory:[{id:'A',productId:'A',qty:2,costVersion:'A',openedAt:opened}],devices:[{id:'serial1',productId:'A',status:'متوفر',openedAt:opened},{id:'serial2',productId:'A',status:'متوفر'}]};
x=inventoryIntelligence([ser],opts,today);assert.equal(x.age.old,1);assert.equal(x.age.unknown,1);assert.equal(x.rows[0].turnover,null);
x=inventoryIntelligence([{...ser,devices:ser.devices.slice(0,1)}],opts,today);assert.equal(x.age.unknown,2);assert.equal(x.age.dated,0);
x=inventoryIntelligence([noMov],{...opts,sku:'not-a'},today);assert.equal(x.rows.length,0);assert.equal(x.units,0);
x=inventoryIntelligence([base],{...opts,actor:'someoneElse'},today);assert.equal(x.rows[0].net,1);
const damaged={...ret,condition:'damaged'};
x=inventoryIntelligence([{...base,returns:[damaged],inventory:[{...i,qty:3,updatedAt:at,lastReturnId:null}]}],opts,today);assert.equal(x.rows[0].turnover.opening,5);assert.equal(x.rows[0].turnover.net,1);
const makeCredit=(id,customer,date)=>{
 const sale={...line,id,format:'spark-credit-v1',actor:'employee',at:date,creditId:'credit-'+id,paid:{cash:200,card:0,cliq:0}};
 return [sale,{id:sale.creditId,customerId:customer,receiptId:id,actor:sale.actor,at:date,state:'open',principal:2000}];
};
const [a,aa]=makeCredit('credit1','cust1',at),[b,bb]=makeCredit('credit2','cust1',later);
const [c,cc]=makeCredit('prior1','cust1','2026-11-20T12:00:00+03:00'),[d,dd]=makeCredit('prior2','cust2','2026-11-22T12:00:00+03:00');
const customerBranch={...base,sales:[a,b,s],creditSchedules:new Map([[aa.id,aa],[bb.id,bb]]),priorSales:[c,d],priorCreditSchedules:new Map([[cc.id,cc],[dd.id,dd]])};
let z=customerIntelligence([customerBranch],opts,{compare:true});
assert.deepEqual(previousPeriod(opts),{from:'2026-11-08',to:'2026-11-30'});
assert.equal(z.unique,1);assert.equal(z.repeat,1);assert.equal(z.repeatRate,1);assert.equal(z.linked,2);assert.equal(z.allInvoices,3);assert.equal(z.coverage,2/3);assert.equal(z.priorCustomers,2);assert.equal(z.retained,1);assert.equal(z.retentionRate,.5);
assert.equal(z.allValue,6000);assert.equal(z.linkedValue,4000);assert.equal(z.valueCoverage,2/3);assert.equal(z.averageInvoice,2000);assert.equal(z.averageCustomer,4000);assert.equal(z.repeatValueShare,1);assert.equal(z.top5ValueShare,1);assert.equal(z.priorLinkedValue,4000);assert.equal(z.linkedValueChange,0);
z=customerIntelligence([{...customerBranch,creditSchedules:new Map([[aa.id,aa]])}],opts,{compare:true});assert.equal(z.complete,false);assert.equal(z.repeatRate,null);assert.equal(z.retentionRate,null);assert.equal(z.linkedValue,null);assert.equal(z.averageCustomer,null);
z=customerIntelligence([{...customerBranch,creditSchedules:new Map([[aa.id,{...aa,receiptId:'wrong'}],[bb.id,bb]])}],opts);assert.equal(z.complete,false);assert.equal(z.linked,null);
z=customerIntelligence([customerBranch],opts);assert.equal(z.repeatRate,1);assert.equal(z.retentionRate,null);assert.equal(z.previous,null);
z=customerIntelligence([{...customerBranch,sales:[s],creditSchedules:new Map()}],opts);assert.equal(z.complete,true);assert.equal(z.linked,0);assert.equal(z.coverage,0);assert.equal(z.repeatRate,null);
z=customerIntelligence([{...customerBranch,sales:[],creditSchedules:null}],opts);assert.equal(z.allInvoices,0);assert.equal(z.coverage,null);assert.equal(z.unique,0);
z=customerIntelligence([{...customerBranch,priorSales:null}],opts,{compare:true});assert.equal(z.repeatRate,1);assert.equal(z.priorComplete,false);assert.equal(z.retentionRate,null);
z=customerIntelligence([customerBranch,{...customerBranch,id:'b2',name:'Branch 2'}],opts,{compare:true});assert.equal(z.unique,2);assert.equal(z.repeat,2);assert.equal(z.priorCustomers,4);assert.equal(z.retained,2);
assert(!JSON.stringify(z).includes('cust1')); // exported/rendered data is aggregate only.
console.log('stock & customer intelligence assertions passed');
