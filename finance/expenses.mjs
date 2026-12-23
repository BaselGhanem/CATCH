import {doc,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
export const expenseCategories={rent:'ايجار',utilities:'مياه وكهرباء واتصالات',salary:'رواتب مدفوعة',transport:'مواصلات',maintenance:'صيانة',supplies:'مستلزمات',marketing:'تسويق',other:'اخرى'};
export const expenseMethods={cash:'نقد',card:'بطاقة',cliq:'CliQ'};
export const expenseRef=s=>typeof s==='string'&&/^[A-Za-z0-9_.-]{1,80}$/.test(s)&&!['.','..'].includes(s);
export function expenseAmount(s){
 if(typeof s!=='string'||!/^\d{1,7}(\.\d{1,3})?$/.test(s))throw Error('ادخل مبلغ موجب بحد اقصى 3 منازل عشرية.');
 const [a,f='']=s.split('.'),n=Number(a)*1000+Number(f.padEnd(3,'0'));
 if(n<1||n>1000000000)throw Error('مبلغ خارج النطاق.');
 return n;
}
const fields=['reference','description','category','method','amount','actor'];
const identical=(a,b)=>fields.every(k=>a?.[k]===b?.[k]);
const refs=(db,b,id)=>['expenseIntents','operationRequests','expenseReceipts'].map(k=>doc(db,'erp','catchmobile','branches',b,k,id));
export async function requestExpense(db,b,uid,input){
 const amount=expenseAmount(input.amount),reference=input.reference,description=input.description.trim(),category=input.category,method=input.method;
 if(!expenseRef(reference)||!description||description.length>300||!Object.hasOwn(expenseCategories,category)||!Object.hasOwn(expenseMethods,method))throw Error('راجع التصنيف والمرجع والوصف.');
 const id='exp-'+reference,data={reference,description,category,method,amount,actor:uid};
 const [intent,review]=refs(db,b,id);
 await runTransaction(db,async tx=>{
  const old=await tx.get(intent);
  if(old.exists()){if(!identical(old.data(),data))throw Error('مرجع المصروف مستخدم سابقا.');return;}
  // Atomic pair: transaction uses deterministic ID; retry does not generate duplicate requests.
  const at=serverTimestamp();
  tx.set(intent,{...data,at});
  tx.set(review,{kind:'expense_request',reference:id,reason:description,actor:uid,at,status:'pending',decidedBy:null,decidedAt:null,decisionReason:null});
 });
 return id;
}
export async function postExpense(db,b,uid,id){
 const [intent,review,receipt]=refs(db,b,id);
 return runTransaction(db,async tx=>{
  const [a,r,p]=await Promise.all([intent,review,receipt].map(x=>tx.get(x))),i=a.data(),q=r.data(),existing=p.data();
  if(!i||!q||i.actor!==uid||q.actor!==uid||q.kind!=='expense_request'||q.reference!==id||q.status!=='approved'||q.decidedBy===uid||!q.decidedBy)throw Error('يتطلب المصروف موافقة مستقلة من مستخدم اخر.');
  if(existing){if(!identical(existing,i)||existing.approvedBy!==q.decidedBy)throw Error('المرجع مرتبط بمصروف مختلف.');return false;}
  tx.set(receipt,{...Object.fromEntries(fields.map(k=>[k,i[k]])),approvedBy:q.decidedBy,at:serverTimestamp()});
  return true;
 });
}
