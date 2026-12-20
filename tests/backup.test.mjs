import {test} from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {LEGACY_KEYS} from '../foundation/model.mjs';
import {openBackup,sealBackup,inspectBackupSource} from '../foundation/backup.mjs';
if(!globalThis.crypto)Object.defineProperty(globalThis,'crypto',{value:webcrypto});
const sample={version:1,...Object.fromEntries(LEGACY_KEYS.map(k=>[k,[]])),products:[{id:'item',sku:'A',qty:4,cost:5,units:[],sell:8,min:1}],customers:[{id:'private-customer',name:'Private customer'}],sales:[{id:'sale',items:[{id:'item',cost:5,soldUnits:[]}],total:8,cost:5}]};
const pass='test passphrase not used on production';
test('encrypted snapshot restores all source records, counts, balances, and fingerprint locally',async()=>{
 const first=await sealBackup(sample,pass),second=await sealBackup(sample,pass);
 assert.notEqual(first.salt,second.salt);assert.notEqual(first.iv,second.iv);
 assert(!JSON.stringify(first).includes('Private customer'));
 const restored=await openBackup(first,pass);
 assert.deepEqual(restored.state,sample);
 assert.deepEqual(restored.metadata,await inspectBackupSource(sample));
 assert.equal(restored.metadata.totals.inventoryValue,20);
 assert.equal(restored.metadata.totals.sales,8);
 assert.equal(restored.metadata.counts.customers,1);
 await assert.rejects(()=>openBackup(first,'a wrong test passphrase'),/كلمة المرور/);
 const original=atob(first.sealed);
 const edited=btoa(String.fromCharCode(original.charCodeAt(0)^1)+original.slice(1));
 await assert.rejects(()=>openBackup({...first,sealed:edited},pass),/تالف/);
 await assert.rejects(()=>openBackup({...first,iterations:1},pass),/صيغة/);
});
test('rejects invalid stock before export',async()=>{
 await assert.rejects(()=>sealBackup({...sample,products:[{...sample.products[0],qty:-1}]},pass),/رصيد/);
});
