// Print only the rendered source receipt, never hidden workspace controls or payment forms.
const cssUrl=new URL('../invoice.css?v=print2',import.meta.url).href;
const logoUrl=new URL('../assets/catch-mobile-logo.jpeg',import.meta.url).href;
const html=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function receiptPrintHtml(sheet,{format='a4',title='CATCH receipt',lang='ar',dir='rtl'}={}){
 if(!['a4','thermal'].includes(format)||!['rtl','ltr'].includes(dir)||!sheet?.matches?.('.ci-sheet'))throw Error('Invalid receipt document');
 const thermal=format==='thermal';
 return '<!doctype html><html lang="'+html(lang)+'" dir="'+dir+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+html(title)+'</title><link rel="stylesheet" href="'+html(cssUrl)+'">'+(thermal?'<style>@page{size:auto;margin:3mm}</style>':'')+'</head><body class="ci-print'+(thermal?' ci-thermal':'')+'">'+sheet.outerHTML+'</body></html>';
}
export async function printReceiptDocument(sheet,{format='a4',title='CATCH receipt',current=()=>true}={}){
 if(!current())throw Error('تغير سياق الفاتورة.');
 const dir=sheet.closest('[dir]')?.dir||document.documentElement.dir||'rtl',lang=document.documentElement.lang||'ar';
 const frame=document.createElement('iframe');frame.title=title;frame.setAttribute('aria-hidden','true');
 frame.style.cssText='position:fixed;left:-10000px;top:0;width:'+(format==='thermal'?'80mm':'210mm')+';height:297mm;border:0;pointer-events:none';
 return new Promise((resolve,reject)=>{
  let done=false;
  function clean(err){if(done)return;done=true;clearTimeout(timeout);frame.remove();err?reject(err):resolve();}
  const timeout=setTimeout(()=>clean(Error('انتهت مهلة الطباعة.')),180000);
  frame.onload=async()=>{
   try{
    const w=frame.contentWindow,d=frame.contentDocument;
    if(!w||!d?.querySelector('.ci-sheet')||!current())throw Error('تعذر فتح معاينة الطباعة.');
    await d.fonts?.ready;
    if(!current())throw Error('تغير سياق الفاتورة.');
    w.addEventListener('afterprint',()=>clean(),{once:true});w.focus();w.print();
   }catch(e){clean(e);}
  };
  frame.srcdoc=receiptPrintHtml(sheet,{format,title,lang,dir});
  document.body.append(frame);
 });
}
const add=(p,tag,value,cls)=>{const n=document.createElement(tag);if(value!=null)n.textContent=String(value);if(cls)n.className=cls;p.append(n);return n;};
const sum=(p,label,value,cls)=>{const d=add(p,'div',null,cls);add(d,'dt',label);add(d,'dd',value);};
const amount=n=>{if(!Number.isSafeInteger(n)||n<0)throw Error('قيمة السند غير متاحة.');return (n/1000).toFixed(3)+' JOD';};
const date=t=>t?.toDate?.().toLocaleString('ar-JO',{timeZone:'Asia/Amman'})||'—';
const id=s=>typeof s==='string'&&s.length>0&&s.length<=128;
function base({title,reference,branch,at,saleId,saleNumber}){
 const sheet=document.createElement('article');sheet.className='ci-sheet';sheet.dir='rtl';
 const head=add(sheet,'div',null,'ci-head'),ident=add(head,'div',null,'ci-ident');const logo=add(ident,'img',null,'ci-receipt-logo');logo.src=logoUrl;logo.alt='CATCH Mobile';add(ident,'strong','CATCH MOBILE','ci-name');
 const doc=add(head,'div',null,'ci-doc');add(doc,'h2',title);add(doc,'span',reference,'ci-ref');
 const main=add(sheet,'div',null,'ci-main'),meta=add(main,'dl',null,'ci-meta');
 for(const [k,v] of [['التاريخ',date(at)],['رقم الفاتورة الاصلية',saleNumber],['مرجع الفاتورة الاصلية',saleId],['مرجع السند',reference]])sum(meta,k,v);
 const status=add(main,'div',null,'ci-status'),sums=add(main,'dl',null,'ci-sums');return {sheet,status,sums};
}
export function postedReturnReceipt(branch,idValue,r){
 if(!id(idValue)||r?.format!=='return-spark-v1'||!id(r.saleId)||!id(r.sku)||!Number.isSafeInteger(r.saleNumber)||!Number.isSafeInteger(r.qty)||r.qty<1||!['sellable','damaged'].includes(r.condition)||!r.at?.toDate)throw Error('المرتجع المسجل غير متاح للطباعة.');
 const {sheet,status,sums}=base({title:'سند مرتجع مسجل',reference:idValue,branch,at:r.at,saleId:r.saleId,saleNumber:r.saleNumber});
 add(status,'p','الصنف: '+r.sku);if(r.serial)add(status,'p','IMEI / Serial: '+r.serial);add(status,'p','الكمية: '+r.qty);add(status,'p',r.condition==='sellable'?'صالح للبيع':'تالف - غير قابل للبيع');sum(sums,'قيمة المرتجع المسجلة',amount(r.total),'ci-grand');
 add(status,'p','اثبات لحركة المرتجع فقط. ليس اثبات رد مبلغ مالي او تحويله.');return sheet;
}
export function postedExchangeReversalReceipt(branch,idValue,r){
 if(!id(idValue)||r?.format!=='exchange-reversal-v1'||!id(r.sku)||!id(r.serial)||!id(r.inSku)||!id(r.inImei)||!id(r.intentId)||!Number.isSafeInteger(r.saleNumber)||!r.at?.toDate)throw Error('الغاء الاستبدال المسجل غير متاح للطباعة.');
 const {sheet,status,sums}=base({title:'سند الغاء استبدال مسجل',reference:r.intentId,branch,at:r.at,saleId:idValue,saleNumber:r.saleNumber});
 add(status,'p','الجهاز المعاد الى المخزون: '+r.sku+' | IMEI / Serial: '+r.serial);
 add(status,'p','الجهاز المعاد للعميل: '+r.inSku+' | IMEI / Serial: '+r.inImei);
 const paid=['cash','card','cliq'].map(k=>r.paid?.[k]);paid.forEach(amount);
 const total=r.total,trade=r.tradeCredit,diff=paid.reduce((a,b)=>a+b,0);if(total!==trade+diff)throw Error('مصدر مبالغ الاستبدال غير متطابق.');
 sum(sums,'قيمة الفاتورة الاصلية',amount(total),'ci-grand');sum(sums,'ضريبة الفاتورة الاصلية',amount(r.tax));sum(sums,'قيمة الجهاز المستلم سابقا',amount(trade));sum(sums,'فرق السعر الاصلي المقبوض',amount(diff));
 add(status,'p','اثبات الغاء الاستبدال وارجاع الجهازين فقط. لا يثبت رد فرق السعر؛ اثبات الرد المالي منفصل.');return sheet;
}
