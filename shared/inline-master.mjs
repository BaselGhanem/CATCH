import * as sdk from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {CUSTOMER_GOOGLE_EMAIL_ENABLED} from './customer-google-email.mjs';
import {masterAccess,createParty,createItem} from './inline-master-store.mjs?v=delivery2';
const el=(tag,text)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;};
const labels={customer:'عميل',supplier:'مورد',item:'صنف'};
const styleId='catch-inline-master-style';
function styles(){if(document.getElementById(styleId))return;const s=el('style');s.id=styleId;s.textContent='.inline-master-tools{display:flex;gap:.4rem;flex-wrap:wrap;margin:.35rem 0 .7rem}.inline-master-tools button{min-height:2.5rem}.inline-master-dialog{max-width:min(92vw,480px);width:100%;max-height:85dvh;overflow:auto;padding:1.2rem;border-radius:18px;border:1px solid #7b536950;background:var(--surface,#fff);color:inherit;box-shadow:0 20px 65px #0004}.inline-master-dialog::backdrop{background:#16102299;backdrop-filter:blur(4px)}.inline-master-dialog form{display:grid;gap:.6rem}.inline-master-dialog label{display:grid;gap:.28rem}.inline-master-dialog input:not([type=checkbox]){width:100%;min-height:2.5rem}.inline-master-dialog [hidden]{display:none!important}.inline-master-actions{display:flex;gap:.5rem;flex-wrap:wrap}.inline-master-results{display:grid;gap:.25rem;max-height:230px;overflow:auto}';document.head.append(s);}
function input(form,name,label,{type='text',maxLength,required=true,step,min}={}){const l=el('label',label),f=el('input');f.name=name;f.type=type;f.required=required;if(maxLength)f.maxLength=maxLength;if(step)f.step=step;if(min!=null)f.min=min;l.append(f);form.append(l);return f;}
function button(title){const b=el('button',title);b.type='button';return b;}
/** Keeps the originating operational form untouched, except selecting the chosen record. */
export function mountInlineMaster({db,field,kind,context,wholesaleOnly=false,onSelect=()=>{},isBusy=()=>false,search=true,visible=()=>true}){
 if(!field||!labels[kind])return {refresh(){},dispose(){}};
 styles();const holder=el('div');holder.className='inline-master-tools';
 const pick=button('اختيار '+labels[kind]),add=button('+ اضافة '+labels[kind]+' جديد');
 const selectedName=el('small');selectedName.setAttribute('role','status');holder.append(pick,add,selectedName);(field.closest('label')??field).insertAdjacentElement('afterend',holder);
 let activeDialog=null,opened=null,selectedId=null;
 function clearName(){if(field.value!==selectedId){selectedName.textContent='';selectedId=null;}}
 field.addEventListener('input',clearName);field.addEventListener('change',clearName);field.form?.addEventListener('reset',()=>queueMicrotask(clearName));
 const matches=c=>{const x=context();return field.isConnected&&x?.uid===c.uid&&x?.branch===c.branch&&x.member?.active===true;};
 function refresh(){clearName();const a=masterAccess(context(),kind,wholesaleOnly);pick.hidden=!search||!a.read;add.hidden=!a.create;holder.hidden=!visible()||pick.hidden&&add.hidden;if(opened&&!matches(opened))activeDialog?.close();}
 function select(c,record){
  if(!matches(c))throw Error('تغير الحساب او المحل. لم يتم اختيار السجل.');
  if(field.tagName==='SELECT'&&![...field.options].some(x=>x.value===record.id))field.append(new Option(record.displayName||record.name||record.id,record.id));
  field.value=record.id;selectedId=record.id;selectedName.textContent='المحدد: '+(record.displayName||record.name||record.id);onSelect(record);activeDialog.close();
 }
 function launch(mode){
  const c=context(),access=masterAccess(c,kind,wholesaleOnly);
  if(!visible()||isBusy()||!c||!(mode==='create'?access.create:access.read))return;
  activeDialog?.close();const d=el('dialog');d.dir='rtl';d.className='inline-master-dialog';activeDialog=d;opened=c;document.body.append(d);
  d.addEventListener('close',()=>{if(activeDialog===d){activeDialog=null;opened=null;}d.remove();});
  const title=el('h2',(mode==='create'?'تعريف ':'اختيار ')+labels[kind]);const message=el('p');message.setAttribute('role','status');const f=el('form'),actions=el('div');actions.className='inline-master-actions';const cancel=button('رجوع');cancel.onclick=()=>d.close();const submit=el('button',mode==='create'?'حفظ واختيار':'بحث');submit.type='submit';actions.append(submit,cancel);d.append(title,message,f);
  let running=false;
  if(mode==='create'){
   const newId=crypto.randomUUID();let wholesale;
   if(kind==='item'){
    input(f,'sku','SKU',{maxLength:70});input(f,'name','اسم الصنف',{maxLength:120});input(f,'barcode','الباركود (اختياري)',{required:false,maxLength:40});
    input(f,'cost','التكلفة الفعلية (JOD)',{type:'number',step:'0.001',min:'0'});input(f,'price','سعر البيع (JOD)',{type:'number',step:'0.001',min:'0.001'});input(f,'tax','نسبة الضريبة %',{type:'number',step:'0.01',min:'0'});
    f.append(el('p','سيتم تعريف صنف غير مسلسل برصيد صفر. اضافة المخزون تتم بحركة استلام فعلية. لن يغير سعر او رصيد اي صنف موجود.'));
   }else{
    input(f,'displayName','الاسم',{maxLength:120});input(f,'mobile','رقم الهاتف الفعلي',{type:'tel',maxLength:24});
    if(kind==='customer'&&CUSTOMER_GOOGLE_EMAIL_ENABLED){input(f,'googleEmail','بريد حساب Google (اختياري)',{type:'email',maxLength:254,required:false});f.append(el('small','البريد لا يمنح الوصول تلقائيا. يلزم اعتماد الحساب.'));}
    if(kind==='customer'&&c.member.role==='owner'){wholesale=input(f,'wholesale','تصنيف جملة',{type:'checkbox',required:false});wholesale.checked=wholesaleOnly;wholesale.disabled=wholesaleOnly;}
   }
   f.onsubmit=async e=>{e.preventDefault();if(running||!matches(c)||!masterAccess(context(),kind,wholesaleOnly).create)return;
    running=true;submit.disabled=true;cancel.disabled=true;message.textContent='جاري الحفظ الفعلي…';
    try{const values=Object.fromEntries(new FormData(f));if(wholesale)values.wholesale=wholesale.checked;
     const r=kind==='item'?await createItem({db,sdk,context:c,values}):await createParty({db,sdk,context:c,kind,id:newId,values,wholesaleOnly});
     select(c,r);
    }catch(x){message.textContent=x?.code==='permission-denied'?'لا توجد صلاحية لحفظ هذا التعريف.':x.message;}
    finally{running=false;submit.disabled=false;cancel.disabled=false;}
   };
  }else{
   const term=input(f,'term','بداية الاسم',{maxLength:120}),results=el('div');results.className='inline-master-results';f.append(results);
   f.onsubmit=async e=>{e.preventDefault();if(running||!matches(c))return;const q=term.value.trim();if(!q)return;
    running=true;submit.disabled=true;results.replaceChildren();message.textContent='جاري البحث…';
    try{const name=kind==='item'?'name':'displayName',collection=kind==='item'?'catalog':kind==='supplier'?'suppliers':'crmContacts';
     const rows=await sdk.getDocsFromServer(sdk.query(sdk.collection(db,'erp','catchmobile','branches',c.branch,collection),sdk.orderBy(name),sdk.startAt(q),sdk.endAt(q+'\uf8ff'),sdk.limit(50)));
     if(!matches(c))return;
     for(const snap of rows.docs){const x=snap.data();if(x.active===false||x.archived===true||wholesaleOnly&&x.wholesale!==true)continue;const b=button((x[name]||snap.id)+' | '+snap.id);b.onclick=()=>select(c,{id:snap.id,...x});results.append(b);}
     message.textContent=results.childElementCount?'اختر السجل المطلوب.':'لا توجد نتيجة مطابقة.';
    }catch(x){message.textContent=x?.code==='permission-denied'?'صلاحية البحث غير متاحة.':x.message;}
    finally{running=false;submit.disabled=false;}
   };
  }
  f.append(actions);d.addEventListener('cancel',e=>{if(running)e.preventDefault();});d.showModal();
 }
 add.onclick=()=>launch('create');pick.onclick=()=>launch('search');refresh();
 return {refresh,dispose(){activeDialog?.close();holder.remove();}};
}
