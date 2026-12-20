'use strict';
(() => {
 const paths=new Set(['foundation.html','foundation/backup.html','pos/branch.html','pos/returns.html','repairs/live.html','procurement/index.html','procurement/trade-in.html','procurement/exchange.html','warranties/index.html','crm/index.html','payments/index.html','payments/credit.html','payments/collect.html']);
 const root=new URL('./',location.href);
 let staffProfile=null,staffTools=[];
 const by=id=>document.getElementById(id);
 function open(target,path,label) {
  if(!target||!paths.has(path))return;
  const frame=document.createElement('iframe');frame.className='unified-module-frame';
  frame.title=label;frame.referrerPolicy='same-origin';frame.loading='eager';
  frame.setAttribute('sandbox','allow-same-origin allow-scripts allow-forms allow-popups allow-modals allow-downloads');
  let observe;
  frame.onload=()=>{
   observe?.disconnect();
   try{
    const d=frame.contentDocument;if(!d||!d.body||new URL(d.URL).origin!==location.origin)return;
    d.body.classList.add('catch-embedded');
    if(!d.getElementById('catch-embed-ui')){
     const style=d.createElement('link');style.rel='stylesheet';style.href=new URL('embedded.css?v=1',root).href;
     style.id='catch-embed-ui';d.head.append(style);
    }
    const fit=()=>{if(frame.isConnected){
     const size=Math.max(400,d.body.scrollHeight);frame.style.height=Math.min(6000,size+24)+'px';
    }};
    observe=new ResizeObserver(fit);observe.observe(d.body);fit();
   }catch{}
  };
  frame.src=new URL(path,root).href;target.replaceChildren(frame);
 }
 function catalog(profile){
  const grants=new Set(Array.isArray(profile.permissions)?profile.permissions:[]);
  return [
   {key:'sales',label:'المبيعات',path:'pos/branch.html',access:grants.has('inventory.read')&&(grants.has('sales.read')||grants.has('sales.write'))},
   {key:'products',label:'المخزون',path:'pos/branch.html',access:grants.has('inventory.read')&&!grants.has('sales.write')&&!grants.has('sales.read')},
   {key:'repairs',label:'الصيانة',path:'repairs/live.html',access:grants.has('repair.read')},
   {key:'returns',label:'المرتجعات',path:'pos/returns.html',access:grants.has('sales.read')},
   {key:'purchases',label:'المشتريات',path:'procurement/index.html',access:grants.has('purchase.read')},
   {key:'customers',label:'العملاء',path:'crm/index.html',access:grants.has('customer.read')},
   {key:'warranties',label:'الكفالات',path:'warranties/index.html',access:grants.has('repair.read')||grants.has('sales.read')},
   {key:'finance',label:'الذمم والتحصيل',path:'payments/index.html',access:grants.has('finance.read')||grants.has('finance.write')||grants.has('sales.write')}
  ].filter(x=>x.access);
 }
 function presentStaff(){
  if(!staffProfile)return;
  const nav=by('staff-links'), panel=by('staff-panel'), key=location.hash.slice(1), current=staffTools.find(x=>x.key===key)??staffTools[0];
  nav.replaceChildren(...staffTools.map(x=>{
   const a=document.createElement('a');a.textContent=x.label;a.href='#'+x.key;
   if(x.key===current?.key)a.setAttribute('aria-current','page');return a;
  }));
  if(!current){
   by('staff-title').textContent='مساحة العمل';panel.replaceChildren();
   const p=document.createElement('p');p.className='notice';p.textContent='ما في عمليات متاحة لهاد الحساب حاليا. راجع المالك لتحديد الصلاحيات.';panel.append(p);return;
  }
  by('staff-title').textContent=current.label;
  open(panel,current.path,current.label);
 }
 window.catchUnified={
  open,
  staff(profile){staffProfile=profile;staffTools=catalog(profile);presentStaff();},
  clear(){staffProfile=null;staffTools=[];by('staff-links').replaceChildren();by('staff-panel').replaceChildren();}
 };
 window.addEventListener('hashchange',presentStaff);
})();
