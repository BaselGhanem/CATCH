import {test} from 'node:test';import assert from 'node:assert/strict';
import {allocateInvoiceDiscount,quoteBasket,quoteLines} from '../pos/quote-model.mjs';
import {saleLines} from '../analytics/model.mjs';
import {project} from '../finance/model.mjs';
test('three-line integer discount allocation matches all possible tiny cases',()=>{
 for(let a=1;a<=5;a++)for(let b=1;b<=5;b++)for(let c=1;c<=5;c++){
  const lines=[{qty:a,retailPrice:4},{qty:b,retailPrice:3},{qty:c,retailPrice:5}],possible=new Set();
  for(let x=0;x<=3;x++)for(let y=0;y<=2;y++)for(let z=0;z<=4;z++)possible.add(a*x+b*y+c*z);
  for(let d=1;d<=a*3+b*2+c*4;d++){
   if(!possible.has(d)){assert.throws(()=>allocateInvoiceDiscount(lines,d));continue;}
   const out=allocateInvoiceDiscount(lines,d);
   assert.equal(out.reduce((n,l)=>n+l.qty*(l.retailPrice-l.unitPrice),0),d);
   assert.ok(out.every(l=>l.unitPrice>0&&l.unitPrice<=l.retailPrice));
  }
 }
});
test('new quote and single 3-line receipt preserve all line values/margins',()=>{
 const lines=[{sku:'A',qty:1,serial:null,retailPrice:1200,unitPrice:1000,taxBps:1000},{sku:'B',qty:2,serial:null,retailPrice:1000,unitPrice:800,taxBps:1000},{sku:'C',qty:1,serial:'IMEI',retailPrice:4000,unitPrice:3500,taxBps:1000}];
 const q=quoteBasket(lines,{kind:'discount',allocation:'invoice',customerId:null,reason:'approved',actor:'user',at:'now'});assert.equal(q.version,'basket-v2');assert.equal(q.discountMills,1100);assert.equal(quoteLines(q).length,3);
 const ps=lines.map(l=>{const tax=l.qty*l.unitPrice/10;return {sku:l.sku,qty:l.qty,serial:l.serial,costVersion:l.sku,unitPrice:l.unitPrice,tax,total:l.qty*l.unitPrice+tax};});
 const total=ps.reduce((n,l)=>n+l.total,0),s={id:'one',number:1,format:'spark-v3',at:new Date('2026-12-23T12:00Z'),a:ps[0],b:ps[1],c:ps[2],total,paid:{cash:total,card:0,cliq:0}},costs=new Map([['A',{productId:'A',serial:null,costFils:500}],['B',{productId:'B',serial:null,costFils:400}],['C',{productId:'C',serial:'IMEI',costFils:2500}]]);
 assert.equal(saleLines(s).length,3);const f=project({sales:[s],costs,costAllowed:true});assert.equal(f.summary.net,6100);assert.equal(f.summary.gross,2300);assert.equal(f.issues.length,0);
});
