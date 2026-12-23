export const maxQty=1_000_000;
export const validQty=q=>Number.isSafeInteger(q)&&q>=0&&q<=maxQty;
export const version=s=>s&&Object.hasOwn(s,'updatedAt')?s.updatedAt:s?.openedAt??null;
export const isTimestamp=t=>t!=null&&Number.isSafeInteger(t.seconds)&&Number.isSafeInteger(t.nanoseconds)&&t.nanoseconds>=0&&t.nanoseconds<1e9;
export const sameVersion=(a,b)=>isTimestamp(a)&&isTimestamp(b)&&a.seconds===b.seconds&&a.nanoseconds===b.nanoseconds;
const idOk=id=>typeof id==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(id)&&id!=='.'&&id!=='..';
export const eligible=(sku,stock,product)=>idOk(sku)&&stock?.productId===sku&&product?.productId===sku&&product?.trackSerial===false&&(product.active===undefined||product.active===true)&&validQty(stock.qty)&&isTimestamp(version(stock));
export const isCurrent=(request,stock,product)=>eligible(request.sku,stock,product)&&request.beforeQty===stock.qty&&sameVersion(request.beforeVersion,version(stock));
function ensure(ok,message){if(!ok)throw Error(message)}
function note(t){const x=String(t??'').trim();ensure(x.length>0&&x.length<=300,'اكتب سببا واضحا لا يزيد عن 300 حرف.');return x;}
export function makeCount({sku,stock,product,countedQty,reason,actor,at}){
 ensure(eligible(sku,stock,product),'الصنف غير مؤهل للجرد بالكمية. تحقق من بيانات الصنف ورصيد الفرع.');
 ensure(validQty(countedQty),'الكمية الفعلية يجب ان تكون عددا صحيحا من صفر الى مليون.');
 return {sku,beforeQty:stock.qty,beforeVersion:version(stock),countedQty,reason:note(reason),actor,at,status:'pending',decidedBy:null,decidedAt:null,decisionReason:null};
}
export function decision(request,actor,status,reason,at){
 ensure(request?.status==='pending','الطلب لم يعد معلقا.');
 ensure(['posted','rejected','cancelled'].includes(status),'قرار غير معروف.');
 ensure(status==='cancelled'?request.actor===actor:request.actor!==actor,'يلزم مستخدم اخر مستقل لاعتماد او رفض الجرد.');
 return {status,decidedBy:actor,decidedAt:at,decisionReason:note(reason)};
}
export function posting({request,id,stock,product,actor,reason,at}){
 ensure(isCurrent(request,stock,product),'تغير رصيد الصنف بعد تسجيل الجرد. الغ او ارفض الطلب ثم سجل جردا جديدا.');
 const change=decision(request,actor,'posted',reason,at);
 return {change,inventory:{qty:request.countedQty,lastStockCountId:id,updatedAt:at},
 movement:{sku:request.sku,beforeQty:request.beforeQty,countedQty:request.countedQty,delta:request.countedQty-request.beforeQty,requestActor:request.actor,approvedBy:actor,at}};
}
