// Charge document is a one-time exact snapshot of the accepted repair quote.
// No tax classification or cash receipt is inferred here.
const el=(tag,txt)=>{const n=document.createElement(tag);n.textContent=txt;return n;};
const money=n=>(n/1000).toFixed(3)+' JOD';
export function mountRepairCharge({container,fs,db,branch,intakeId,uid,isCurrent}){
 const root=['erp','catchmobile','branches',branch],D=(k,id)=>fs.doc(db,...root,k,id),charge=D('repairCharges',intakeId);
 const open=el('button','المقابل المالي للصيانة'),out=el('div','');open.type='button';container.replaceChildren(open,out);
 const active=()=>isCurrent()&&container.contains(out);
 let busy=false;
 async function show(){
  if(!active()||busy)return;busy=true;open.disabled=true;out.replaceChildren(el('p','جاري التحقق من التقدير...'));
  try{
   const [r,s]=await Promise.all([fs.getDocFromServer(charge),fs.getDocFromServer(D('repairLifecycles',intakeId))]);if(!active())return;
   if(r.exists()){const d=r.data();out.replaceChildren(el('strong','المقابل المالي موثق: '+money(d.amount)),el('p','مرجع التحصيل: '+intakeId+'. افتح المالية ← تحصيل الصيانة. لا تعيد تسجيل المقابل.'));return;}
   const state=s.data();
   if(!state||!['ready','delivered'].includes(state.state)){out.replaceChildren(el('p','توثيق المقابل المالي متاح فقط بعد نجاح الجودة او التسليم.'));return;}
   const q=(await fs.getDocFromServer(D('repairLifecycleQuotes',state.quoteId))).data();if(!active())return;
   if(!q||q.intakeId!==intakeId||!Number.isSafeInteger(q.totalMills)||q.totalMills<0)throw Error('التقدير المعتمد غير متاح.');
   const button=el('button','تثبيت قيمة الصيانة المعتمدة');button.type='button';
   out.replaceChildren(el('strong','قيمة عرض السعر: '+money(q.totalMills)),el('p','سيثبت النظام المبلغ الكامل حسب التقدير الذي وافق عليه العميل، دون افتراض ضريبة او تحصيل نقدي. مرجع الاستلام '+intakeId),button);
   button.onclick=async()=>{
    if(!active()||busy||!confirm('هل تم انجاز الصيانة بهذه القيمة المعتمدة؟ لن يتم تغيير المقابل المالي بعد الحفظ.'))return;
    busy=true;button.disabled=true;
    try{
     await fs.runTransaction(db,async tx=>{
      if(!active())throw Error('تغير الحساب او الفرع.');
      const [old,latest,quote]=await Promise.all([tx.get(charge),tx.get(D('repairLifecycles',intakeId)),tx.get(D('repairLifecycleQuotes',state.quoteId))]);
      if(old.exists())return;
      const a=latest.data(),b=quote.data();
      if(!a||!['ready','delivered'].includes(a.state)||a.quoteId!==state.quoteId||b?.intakeId!==intakeId||b.totalMills!==q.totalMills)throw Error('تغير التقدير او الحالة؛ اعد تحميل الصيانة.');
      tx.set(charge,{quoteId:state.quoteId,amount:q.totalMills,actor:uid,at:fs.serverTimestamp()});
     });
     if(active())out.replaceChildren(el('strong','تم تثبيت '+money(q.totalMills)),el('p','مرجع التحصيل: '+intakeId+' | لم يسجل اي قبض.'));
    }catch(e){if(active())out.append(el('p',e.code==='permission-denied'?'تعذر الحفظ: يجب ان تكون الصيانة مؤهلة والعميل موافقا وصلاحية المراجعة متاحة.':e.message));}
    finally{busy=false;button.disabled=false;}
   };
  }catch(e){if(active())out.replaceChildren(el('p',e.code==='permission-denied'?'صلاحية توثيق المقابل غير متاحة.':e.message));}
  finally{busy=false;open.disabled=false;}
 }
 open.onclick=show;
}
