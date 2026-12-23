// Prices are integer thousandths of JOD; allocation must match exactly.
const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
export function allocateInvoiceDiscount(lines,discount) {
 if(!Array.isArray(lines)||lines.length<1||lines.length>3||!int(discount,1,1e9)||lines.some(x=>!int(x.qty,1,999)||!int(x.retailPrice,1,1e9)))throw Error('راجع اجمالي الخصم والكمية.');
 if(lines.length===3)return allocateThree(lines,discount);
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
// Enumerate bounded residue classes for the third unit discount. Within a class,
// the first two units' reachable sums form one contiguous arithmetic progression.
const gcd=(a,b)=>b?gcd(b,a%b):a;
const mod=(x,m)=>m===1?0:((x%m)+m)%m;
function allocateThree(lines,discount){
 const [a,b,c]=lines,A=a.retailPrice-1,B=b.retailPrice-1,C=c.retailPrice-1;
 const g=gcd(a.qty,b.qty),l=a.qty*b.qty/g,P=l/gcd(l,c.qty),am=a.qty/g,bm=b.qty/g;
 let inv=0;if(bm>1){for(let n=1;n<bm;n++)if((am*n)%bm===1){inv=n;break;}}
 const ideal=discount*c.retailPrice/(a.qty*a.retailPrice+b.qty*b.retailPrice+c.qty*c.retailPrice);
 let best=null,dist=Infinity;
 for(let r=0;r<P&&r<=C;r++){
  const D=discount-c.qty*r;if(D%g!==0)continue;
  const x0=mod((D/g)*inv,bm),y0=mod((D-a.qty*x0)/b.qty,am);
  const u=Math.floor((A-x0)/bm),v=Math.floor((B-y0)/am);
  if(u<0||v<0)continue;
  const lo=a.qty*x0+b.qty*y0,hi=lo+l*(u+v),step=c.qty*P;
  const kmin=Math.max(0,Math.ceil((D-hi)/step)),kmax=Math.min(Math.floor((C-r)/P),Math.floor((D-lo)/step));
  if(kmin>kmax)continue;
  const k=Math.max(kmin,Math.min(kmax,Math.round((ideal-r)/P))),x=r+P*k,delta=Math.abs(x-ideal);
  if(delta<dist){best=x;dist=delta;if(delta===0)break;}
 }
 if(best===null)throw Error('الخصم لا يقبل التوزيع بالضبط على الوحدات. عدل القيمة او اختر سعر كل صنف.');
 const rest=discount-c.qty*best,ab=rest===0?[{...a,unitPrice:a.retailPrice},{...b,unitPrice:b.retailPrice}]:allocateInvoiceDiscount([a,b],rest);
 return [...ab,{...c,unitPrice:c.retailPrice-best}];
}
export function quoteBasket(lines,{kind,allocation,customerId,reason,actor,at}) {
 if(!Array.isArray(lines)||lines.length<1||lines.length>3||new Set(lines.map(l=>l.sku)).size!==lines.length||lines.filter(l=>l.serial!==null).length>1)throw Error('حتى ثلاثة اصناف مختلفة وجهاز مسلسل واحد فقط.');
 if(lines.some(l=>typeof l.sku!=='string'||!int(l.qty,1,999)||!(l.serial===null||(typeof l.serial==='string'&&l.qty===1))||!int(l.retailPrice,1,1e9)||!int(l.unitPrice,1,l.retailPrice)||!int(l.taxBps,0,10000)))throw Error('راجع الاصناف والاسعار.');
 const discountMills=lines.reduce((n,l)=>n+(l.retailPrice-l.unitPrice)*l.qty,0);
 if(!int(discountMills,kind==='discount'?1:0,1e9)||!['discount','wholesale'].includes(kind)||!['invoice','item','wholesale'].includes(allocation)||((kind==='wholesale')!==(allocation==='wholesale'))||!(kind==='wholesale'?typeof customerId==='string'&&customerId:customerId===null)||typeof reason!=='string'||!reason.trim()||reason.length>300)throw Error('راجع نوع السعر والعميل والسبب.');
 return {version:lines.length===3?'basket-v2':'basket-v1',kind,allocation,a:lines[0],b:lines[1]??null,...(lines.length===3?{c:lines[2]}:{}),discountMills,customerId,reason:reason.trim(),actor,at,status:'pending',decidedBy:null,decidedAt:null,decisionReason:null};
}
export function quoteLines(q) { return q.version==='basket-v2'?[q.a,q.b,q.c]:q.version==='basket-v1'?[q.a,...(q.b?[q.b]:[])]:[{sku:q.sku,qty:q.qty,serial:null,retailPrice:q.retailPrice,unitPrice:q.unitPrice,taxBps:q.taxBps}]; }
