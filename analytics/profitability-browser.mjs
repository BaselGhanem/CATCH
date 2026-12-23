import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url), {chromium}=require('playwright-core');
test('profitability RTL/LTR renders signed bars, missing cost, responsive layout and local Excel',async()=>{
 const allowed=new Set(['/analytics/profitability-ui.mjs','/analytics/analytics.css','/exports/xlsx.mjs','/exports/fflate.mjs']);
 const server=createServer(async(req,res)=>{const p=new URL(req.url,'http://localhost').pathname;try{
 if(p==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html dir="rtl" lang="ar"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/analytics/analytics.css"></head><body><main class="app"><section class="panel"><button id="export-profitability">Excel</button><div id="profitability-content"></div></section></main></body></html>');return;}
 if(!allowed.has(p))throw Error('not fixture');res.setHeader('Content-Type',p.endsWith('.css')?'text/css':'text/javascript');res.end(await readFile(new URL('..'+p,import.meta.url)));}catch{res.statusCode=404;res.end();}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true});await page.goto('http://127.0.0.1:'+server.address().port);
 await page.evaluate(async()=>{const {renderProfitability}=await import('/analytics/profitability-ui.mjs');const row={branch:'Shop',sku:'A',name:'صنف تجريبي كبير',sales:2000,returns:1000,net:1000,cogs:400,profit:600,margin:.6,damaged:0,unknownCost:0};const loss={...row,sku:'B',name:'خسارة',profit:-500,margin:-.5};const unknown={...row,sku:'C',name:'تكلفة غير متوفرة',profit:null,cogs:null,margin:null,unknownCost:1};window.runProfit=(locale='ar',complete=true)=>{document.documentElement.dir=locale==='ar'?'rtl':'ltr';renderProfitability({complete,rows:[row,loss,unknown],totals:{...row,profit:null,cogs:null,margin:null,unknownCost:1}},{ar:(a,b)=>locale==='ar'?a:b,num:x=>String(x),money:x=>(x/1000).toFixed(3)+' JOD',absent:()=>locale==='ar'?'غير متاح':'Unavailable',opts:{from:'2026-12-01',to:'2026-12-23'},locale});};window.runProfit();});
 assert.equal(await page.locator('.profit-fill').count(),2);assert.equal(await page.locator('.profit-loss').count(),1);assert.match(await page.locator('#profitability-content').innerText(),/غير متاح/);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#export-profitability').click()]);assert(download.suggestedFilename().endsWith('.xlsx'));const f=await download.path();assert((await readFile(f)).subarray(0,2).equals(Buffer.from('PK')));
 await page.setViewportSize({width:1280,height:800});await page.evaluate(()=>window.runProfit('en',false));assert.equal(await page.locator('#export-profitability').isDisabled(),true);assert.match(await page.locator('#profitability-content').innerText(),/Incomplete source/);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
});

test('verified archived owner invoice copy renders whole stored record, search, and scoped print',async()=>{
 const allowed=new Set(['/analytics/current-store-model.mjs','/analytics/current-store-ui.mjs','/analytics/analytics.css','/exports/xlsx.mjs','/exports/fflate.mjs','/assets/catch-mobile-logo.jpeg']);
 const server=createServer(async(req,res)=>{const p=new URL(req.url,'http://localhost').pathname;try{
 if(p==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html lang="ar" dir="rtl"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/analytics/analytics.css"></head><body><main class="app"><button id="export-current-store">Excel</button><div id="current-store-content"></div></main></body></html>');return;}
 if(!allowed.has(p))throw Error('not fixture');
 res.setHeader('Content-Type',p.endsWith('.css')?'text/css':p.endsWith('.jpeg')?'image/jpeg':'text/javascript');res.end(await readFile(new URL('..'+p,import.meta.url)));
 }catch{res.statusCode=404;res.end();}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:390,height:844}});await page.goto('http://127.0.0.1:'+server.address().port);
 await page.evaluate(async()=>{const {currentStoreReport}=await import('/analytics/current-store-model.mjs');const {renderCurrentStore}=await import('/analytics/current-store-ui.mjs');const p={id:'p',name:'منتج تجريبي',qty:2,cost:10};const q={id:'q',name:'صنف ثاني',qty:3,cost:8};const sale={id:'s',ref:'INV-123',date:'2026-12-10',subtotal:100,discount:10,total:90,cost:18,paid:90,method:'cash',items:[{id:'p',name:p.name,qty:1,unit:60,cost:10},{id:'q',name:q.name,qty:1,unit:40,cost:8}]};const state={version:1,products:[p,q],sales:[sale],returns:[]};const opts={from:'2026-12-01',to:'2026-12-23',sku:'q'};window.drawHistory=(archived=true,locale='ar')=>{renderCurrentStore(currentStoreReport(state,opts),{ar:(a,b)=>locale==='ar'?a:b,num:String,money:x=>(x/1000).toFixed(3)+' JOD',absent:()=>locale==='ar'?'غير متاح':'Unavailable',opts,locale,archived});};window.drawHistory();window.print=()=>{window.wasPrint={scope:document.body.classList.contains('archive-invoice-printing'),text:document.querySelector('.archive-print-sheet')?.innerText??''};};});
 assert.equal(await page.locator('.archive-invoice-row').count(),1);assert.match(await page.locator('.archive-invoice-detail').innerText(),/INV-123/);assert.match(await page.locator('.archive-invoice-detail').innerText(),/منتج تجريبي/);assert.match(await page.locator('.archive-invoice-detail').innerText(),/90.000 JOD/);
 await page.getByRole('searchbox').fill('no match');assert.equal(await page.locator('.archive-invoice-row').count(),0);
 await page.getByRole('searchbox').fill('INV-123');await page.getByRole('button',{name:'طباعة النسخة / PDF'}).click();
 const printed=await page.evaluate(()=>window.wasPrint);assert.equal(printed.scope,true);assert.match(printed.text,/INV-123/);assert.equal(await page.locator('.archive-print-sheet').count(),0);assert.equal(await page.locator('body.archive-invoice-printing').count(),0);
 await page.evaluate(()=>window.drawHistory(false));assert.equal(await page.locator('.archive-invoice-panel').count(),0);
 await page.setViewportSize({width:1280,height:800});await page.evaluate(()=>window.drawHistory(true,'en'));assert.match(await page.locator('.archive-invoice-detail').innerText(),/Not a tax invoice/);
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
});
