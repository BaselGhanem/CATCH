import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {singleStoreLabel} from '../single-store-display.mjs';
test('single-store display changes known operational captions, not arbitrary user data',()=>{
 assert.equal(singleStoreLabel('نقطة بيع الفرع'),'نقطة البيع');assert.equal(singleStoreLabel('مخزون فرع CatchMobile'),'مخزون المتجر');assert.equal(singleStoreLabel('رمز الفرع'),'المتجر');assert.equal(singleStoreLabel('صيدلية فرع الجامعة'),'صيدلية فرع الجامعة');
});
test('historical and newly posted amounts are joined only after both exact reads and without double-counting stock',()=>{
 const js=readFileSync(new URL('./analytics.mjs',import.meta.url),'utf8');
 assert.match(js,/valid\?s.net\+previous.total.net:null/);assert.match(js,/valid\?s.invoices\+previous.invoices:null/);assert.match(js,/const previous=opts.actor\?null:currentStoreReport/);assert(!js.includes('valuation.value+previous.stock'));
});
