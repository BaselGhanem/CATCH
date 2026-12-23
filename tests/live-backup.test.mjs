import {test} from 'node:test';
import assert from 'node:assert/strict';
import {encodeValue,decodeValue,sealLiveBackup,openLiveBackup,verifyLiveSnapshot,LIVE_FORMAT} from '../foundation/live-backup-model.mjs';
import {captureLiveSnapshot,BACKUP_GROUPS} from '../foundation/live-backup-source.mjs';
const root='erp/catchmobile/branches/main';
class Timestamp{constructor(seconds,nanoseconds){this.seconds=seconds;this.nanoseconds=nanoseconds;}}
class Bytes{constructor(b){this.b=b;}toUint8Array(){return this.b;}}
const types={Timestamp,Bytes};
const pass='example-only-encrypted-backup-phrase';
const fixture=new Map([
 [root+'/repairIntakes/job',{model:'Synthetic device',at:new Timestamp(1700000000,123456789)}],
 [root+'/repairLifecycles/job',{state:'delivered',quoteId:'q'}],
 [root+'/repairLifecycles/job/events/e',{state:'delivered',at:new Timestamp(1700000001,1)}],
 [root+'/repairLifecycleQuotes/q',{customerUid:'customer',totalMills:3000}],
 [root+'/repairIntakes/job/photos/front',{image:new Bytes(Uint8Array.of(1,2,3,4)),actor:'operator'}],
 [root+'/repairPaymentReceipts/rp-1',{intakeId:'job',amount:3000,actor:'operator'}],
 [root+'/repairCharges/job',{amount:3000}],
 [root+'/repairPaymentBalances/job',{paid:3000}]
]);
const adapter={
 async list(path,cursor,n){return [...fixture].filter(([p])=>p.split('/').slice(0,-1).join('/')===path).map(([p,data])=>({id:p.split('/').at(-1),data})).sort((a,b)=>a.id.localeCompare(b.id)).filter(x=>cursor===null||x.id>cursor).slice(0,n);},
 async get(path){if(path.endsWith('/quoteResponses/q'))throw Object.assign(Error('denied'),{code:'permission-denied'});return fixture.has(path)?{id:path.split('/').at(-1),data:fixture.get(path)}:null;}
};
test('typed values preserve nanosecond timestamp and bytes, no prototype pollution',()=>{
 const encoded=encodeValue({t:new Timestamp(1700000000,123456789),b:new Bytes(Uint8Array.of(0,255)),n:-0,arr:[null,true,'text']},types),d=decodeValue(encoded);
 assert.equal(d.t.nanoseconds,123456789);assert.deepEqual(d.b,Uint8Array.of(0,255));assert.ok(Object.is(d.n,-0));assert.deepEqual(d.arr,[null,true,'text']);
 const safe=decodeValue(['map',[['__proto__',['map',[['polluted',['bool',true]]]]]]]);assert.equal(Object.getPrototypeOf(safe),null);assert.equal({}.polluted,undefined);
 assert.throws(()=>decodeValue(['map',[['x',['null']],['x',['bool',true]]]]));
 assert.throws(()=>encodeValue(2**54));
});
test('live scoped read, known nested photo and lifecycle, unavailable portal response, encrypted drill',async()=>{
 const snapshot=await captureLiveSnapshot({selected:['repairs'],adapter,types});
 assert.equal(snapshot.records.length,fixture.size);
 assert.equal(snapshot.coverage.find(x=>x.id==='known:repair-photos').count,1);
 assert.equal(snapshot.coverage.find(x=>x.id==='known:repair-photos').missing,2);
 assert.equal(snapshot.coverage.find(x=>x.id==='known:repair-quote-responses').status,'unavailable');
 assert.ok(snapshot.records.some(x=>x.path.endsWith('/events/e')));
 const original=await verifyLiveSnapshot(snapshot);assert.ok(original.partial);
 const env=await sealLiveBackup(snapshot,pass);assert.equal(env.format,LIVE_FORMAT);
 assert.ok(!JSON.stringify(env).includes('Synthetic device'));assert.ok(!JSON.stringify(env).includes('repairIntakes'));
 const decoded=await openLiveBackup(env,pass);assert.equal(decoded.digest,original.digest);assert.equal(decoded.documentCount,fixture.size);assert.ok(decoded.partial);assert.equal(decoded.snapshot,undefined);
 await assert.rejects(openLiveBackup(env,'wrong-long-passphrase'));
 const altered={...env,sealed:(env.sealed[0]==='A'?'B':'A')+env.sealed.slice(1)};await assert.rejects(openLiveBackup(altered,pass));
 const wrong=structuredClone(snapshot);wrong.records.push(wrong.records[0]);await assert.rejects(verifyLiveSnapshot(wrong));
 const wrong2=structuredClone(snapshot);wrong2.coverage[0].count++;await assert.rejects(verifyLiveSnapshot(wrong2));
});
test('bounded collection pagination and partial status, auth cancellation breaks capture',async()=>{
 const many={list:async(path,cursor,n)=>Array.from({length:n},(_,j)=>({id:String((cursor===null?0:Number(cursor)+1)+j).padStart(5,'0'),data:{qty:1}})),get:async()=>null};
 const snapshot=await captureLiveSnapshot({selected:['sales'],adapter:many,readBudget:9,maxDocs:8});
 const report=await verifyLiveSnapshot(snapshot);assert.equal(report.documentCount,8);assert.ok(report.partial);assert.equal(snapshot.coverage[0].status,'partial');assert.ok(snapshot.coverage.slice(1).every(x=>x.status==='skipped'));
 let checks=0;await assert.rejects(captureLiveSnapshot({selected:['repairs'],adapter,check:()=>{if(++checks>2)throw Error('session ended');}}),/session ended/);
 assert.ok(BACKUP_GROUPS.length>=7);
});
