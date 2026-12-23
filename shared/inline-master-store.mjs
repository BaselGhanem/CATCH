const key=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,40}$/.test(s)&&!s.startsWith('pos-test-');
const refId=s=>typeof s==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(s)&&!['.','..'].includes(s);
const allows=(m,p,b)=>m?.active===true&&(m.role==='owner'||m.branchIds?.includes(b)&&m.permissions?.includes(p));
export function masterAccess(context,kind,wholesale=false){
 const {uid,branch,member,pricing}=context??{};
 if(!uid||!key(branch)||!allows(member,'branch.read',branch))return {read:false,create:false};
 const can=p=>allows(member,p,branch);
 if(kind==='item')return {read:can('inventory.read'),create:member.role==='owner'&&pricing==='independent'};
 if(kind==='supplier')return {read:can('purchase.read')&&can('cost.read'),create:can('purchase.read')&&can('purchase.write')&&can('cost.read')};
 return {read:can('customer.read'),create:can('customer.read')&&can('customer.write')&&(!wholesale||member.role==='owner')};
}
const invalid=message=>{throw Error(message);};
export const cleanPhone=s=>String(s??'').trim().replace(/[٠-٩]/g,v=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(v))).replace(/[۰-۹]/g,v=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(v)));
export function partyFields(values,kind,wholesaleAllowed){
 const displayName=String(values.displayName??'').trim(),mobile=cleanPhone(values.mobile);
 if(!displayName||displayName.length>120||mobile.length<7||mobile.length>24||!/^([0-9+() -]+)$/.test(mobile)||(mobile.match(/[0-9]/g)||[]).length<7)invalid('راجع الاسم ورقم الهاتف الفعلي.');
 const wholesale=kind==='customer'&&values.wholesale===true;
 if(wholesale&&!wholesaleAllowed)invalid('تصنيف عميل الجملة للمالك فقط.');
 const email=kind==='customer'?String(values.googleEmail??'').trim().toLowerCase():'';
 if(email&&(email.length>254||!(/^[^\s@]+@[^\s@]+\.[^\s@]+$/).test(email)))invalid('راجع بريد حساب Google.');
 return {displayName,mobile,archived:false,...(wholesale?{wholesale:true}:{}),...(email?{googleEmail:email}:{})};
}
function decimal(value,scale){const s=String(value??'').trim(),digits=Math.log10(scale);if(!new RegExp('^\\d+(?:\\.\\d{1,'+digits+'})?$').test(s))return NaN;const n=Number(s)*scale;return Math.abs(n-Math.round(n))<1e-5&&Number.isSafeInteger(Math.round(n))?Math.round(n):NaN;}
export function itemFields(v){
 const sku=String(v.sku??'').trim().toUpperCase(),name=String(v.name??'').trim(),barcode=String(v.barcode??'').trim(),sellFils=decimal(v.price,1000),costFils=decimal(v.cost,1000),taxBps=decimal(v.tax,100);
 if(!/^[A-Z0-9_-]{1,70}$/.test(sku)||!name||name.length>120||barcode.length>40||!Number.isSafeInteger(sellFils)||sellFils<1||sellFils>1e9||!Number.isSafeInteger(costFils)||costFils<0||costFils>sellFils||!Number.isSafeInteger(taxBps)||taxBps<0||taxBps>10000)invalid('راجع SKU والاسم والسعر والتكلفة ونسبة الضريبة الفعلية.');
 return {sku,name,barcode,qty:0,sellFils,costFils,taxBps};
}
const branchPath=(db,sdk,b,...parts)=>sdk.doc(db,'erp','catchmobile','branches',b,...parts);
export async function createParty({db,sdk,context,kind,id,values,wholesaleOnly=false}){
 if(!['customer','supplier'].includes(kind)||!masterAccess(context,kind,wholesaleOnly).create||!refId(id))invalid('صلاحية الاضافة غير متاحة.');
 const {uid,branch,member}=context,fields=partyFields(values,kind,member.role==='owner');
 if(wholesaleOnly&&!fields.wholesale)invalid('يجب تصنيف العميل جملة.');
 const p=branchPath(db,sdk,branch,kind==='customer'?'crmContacts':'suppliers',id);
 await sdk.runTransaction(db,async tx=>{
  const old=await tx.get(p);
  if(old.exists()){
   const x=old.data();if(x.createdBy===uid&&x.displayName===fields.displayName&&x.mobile===fields.mobile&&x.archived===false&&!!x.wholesale===!!fields.wholesale&&(x.googleEmail||'')===(fields.googleEmail||''))return;
   invalid('المرجع موجود ببيانات اخرى.');
  }
  const at=sdk.serverTimestamp();tx.set(p,{...fields,createdBy:uid,createdAt:at,updatedBy:uid,updatedAt:at});
 });
 const persisted=await sdk.getDocFromServer(p);if(!persisted.exists()||persisted.data()?.archived!==false)invalid('لم يتم التحقق من حفظ الجهة.');
 return {id,...persisted.data()};
}
export async function createItem({db,sdk,context,values}){
 if(!masterAccess(context,'item').create)invalid('تعريف صنف جديد للمالك في محل بتسعير مستقل فقط.');
 const {uid,branch}=context,{sku,...fields}=itemFields(values),r=branchPath(db,sdk,branch,'openingRecords',sku);
 await sdk.runTransaction(db,async tx=>{
  const old=await tx.get(r);
  if(old.exists()){
   if(Object.entries({...fields,actor:uid}).every(([k,v])=>old.data()[k]===v))return;
   invalid('هذا الصنف معرف بالفعل؛ لا يتم استبداله.');
  }
  const at=sdk.serverTimestamp();tx.set(r,{...fields,actor:uid,at});
  tx.set(branchPath(db,sdk,branch,'catalog',sku),{productId:sku,sku,name:fields.name,barcode:fields.barcode,trackSerial:false,active:true,openedAt:at});
  tx.set(branchPath(db,sdk,branch,'inventory',sku),{productId:sku,qty:0,costVersion:sku,openedAt:at});
  tx.set(branchPath(db,sdk,branch,'priceLists',sku),{productId:sku,sellFils:fields.sellFils,taxBps:fields.taxBps,active:true,openedAt:at});
  tx.set(branchPath(db,sdk,branch,'costVersions',sku),{productId:sku,costFils:fields.costFils,openedAt:at});
 });
 const [cat,stock,price]=await Promise.all(['catalog','inventory','priceLists'].map(k=>sdk.getDocFromServer(branchPath(db,sdk,branch,k,sku))));
 if(!cat.exists()||!stock.exists()||!price.exists())invalid('لم يتم التحقق من تعريف الصنف.');
 return {id:sku,...cat.data(),stock:stock.data(),price:price.data()};
}
