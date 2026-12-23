import {test} from 'node:test';import assert from 'node:assert/strict';
import {makeCount,posting,decision,eligible,isCurrent} from './count-model.mjs';
const t={seconds:1,nanoseconds:1},next={seconds:2,nanoseconds:0},stock={productId:'A',qty:8,openedAt:t},product={productId:'A',active:true,trackSerial:false};
function count(n=5){return makeCount({sku:'A',stock,product,countedQty:n,reason:'actual count',actor:'warehouse',at:next})}
test('variance includes zero and signed loss/gain with no cost',()=>{
 for(const n of [0,8,10]){const r=count(n),out=posting({request:r,id:'abc',stock,product,actor:'reviewer',reason:'actual tally',at:next});assert.equal(out.inventory.qty,n);assert.equal(out.movement.delta,n-8);assert.equal(out.change.status,'posted');assert.equal(out.movement.cost,undefined);}
});
test('reject self review, terminal edits and stale snapshot even net quantity unchanged',()=>{
 const r=count(); assert.throws(()=>posting({request:r,id:'abc',stock,product,actor:'warehouse',reason:'x',at:next}),/مستقل/);
 assert.throws(()=>posting({request:r,id:'abc',stock:{...stock,updatedAt:next},product,actor:'reviewer',reason:'x',at:next}),/تغير/);
 assert.throws(()=>decision({...r,status:'posted'},'reviewer','rejected','x',next),/معلقا/);
 assert.equal(isCurrent(r,stock,product),true);
});
test('serialized, unknown timestamps, negative and decimal quantity excluded',()=>{
 assert.equal(eligible('A',stock,{...product,trackSerial:true}),false);
 assert.equal(eligible('A',{...stock,openedAt:null},product),false);
 assert.throws(()=>count(-1));assert.throws(()=>count(4.5));assert.throws(()=>count(1_000_001));
});
