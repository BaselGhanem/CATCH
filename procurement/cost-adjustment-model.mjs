const key=s=>typeof s==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(s)&&!['.','..'].includes(s);
const money=x=>Number.isSafeInteger(x)&&x>=0&&x<=1e9;
const ensure=(b,msg)=>{if(!b)throw Error(msg);};
const time=x=>x!=null&&typeof x.toMillis==='function'&&Number.isFinite(x.toMillis());
const sameTime=(a,b)=>time(a)&&time(b)&&a.isEqual(b);
export function costAdjustment({kind,sourceId,expenseId,receipt,device,product,baseCost,expense,reason,actor,at}){
 ensure(['freight','refurbish'].includes(kind)&&[sourceId,expenseId,actor].every(key),'المراجع غير صحيحة.');
 ensure(expense&&expenseId==='exp-'+expense.reference&&money(expense.amount)&&expense.amount>0&&key(expense.actor)&&key(expense.approvedBy)&&expense.actor!==expense.approvedBy&&time(expense.at),'مصروف فعلي معتمد غير متاح.');
 ensure(expense.category===(kind==='freight'?'transport':'maintenance'),'تصنيف المصروف يجب ان يتطابق مع نوع التحميل.');
 let sku,baseVersion,baseCostFils,quantity,sourceAt;
 if(kind==='freight'){
  ensure(receipt&&key(receipt.sku)&&key(receipt.costVersion)&&Number.isSafeInteger(receipt.qty)&&receipt.qty>=1&&receipt.qty<=999&&money(receipt.costFils)&&receipt.totalFils===receipt.qty*receipt.costFils&&time(receipt.at),'وصل استلام غير صالح.');
  ({sku,costVersion:baseVersion,costFils:baseCostFils,qty:quantity,at:sourceAt}=receipt);
 }else{
  ensure(device?.status==='متوفر'&&key(device.productId)&&key(device.costVersion)&&product?.trackSerial===true&&/^\d{15}$/.test(sourceId),'الجهاز المسلسل يجب ان يكون متاحا.');
  ensure(baseCost?.productId===device.productId&&baseCost.serial===sourceId&&money(baseCost.costFils),'نسخة تكلفة الجهاز غير متاحة.');
  sku=device.productId;baseVersion=device.costVersion;baseCostFils=baseCost.costFils;quantity=1;sourceAt=device.updatedAt??device.openedAt;
  ensure(time(sourceAt),'لا يوجد تاريخ حالة موثق للجهاز.');
 }
 const expenseFils=expense.amount,totalFils=baseCostFils*quantity+expenseFils;
 ensure(Number.isSafeInteger(totalFils)&&totalFils>0&&totalFils<=1e9,'التكلفة تتجاوز الحد.');
 const unitFils=Math.floor(totalFils/quantity),remainderFils=totalFils-unitFils*quantity;
 reason=typeof reason==='string'?reason.trim():'';
 ensure(reason.length>=1&&reason.length<=300,'اكتب تفسير ارتباط المصروف بالمصدر.');
 return {kind,sourceId,expenseId,sku,baseVersion,baseCostFils,quantity,sourceAt,expenseFils,totalFils,unitFils,remainderFils,reason,actor,at,status:'pending',decidedBy:null,decidedAt:null,decisionReason:null};
}
export function sameBasis(a,b){
 return ['kind','sourceId','expenseId','sku','baseVersion','baseCostFils','quantity','expenseFils','totalFils','unitFils','remainderFils','reason','actor'].every(k=>a[k]===b[k])&&sameTime(a.sourceAt,b.sourceAt);
}
export function costPosting(i,id,approver,decisionReason,at){
 ensure(i?.status==='pending'&&i.actor!==approver&&key(id)&&key(approver),'اعتماد مستقل مطلوب.');
 decisionReason=typeof decisionReason==='string'?decisionReason.trim():'';
 ensure(decisionReason.length>=1&&decisionReason.length<=300,'اكتب سبب الاعتماد.');
 const {kind,sourceId,expenseId,sku,baseVersion,baseCostFils,quantity,sourceAt,expenseFils,totalFils,unitFils,remainderFils,actor:requestActor}=i;
 const movement={kind,sourceId,expenseId,sku,baseVersion,baseCostFils,quantity,sourceAt,expenseFils,totalFils,unitFils,remainderFils,requestActor,approvedBy:approver,at};
 const version=kind==='freight'?{sourceId,sku,baseVersion,baseCostFils,quantity,freightFils:expenseFils,totalFils,unitFils,remainderFils,at}:{productId:sku,serial:sourceId,costFils:unitFils,openedAt:at,capitalizedExpense:true,priorCostVersion:baseVersion,refurbishMovementId:id};
 return {movement,version,decision:{status:'posted',decidedBy:approver,decidedAt:at,decisionReason},lock:{movementId:id,at},device:kind==='refurbish'?{costVersion:id,lastRefurbishId:id,updatedAt:at}:null};
}
