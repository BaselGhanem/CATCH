import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,onAuthStateChanged,signOut} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import * as sdk from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {openSparkRegister,validateCheckout} from './spark-store.mjs';
const config={apiKey:'AIzaSyAkLxyX9UOCk7AwwMdGiZ8ITiR_rKrFfmA',authDomain:'catch-262b5.firebaseapp.com',projectId:'catch-262b5',storageBucket:'catch-262b5.firebasestorage.app',messagingSenderId:'596446097181',appId:'1:596446097181:web:d54fac69ddafa0d9273bf4'};
const app=initializeApp(config),auth=getAuth(app),db=sdk.getFirestore(app),provider=new GoogleAuthProvider();
provider.setCustomParameters({prompt:'select_account'});
const $=id=>document.getElementById(id),el=(tag,text)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;};
const names={cable:'كيبل USB-C تجريبي',phone:'هاتف تجريبي'},methods=['cash','card','cliq'],labels=['نقد','بطاقة','كليك'];
const money=x=>(x/1000).toFixed(3)+' د.ا';
const receiptTime=new Intl.DateTimeFormat('ar-JO',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Amman'});
const receiptPrint=el('style');
receiptPrint.textContent=`@media print {
 body.catch-print-receipt { background:#fff !important; color:#111 !important; }
 body.catch-print-receipt main.app { display:block !important; max-width:none !important; width:auto !important; margin:0 !important; padding:0 !important; }
 body.catch-print-receipt main.app > :not(#workspace),
 body.catch-print-receipt #workspace > :not(#receipt),
 body.catch-print-receipt #receipt .actions,
 body.catch-print-receipt #receipt .return-editor { display:none !important; }
 body.catch-print-receipt #workspace { display:block !important; }
 body.catch-print-receipt #receipt { display:block !important; border:0 !important; box-shadow:none !important; padding:0 !important; break-inside:avoid; }
}`;
document.head.append(receiptPrint);
function printReceipt(){
 document.body.classList.add('catch-print-receipt');
 try{window.print();}finally{document.body.classList.remove('catch-print-receipt');}
}
let user=null,ctx=null,state=null,pending=null,confirmedMissing=false,canDiscard=false,busy=false;
function status(text,error=false){$('status').textContent=text;$('status').dataset.error=error;}
function parseAmount(raw){const s=raw.trim().replace(/[٠-٩]/g,x=>'٠١٢٣٤٥٦٧٨٩'.indexOf(x)).replace(/[۰-۹]/g,x=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(x)).replace('٫','.');if(!s)return 0;if(!/^\d{1,5}(?:\.\d{0,3})?$/.test(s))return NaN;const [w,f='']=s.split('.');return Number(w)*1000+Number(f.padEnd(3,'0'));}
function line(label,value){const a=el('div');a.className='totals-line';a.append(el('dt',label),el('dd',value));return a;}
const ids=['cable','phone'],qtyInput=k=>$(k+'-qty');
function purchase(){
 const cable=qtyInput('cable').valueAsNumber,phone=qtyInput('phone').valueAsNumber;
 const amounts=Object.fromEntries(methods.map(k=>[k,parseAmount($(k).value)]));
 if(cable>0&&phone>0)return {kind:'basket',cable,phone,...amounts};
 const stockId=cable>0?'cable':phone>0?'phone':'';
 return {stockId,qty:stockId==='cable'?cable:phone,...amounts};
}
function receiptLines(r){return r.kind==='basket'
 ?ids.map(k=>({stockId:k,qty:r[k],price:r[k+'Price']}))
 :[{stockId:r.stockId,qty:r.qty,price:r.unitPrice}];}
function totals(){
 const d=purchase(),q=ids.map(k=>qtyInput(k).valueAsNumber);
 const stocks=ids.map(k=>state?.items.find(p=>p.id===k));
 const validQty=q.some(n=>n>0)&&q.every((n,i)=>Number.isInteger(n)&&n>=0&&n<=(stocks[i]?.qty??0));
 const sum=d.cash+d.card+d.cliq,t=validQty?q.reduce((n,x,i)=>n+x*(stocks[i]?.price??0),0):NaN;
 $('imei').hidden=q[1]!==1;
 for(const k of methods)$(k).setAttribute('aria-invalid',String(!Number.isFinite(d[k])));
 $('totals').replaceChildren(line('الاجمالي',Number.isFinite(t)?money(t):'—'),line('المدفوع',Number.isFinite(sum)?money(sum):'—'),line('الفرق',Number.isFinite(t-sum)?money(t-sum):'—'));
 $('post').disabled=busy||!!pending||!validQty||!Number.isFinite(sum)||sum!==t;
}
function key(){return 'catch-pos-pilot-pending-v1:'+ctx.uid+':'+ctx.branchId;}
function persist(value){if(value)localStorage.setItem(key(),JSON.stringify(value));else localStorage.removeItem(key());pending=value;confirmedMissing=false;canDiscard=false;}
function readPending(){const raw=localStorage.getItem(key());if(!raw)return null;const v=JSON.parse(raw);if(!v||typeof v.id!=='string'||!/^[-\w]{1,72}$/.test(v.id))throw Error('معرف المعاملة المحلية غير صالح.');return {id:v.id,payload:validateCheckout(v.payload)};}
function render(){
 if(!ctx||!state)return;
 $('branch-status').textContent=(state.branch?.name||ctx.branchId)+' | '+(state.register?'آخر رقم فاتورة: '+state.register.seq:'السجل لم يجهز');
 $('stock').replaceChildren(...state.items.map(x=>{const row=el('div');row.className='queue-row';row.append(el('strong',names[x.id]),el('span','متاح '+x.qty+' | '+money(x.price)));return row;}));
 $('seed').hidden=state.ready||!state.owner;$('seed').disabled=busy||!!pending;$('reload').disabled=busy;$('refresh-report').disabled=busy;
 for(const k of ids){
  const field=qtyInput(k),qty=state.items.find(x=>x.id===k)?.qty??0;
  field.max=qty;
  if(!qty)field.value='0';
  field.disabled=busy||!qty;
 }
 $('sale').hidden=!state.ready||!!pending;
 $('pending').hidden=!pending;$('pending-number').textContent=pending?.id||'';
 $('check').disabled=busy;$('retry').disabled=busy||!confirmedMissing;$('discard').hidden=!canDiscard;$('discard').disabled=busy;
 totals();
}
async function refreshReport(){
 const here=ctx,rows=await here.api.report();if(ctx!==here)return;
 const area=$('report');if(!rows.length){area.replaceChildren(el('p','لا توجد فواتير مؤكدة في هذا الفرع.'));return;}
 const sum=rows.reduce((a,r)=>{for(const k of ['total',...methods])a[k]+=r[k];return a;},{total:0,cash:0,card:0,cliq:0});
 const dl=el('dl'),table=el('table'),thead=el('thead'),tbody=el('tbody'),head=el('tr'),wrap=el('div');table.className='receipt-table';wrap.className='spark-report-wrap';
 dl.append(line('اجمالي المعروض',money(sum.total)));methods.forEach((k,i)=>dl.append(line(labels[i],money(sum[k]))));
 for(const title of ['الفاتورة','الصنف','الكمية','الاجمالي',...labels])head.append(el('th',title));
 thead.append(head);
 for(const r of rows){
  const tr=el('tr'),number=el('td'),open=el('button',String(r.number));
  open.type='button';open.title='فتح الوصل';open.setAttribute('aria-label','فتح الوصل التجريبي رقم '+r.number);
  open.onclick=()=>{if(ctx!==here)return;showReceipt(r,true);};
  number.append(open);tr.append(number);
  for(const v of [receiptLines(r).map(l=>names[l.stockId]||l.stockId).join(' + '),receiptLines(r).reduce((n,l)=>n+l.qty,0),money(r.total),...methods.map(k=>money(r[k]))])tr.append(el('td',v));
  tbody.append(tr);
 }
 table.append(thead,tbody);wrap.append(table);area.replaceChildren(dl,wrap);
}
async function reload(){const here=ctx;const next=await here.api.read();if(ctx===here){state=next;render();await refreshReport();await refreshReturns();}}
function showReceipt(s,focus=false){
 const dl=el('dl'),title=el('h2','وصل تجريبي رقم '+s.number);
 title.tabIndex=-1;
 dl.append(line('الفرع',state?.branch?.name||ctx.branchId),line('رمز الفرع',ctx.branchId));
 if(typeof s.at?.toDate==='function')dl.append(line('وقت التسجيل',receiptTime.format(s.at.toDate())));
 for(const l of receiptLines(s)){
  dl.append(line('الصنف',names[l.stockId]||l.stockId),line('الكمية',String(l.qty)),line('سعر الوحدة',money(l.price)));
  if(l.stockId==='phone')dl.append(line('الجهاز','DEMO-IMEI-01'));
 }
 dl.append(line('الاجمالي',money(s.total)));
 methods.forEach((k,i)=>dl.append(line(labels[i],money(s[k]))));
 const actions=el('div'),print=el('button','طباعة او حفظ PDF');actions.className='actions';
 print.type='button';print.onclick=printReceipt;
 const showReturn=el('button','تسجيل مرتجع'),editor=el('div');
 showReturn.type='button';editor.className='return-editor';
 showReturn.onclick=()=>work(()=>returnEditor(ctx,s,editor));
 actions.append(print,showReturn);
 $('receipt').replaceChildren(title,el('p','CATCH | وصل تجريبي، ليس فاتورة ضريبية'),dl,actions,editor);$('receipt').hidden=false;
 if(focus){$('receipt').scrollIntoView({block:'nearest'});title.focus({preventScroll:true});}
}
function returnKey(here,sale){return 'catch-pos-pilot-return:'+here.uid+':'+here.branchId+':'+sale.id;}
async function returnEditor(here,sale,editor){
 const key=returnKey(here,sale),saved=JSON.parse(localStorage.getItem(key)||'null');
 if(saved){
  const found=await here.api.lookupReturn(saved.id);
  if(found){
   if(found.actor!==here.uid||found.saleId!==sale.id)throw Error('معرف الارجاع مسجل ببيانات مختلفة.');
   localStorage.removeItem(key);editor.replaceChildren(el('p','المرتجع محفوظ: '+money(found.total)));await reload();return;
  }
 }
 const balance=await here.api.remaining(sale.id);
 if(ctx!==here)return;
 editor.replaceChildren(el('h3','مرتجع من فاتورة '+sale.number));
 if(!saved&&!ids.some(k=>balance[k]>0)){
  editor.append(el('p','تم ارجاع كامل كميات الفاتورة.'));return;
 }
 if(saved)editor.append(el('p','معاملة سابقة غير مؤكدة. يمكن اعادة نفس المعاملة فقط لتفادي الازدواج.'));
 const form=el('form'),fields=el('div'),reason=el('textarea'),submit=el('button',saved?'تحقق واعد نفس المرتجع':'سجل المرتجع وعدل المخزون');
 const group=Object.fromEntries(ids.map(k=>{
  const field=el('input'),label=el('label',names[k]+' | متبقي '+balance[k]);
  field.type='number';field.min='0';field.step='1';field.max=String(balance[k]);field.required=true;
  field.value=String(saved?.payload?.[k]??0);field.disabled=!!saved||balance[k]===0;
  label.append(field);fields.append(label);return [k,field];
 }));
 fields.className='fields';reason.required=true;reason.maxLength=300;reason.rows=2;
 reason.value=saved?.payload?.reason??'';reason.disabled=!!saved;
 const reasonLabel=el('label','سبب الارجاع');reasonLabel.append(reason);submit.type='submit';
 const estimate=el('p'),readQty=k=>group[k].valueAsNumber;
 const recalc=()=>{
  const amounts=ids.map(readQty);
  const total=receiptLines(sale).reduce((n,l)=>n+readQty(l.stockId)*l.price,0);
  estimate.textContent=Number.isFinite(total)?'قيمة المرتجع حسب سعر الفاتورة: '+money(total):'راجع الكميات.';
  submit.disabled=!saved&&(!amounts.every((n,i)=>Number.isInteger(n)&&n>=0&&n<=balance[ids[i]])||!amounts.some(n=>n>0)||!reason.value.trim());
 };
 ids.forEach(k=>group[k].oninput=recalc);reason.oninput=recalc;
 form.append(fields,reasonLabel,estimate,el('p','هذا يسجل المرتجع ويعيد الكمية للمخزون. لا يرسل دفعة او يحول مالا.'),submit);
 form.onsubmit=e=>{e.preventDefault();work(async()=>{
  if(ctx!==here)return;
  const draft=saved??{id:crypto.randomUUID(),payload:{saleId:sale.id,cable:readQty('cable'),phone:readQty('phone'),reason:reason.value.trim()}};
  localStorage.setItem(key,JSON.stringify(draft));submit.disabled=true;
  let record;
  try{record=await here.api.postReturn(draft.id,draft.payload);}
  catch(error){
   try{
    record=await here.api.lookupReturn(draft.id);
    if(record&&(record.actor!==here.uid||record.saleId!==sale.id))record=null;
   }catch{}
   if(!record){
    if(error?.message==='الكمية تتجاوز المتبقي في الفاتورة.')localStorage.removeItem(key);
    editor.replaceChildren(el('p','لم يتم تأكيد المرتجع. افتح تسجيل مرتجع مرة ثانية لمراجعة الحالة.'));
    throw error;
   }
  }
  localStorage.removeItem(key);editor.replaceChildren(el('p','تم تسجيل المرتجع: '+money(record.total)));
  status('تم حفظ مرتجع الفاتورة '+sale.number+' واعادة الكمية للمخزون.');await reload();
 });};
 editor.append(form);recalc();
}
async function refreshReturns(){
 const here=ctx,area=$('returns-report');
 try{
  const rows=await here.api.returnReport();
  if(ctx!==here)return;
  if(!rows.length){area.replaceChildren(el('p','لا توجد مرتجعات مؤكدة في هذا الفرع.'));return;}
  area.replaceChildren(...rows.map(r=>{
   const row=el('div');row.className='queue-row';
   const list=ids.filter(k=>r[k]>0).map(k=>names[k]+' × '+r[k]).join(' + ');
   row.append(el('strong','فاتورة '+r.saleNumber+' | '+money(r.total)),el('span',list+' | '+r.reason));
   if(typeof r.at?.toDate==='function')row.append(el('span',receiptTime.format(r.at.toDate())));
   return row;
  }));
 }catch(e){
  if(ctx!==here)return;
  area.replaceChildren(el('p',e?.code==='permission-denied'?'نشر قواعد Firebase المحدثة مطلوب لتفعيل المرتجعات.':'تعذر جلب المرتجعات. جرب تحديث التقرير.'));
 }
}
function clearForm(){for(const k of methods)$(k).value='0';for(const k of ids)qtyInput(k).value='0';}
function finish(record){persist(null);clearForm();showReceipt(record);render();status('تم التحقق من الوصل: '+record.number);}
async function doCheck(){
 const old=await ctx.api.lookup(pending.id);
 if(old){if(old.actor!==ctx.uid||Object.entries(pending.payload).some(([k,v])=>old[k]!==v))throw Error('هذا المعرف مرتبط بمعاملة مختلفة.');finish(old);await reload();return;}
 confirmedMissing=true;status('لا يوجد وصل بهذا المعرف حاليا. يمكنك اعادة نفس المعاملة دون تكرار البيع.');
}
const rejectedMessages=new Set(['الكمية غير متاحة.','مجموع الدفعات يجب ان يساوي الاجمالي.','جهز السجل والمخزون التجريبيين اولا.','بيانات السجل لا تطابق اعدادات التجربة.']);
async function send(){
 const {id,payload}=pending;
 try{const record=await ctx.api.post(id,payload);finish(record);await reload();}
 catch(err){if(!pending)throw err;const definite=rejectedMessages.has(err.message)||err.code==='permission-denied';
  try{await doCheck();}catch{}if(!pending)return;canDiscard=definite;status((err?.message||'تعذر الاتصال.')+' اذا لم يتضح الحفظ، تحقق من الوصل قبل المحاولة.',true);}
}
async function work(fn){if(busy)return;busy=true;$('branch-form').querySelector('button').disabled=true;$('logout').disabled=true;render();
 try{await fn();}catch(err){status(err?.code==='permission-denied'?'Firebase رفض العملية. تحقق من صلاحية الحساب ونشر قواعد CATCH المحدثة.':err?.message||'تعذر تنفيذ العملية.',true);}
 finally{busy=false;$('branch-form').querySelector('button').disabled=false;$('logout').disabled=false;render();}}
$('login').onclick=()=>signInWithPopup(auth,provider).catch(e=>status(e.message,true));$('logout').onclick=()=>signOut(auth);
$('branch-form').onsubmit=e=>{e.preventDefault();work(async()=>{const branchId=$('branch').value.trim().toLowerCase(),uid=user?.uid;if(!uid)return;ctx=null;state=null;pending=null;$('workspace').hidden=true;$('receipt').hidden=true;
 const api=openSparkRegister({db,sdk,branchId,uid});const next=await api.read();if(user?.uid!==uid)return;ctx={api,uid,branchId};state=next;pending=readPending();confirmedMissing=false;canDiscard=false;clearForm();$('workspace').hidden=false;render();status(pending?'تحقق من الوصل الخاص بمعاملتك غير المؤكدة.':'تم فتح الفرع التجريبي.');$('report').replaceChildren();await refreshReport();await refreshReturns();});};
$('seed').onclick=()=>work(async()=>{const count=await ctx.api.seed();await reload();status(count?'تم تجهيز '+count+' سجلات اختبار ناقصة.':'البيانات مجهزة مسبقا.');});
$('refresh-report').onclick=()=>work(async()=>{await refreshReport();await refreshReturns();status('تم تحديث التقرير التجريبي.');});
$('reload').onclick=()=>work(async()=>{await reload();status('تم تحديث الرصيد التجريبي.');});
$('sale').onsubmit=e=>{e.preventDefault();if(!busy&&!pending&&!$('post').disabled)work(async()=>{const payload=validateCheckout(purchase());persist({id:crypto.randomUUID(),payload});render();await send();});};
$('check').onclick=()=>work(doCheck);
$('retry').onclick=()=>{if(confirmedMissing)work(async()=>{confirmedMissing=false;await send();});};
$('discard').onclick=()=>{if(canDiscard)work(async()=>{const record=await ctx.api.lookup(pending.id);if(record){await doCheck();return;}persist(null);await reload();status('العملية السابقة مرفوضة ولم تسجل. يمكنك تعديل السلة.');});};
for(const k of ids)qtyInput(k).oninput=totals;for(const k of methods)$(k).oninput=totals;
onAuthStateChanged(auth,account=>{user=account;ctx=null;state=null;pending=null;$('workspace').hidden=true;$('receipt').hidden=true;$('branch-form').hidden=!account;$('login').hidden=!!account;$('logout').hidden=!account;status(account?'اختر الفرع التجريبي.':'سجل الدخول عبر Google بحساب مصرح.');});
