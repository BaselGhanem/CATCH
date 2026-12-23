// Wholesale rate is a quote suggestion only, never a direct POS posting authority.
const money=x=>Number.isSafeInteger(x)&&x>=0&&x<=1e9;
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(x)&&x!=='.'&&x!=='..';
export function matchingWholesaleRate(rate,product){
 return !!rate&&!!product&&rate.active===true&&rate.sku===product.id&&money(rate.unitPrice)&&rate.unitPrice>0
  && rate.unitPrice<=product.price&&rate.retailPrice===product.price&&rate.taxBps===product.taxBps
  && (product.trackSerial?rate.costVersion===null:rate.costVersion===product.costVersion);
}
export function wholesaleVersion({product,sku,version,unitPrice,active,actor,at}){
 if(!id(sku)||!id(version)||typeof actor!=='string'||!actor)throw Error('راجع معرف الصنف والنسخة.');
 if(active===false)return {sku,version,unitPrice:0,retailPrice:0,taxBps:0,costVersion:null,active:false,actor,at};
 if(!product||product.id!==sku||!money(product.price)||!money(unitPrice)||unitPrice<=0||unitPrice>product.price
  ||!Number.isInteger(product.taxBps)||product.taxBps<0||product.taxBps>10000||(!product.trackSerial&&!id(product.costVersion)))throw Error('راجع سعر التجزئة والضريبة والتكلفة الحالية للصنف.');
 return {sku,version,unitPrice,retailPrice:product.price,taxBps:product.taxBps,costVersion:product.trackSerial?null:product.costVersion,active:true,actor,at};
}
