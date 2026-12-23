import {before,after,test} from 'node:test';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc,updateDoc,deleteDoc,writeBatch,serverTimestamp,Timestamp} from 'firebase/firestore';
let env;
const root='erp/catchmobile/branches',path=(d,k,i,b='main')=>doc(d,root,b,k,i),db=id=>env.authenticatedContext(id).firestore();
const at=Timestamp.fromMillis(1000),later=Timestamp.fromMillis(2000);
const s=id=>({format:'spark-exchange-v1',qty:1,sku:'out-'+id,serial:'o-'+id,inSku:'in-'+id,inImei:'i-'+id,costVersion:'cost-'+id,total:100,tax:5,tradeCredit:70,paid:{cash:10,card:20,cliq:0},at,number:1,actor:'owner'});
before(async()=>{
 env=await initializeTestEnvironment({projectId:'demo-catchxr',firestore:{rules:readFileSync(process.env.CATCH_RULES_FILE??new URL('../firestore.rules',import.meta.url),'utf8')}});
 await env.withSecurityRulesDisabled(async c=>{
  const d=c.firestore(),b=writeBatch(d);
  for(const [id,m] of Object.entries({owner:{active:true,role:'owner'},manager:{active:true,role:'branch_manager',branchIds:['main'],permissions:['branch.read','sales.approve','sales.read']},foreign:{active:true,role:'branch_manager',branchIds:['other'],permissions:['branch.read','sales.approve']},cashier:{active:true,role:'cashier',branchIds:['main'],permissions:['branch.read','sales.read']}}))b.set(doc(d,'members',id),m);
  for(const branch of ['main','other'])b.set(doc(d,root,branch),{active:true});
  for(const id of ['x','y','moved','ordinary']){
   const a=s(id);b.set(path(d,'salesReceipts',id),id==='ordinary'?{...a,format:'spark-v1'}:a);
   b.set(path(d,'inventory',a.inSku),{productId:a.inSku,qty:1});b.set(path(d,'inventory',a.sku),{productId:a.sku,qty:0});
   b.set(path(d,'devices',a.inImei),{productId:a.inSku,exchangeId:id,costVersion:id,status:'متوفر',lastExchangeId:id,updatedAt:id==='moved'?later:at});
   b.set(path(d,'devices',a.serial),{productId:a.sku,saleId:id,costVersion:a.costVersion,status:'مباع',lastExchangeId:id,updatedAt:at});
  }
  await b.commit();
 });
});
after(()=>env?.cleanup());
const intent=(actor,id,sale=id)=>setDoc(path(db(actor),'exchangeReversalIntents',id),{saleId:sale,actor,at:serverTimestamp(),reason:'Physical exchange requested',status:'pending',decidedBy:null,decidedAt:null,decisionReason:null});
const approve=(actor,id)=>updateDoc(path(db(actor),'exchangeReversalIntents',id),{status:'approved',decidedBy:actor,decidedAt:serverTimestamp(),decisionReason:'Verified'});
function reverse(actor,id,opts={}){
 const d=db(actor),b=writeBatch(d),a=s(id),at=serverTimestamp(),mark={lastExchangeReversalId:id,updatedAt:at};
 b.set(path(d,'exchangeReversals',id),{format:'exchange-reversal-v1',intentId:id,actor,approvedBy:'manager',at,saleNumber:a.number,saleAt:a.at,sku:a.sku,serial:a.serial,costVersion:a.costVersion,inSku:a.inSku,inImei:a.inImei,total:a.total,tax:a.tax,tradeCredit:a.tradeCredit,paid:a.paid,...opts});
 b.update(path(d,'inventory',a.inSku),{...mark,qty:0});b.update(path(d,'inventory',a.sku),{...mark,qty:1});
 b.update(path(d,'devices',a.inImei),{...mark,status:'اعيد للعميل'});b.update(path(d,'devices',a.serial),{...mark,status:'متوفر'});
 return b.commit();
}
function payout(actor,id,method,amount,reference){
 const d=db(actor),b=writeBatch(d),at=serverTimestamp();
 b.set(doc(path(d,'exchangeReversals',id),'payouts',method),{amount,reference,note:'External payment evidence',actor,at});
 b.set(path(d,'exchangeRefundEvidence',reference),{saleId:id,method,at});return b.commit();
}
test('exact independently approved reversal, atomic stocks and immutable devices',async()=>{
 await assertFails(intent('cashier','x'));await assertFails(intent('owner','ordinary'));
 await assertSucceeds(intent('owner','x'));await assertFails(approve('owner','x'));await assertFails(approve('foreign','x'));
 await assertFails(reverse('owner','x'));await assertSucceeds(approve('manager','x'));
 await assertFails(reverse('owner','x',{total:99}));await assertFails(reverse('manager','x'));
 await assertSucceeds(reverse('owner','x'));await assertFails(reverse('owner','x'));
 await assertFails(deleteDoc(path(db('owner'),'exchangeReversals','x')));
 await assertSucceeds(intent('owner','moved'));await assertSucceeds(approve('manager','moved'));await assertFails(reverse('owner','moved'));
});
test('only exact original tender once; distinct payout reference cannot be reused',async()=>{
 await assertFails(payout('owner','y','cash',10,'e0'));
 await assertFails(payout('owner','x','cash',11,'e1'));await assertFails(payout('cashier','x','cash',10,'e1'));
 await assertFails(payout('owner','x','cliq',1,'e1'));
 await assertSucceeds(payout('owner','x','cash',10,'e1'));
 await assertFails(payout('owner','x','cash',10,'e2'));await assertFails(payout('owner','x','card',20,'e1'));
 await assertSucceeds(payout('owner','x','card',20,'e2'));
 await assertFails(deleteDoc(doc(path(db('owner'),'exchangeReversals','x'),'payouts','cash')));
});
