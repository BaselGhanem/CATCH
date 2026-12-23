import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require('playwright-core');
const root=fileURLToPath(new URL('../',import.meta.url));
test('localized receipt-only print fixtures are readable at A4/80mm and mobile without content clipping',async()=>{
 const types={'.mjs':'text/javascript','.css':'text/css','.html':'text/html','.jpeg':'image/jpeg'};
 const server=createServer(async(req,res)=>{
  try{const u=new URL(req.url,'http://localhost'),p=u.pathname;
   if(p==='/'){res.setHeader('content-type','text/html');res.end('<!doctype html><html lang="ar" dir="rtl"><body>PRIVATE_WORKSPACE_SENTINEL</body></html>');return;}
   if(!['/shared/receipt-print.mjs','/invoice.css','/assets/catch-mobile-logo.jpeg'].includes(p))throw Error('fixture only');
   res.setHeader('content-type',types[p.slice(p.lastIndexOf('.'))]);res.end(await readFile(join(root,p)));
  }catch{res.statusCode=404;res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:375,height:800}});
  await page.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
  await page.goto(base);
  const htmls=await page.evaluate(async()=>{const m=await import('/shared/receipt-print.mjs'),at={toDate:()=>new Date('2026-12-23T10:30:00Z')};
    const r=m.postedReturnReceipt('main','return-test-1',{format:'return-spark-v1',saleId:'invoice-test-1',saleNumber:77,sku:'SKU-with-long-identifier-0123456789',serial:'123456789123456789',qty:2,condition:'sellable',total:12345,at});
    const x=m.postedExchangeReversalReceipt('main','exchange-test-1',{format:'exchange-reversal-v1',intentId:'void-test-1',saleNumber:78,sku:'PHONE-A',serial:'352099001111111',inSku:'PHONE-B',inImei:'352099002222222',total:445000,tradeCredit:300000,tax:25000,paid:{cash:100000,card:45000,cliq:0},at});
    const s=document.createElement('article');s.className='ci-sheet';s.dir='rtl';
    s.innerHTML='<div class="ci-head"><div class="ci-ident"><strong class="ci-name">CATCH MOBILE</strong></div><div class="ci-doc"><h2>فاتورة بيع</h2><span class="ci-ref">#79</span></div></div><div class="ci-main"><dl class="ci-meta"><div><dt>Reference</dt><dd>invoice-with-long-reference-123456789</dd></div><div><dt>التاريخ</dt><dd>23-12-2026</dd></div></dl><div class="ci-table-wrap"><table class="ci-table"><thead><tr><th>الصنف</th><th>الكمية</th><th>سعر الوحدة</th><th>الضريبة</th><th>الاجمالي</th></tr></thead><tbody><tr><td><strong class="ci-item">اسم صنف طويل جدا Long SKU name</strong><small class="ci-sub">IMEI 352099003333333</small></td><td class="ci-num">1</td><td class="ci-num">1234.567 JOD</td><td class="ci-num">0.000 JOD</td><td class="ci-num">1234.567 JOD</td></tr><tr><td>ACCESSORY-B</td><td class="ci-num">2</td><td class="ci-num">9.999 JOD</td><td class="ci-num">0.000 JOD</td><td class="ci-num">19.998 JOD</td></tr><tr><td>ACCESSORY-C</td><td class="ci-num">1</td><td class="ci-num">1.000 JOD</td><td class="ci-num">0.000 JOD</td><td class="ci-num">1.000 JOD</td></tr></tbody></table></div><div class="ci-bottom"><div class="ci-status"><p>Internal sales receipt</p></div><dl class="ci-sums"><div class="ci-grand"><dt>الاجمالي</dt><dd>1255.565 JOD</dd></div></dl></div></div>';
    const logo=document.createElement('img');logo.className='ci-receipt-logo';logo.alt='CATCH Mobile';logo.src=new URL('/assets/catch-mobile-logo.jpeg',location.href).href;s.querySelector('.ci-ident').prepend(logo);
    const values=[];for(const [name,node,expected] of [['return',r,'12.345 JOD'],['exchange',x,'145.000 JOD'],['sale',s,'1255.565 JOD']])for(const format of ['a4','thermal'])values.push({name,format,expected,html:m.receiptPrintHtml(node,{format,title:name,dir:'rtl'})});
    const en=s.cloneNode(true);en.dir='ltr';values.push({name:'english',format:'thermal',expected:'1255.565 JOD',html:m.receiptPrintHtml(en,{format:'thermal',title:'English',lang:'en',dir:'ltr'})});
    let rejected=false;try{m.postedExchangeReversalReceipt('main','bad',{format:'exchange-reversal-v1'});}catch{rejected=true;}return {values,rejected};
  });
  assert(htmls.rejected);
  for(const fixture of htmls.values){
   await page.setContent(fixture.html,{waitUntil:'networkidle'});await page.emulateMedia({media:'print'});
   const width=fixture.format==='thermal'?302:794;await page.setViewportSize({width,height:1123});
   const dims=await page.evaluate(()=>{const a=document.querySelector('.ci-sheet'),wrap=a.querySelector('.ci-table-wrap');const logo=a.querySelector('.ci-receipt-logo');return {logoLoaded:!!(logo?.complete&&logo.naturalWidth>0),text:a.textContent,dir:getComputedStyle(a).direction,rect:a.getBoundingClientRect().width,w:document.documentElement.clientWidth,table:wrap?wrap.scrollWidth-wrap.clientWidth:0,overflow:a.scrollWidth-a.clientWidth};});
   assert(dims.logoLoaded,fixture.name+' actual brand image loaded');
   assert(dims.text.includes(fixture.expected),fixture.name+' exact source amount');
   assert(!dims.text.includes('PRIVATE_WORKSPACE_SENTINEL'));
   assert.equal(dims.dir,fixture.name==='english'?'ltr':'rtl');
   assert(dims.rect<=width+1&&dims.table<=1&&dims.overflow<=1,JSON.stringify({fixture:fixture.name,format:fixture.format,dims}));
   const pdf=await page.pdf({width:fixture.format==='thermal'?'80mm':'210mm',height:fixture.format==='thermal'?'275mm':'297mm',printBackground:true,preferCSSPageSize:true});
   assert(pdf.length>1000);
   if(process.env.CATCH_PRINT_ARTIFACTS){const {mkdir,writeFile}=await import('node:fs/promises');await mkdir(process.env.CATCH_PRINT_ARTIFACTS,{recursive:true});await writeFile(join(process.env.CATCH_PRINT_ARTIFACTS,fixture.name+'-'+fixture.format+'.pdf'),pdf);}
  }
 }finally{await browser?.close();server.close();}
});
