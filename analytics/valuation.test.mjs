import assert from 'node:assert/strict';
import {recordedValuation} from './valuation-model.mjs';
const at='2026-12-21T12:00:00+03:00',earlier='2026-08-01T12:00:00+03:00',opts={from:'2026-12-01',to:'2026-12-23'},S='123456789012345',T='123456789012346';
const move={id:'refurb',kind:'refurbish',sku:'phone',sourceId:S,baseVersion:'original',baseCostFils:100000,quantity:1,expenseFils:18000,totalFils:118000,unitFils:118000,remainderFils:0,requestActor:'a',approvedBy:'b',at};
const freight={id:'freight',sourceId:'receipt',sku:'cable',baseVersion:'cablecost',baseCostFils:3000,quantity:3,freightFils:1000,totalFils:10000,unitFils:3333,remainderFils:1,at};
const fmove={...freight,kind:'freight',expenseId:'exp-fr',expenseFils:1000,requestActor:'a',approvedBy:'b'};
const costs=new Map([['original',{id:'original',productId:'phone',serial:S,costFils:100000,openedAt:earlier}],
 ['refurb',{id:'refurb',productId:'phone',serial:S,costFils:118000,openedAt:at,capitalizedExpense:true,priorCostVersion:'original',refurbishMovementId:'refurb'}],
 ['second',{id:'second',productId:'phone',serial:T,costFils:55000,openedAt:earlier}],
 ['cablecost',{id:'cablecost',productId:'cable',serial:null,costFils:3000,openedAt:earlier}]]);
const b={name:'Main',catalog:new Map([['phone',{trackSerial:true,name:'Phone'}],['cable',{trackSerial:false,name:'Cable'}]]),inventory:[{id:'phone',productId:'phone',qty:2},{id:'cable',productId:'cable',qty:3,costVersion:'cablecost'}],devices:[{id:S,productId:'phone',status:'متوفر',costVersion:'refurb'},{id:T,productId:'phone',status:'متوفر',costVersion:'second'}],costs,costMovements:new Map([['refurb',move],['freight',fmove]]),landedVersions:[freight]};
let r=recordedValuation([b],opts);assert.equal(r.value,182000);assert.equal(r.refurbTotal,18000);assert.equal(r.freightAmount,1000);assert.equal(r.knownUnits,5);assert.equal(r.details.length,3);assert.equal(r.rows.find(x=>x.sku==='phone').value,173000);
r=recordedValuation([b],{...opts,sku:'cable'});assert.equal(r.value,9000);assert.equal(r.freightAmount,1000);
r=recordedValuation([{...b,devices:b.devices.slice(0,1)}],opts);assert.equal(r.value,null);assert.equal(r.knownTotal,9000);assert.equal(r.unknownUnits,2);
r=recordedValuation([{...b,costMovements:new Map([['freight',fmove]])}],opts);assert.equal(r.value,null);assert.equal(r.knownTotal,64000);assert.equal(r.freightAmount,1000);
r=recordedValuation([{...b,costs:new Map([['refurb',costs.get('refurb')],['second',costs.get('second')],['cablecost',costs.get('cablecost')]])}],opts);assert.equal(r.value,null);assert.equal(r.unknownUnits,1);
r=recordedValuation([{...b,inventory:null,catalog:null,devices:null}],opts);assert.equal(r.value,null);assert.equal(r.knownTotal,null);assert.equal(r.freightAmount,1000);
r=recordedValuation([{...b,landedVersions:null}],opts);assert.equal(r.value,182000);assert.equal(r.freightAmount,null);
r=recordedValuation([{...b,landedVersions:[{...freight,freightFils:999}]}],opts);assert.equal(r.freightAmount,null);assert.equal(r.value,182000);
r=recordedValuation([{...b,inventory:[],devices:[],catalog:new Map(),landedVersions:[]}],opts);assert.equal(r.value,0);assert.equal(r.freightAmount,0);
r=recordedValuation([{...b,inventory:[b.inventory[1]],devices:[]}],opts);assert.equal(r.value,null);assert.equal(r.issues.length,1);
assert.equal(recordedValuation([{...b,devices:[b.devices[0],b.devices[0]]}],opts).value,null);
console.log('Recorded cost valuation, refurbishment chain, missing sources, known subtotal and uncapitalized freight validated');
