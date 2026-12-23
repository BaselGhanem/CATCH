import assert from 'node:assert/strict';import {registeredTax} from './tax-evidence.mjs';
const at=new Date('2026-11-01'),s={id:'sale',format:'spark-v1',number:1,sku:'A',qty:3,unitPrice:1000,tax:100,total:3100,at};
const r={id:'r',format:'return-spark-v1',saleId:'sale',saleNumber:1,sku:'A',qty:1,beforeQty:0,total:1033,at};
const row=registeredTax([s],[r],new Map([['sale',s]]));assert.deepEqual(row.totals,{base:2000,tax:67,total:2067});assert.equal(row.rows.find(x=>x.kind==='return').tax,-33);
assert.equal(registeredTax([s],[r],new Map()).totals,null);
assert.equal(registeredTax([{...s,total:3101}],[],new Map()).totals,null);
console.log('Recorded tax evidence checked');
