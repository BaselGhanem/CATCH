import {test} from 'node:test';
import assert from 'node:assert/strict';
import {exactDevices,isExactExchange} from './exchange-reversal.mjs';
const stamp=n=>({isEqual:x=>x.n===n,n});
const s={format:'spark-exchange-v1',qty:1,sku:'out',serial:'o',inSku:'in',inImei:'i',costVersion:'cost',total:100,tax:0,tradeCredit:70,paid:{cash:10,card:10,cliq:10},at:stamp(1)};
const di={productId:'in',exchangeId:'x',costVersion:'x',status:'متوفر',lastExchangeId:'x',updatedAt:stamp(1)},dout={productId:'out',saleId:'x',costVersion:'cost',status:'مباع',lastExchangeId:'x',updatedAt:stamp(1)};
test('original tender and actual matching device evidence',()=>{assert.equal(isExactExchange(s),true);assert.equal(exactDevices(s,'x',di,dout),true);assert.equal(isExactExchange({...s,paid:{cash:11,card:10,cliq:10}}),false);});
test('resold or otherwise moved device cannot be reversed even if now available',()=>{assert.equal(exactDevices(s,'x',{...di,updatedAt:stamp(2)},dout),false);assert.equal(exactDevices(s,'x',di,{...dout,saleId:'other'}),false);assert.equal(exactDevices(s,'x',{...di,status:'مباع'},dout),false);});
