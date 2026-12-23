import test from 'node:test';
import assert from 'node:assert/strict';
import {postedReturnReceipt,postedExchangeReversalReceipt,receiptPrintHtml,printReceiptDocument} from '../shared/receipt-print.mjs';
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
class Element {
 constructor(tag){this.tag=tag;this.className='';this.dir='';this.children=[];this.textContent='';}
 append(...n){this.children.push(...n);}
 matches(s){return s==='.ci-sheet'&&this.className==='ci-sheet'}
 get outerHTML(){let attrs=(this.className?' class="'+esc(this.className)+'"':'')+(this.dir?' dir="'+esc(this.dir)+'"':'')+(this.src?' src="'+esc(this.src)+'"':'')+(this.alt?' alt="'+esc(this.alt)+'"':'');return '<'+this.tag+attrs+'>'+esc(this.textContent)+this.children.map(x=>x.outerHTML).join('')+'</'+this.tag+'>'}
}
globalThis.document={createElement:t=>new Element(t)};
const at={toDate:()=>new Date('2026-12-23T10:30:00Z')};
const ret={format:'return-spark-v1',saleId:'invoice-1',saleNumber:77,sku:'SKU <script>alert(1)</script>',serial:'123456789',qty:2,condition:'sellable',total:12345,at};
const ex={format:'exchange-reversal-v1',intentId:'void-1',saleNumber:78,sku:'PHONE-A',serial:'352099001111111',inSku:'PHONE-B',inImei:'352099002222222',total:445000,tradeCredit:300000,tax:25000,paid:{cash:100000,card:45000,cliq:0},at};
test('return and reversal use exact values and escape identifiers, never imply actual refund',()=>{
 const r=postedReturnReceipt('main','return-1',ret).outerHTML;
 assert.match(r,/12\.345 JOD/);assert.match(r,/&lt;script&gt;/);assert.doesNotMatch(r,/<script>/);assert.match(r,/ليس اثبات رد مبلغ مالي/);
 assert.match(r,/catch-mobile-logo.jpeg/);assert.doesNotMatch(r,/>main</);
 const x=postedExchangeReversalReceipt('main','exchange-1',ex).outerHTML;
 assert.match(x,/445\.000 JOD/);assert.match(x,/25\.000 JOD/);assert.match(x,/300\.000 JOD/);assert.match(x,/145\.000 JOD/);assert.match(x,/اثبات الرد المالي منفصل/);
 assert.throws(()=>postedExchangeReversalReceipt('main','exchange-1',{...ex,total:444999}));assert.throws(()=>postedReturnReceipt('main','return-1',{...ret,total:-1}));assert.throws(()=>postedReturnReceipt('main','return-1',{...ret,qty:0}));
});
test('isolated print has only receipt, correct format/direction and safe title',()=>{
 const r=postedReturnReceipt('main','return-1',ret);
 let a=receiptPrintHtml(r,{format:'a4',title:'CATCH <test>',dir:'rtl',lang:'ar'});assert.match(a,/<html lang="ar" dir="rtl">/);assert.match(a,/CATCH &lt;test&gt;/);assert.match(a,/body class="ci-print"/);assert.doesNotMatch(a,/ci-thermal/);assert.doesNotMatch(a,/PRIVATE_WORKSPACE_SENTINEL/);
 let b=receiptPrintHtml(r,{format:'thermal',dir:'ltr',lang:'en'});assert.match(b,/<html lang="en" dir="ltr">/);assert.match(b,/ci-print ci-thermal/);assert.match(b,/@page\{size:auto;margin:3mm\}/);
 assert.throws(()=>receiptPrintHtml(r,{format:'invalid'})); assert.throws(()=>receiptPrintHtml(new Element('div')));
});
test('stale UI scope rejects print before frame creation',async()=>{
 const r=postedReturnReceipt('main','return-1',ret);await assert.rejects(printReceiptDocument(r,{current:()=>false}));
});
