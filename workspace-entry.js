'use strict';
(() => {
 if(window.self!==window.top)return;
 const script=document.currentScript, route=script?.dataset.route||'dashboard', root=new URL('./',script.src);
 if(route==='branch-returns'){const p=new URLSearchParams(location.search);for(const k of ['branch','receipt'])if(p.has(k))root.searchParams.set(k,p.get(k));}root.hash=route;window.location.replace(root);
})();
