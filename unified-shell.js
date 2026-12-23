'use strict';
(() => {
 const modules=[
  {key:'branch-sales',label:'نقطة البيع',path:'pos/branch.html',grants:['inventory.read'],any:['sales.read','sales.write']},
  {key:'branch-stock',label:'المخزون والتشغيل',path:'branches.html',grants:['inventory.read']},
  {key:'branch-stockcount',label:'الجرد الفعلي',path:'inventory/count.html',grants:['inventory.read']},
  {key:'branch-opening',label:'ادخال رصيد افتتاحي',path:'pos/opening.html',owner:true},
  {key:'branch-returns',label:'المرتجعات',path:'pos/returns.html',grants:['sales.read']},
  {key:'branch-repairs',label:'الصيانة',path:'repairs/live.html',grants:['repair.read']},
  {key:'branch-purchases',label:'المشتريات',path:'procurement/index.html',grants:['purchase.read']},
  {key:'branch-tradein',label:'شراء المستعمل',path:'procurement/trade-in.html',grants:['cost.read','inventory.read']},
  {key:'branch-exchange',label:'الاستبدال',path:'procurement/exchange.html',grants:['inventory.read','sales.write']},
  {key:'branch-customers',label:'العملاء',path:'crm/index.html',grants:['customer.read']},
  {key:'branch-warranties',label:'الكفالات',path:'warranties/index.html',any:['repair.read','sales.read']},
  {key:'branch-credit',label:'الذمم والاقساط',path:'payments/index.html',any:['finance.read','finance.write','sales.write']},
  {key:'branch-credit-sale',label:'بيع بالاقساط',path:'payments/credit.html',grants:['sales.write','finance.write']},
  {key:'branch-payment',label:'تحصيل دفعة',path:'payments/collect.html',grants:['finance.write']},
  {key:'branch-finance',label:'المحاسبة والتقارير المالية',path:'finance/index.html',any:['finance.read','finance.write']},
  {key:'branch-insights',label:'التحليلات ومؤشرات الاداء',path:'analytics/index.html',any:['sales.read','inventory.read','repair.read']},
  {key:'branch-portal-admin',label:'ادارة بوابة العملاء',path:'portal/admin.html',owner:true},
  {key:'branch-admin',label:'ادارة المستخدمين',path:'foundation.html',owner:true},
  {key:'branch-backup',label:'النسخ الاحتياطي',path:'foundation/backup.html',owner:true}
 ];
 const paths=new Set(modules.map(x=>x.path));
 const root=new URL('./',location.href);
 let staffProfile=null,staffTools=[];
 const by=id=>document.getElementById(id);
 function open(target,path,label) {
  if(!target||!paths.has(path))return;
  const frame=document.createElement('iframe');frame.className='unified-module-frame';
  frame.title=label;frame.referrerPolicy='same-origin';frame.loading='eager';
  frame.setAttribute('sandbox','allow-same-origin allow-scripts allow-forms allow-popups allow-modals allow-downloads');
  let observe;const loader=document.createElement('div');loader.className='catch-module-loader';loader.setAttribute('role','status');loader.setAttribute('aria-live','polite');let badge=document.createElement('div');badge.className='catch-loading-symbol';const img=document.createElement('img');img.src=new URL('assets/catch-mobile-logo.jpeg',root).href;img.alt='CATCH MOBILE';img.width=84;img.height=84;badge.append(img);const labelNode=document.createElement('p');labelNode.textContent='جاري تجهيز '+label;loader.append(badge,labelNode);frame.hidden=true;const ready=()=>{loader.remove();frame.hidden=false;};const safeTimeout=setTimeout(ready,12000);
  frame.onload=()=>{clearTimeout(safeTimeout);ready();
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
  const url=new URL(path,root);url.searchParams.set("v","single-store-ui1");const query=new URLSearchParams(location.search);if(path==='pos/returns.html'){for(const k of ['branch','receipt'])if(query.has(k))url.searchParams.set(k,query.get(k));}frame.src=url.href;target.replaceChildren(loader,frame);
 }
 function catalog(profile){
  if(profile.role==='owner')return modules;
  const grants=new Set(Array.isArray(profile.permissions)?profile.permissions:[]);
  return modules.filter(x=>!x.owner&&(x.grants??[]).every(k=>grants.has(k))&&(!x.any||x.any.some(k=>grants.has(k))));
 }
 const legacyRoutes={sales:'branch-sales',products:'branch-stock',repairs:'branch-repairs',returns:'branch-returns',purchases:'branch-purchases',customers:'branch-customers',warranties:'branch-warranties',finance:'branch-credit',reports:'branch-insights'};
 function presentStaff(){
  if(!staffProfile)return;
  const nav=by('staff-links'), panel=by('staff-panel'), key=location.hash.slice(1), current=staffTools.find(x=>x.key===(legacyRoutes[key]||key))??(staffProfile.role==='owner'?staffTools.find(x=>x.key==='branch-insights'):null)??staffTools[0];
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
  open, modules,
  staff(profile){staffProfile=profile;staffTools=catalog(profile);presentStaff();},
  clear(){staffProfile=null;staffTools=[];by('staff-links').replaceChildren();by('staff-panel').replaceChildren();}
 };
 window.addEventListener('hashchange',presentStaff);
})();
