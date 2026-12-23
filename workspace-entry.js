'use strict';
(() => {
 const entry=document.currentScript;
 if(window.self!==window.top){const moduleUrl=new URL('single-store-display.mjs?v=delivery3',entry.src);import(moduleUrl.href).then(x=>x.mountSingleStoreDisplay()).catch(()=>{});return;}
 const script=entry, route=script?.dataset.route||'dashboard', root=new URL('./',script.src);
 if(route==='branch-returns'){const p=new URLSearchParams(location.search);for(const k of ['branch','receipt'])if(p.has(k))root.searchParams.set(k,p.get(k));}root.hash=route;window.location.replace(root);
})();
