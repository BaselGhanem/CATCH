// Prices are integer thousandths of JOD; allocation must match exactly.
const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
export function allocateInvoiceDiscount(lines,discount) {
 if(!Array.isArray(lines)||lines.length<1||lines.length>2||!int(discount,1,1e9)||lines.some(x=>!int(x.qty,1,999)||!int(x.retailPrice,1,1e9)))throw Error('راجع اجمالي الخصم والكمية.');
 const a=lines[0],b=lines[1],maxA=a.retailPrice-1;
 if(!b){const x=discount/a.qty;if(!int(x,0,maxA))throw Error('الخصم لا يقبل التوزيع بالضبط على الوحدات. عدل القيمة او اختر سعر كل صنف.');return [{...a,unitPrice:a.retailPrice-x}];}
 const maxB=b.retailPrice-1,lo=Math.max(0,Math.ceil((discount-b.qty*maxB)/a.qty)),hi=Math.min(maxA,Math.floor(discount/a.qty));
 let first=null;
 for(let x=lo;x<=hi&&x<lo+b.qty;x++)if((discount-a.qty*x)%b.qty===0){first=x;break;}
 if(first===null)throw Error('الخصم لا يقبل التوزيع بالضبط على الوحدات. عدل القيمة او اختر سعر كل صنف.');
 let period=b.qty;for(let n=1;n<b.qty;n++)if((a.qty*n)%b.qty===0){period=n;break;}
 const ideal=discount*a.retailPrice/(a.qty*a.retailPrice+b.qty*b.retailPrice);
 const x=first+Math.max(0,Math.min(Math.floor((hi-first)/period),Math.round((ideal-first)/period)))*period;
 const y=(discount-a.qty*x)/b.qty;
 if(!int(y,0,maxB))throw Error('الخصم غير ممكن.');
 return [{...a,unitPrice:a.retailPrice-x},{...b,unitPrice:b.retailPrice-y}];
}
export function quoteBasket(lines,{kind,allocation,customerId,reason,actor,at}) {
 if(!Array.isArray(lines)||lines.length<1||lines.length>2||new Set(lines.map(l=>l.sku)).size!==lines.length||lines.filter(l=>l.serial!==null).length>1)throw Error('حتى صنفين مختلفين وجهاز مسلسل واحد فقط.');
 if(lines.some(l=>typeof l.sku!=='string'||!int(l.qty,1,999)||!(l.serial===null||(typeof l.serial==='string'&&l.qty===1))||!int(l.retailPrice,1,1e9)||!int(l.unitPrice,1,l.retailPrice)||!int(l.taxBps,0,10000)))throw Error('راجع الاصناف والاسعار.');
 const discountMills=lines.reduce((n,l)=>n+(l.retailPrice-l.unitPrice)*l.qty,0);
 if(!int(discountMills,kind==='discount'?1:0,1e9)||!['discount','wholesale'].includes(kind)||!['invoice','item','wholesale'].includes(allocation)||((kind==='wholesale')!==(allocation==='wholesale'))||!(kind==='wholesale'?typeof customerId==='string'&&customerId:customerId===null)||typeof reason!=='string'||!reason.trim()||reason.length>300)throw Error('راجع نوع السعر والعميل والسبب.');
 return {version:'basket-v1',kind,allocation,a:lines[0],b:lines[1]??null,discountMills,customerId,reason:reason.trim(),actor,at,status:'pending',decidedBy:null,decidedAt:null,decisionReason:null};
}
export function quoteLines(q) { return q.version==='basket-v1'?[q.a,...(q.b?[q.b]:[])]:[{sku:q.sku,qty:q.qty,serial:null,retailPrice:q.retailPrice,unitPrice:q.unitPrice,taxBps:q.taxBps}]; }
