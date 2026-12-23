import {registeredTax} from './tax-evidence.mjs';
import {targetResult} from './planning-model.mjs';
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_.-]{1,110}$/.test(x)&&!['.','..'].includes(x);
const int=Number.isSafeInteger;
export function productTargetValues(sales,units){
 if((sales==null&&units==null)||(sales!=null&&(!int(sales)||sales<0||sales>1e9))||(units!=null&&(!int(units)||units<0||units>1e6)))throw Error('ادخل هدف قيمة او كمية صحيحا؛ الحقل الفارغ ليس صفرا');
 return {sales,units};
}
export function productKey(sku,month){
 if(!id(sku)||!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month))throw Error('معرف الصنف او الشهر غير صالح');
 return 'sku_'+sku+'_'+month;
}
export function productActuals(data,range){
 if(!data||!range?.to||!Array.isArray(data.sales)||!Array.isArray(data.returns)||!(data.originals instanceof Map)||!Array.isArray(data.exchange?.reversals)||!Array.isArray(data.exchange?.issues))return null;
 // Reuse validated per-line tax evidence and recorded exchange reversals; actual ex-tax.
 const tax=registeredTax(data.sales,data.returns,data.originals,data.exchange.reversals,data.exchange.issues);
 if(tax.issues.length)return null;
 const seen=new Set(),m=new Map();
 for(const r of tax.rows){
  const key=JSON.stringify([r.kind,r.id,r.sku]);
  if(seen.has(key)||!id(r.sku)||!r.date||r.date<range.from||r.date>range.to||!int(r.base)||!int(r.qty))return null;
  seen.add(key);const a=m.get(r.sku)??{sales:0,units:0};a.sales+=r.base;a.units+=r.qty;if(!int(a.sales)||!int(a.units))return null;m.set(r.sku,a);
 }
 return m;
}
export function productRows(heads,actual,catalog=[]){
 const names=new Map(catalog.map(p=>[p.id,p.name??p.id]));
 const targets=new Map(heads.filter(x=>x.kind==='product').map(x=>[x.sku,x]));
 const ids=new Set([...targets.keys(),...(actual?.keys()??[]),...catalog.filter(p=>p.active!==false).map(p=>p.id)]);
 return [...ids].map(sku=>{
  const h=targets.get(sku),a=actual===null?null:actual.get(sku)??{sales:0,units:0};
  const target=h?.values??{sales:null,units:null};
  return {sku,name:names.get(sku)??sku,version:h?.version??null,metrics:['sales','units'].map(k=>({metric:k,target:target[k]??null,actual:a?.[k]??null,...targetResult(a?.[k],target[k])}))};
 }).sort((a,b)=>a.name.localeCompare(b.name,'ar'));
}
