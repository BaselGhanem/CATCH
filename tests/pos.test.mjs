import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applySale,quote} from '../pos/register.mjs';
const line=(productId,quantity=1,serials=[],discount=0)=>({productId,quantity,serials,discount});
const pay=(method,amount)=>({method,amount});
const cart=(lines,payments=[],other={})=>({lines,payments,discount:0,credit:false,...other});

test('pays cash and updates exactly that product once',()=>{
 const s=initialState(), c=cart([line('cable',2)],[pay('cash',7000)]);
 const a=applySale(s,'sale1',c);
 assert.equal(a.sale.number,'DEMO-00001');
 assert.equal(a.sale.total,7000);
 assert.equal(a.state.products.find(p=>p.id==='cable').stock,22);
 assert.equal(s.products.find(p=>p.id==='cable').stock,24);
 assert.equal(applySale(a.state,'sale1',c).state,a.state);
 assert.throws(()=>applySale(a.state,'sale1',cart([line('case')],[pay('cash',5500)])),/مختلفة/);
});
test('split payment, discount, and open balance reconcile in fils',()=>{
 const c=cart([line('cable',2,[],1),line('case')],[pay('cash',4000),pay('cliq',5000)],{credit:true,customer:'عميل تجريبي',discount:1});
 const {sale}=applySale(initialState(),'mixed',c);
 assert.equal(sale.subtotal,12500);
 assert.equal(sale.discount,2);
 assert.equal(sale.total,12498);
 assert.equal(sale.balance,3498);
 assert.equal(sale.items.reduce((n,i)=>n+i.total,0),sale.total);
 assert.equal(sale.items.reduce((n,i)=>n+i.discount,0),sale.discount);
});
test('declines stock shortage, duplicate product and sales below cost',()=>{
 const s=initialState();
 assert.throws(()=>quote(s.products,cart([line('cable',25)])),/الرصيد/);
 assert.throws(()=>quote(s.products,cart([line('cable'),line('cable')])),/سطر واحد/);
 assert.throws(()=>applySale(s,'loss',cart([line('cable',1,[],1800)],[pay('cash',1700)])),/التكلفة/);
});
test('requires exact unique available device serials and removes only the sold serial',()=>{
 const s=initialState();
 assert.throws(()=>quote(s.products,cart([line('phone',2,['DEMO-IMEI-01','DEMO-IMEI-01'])])),/تسلسلية/);
 const c=cart([line('phone',1,['DEMO-IMEI-02'])],[pay('card',125000)]);
 const a=applySale(s,'phone1',c);
 const p=a.state.products.find(x=>x.id==='phone');
 assert.deepEqual(p.serials,['DEMO-IMEI-01','DEMO-IMEI-03']);
 assert.equal(p.stock,2);
 assert.throws(()=>applySale(a.state,'phone2',c),/تسلسلية/);
});
test('requires buyer for credit, rejects overpay and non-integer inputs',()=>{
 const s=initialState();
 assert.throws(()=>applySale(s,'debt',cart([line('case')],[],{credit:true})),/العميل/);
 assert.throws(()=>applySale(s,'over',cart([line('case')],[pay('cash',5600)])),/اعلى/);
 assert.throws(()=>quote(s.products,cart([line('case')],[pay('cash',0.5)])),/المبلغ/);
});
test('services do not touch stock and successful sale removes its draft',()=>{
 const s=initialState(), c=cart([line('repair')],[pay('cash',5000)]);
 s.drafts=[{id:'held',cart:c}];
 const {state}=applySale(s,'held',c);
 assert.deepEqual(state.drafts,[]);
 assert.deepEqual(state.products,s.products);
});
