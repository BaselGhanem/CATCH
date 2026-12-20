'use strict';
(() => {
 if(window.self!==window.top)return;
 const script=document.currentScript, route=script?.dataset.route||'dashboard', root=new URL('./',script.src);
 root.hash=route;window.location.replace(root);
})();
