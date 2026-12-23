import {postedExchangeReversalReceipt,printReceiptDocument} from '../shared/receipt-print.mjs?v=print2';
// Exchange reversal is independent of return, sale, and payout source records.
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const validId=s=>/^[A-Za-z0-9_.-]{1,128}$/.test(s)&&!['.','..'].includes(s);
const paymentMethods=['cash','card','cliq'];
const labels={cash:'نقد',card:'بطاقة',cliq:'كليك'};
const money=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e9;
const jod=n=>(n/1000).toFixed(3);
export const isExactExchange=s=>s?.format==='spark-exchange-v1'&&s.qty===1&&validId(s.sku)&&validId(s.inSku)&&s.sku!==s.inSku&&validId(s.serial)&&validId(s.inImei)&&s.serial!==s.inImei&&validId(s.costVersion)&&money(s.total)&&money(s.tax)&&money(s.tradeCredit)&&s.tradeCredit>0&&paymentMethods.every(k=>money(s.paid?.[k]))&&paymentMethods.reduce((n,k)=>n+s.paid[k],0)+s.tradeCredit===s.total;
export function exactDevices(s,id,di,do_){
 const same=(d)=>d?.lastExchangeId===id&&d.updatedAt?.isEqual?.(s.at)===true;
 return isExactExchange(s)&&same(di)&&same(do_)&&di.productId===s.inSku&&di.exchangeId===id&&di.costVersion===id&&di.status==='متوفر'&&do_.productId===s.sku&&do_.saleId===id&&do_.costVersion===s.costVersion&&do_.status==='مباع';
}
export function mountExchangeReversal({container,db,fs,branch,uid,owner,canReview,isCurrent}){
 const ref=(...p)=>fs.doc(db,'erp','catchmobile','branches',branch,...p);
 const head=el('h2','الغاء استبدال مكتمل واسترداد فرق السعر'),desc=el('p','لا يتم تعديل الفاتورة الاصلية. يجب ارجاع الجهازين فعليا، والموافقة المستقلة، ثم تسجيل كل مبلغ تم رده فعليا بقيد مستقل. لا يحول النظام المال.');
 const find=el('form'),input=el('input'),label=el('label','معرف فاتورة الاستبدال الاصلية (ID)'),notice=el('p'),result=el('div');
 input.required=true;input.dir='ltr';input.maxLength=128;label.append(input);find.append(label,el('button','تحميل الاستبدال'));notice.setAttribute('role','status');
 container.replaceChildren(head,desc,find,notice,result);
 let busy=false,selected='';
 const active=()=>isCurrent()&&container.contains(result);
 const run=async(fn)=>{if(busy||!active())return;busy=true;try{await fn();}catch(e){if(active())notice.textContent=e.code==='permission-denied'?'رفضت العملية. تحقق من صلاحياتك وحالة الجهازين والموافقة.':e.message;}finally{busy=false;}};
 const field=(caption,type='text')=>{const i=el(type==='textarea'?'textarea':'input');if(type!=='textarea')i.type=type;i.required=true;i.maxLength=300;const l=el('label',caption);l.append(i);return {i,l};};
 const button=(text,action)=>{const b=el('button',text);b.type='button';b.onclick=()=>run(action);return b;};
 async function render(id){
  const saleSnap=await fs.getDocFromServer(ref('salesReceipts',id)),s=saleSnap.data();
  if(!isExactExchange(s))throw Error('الفاتورة ليست استبدالا مكتمل المصدر.');
  const revRef=ref('exchangeReversals',id),[rev,requests]=await Promise.all([fs.getDocFromServer(revRef),fs.getDocsFromServer(fs.query(fs.collection(db,'erp','catchmobile','branches',branch,'exchangeReversalIntents'),fs.where('saleId','==',id)))]);
  if(!active()||id!==selected)return;
  const summary=el('div');
  summary.append(el('p','فاتورة '+s.number+' | جهاز العميل '+s.inImei+' | الجهاز المباع '+s.serial),el('p','قيمة الفاتورة '+jod(s.total)+' | قيمة الجهاز '+jod(s.tradeCredit)+' | فرق السعر المقبوض '+jod(s.total-s.tradeCredit)+' د.ا'));
  result.replaceChildren(summary);
  if(rev.exists()){
   result.append(el('strong','تم توثيق الغاء الاستبدال وارجاع المخزون. لا تعني هذه الحركة ان الفرق قد رُد ماليا.'));
   for(const [format,label] of [['a4','طباعة سند الالغاء A4 / PDF'],['thermal','طباعة حرارية (اختر 80mm)']]){
    result.append(button(label,async()=>{const fresh=(await fs.getDocFromServer(revRef)).data();if(!active()||selected!==id||!fresh||fresh.saleNumber!==s.number||fresh.sku!==s.sku||fresh.serial!==s.serial||fresh.inSku!==s.inSku||fresh.inImei!==s.inImei||fresh.total!==s.total||fresh.tax!==s.tax||fresh.tradeCredit!==s.tradeCredit||paymentMethods.some(k=>fresh.paid?.[k]!==s.paid[k]))throw Error('تعذر مطابقة سجل الالغاء مع الفاتورة الاصلية.');await printReceiptDocument(postedExchangeReversalReceipt(branch,id,fresh),{format,title:'CATCH exchange reversal '+id,current:()=>active()&&selected===id});}));
   }
   const payouts=await Promise.all(paymentMethods.map(k=>fs.getDocFromServer(fs.doc(revRef,'payouts',k))));
   if(!active()||id!==selected)return;
   for(let n=0;n<paymentMethods.length;n++){
    const k=paymentMethods[n],amount=s.paid[k];if(!amount)continue;
    const p=payouts[n].data(),block=el('div');block.append(el('p',labels[k]+' '+jod(amount)+' د.ا | '+(p?'مسترد وموثق - '+p.reference:'لم يسجل استرداده')));
    if(owner&&!p){
     const f=el('form'),r=field('مرجع عملية رد الدفع الفعلية (رقم فريد)'),why=field('وصف اثبات الرد','textarea'),confirmed=field('اوافق ان المبلغ اعيد فعليا ولا يطلب من النظام تحويله','checkbox');
     f.append(r.l,why.l,confirmed.l,el('button','توثيق الرد الفعلي'));block.append(f);
     f.onsubmit=e=>{e.preventDefault();run(async()=>{
      const reference=r.i.value.trim(),note=why.i.value.trim();
      if(!validId(reference)||!note||!confirmed.i.checked)throw Error('ادخل رقم اثبات فريد ووصف وتاكيد الرد الفعلي.');
      const payoutRef=fs.doc(revRef,'payouts',k),lock=ref('exchangeRefundEvidence',reference);
      await fs.runTransaction(db,async tx=>{
       if(!active())throw Error('تغير الحساب.');
       const [old,used]=await Promise.all([tx.get(payoutRef),tx.get(lock)]);
       if(old.exists()){if(old.data().reference!==reference)throw Error('سبق توثيق هذا الرد بمرجع مختلف.');return;}
       if(used.exists())throw Error('هذا المرجع سبق استخدامه لاسترداد استبدال.');
       const at=fs.serverTimestamp();tx.set(payoutRef,{amount,reference,note,actor:uid,at});tx.set(lock,{saleId:id,method:k,at});
      });if(active()){await render(id);notice.textContent='تم توثيق رد فرق السعر. لم يحول النظام اي مبلغ.';}
     });};
    }
    result.append(block);
   }
   return;
  }
  if(owner){
   const [di,do_]=await Promise.all([fs.getDocFromServer(ref('devices',s.inImei)),fs.getDocFromServer(ref('devices',s.serial))]);
   if(!active()||id!==selected)return;
   if(!exactDevices(s,id,di.data(),do_.data())){result.append(el('p','لا يمكن الغاء الاستبدال: حالة جهاز واحدة على الاقل تغيرت منذ الفاتورة. تحتاج مراجعة منفصلة؛ لم يغير النظام اي مخزون.'));return;}
  }
  const list=el('div');result.append(list);
  const ordered=requests.docs.sort((a,b)=>(b.data().at?.toMillis()??0)-(a.data().at?.toMillis()??0));
  for(const item of ordered){
   const i=item.data(),line=el('section');line.append(el('p',item.id+' | '+({pending:'بانتظار مراجعة مستقلة',approved:'معتمد',rejected:'مرفوض'}[i.status]??i.status)+' | '+i.reason));
   if(canReview&&i.status==='pending'&&i.actor!==uid){
    const f=el('form'),d=field('سبب القرار'),choose=el('select');choose.append(new Option('اعتماد','approved'),new Option('رفض','rejected'));f.append(choose,d.l,el('button','حفظ القرار'));line.append(f);
    f.onsubmit=e=>{e.preventDefault();run(async()=>{await fs.updateDoc(item.ref,{status:choose.value,decidedBy:uid,decidedAt:fs.serverTimestamp(),decisionReason:d.i.value.trim()});if(active())await render(id);});};
   }
   if(owner&&i.status==='approved'&&i.actor===uid){
    const ok=field('تم تسليم جهاز العميل له واستلام الجهاز المباع بحالة قابلة للبيع','checkbox');line.append(ok.l,button('تسجيل الالغاء الفعلي وتعديل رصيد الجهازين',async()=>{
     if(!ok.i.checked)throw Error('اكد التبادل الفعلي وحالة الجهاز المسترجع.');
     await fs.runTransaction(db,async tx=>{
      if(!active())throw Error('تغير الحساب.');
      const si=ref('inventory',s.inSku),so=ref('inventory',s.sku),di=ref('devices',s.inImei),do_=ref('devices',s.serial);
      const [r,a,b,c,d]=await Promise.all([revRef,si,so,di,do_].map(x=>tx.get(x)));
      if(r.exists())return;
      if(!exactDevices(s,id,c.data(),d.data())||!Number.isSafeInteger(a.data()?.qty)||a.data().qty<1||!Number.isSafeInteger(b.data()?.qty)||b.data().qty<0)throw Error('تغيرت حالة المخزون او احدى الاجهزة. لا يمكن الالغاء.');
      const at=fs.serverTimestamp(),mark={lastExchangeReversalId:id,updatedAt:at};
      tx.set(revRef,{format:'exchange-reversal-v1',intentId:item.id,actor:uid,approvedBy:i.decidedBy,at,saleNumber:s.number,saleAt:s.at,sku:s.sku,serial:s.serial,costVersion:s.costVersion,inSku:s.inSku,inImei:s.inImei,total:s.total,tax:s.tax,tradeCredit:s.tradeCredit,paid:s.paid});
      tx.update(si,{...mark,qty:a.data().qty-1});tx.update(so,{...mark,qty:b.data().qty+1});
      tx.update(di,{...mark,status:'اعيد للعميل'});tx.update(do_,{...mark,status:'متوفر'});
     });if(active()){await render(id);notice.textContent='تم توثيق الالغاء والمخزون. رد المال يبقى مستقلا.';}
    }));
   }
   list.append(line);
  }
  if(owner&&!ordered.some(x=>['pending','approved'].includes(x.data().status))){
   const f=el('form'),why=field('سبب طلب الغاء الاستبدال','textarea');f.append(why.l,el('button','ارسال طلب الغاء للمراجعة'));result.append(f);
   f.onsubmit=e=>{e.preventDefault();run(async()=>{
    const reason=why.i.value.trim();if(!reason)throw Error('اكتب السبب.');
    await fs.setDoc(ref('exchangeReversalIntents',crypto.randomUUID()),{saleId:id,reason,actor:uid,at:fs.serverTimestamp(),status:'pending',decidedBy:null,decidedAt:null,decisionReason:null});
    if(active()){await render(id);notice.textContent='تم ارسال الطلب. لم يتم تغيير المخزون او المال.';}
   });};
  }
 }
 find.onsubmit=e=>{e.preventDefault();run(async()=>{selected=input.value.trim();if(!validId(selected))throw Error('معرف الفاتورة غير صالح.');result.replaceChildren();await render(selected);});};
}
