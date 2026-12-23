import {mountExchangeReversal} from './exchange-reversal.mjs?v=print2';
import * as reversalFs from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {SINGLE_BRANCH_MODE,STORE_BRANCH_ID,visibleStoreRows,bindStoreField,verifyStoreBranch,storeRoleLabel} from '../single-branch.mjs?v=single1';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {getFirestore,doc,getDocFromServer,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
const app=initializeApp({apiKey:'AIzaSyAkLxyX9UOCk7AwwMdGiZ8ITiR_rKrFfmA',authDomain:'catch-262b5.firebaseapp.com',projectId:'catch-262b5',appId:'1:596446097181:web:d54fac69ddafa0d9273bf4'}),auth=getAuth(app),db=getFirestore(app),g=new GoogleAuthProvider();
const $=id=>document.getElementById(id),f=id=>$(id).value.trim(),msg=t=>$('status').textContent=t,jod=x=>(x/1000).toFixed(3)+' د.ا';
const ref=(b,...p)=>doc(db,'erp','catchmobile','branches',b,...p),good=s=>/^[A-Za-z0-9_.-]{1,128}$/.test(s)&&!['.','..'].includes(s);
const bOk=b=>/^[A-Za-z0-9_-]{1,40}$/.test(b)&&!b.startsWith('pos-test-');
const modes=['cash','card','cliq'];const money=x=>Number.isSafeInteger(x)&&x>=0&&x<=1e9;
const inputMoney=k=>{const n=$(k).valueAsNumber;return Number.isFinite(n)&&Math.abs(n*1000-Math.round(n*1000))<1e-5?Math.round(n*1000):NaN;};
let user=null,profile=null,ctx=null,busy=false,epoch=0;
const p=new URLSearchParams(location.search);$('branch').value=p.get('branch')??'';$('request').value=p.get('id')??'';
function reset(){ctx=null;$('offer').hidden=true;$('settle').hidden=true;$('detail').textContent='';}
$('branch').oninput=reset;$('request').oninput=reset;
async function work(fn){
 if(!user||!profile?.active||busy)return;busy=true;const t=epoch,buttons=[...document.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);
 try{await fn(user.uid,()=>epoch===t);}
 catch(e){if(t===epoch)msg(e.code==='permission-denied'?'رفض Firebase العملية. راجع القواعد والـIMEI والسعر والموافقة.':e.message);}
 finally{busy=false;buttons.forEach(b=>b.disabled=false);}
}
$('login').onclick=()=>signInWithPopup(auth,g).catch(e=>msg(e.message));$('logout').onclick=()=>signOut(auth);
onAuthStateChanged(auth,async u=>{
 const t=++epoch;user=u;profile=null;reset();$('workspace').hidden=true;$('login').hidden=!!u;$('logout').hidden=!u;
 if(!u){msg('سجل الدخول بحساب Google مصرح.');return;}
 try{const m=(await getDocFromServer(doc(db,'members',u.uid))).data();if(t!==epoch)return;
  const owner=m?.role==='owner',review=m?.role==='branch_manager'&&m.permissions?.includes('sales.approve')&&m.permissions?.includes('sales.read');
  if(!m?.active||!owner&&!review)throw Error('تسجيل الاستبدال للمالك ومراجعة الالغاء لمدير المحل المصرح.');
  if(SINGLE_BRANCH_MODE){const b=await verifyStoreBranch(db,doc,getDocFromServer,m);if(t!==epoch)return;bindStoreField($('branch'),b);}profile=m;$('workspace').hidden=false;$('find').hidden=!owner;
  const panel=document.getElementById('exchange-reversal-panel');mountExchangeReversal({container:panel,db,fs:reversalFs,branch:STORE_BRANCH_ID,uid:u.uid,owner,canReview:owner||review,isCurrent:()=>t===epoch});
  msg(owner?'افتح طلب تقييم جهاز مستعمل معتمد وغير منفذ.':'مراجعة الغاء الاستبدال المكتمل.');
 }catch(e){if(t===epoch)msg(e.message);}
});
async function load(b,id,uid,current){
 const [t,a,o]=(await Promise.all(['tradeInIntents','operationRequests','exchangeOffers'].map(k=>getDocFromServer(ref(b,k,id))))).map(x=>x.data());
 if(!current()||f('branch')!==b||f('request')!==id)return;
 if(t?.actor!==uid||a?.kind!=='tradein_assessment'||a?.status!=='approved'||a.reference!==id||a.decidedBy===uid)throw Error('لازم طلب معتمد سابقا ومنشأ من نفس الحساب.');
 ctx={b,id,trade:t,offer:o};
 $('offer').hidden=!!o;$('settle').hidden=!o;
 $('detail').textContent=o?'سعر الجهاز البديل مع الضريبة: '+jod(o.price+o.tax)+' | رصيد الاستبدال: '+jod(o.credit)+' | فرق السعر: '+jod(o.price+o.tax-o.credit)
   :'الجهاز المستلم: '+t.imei+' | التقييم المعتمد: '+jod(t.valueFils);
}
$('find').onsubmit=e=>{e.preventDefault();work(async(uid,current)=>{
 const b=f('branch'),id=f('request');if(!bOk(b)||!good(id))throw Error('راجع الفرع ومعرف الطلب.');
 reset();await load(b,id,uid,current);
});};
$('offer').onsubmit=e=>{e.preventDefault();work(async(uid,current)=>{
 if(!ctx||ctx.offer)return;
 const {b,id,trade}=ctx,sku=f('sku'),imei=f('imei');
 if(!good(sku)||!good(imei)||sku===trade.sku||imei===trade.imei)throw Error('حدد صنف ورقم جهاز بديلين.');
 const done=ref(b,'exchangeOffers',id);
 await runTransaction(db,async tx=>{
  const [branch,old,unit]=await Promise.all([tx.get(ref(b)),tx.get(done),tx.get(ref(b,'devices',imei))]);
  if(old.exists()){const a=old.data();if(a.actor!==uid||a.outSku!==sku||a.outImei!==imei)throw Error('يوجد عرض مختلف محفوظ لهاد الطلب.');return;}
  const data=unit.data(), pricing=branch.data()?.pricing;
  if(!['central','independent'].includes(pricing)||data?.status!=='متوفر'||data.productId!==sku||!good(data.costVersion))throw Error('الجهاز البديل او التسعيرة غير متاحة.');
  const price=(await tx.get(pricing==='independent'?ref(b,'priceLists',sku):doc(db,'erp','catchmobile','centralPrices',sku))).data();
  if(!money(price?.sellFils)||!Number.isInteger(price?.taxBps)||price.taxBps<0||price.taxBps>10000||trade.valueFils>price.sellFils)throw Error('لا يوجد سعر معتمد او الاستبدال بحاجة لصرف فرق للعميل.');
  const at=serverTimestamp(), tax=Math.floor((price.sellFils*price.taxBps+5000)/10000);
  tx.set(done,{inSku:trade.sku,inImei:trade.imei,outSku:sku,outImei:imei,outCostVersion:data.costVersion,price:price.sellFils,tax,credit:trade.valueFils,pricing,actor:uid,at});
  tx.set(doc(db,'erp','catchmobile','imeiRegistry',trade.imei),{branchId:b,receiptId:id,at});
  tx.set(ref(b,'devices',trade.imei),{productId:trade.sku,status:'بانتظار الاستبدال',exchangeId:id,costVersion:id,openedAt:at});
  tx.set(ref(b,'costVersions',id),{productId:trade.sku,serial:trade.imei,costFils:trade.valueFils,openedAt:at});
 });
 if(current()){await load(b,id,uid,current);msg('تم حجز رقم الجهاز المستلم. ما تغير رصيد المخزون لسه.');}
});};
$('settle').onsubmit=e=>{e.preventDefault();work(async(uid,current)=>{
 if(!ctx?.offer)return;const {b,id,offer:o}=ctx, paid=Object.fromEntries(modes.map(k=>[k,inputMoney(k)])), total=o.price+o.tax;
 if(!Object.values(paid).every(money)||Object.values(paid).reduce((a,b)=>a+b,0)!==total-o.credit)throw Error('الدفعات لازم تساوي فرق السعر المعروض.');
 const invoiceRef=ref(b,'salesReceipts',id), ctr=ref(b,'counters','pos'), sIn=ref(b,'inventory',o.inSku),sOut=ref(b,'inventory',o.outSku);
 const dIn=ref(b,'devices',o.inImei),dOut=ref(b,'devices',o.outImei);
 const number=await runTransaction(db,async tx=>{
  const [old,c,si,so,di,do_]=await Promise.all([invoiceRef,ctr,sIn,sOut,dIn,dOut].map(p=>tx.get(p)));
  if(old.exists()){const x=old.data();if(x.format!=='spark-exchange-v1'||x.actor!==uid||modes.some(k=>x.paid?.[k]!==paid[k]))throw Error('معرف الاستبدال مرتبط بحركة او دفع مختلف.');return x.number;}
  if(!Number.isSafeInteger(si.data()?.qty)||si.data().qty<0||!Number.isSafeInteger(so.data()?.qty)||so.data().qty<1||
    di.data()?.status!=='بانتظار الاستبدال'||di.data()?.exchangeId!==id||do_.data()?.status!=='متوفر')throw Error('حالة المخزون او الاجهزة تغيرت.');
  const prev=c.data()?.seq??0;if(!Number.isSafeInteger(prev)||prev<0||prev>=999999999)throw Error('عداد الفواتير يحتاج مراجعة.');
  const at=serverTimestamp(),num=prev+1;
  tx.set(invoiceRef,{format:'spark-exchange-v1',actor:uid,at,pricing:o.pricing,number:num,sku:o.outSku,qty:1,serial:o.outImei,costVersion:o.outCostVersion,unitPrice:o.price,tax:o.tax,total,paid,inSku:o.inSku,inImei:o.inImei,tradeCredit:o.credit});
  tx.set(ctr,{seq:num,lastId:id,at});
  tx.update(sIn,{qty:si.data().qty+1,lastExchangeId:id,updatedAt:at});
  tx.update(sOut,{qty:so.data().qty-1,lastExchangeId:id,updatedAt:at});
  tx.update(dIn,{status:'متوفر',lastExchangeId:id,updatedAt:at});
  tx.update(dOut,{status:'مباع',saleId:id,lastExchangeId:id,updatedAt:at});return num;
 });
 if(current()){$('settle').hidden=true;msg('تم تسجيل الاستبدال وتحديث الجهازين ضمن فاتورة '+number+'. لم يتم تحويل اي مبلغ.');}
});};
