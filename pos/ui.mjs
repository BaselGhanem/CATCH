import {openRegister,quote} from './register.mjs';
const $=id=>document.getElementById(id);
const node=(tag,text)=>{const x=document.createElement(tag);if(text!=null)x.textContent=text;return x};
const btn=(text,action)=>{const x=node('button',text);x.type='button';x.onclick=action;return x};
const input=(value,label,type='text')=>{const x=node('input');x.type=type;x.value=value;x.setAttribute('aria-label',label);return x};
const lbl=(title,x)=>{const a=node('label',title);a.append(x);return a};
const money=n=>(Number(n||0)/1000).toFixed(3);
const methods={cash:'نقد',card:'بطاقة',cliq:'كليك'};
const clean=s=>String(s??'').trim().toLocaleLowerCase();
const cart0=()=>({lines:[],discount:0,payments:[],credit:false,customer:''});
let register,cart=cart0(),data={products:[],drafts:[],sales:[]},id=crypto.randomUUID(),busy=false;
function status(text,error=false){$('status').textContent=text;$('status').dataset.error=error;}
function parse(input){const s=input.value.trim().replace(/[٠-٩]/g,x=>'٠١٢٣٤٥٦٧٨٩'.indexOf(x)).replace(/[۰-۹]/g,x=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(x)).replace('٫','.');if(!s)return 0;if(!/^\d{1,9}(?:\.\d{0,3})?$/.test(s))return NaN;const [w,f='']=s.split('.');return +w*1000+Number(f.padEnd(3,'0'));}
function product(pid){return data.products.find(p=>p.id===pid);}
function writable(){return !busy;}
function add(p){if(!writable())return;let line=cart.lines.find(l=>l.productId===p.id);if(Array.isArray(p.serials)){if(!p.serials.length)return;if(!line){line={productId:p.id,quantity:0,serials:[],discount:0};cart.lines.push(line);} if(p.serials.length===1&&!line.serials.includes(p.serials[0])){line.serials=[p.serials[0]];line.quantity=1;}}
 else if(line){if(!p.service&&line.quantity>=p.stock){status('وصلت للكمية المتاحة.',true);return;}line.quantity++;}else cart.lines.push({productId:p.id,quantity:1,serials:[],discount:0});
 renderCart();}
function catalog(){
 const q=clean($('search').value),rows=data.products.filter(p=>[p.name,p.sku,p.barcode].some(v=>clean(v).includes(q)));
 $('products').replaceChildren(...rows.map(p=>{const li=node('li'),copy=node('div');copy.append(node('strong',p.name),node('br'),node('small',p.sku+' | '+(p.service?'خدمة دون مخزون':'متاح '+p.stock)+' | '+money(p.price)+' د.ا'));const addBtn=btn('اضافة',()=>add(p));addBtn.disabled=busy||(!p.service&&p.stock<=0);li.append(copy,addBtn);return li;}));if(!rows.length)$('products').append(node('li','لا توجد اصناف مطابقة.'));}
function amountField(n,title,change){const x=input(Number.isFinite(n)?money(n):'',title);x.inputMode='decimal';x.oninput=()=>{const v=parse(x);x.setAttribute('aria-invalid',String(!Number.isFinite(v)));change(v);totals();};return x;}
function renderCart(){
 $('discount').value=Number.isFinite(cart.discount)?money(cart.discount):'';$('customer').value=cart.customer;$('credit').checked=cart.credit;
 $('lines').replaceChildren(...cart.lines.map((l,i)=>{
 const p=product(l.productId),row=node('div'),label=node('div'),controls=node('div');row.className='order-row';controls.className='order-config';label.append(node('strong',p?.name??l.productId),node('br'),node('small',money(p?.price)+' د.ا'));
 const qty=input(l.quantity,'الكمية','number');qty.min=1;qty.max=p?.service?500:(p?.stock??0);qty.step=1;qty.readOnly=Array.isArray(p?.serials);qty.oninput=()=>{l.quantity=qty.valueAsNumber;totals();};
 controls.append(lbl('الكمية',qty),lbl('خصم السطر',amountField(l.discount,'خصم السطر',v=>l.discount=v)),btn('ازالة',()=>{if(writable()){cart.lines.splice(i,1);renderCart();}}));
 if(Array.isArray(p?.serials)){const box=node('div');box.className='serials';box.setAttribute('aria-label','اختر IMEI');for(const code of new Set([...p.serials,...l.serials])){const b=btn(code,()=>{if(!writable())return;l.serials=l.serials.includes(code)?l.serials.filter(x=>x!==code):[...l.serials,code];l.quantity=l.serials.length;renderCart();});const selected=l.serials.includes(code);b.setAttribute('aria-pressed',String(selected));b.disabled=!p.serials.includes(code)&&!selected;box.append(b);}label.append(node('p','اختر IMEI لكل جهاز'),box);}
 row.append(label,controls);return row;
 }));if(!cart.lines.length)$('lines').append(node('p','السلة فارغة.'));
 $('payments').replaceChildren(...cart.payments.map((p,i)=>{const div=node('div'),s=node('select');div.className='payment';for(const [k,v] of Object.entries(methods))s.append(new Option(v,k));s.value=p.method;s.onchange=()=>p.method=s.value;div.append(lbl('طريقة الدفع',s),lbl('المبلغ (د.ا)',amountField(p.amount,'مبلغ الدفعة',v=>p.amount=v)),btn('ازالة',()=>{if(writable()){cart.payments.splice(i,1);renderCart();}}));return div;}));totals();
}
function metric(text,amount){const line=node('div');line.className='totals-line';line.append(node('dt',text),node('dd',money(amount)+' د.ا'));return line;}
function totals(){
 if(!cart.lines.length){$('totals').replaceChildren(metric('المجموع',0));return;}
 try{const t=quote(data.products,cart);$('totals').replaceChildren(metric('المجموع الفرعي',t.subtotal),metric('الضريبة',t.tax),metric('الخصم',t.discount),metric('المجموع',t.total),metric('المدفوع',t.paid),metric('المتبقي',t.balance));}
 catch(err){$('totals').replaceChildren(node('div',err?.message||'راجع تفاصيل السلة.'));}
}
function row(title,detail,action,onClick){const r=node('div'),copy=node('div');r.className='queue-row';copy.append(node('strong',title),node('br'),node('small',detail));r.append(copy,btn(action,onClick));return r;}
function queues(){
 $('drafts').replaceChildren(...data.drafts.map(d=>row('فاتورة معلقة',String(d.cart.lines.length)+' اصناف','استئناف',()=>{if(!writable()||(cart.lines.length&&id!==d.id&&!confirm('السلة الحالية غير المحفوظة ستستبدل. متابعة؟')))return;id=d.id;cart=structuredClone(d.cart);renderCart();status('تم استئناف الفاتورة.');})));
 $('sales').replaceChildren(...data.sales.map(s=>row(String(s.number??s.id),money(s.total)+' د.ا','عرض الوصل',()=>receipt(s))));
 if(!data.drafts.length)$('drafts').append(node('p','لا توجد فواتير معلقة.'));
 if(!data.sales.length)$('sales').append(node('p','لا توجد مبيعات معتمدة.'));
}
function receipt(s){
 const content=$('receipt-body'),h=node('h2','وصل تجريبي '+(s.number??''));h.id='receipt-title';const date=node('p',s.date??'');
 const table=node('table'),head=node('tr');table.className='receipt-table';for(const x of ['الصنف','الكمية','المبلغ'])head.append(node('th',x));table.append(head);
 for(const i of s.items??[]){const tr=node('tr'),desc=node('td',i.name??product(i.productId)?.name??i.productId);if(i.serials?.length)desc.append(node('br'),node('small','IMEI: '+i.serials.join('، ')));tr.append(desc,node('td',i.quantity),node('td',i.total==null?'—':money(i.total)));table.append(tr);}
 const dl=node('dl');dl.append(metric('الضريبة',s.tax),metric('الخصم',s.discount),metric('المجموع',s.total),metric('المدفوع',s.paid),metric('المتبقي',s.balance));for(const p of s.payments??[])dl.append(metric(methods[p.method]??p.method,p.amount));content.replaceChildren(h,date,table,dl);if(!$('receipt').open)$('receipt').showModal();
}
function setBusy(v){busy=v;for(const n of $('workspace').querySelectorAll('button,input,select'))n.disabled=v;catalog();}
async function refresh(){data=await register.read();catalog();queues();}
function reset(){cart=cart0();id=crypto.randomUUID();renderCart();}
async function submit(kind){if(!writable())return;if(!cart.lines.length){status('اضف صنفا اولا.',true);return;}if(![cart.discount,...cart.lines.map(l=>l.discount),...cart.payments.map(p=>p.amount)].every(Number.isSafeInteger)||!cart.lines.every(l=>Number.isSafeInteger(l.quantity))){status('تحقق من الكميات والمبالغ.',true);return;}
 setBusy(true);const cartId=id;try{
 if(kind==='hold'){await register.hold(cartId,cart);reset();await refresh();status('تم تعليق الفاتورة دون حجز المخزون.');}
 else{const result=await register.post(cartId,cart);await refresh();const sale=data.sales.find(s=>s.id===cartId)??result;if(!sale?.id)throw Error('لم يتم العثور على الوصل. اعد المحاولة من نفس السلة.');reset();receipt(sale);status('تم اعتماد البيع.');}
 }catch(err){status(err?.message||'تعذر حفظ العملية.',true);}finally{setBusy(false);}}
$('search').oninput=catalog;$('search').onkeydown=e=>{if(e.key!=='Enter')return;e.preventDefault();const q=clean(e.target.value);if(!q)return;const p=data.products.find(p=>clean(p.barcode)===q||clean(p.sku)===q);if(p&&(p.service||p.stock>0)){add(p);e.target.value='';catalog();}};
$('discount').oninput=e=>{cart.discount=parse(e.target);totals();};$('customer').oninput=e=>cart.customer=e.target.value;$('credit').onchange=e=>cart.credit=e.target.checked;
$('add-payment').onclick=()=>{if(writable()){cart.payments.push({method:'cash',amount:0});renderCart();}};
$('new').onclick=()=>{if(writable()&&(!cart.lines.length||confirm('استبدال السلة الحالية؟'))){reset();status('فاتورة جديدة.');}};
$('hold').onclick=()=>submit('hold');$('post').onclick=()=>submit('post');$('close').onclick=()=>$('receipt').close();$('print').onclick=()=>window.print();
try{register=await openRegister();await refresh();renderCart();$('workspace').hidden=false;status('السجل المحلي جاهز.');}catch(err){status('تعذر فتح السجل المحلي: '+(err?.message??''),true);}
