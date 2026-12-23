import {test} from 'node:test';import assert from 'node:assert/strict';
import {batchRows,serialEligible,serialCurrent,evidenceDecision,evidenceSummary,sourceMatches} from './count-batch-model.mjs';
const t={seconds:1,nanoseconds:1},at={seconds:2,nanoseconds:0};
const q={kind:'qty',sku:'A',stock:{productId:'A',qty:2,openedAt:t},product:{productId:'A',trackSerial:false},countedQty:4};
const s={kind:'serial',serial:'IMEI123',device:{productId:'S',status:'متوفر',openedAt:t},product:{productId:'S',trackSerial:true},observedPresent:false};
test('mixed lines receive fixed unique immutable batch IDs and exact snapshots',()=>{
 const rows=batchRows([q,s],'test','warehouse','physical',at);
 assert.deepEqual(rows.map(x=>x.id),['test-1','test-2']);assert.equal(rows[1].data.expectedState,'متوفر');
 assert.equal(sourceMatches(rows[0],q.stock,q.product),true);assert.equal(sourceMatches(rows[1],s.device,s.product),true);
 assert.throws(()=>batchRows([q,q],'test','warehouse','physical',at));assert.throws(()=>batchRows(Array(7).fill(q),'test','warehouse','physical',at));
});
test('serial missing evidence does not imply an inventory adjustment and stale source cannot be reviewed',()=>{
 const [row]=batchRows([s],'test','warehouse','physical',at);assert.match(evidenceSummary(row.data),/يحتاج متابعة/);
 assert.equal(serialCurrent(row.data,{...s.device,updatedAt:at},s.product),false);
 assert.equal(serialEligible(s.serial,s.device,{...s.product,trackSerial:false}),false);
 assert.equal(serialEligible(s.serial,null,s.product),false);
 assert.throws(()=>evidenceDecision(row.data,'warehouse','approved','reviewed',at));assert.equal(evidenceDecision(row.data,'reviewer','approved','reviewed',at).status,'approved');
});
