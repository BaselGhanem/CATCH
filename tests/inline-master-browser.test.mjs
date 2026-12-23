import {mkdtempSync,writeFileSync,readFileSync,rmSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
// Test actual UI and store module with mocked Firestore transport, no live records.
const dir=mkdtempSync(join(tmpdir(),'catch-inline-ui-'));
try{
 const source=readFileSync(new URL('../shared/inline-master.mjs',import.meta.url),'utf8').replace(/https:\/\/www\.gstatic\.com\/firebasejs\/[^']+/, './fixture-sdk.mjs');
 writeFileSync(join(dir,'inline-master.mjs'),source);copyFileSync(new URL('../shared/inline-master-store.mjs',import.meta.url),join(dir,'inline-master-store.mjs'));copyFileSync(new URL('../shared/customer-google-email.mjs',import.meta.url),join(dir,'customer-google-email.mjs'));
 writeFileSync(join(dir,'fixture-sdk.mjs'),`
 export const doc=(db,...p)=>({db,path:p.join('/')});
 const snap=(p)=>({exists:()=>p.db.has(p.path),data:()=>p.db.get(p.path)});
 export const getDocFromServer=async p=>snap(p),serverTimestamp=()=>new Date();
 export async function runTransaction(db,fn){const writes=[];await fn({get:async p=>snap(p),set:(p,v)=>writes.push([p.path,v])});writes.forEach(([p,v])=>db.set(p,v));}
 `);
 writeFileSync(join(dir,'index.html'),`<!doctype html><meta charset=utf-8><body>
 <form id="credit"><label>Customer<input id="customer"></label><input id="downpayment" value="150.000"></form>
 <form id="procure"><label>Supplier<input id="supplier"></label><input id="quantity" value="12"></form>
 <form id="stock"><label>Item<select id="item"><option value="">Choose</option></select></label><input id="cost" value="36.900"></form>
 <form id="repair"><label>Customer<input id="repair-customer"></label><textarea id="issue">Screen not turning on</textarea></form>
 <strong id="result">PENDING</strong>
 <script type="module">
 import {mountInlineMaster} from './inline-master.mjs';const db=new Map(),member={role:'owner',active:true},context=()=>({uid:'owner',member,branch:'main',pricing:'independent'});
 const by=id=>document.getElementById(id),delay=()=>new Promise(r=>setTimeout(r,30));
 const defs=[['customer','customer',{displayName:'New customer',mobile:'0791234567'}],['supplier','supplier',{displayName:'New supplier',mobile:'0791234567'}],['item','item',{sku:'NEW-01',name:'New item',barcode:'',cost:'12.000',price:'20.000',tax:'16'}],['repair-customer','customer',{displayName:'Repair customer',mobile:'0791234567'}]];
 try{
 for(const [id,kind,values] of defs){
  const field=by(id);mountInlineMaster({db,field,kind,context});field.closest('label').nextElementSibling.querySelectorAll('button')[1].click();
  const dialog=document.querySelector('dialog[open]'),f=dialog.querySelector('form');for(const [name,value] of Object.entries(values))f.elements[name].value=value;
  f.requestSubmit();await delay();if(!field.value)throw Error('not selected '+id);
  if(field.value==='NEW-01'&&db.get('erp/catchmobile/branches/main/inventory/NEW-01').qty!==0)throw Error('fake stock');
 }
 if(by('downpayment').value!=='150.000'||by('quantity').value!=='12'||by('cost').value!=='36.900'||by('issue').value!=='Screen not turning on')throw Error('originating form value lost');
 const field=by('customer'),old=field.value;field.closest('label').nextElementSibling.querySelectorAll('button')[1].click();document.querySelector('dialog[open]').close();await delay();if(field.value!==old)throw Error('cancel changed existing selection');
 by('result').textContent='INLINE_MASTER_PASS';
 }catch(e){by('result').textContent='INLINE_MASTER_FAIL '+e.message;}
 </script></body>`);
 let stdout;
 try{stdout=execFileSync(process.env.CHROMIUM||'chromium',['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--allow-file-access-from-files','--virtual-time-budget=4000','--dump-dom',pathToFileURL(join(dir,'index.html')).href],{encoding:'utf8',stdio:['ignore','pipe','ignore'],timeout:30000});}
 catch(e){
  // Cloud may lack the Chromium executable; run the identical fixture in a DOM implementation.
  const {JSDOM}=await import(process.env.CATCH_JSDOM?pathToFileURL(process.env.CATCH_JSDOM).href:'jsdom');
  const dom=new JSDOM(readFileSync(join(dir,'index.html'),'utf8'),{url:'https://inline-test.invalid'});
  for(const k of ['document','Option','FormData','Event'])globalThis[k]=dom.window[k];
  dom.window.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};
  dom.window.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');this.dispatchEvent(new dom.window.Event('close'));};
  const script=dom.window.document.querySelector('script[type=module]').textContent;
  writeFileSync(join(dir,'fixture.mjs'),script);await import(pathToFileURL(join(dir,'fixture.mjs')).href);
  stdout=dom.serialize();console.log('Chromium unavailable; DOM fallback used');
  dom.window.close();
 }
 assert.match(stdout,/<strong id="result">INLINE_MASTER_PASS<\/strong>/);
 console.log('Inline modal selection, cancellation and unchanged sale/procurement/stock/repair form inputs verified');
}finally{rmSync(dir,{recursive:true,force:true});}
