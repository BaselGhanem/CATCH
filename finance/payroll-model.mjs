const n=v=>Number.isSafeInteger(v)&&v>=0&&v<=1000000000;
const require=(ok,m)=>{if(!ok)throw Error(m);};
export const validMonth=m=>typeof m==='string'&&/^20\d{2}-(0[1-9]|1[0-2])$/.test(m);
export function payrollMath(c){
 const {base,rateBps,jobRate,mode,salesBasis,jobs,allowance,deduction,social,tax}=c;
 require(['none','sales','repair'].includes(mode)&&[base,jobRate,salesBasis,jobs,allowance,deduction,social,tax].every(n)&&Number.isInteger(rateBps)&&rateBps>=0&&rateBps<=10000&&jobs<=10000,'راجع المدخلات والقيم');
 require((mode==='sales'||salesBasis===0)&&(mode==='repair'||jobs===0),'اساس العمولة غير صحيح');
 const commission=mode==='sales'?Math.floor((salesBasis*rateBps+5000)/10000):mode==='repair'?jobs*jobRate:0;
 const gross=base+allowance+commission,net=gross-deduction-social-tax;
 require([commission,gross,net].every(n),'الخصومات اعلى من الاستحقاق او المبلغ خارج النطاق');
 return {commission,gross,net};
}
function lines(s){
 const l=s.format==='spark-v3'?[s.a,s.b,s.c]:s.format==='spark-v2'?[s.a,s.b]:['spark-v1','spark-credit-v1','spark-exchange-v1'].includes(s.format)?[s]:null;
 require(l&&l.every(x=>x&&typeof x.sku==='string'&&Number.isSafeInteger(x.qty)&&x.qty>0&&n(x.unitPrice)&&n(x.tax)&&n(x.total)&&x.total===x.qty*x.unitPrice+x.tax)&&l.reduce((a,x)=>a+x.total,0)===s.total,'فاتورة غير مطابقة');
 return l;
}
export function salesCommissionBasis(uid,sales,returns,originals){
 let sold=0,returned=0,invoiceCount=0,returnCount=0;
 for(const s of sales.filter(x=>x.actor===uid)){sold+=lines(s).reduce((a,x)=>a+x.qty*x.unitPrice,0);invoiceCount++;}
 for(const r of returns){
  const s=originals.get(r.saleId);require(s,'مرجع فاتورة المردود غير متاح');
  if(s.actor!==uid)continue;
  const l=lines(s).find(x=>x.sku===r.sku);require(r.format==='return-spark-v1'&&l&&Number.isSafeInteger(r.qty)&&r.qty>0&&Number.isSafeInteger(r.beforeQty)&&r.beforeQty>=0&&r.beforeQty+r.qty<=l.qty&&r.total===Math.floor(l.total*(r.beforeQty+r.qty)/l.qty)-Math.floor(l.total*r.beforeQty/l.qty),'مردود غير مطابق');
  returned+=r.qty*l.unitPrice;returnCount++;
 }
 require(n(sold)&&n(returned),'اجمالي العمولة خارج النطاق');
 return {sold,returned,salesBasis:Math.max(0,sold-returned),invoiceCount,returnCount};
}
