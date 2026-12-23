import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import * as fs from 'firebase/firestore';
import {captureLiveSnapshot} from '../foundation/live-backup-source.mjs';
import {verifyLiveSnapshot,decodeValue} from '../foundation/live-backup-model.mjs';
let env;const root='erp/catchmobile/branches/main';
before(async()=>{
 env=await initializeTestEnvironment({projectId:'demo-catch-live-backup',firestore:{rules:readFileSync(process.env.CATCH_RULES_FILE||new URL('../firestore.publish.rules',import.meta.url),'utf8')}});
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore(),b=fs.writeBatch(db),t=new fs.Timestamp(1700000000,123456789);
  const docs={
   'members/owner':{role:'owner',active:true},
   'members/reader':{role:'cashier',active:true,branchIds:['main'],permissions:['branch.read','inventory.read','sales.read']},
   [root]:{active:true,pricing:'central'},
   [root+'/catalog/synthetic']:{name:'Synthetic only',active:true},
   [root+'/inventory/synthetic']:{qty:3,productId:'synthetic',costVersion:'c'},
   [root+'/costVersions/c']:{productId:'synthetic',costFils:1000,openedAt:t},
   [root+'/devices/123456789012345']:{productId:'synthetic'},
   'erp/catchmobile/imeiRegistry/123456789012345':{branchId:'main',receiptId:'x',at:t},
   'erp/catchmobile/branches/other/catalog/not-in-main':{name:'Excluded synthetic'},
   [root+'/repairIntakes/j']:{model:'Synthetic device',at:t},
   [root+'/repairLifecycles/j']:{state:'delivered'},
   [root+'/repairLifecycles/j/events/event']:{state:'delivered',at:t},
   [root+'/repairIntakes/j/photos/front']:{image:fs.Bytes.fromUint8Array(Uint8Array.of(1,2,3)),at:t}
  };
  for(const [path,d] of Object.entries(docs))b.set(fs.doc(db,path),d);await b.commit();
 });
});after(()=>env?.cleanup());
function adapter(db){return {
 async list(path,cursor,n){const s=await fs.getDocsFromServer(fs.query(fs.collection(db,path),fs.orderBy(fs.documentId()),...(cursor===null?[]:[fs.startAfter(cursor)]),fs.limit(n)));return s.docs.map(d=>({id:d.id,data:d.data()}));},
 async get(path){const s=await fs.getDocFromServer(fs.doc(db,path));return s.exists()?{id:s.id,data:s.data()}:null;}
};}
test('owner read-only export on actual rules preserves scoped inventory and linked lifecycle; denies unavailable paths honestly',async()=>{
 const db=env.authenticatedContext('owner').firestore();
 const snap=await captureLiveSnapshot({selected:['inventory','repairs'],adapter:adapter(db),types:fs,readBudget:200});
 const result=await verifyLiveSnapshot(snap);
 assert.ok(result.documentCount>=7);
 assert.ok(snap.records.some(x=>x.path===root+'/inventory/synthetic'));
 assert.ok(snap.records.some(x=>x.path==='erp/catchmobile/imeiRegistry/123456789012345'));
 assert.ok(snap.records.some(x=>x.path===root+'/repairLifecycles/j/events/event'));
 assert.ok(!snap.records.some(x=>x.path.includes('/branches/other/')));
 const c=snap.records.find(x=>x.path===root+'/costVersions/c');assert.equal(decodeValue(c.value).openedAt.nanoseconds,(await fs.getDocFromServer(fs.doc(db,root+'/costVersions/c'))).data().openedAt.nanoseconds);
 const photo=snap.coverage.find(c=>c.id==='known:repair-photos');assert.ok(['known','partial','unavailable'].includes(photo.status));
 // If photo access exists in the integrated release, typed bytes round trip.
 const p=snap.records.find(x=>x.path===root+'/repairIntakes/j/photos/front');if(p)assert.deepEqual(decodeValue(p.value).image,Uint8Array.of(1,2,3));
 assert.equal((await fs.getDocFromServer(fs.doc(db,root+'/inventory/synthetic'))).data().qty,3);
 const reader=env.authenticatedContext('reader').firestore();await assert.rejects(fs.getDocFromServer(fs.doc(reader,root+'/costVersions/c')));
});
