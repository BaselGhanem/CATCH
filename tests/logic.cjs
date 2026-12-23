const assert=require('node:assert/strict'), vm=require('node:vm'),fs=require('node:fs'),crypto=require('node:crypto');
const values=new Map(), nodes=new Map();
const element=id=>{if(!nodes.has(id))nodes.set(id,{id,innerHTML:'',textContent:'',value:'',dataset:{},classList:{add(){},remove(){},toggle(){},contains(){return false}},querySelectorAll(){return []},querySelector(){return null},addEventListener(){},setAttribute(){},replaceChildren(){},elements:{saleId:{}},showModal(){},close(){},focus(){},setSelectionRange(){}});return nodes.get(id)};
const ctx={console,crypto,structuredClone,Date,Math,Intl,setTimeout:()=>0,clearTimeout(){},localStorage:{getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)},document:{getElementById:element,documentElement:{dataset:{}},querySelector:element,addEventListener(){}},location:{hash:''},window:{addEventListener(){}},confirm:()=>true};
vm.createContext(ctx);vm.runInContext(fs.readFileSync('app.js','utf8'),ctx);
const run=s=>vm.runInContext(s,ctx);
// Explicit fixture and in-memory async adapter for authenticated owner store.
// Production Firebase and browser-local data are never touched.
(async()=>{
run(`db=blank();db.products=[{id:'a',name:'Cable',sku:'A',category:'اكسسوارات',qty:24,cost:2,sell:5,min:2},{id:'b',name:'Case',sku:'B',category:'اكسسوارات',qty:3,cost:1,sell:2,min:1},{id:'c',name:'Part',sku:'C',category:'قطع غيار',qty:3,cost:22,sell:40,min:1}]; cloud={uid:'fixture-owner',async modify(fn){const state=structuredClone(db),result=fn(state);return {state,result};}}`);
assert.equal(run('db.products.length'),3);
await run(`transact('sale test',d=>{const p=d.products[0];stock(d,p.id,-2,'INV-00001','بيع');d.sales.push({id:'s',ref:'INV-00001',date:date(),total:10,cost:4,paid:10,subtotal:10,discount:0,items:[{id:p.id,name:p.name,qty:2,unit:5,cost:2,returned:0}]});payment(d,'قبض','INV-00001',10,'cash','test')})`);
assert.equal(run('db.products[0].qty'),22);
await assert.rejects(()=>run(`transact('invalid',d=>stock(d,d.products[0].id,-999,'x','x'))`),/الكمية غير كافية/);
assert.equal(run('db.products[0].qty'),22);
await run(`transact('partial return',d=>{const p=d.products[0];stock(d,p.id,1,'RET-00001','مرتجع');d.returns.push({date:date(),total:5,costRestored:2});d.sales[0].items[0].returned=1})`);
await run(`transact('repair',d=>{const p=d.products[2];stock(d,p.id,-1,'REP-00001','صيانة');d.repairs.push({invoiced:true,invoiceDate:date(),total:50,partsCost:22,history:[],status:'جاهز للتسليم',parts:[]})})`);
await run(`transact('expense',d=>d.expenses.push({date:date(),amount:2}))`);
assert.equal(run('stats(date()).net'),29);
for(const p of ['products','sales','purchases','returns','repairs','warranties','customers','suppliers','movements','finance','reports','audit','settings','dashboard'])run(`go('${p}')`);
assert.equal(run('next(blank(),"INV")'),'INV-00001');console.log('PASS: stock validation, failed mutation rollback, partial return balance, repair part cost, operating profit, view rendering');
await run(`transact('serialized receipt',d=>{const p={id:'phone',name:'Phone',sku:'PHONE',category:'موبايل جديد',cost:100,sell:160,min:0,qty:0,trackSerial:true};d.products.push(p);serialReceipt(d,p,['111111111111111','222222222222222'],2,100,'PUR-00002');stock(d,p.id,2,'PUR-00002','شراء');recalcSerial(p)})`);
assert.equal(run("find(db,'products','phone').qty"),2);
await assert.rejects(()=>run(`transact('duplicate',d=>serialReceipt(d,find(d,'products','phone'),['111111111111111'],1,100,'P'))`),/مسجل سابقا/);
await run(`transact('serialized sale',d=>{const p=find(d,'products','phone');const units=serialSale(p,['111111111111111'],1,'INV-00002');stock(d,p.id,-1,'INV-00002','بيع');recalcSerial(p);need(units[0].cost===100,'cost')})`);
assert.equal(run("find(db,'products','phone').units[0].status"),'مباع');
await assert.rejects(()=>run(`transact('duplicate sale',d=>serialSale(find(d,'products','phone'),['111111111111111'],1,'INV-00003'))`),/غير متوفر/);
assert.equal(run("find(db,'products','phone').qty"),1);
assert.equal(run("stockValue(find(db,'products','phone'))"),100);
assert.throws(()=>run('serialList("ABCDEF ABCDEF")'),/مكررة/);
console.log('PASS: serialized receipt, duplicate prevention, sale status, tracked inventory value');

})().catch(e=>{console.error(e);process.exitCode=1;});
