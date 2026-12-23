import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PHOTO_LIMIT,PHOTO_SLOTS,allowedRaster,canonicalJpeg,sizing} from './photo-model.mjs';
test('fixed attachment slots and maximum photo payload; no general file signatures',()=>{
 assert.deepEqual(PHOTO_SLOTS.map(x=>x[0]),['front','back','after']);assert.equal(PHOTO_LIMIT,80000);
 const j=new Uint8Array(100);j.set([255,216,255,224,0,16,74,70,73,70,0]);j.set([255,217],98);assert.ok(canonicalJpeg(j));assert.ok(allowedRaster(j));
 j[99]=0;assert.ok(!canonicalJpeg(j));assert.ok(!allowedRaster(new TextEncoder().encode('<svg></svg>')));
 assert.ok(allowedRaster(new Uint8Array([137,80,78,71,13,10,26,10])));
 assert.ok(!canonicalJpeg(new Uint8Array(PHOTO_LIMIT+1)));
 assert.deepEqual(sizing(4000,3000,1000),[1000,750]);assert.deepEqual(sizing(500,1000,800),[400,800]);assert.throws(()=>sizing(10000,10000,1000));
});
