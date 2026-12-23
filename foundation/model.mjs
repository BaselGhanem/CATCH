export const ROLE_NAMES={owner:'المالك',branch_manager:'مدير الفرع',cashier:'كاشير',sales_rep:'مندوب المبيعات',technician:'فني الصيانة',warehouse_keeper:'امين المستودع',accountant:'المحاسب',purchasing_officer:'مسؤول المشتريات',auditor:'المدقق'};
export const CAP_LABELS={'branch.read':'عرض الفرع','staff.manage':'ادارة الموظفين','sales.read':'عرض المبيعات','sales.write':'انشاء المبيعات','sales.approve':'اعتماد الخصومات والمرتجعات','inventory.read':'عرض المخزون','inventory.write':'حركة المخزون','transfer.request':'طلب تحويل','transfer.approve':'اعتماد طلب تحويل','sales.cancel.request':'طلب الغاء فاتورة','sales.cancel.approve':'اعتماد الغاء فاتورة','prices.request':'طلب تعديل سعر','prices.approve':'اعتماد تعديل سعر','repair.read':'عرض الصيانة','repair.write':'تعديل الصيانة','purchase.read':'عرض المشتريات','purchase.write':'انشاء المشتريات','finance.read':'عرض الحسابات','finance.write':'تسجيل الحركات المالية','cost.read':'عرض التكلفة','profit.read':'عرض الارباح','audit.read':'قراءة السجل الرقابي','customer.read':'عرض العملاء','customer.write':'تعديل العملاء','payroll.review':'مراجعة الرواتب (حساسة - اختيار صريح)'};
export const ROLE_CAPS={
 owner:Object.keys(CAP_LABELS),
 branch_manager:['branch.read','staff.manage','sales.read','sales.write','sales.approve','inventory.read','inventory.write','transfer.request','transfer.approve','sales.cancel.request','sales.cancel.approve','prices.request','prices.approve','repair.read','repair.write','purchase.read','finance.read','cost.read','profit.read','audit.read','customer.read','customer.write'],
 cashier:['branch.read','sales.read','sales.write','inventory.read','finance.write','sales.cancel.request','customer.read','customer.write'],
 sales_rep:['branch.read','sales.read','sales.write','inventory.read','customer.read','customer.write'],
 technician:['branch.read','repair.read','repair.write','inventory.read','customer.read'],
 warehouse_keeper:['branch.read','inventory.read','inventory.write','transfer.request'],
 accountant:['branch.read','sales.read','purchase.read','finance.read','finance.write','cost.read','profit.read','audit.read','payroll.review'],
 purchasing_officer:['branch.read','purchase.read','purchase.write','inventory.read','cost.read','prices.request'],
 auditor:['branch.read','sales.read','repair.read','inventory.read','purchase.read','finance.read','cost.read','profit.read','audit.read']
};
export const STAFF_ROLES=Object.keys(ROLE_NAMES).filter(x=>x!=='owner');
export function can(member,cap,branch){return !!member?.active&&(member.role==='owner'||((member.permissions||[]).includes(cap)&&(!branch||(member.branchIds||[]).includes(branch))))}
export function validProfile(p){return STAFF_ROLES.includes(p.role)&&typeof p.active==='boolean'&&typeof p.name==='string'&&p.name.trim().length>0&&p.name.length<=100&&Array.isArray(p.branchIds)&&p.branchIds.length>0&&p.branchIds.length<=20&&new Set(p.branchIds).size===p.branchIds.length&&Array.isArray(p.permissions)&&new Set(p.permissions).size===p.permissions.length&&p.permissions.every(x=>ROLE_CAPS[p.role].includes(x))}
export function canManage(actor,old,p){if(!validProfile(p)||!actor?.active||old?.role==='owner')return false;if(actor.role==='owner')return true;return actor.role==='branch_manager'&&can(actor,'staff.manage')&&p.role!=='branch_manager'&&old?.role!=='branch_manager'&&[...(old?.branchIds||[]),...p.branchIds].every(b=>actor.branchIds.includes(b))&&p.permissions.every(x=>actor.permissions.includes(x))}
export const LEGACY_KEYS=['products','customers','suppliers','sales','purchases','repairs','returns','expenses','payments','movements','audit','warranties'];
export const V2_COLLECTIONS=['catalog','inventory','devices','costs','customers','suppliers','sales','saleCosts','purchases','repairs','repairCosts','returns','expenses','payments','movements','legacyAudit','warranties','settings','counters'];
const omit=(o,fields)=>Object.fromEntries(Object.entries(o).filter(([k])=>!fields.includes(k)));
export function stable(value){if(value===null||typeof value!=='object')return JSON.stringify(value);if(Array.isArray(value))return '['+value.map(stable).join(',')+']';return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+stable(value[k])).join(',')+'}'}
export async function digest(x){const data=new TextEncoder().encode(stable(x));return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data))).map(b=>b.toString(16).padStart(2,'0')).join('')}
export function normalize(state,branchId='main'){
 if(!state||state.version!==1)throw Error('نسخة المصدر غير مدعومة');
 const out=Object.fromEntries(V2_COLLECTIONS.map(k=>[k,[]]));const ids=new Set(),serials=new Set();
 const add=(kind,id,data)=>{const k=kind+'/'+id;if(ids.has(k)||!id||id.includes('/'))throw Error('معرف غير صالح او مكرر: '+k);ids.add(k);out[kind].push({id,data:{...data,branchId}})};
 const tags={};
 for(const k of LEGACY_KEYS){if(!Array.isArray(state[k]))throw Error('مجموعة ناقصة: '+k);tags[k]=state[k].length}
 let inventoryValue=0;
 for(const p of state.products){
   if(!Number.isInteger(p.qty)||p.qty<0||!Number.isFinite(p.cost)||p.cost<0)throw Error('رصيد او تكلفة غير صالحة: '+p.sku);
   if(p.trackSerial&&(p.units||[]).filter(u=>u.status==='متوفر').length!==p.qty)throw Error('عدم تطابق الاجهزة: '+p.sku);
   add('catalog',p.id,omit(p,['id','qty','cost','units','sell','min']));
   add('inventory',p.id,{productId:p.id,qty:p.qty,sell:p.sell,min:p.min});
   add('costs',p.id,{productId:p.id,cost:p.cost});
   for(const u of p.units||[]){if(!u.serial||serials.has(u.serial))throw Error('IMEI مكرر');serials.add(u.serial);add('devices',u.serial,{...omit(u,['cost']),productId:p.id});add('costs','device-'+u.serial,{productId:p.id,serial:u.serial,cost:u.cost})}
   inventoryValue+=p.trackSerial?(p.units||[]).filter(u=>u.status==='متوفر').reduce((a,u)=>a+u.cost,0):p.qty*p.cost;
 }
 for(const x of state.sales){add('sales',x.id,{...omit(x,['id','cost','items']),items:x.items.map(i=>omit(i,['cost','soldUnits']))});add('saleCosts',x.id,{saleId:x.id,cost:x.cost,items:x.items.map(i=>({id:i.id,cost:i.cost,soldUnits:i.soldUnits||[]}))})}
 for(const x of state.repairs){add('repairs',x.id,{...omit(x,['id','partsCost','parts']),parts:(x.parts||[]).map(p=>omit(p,['cost']))});add('repairCosts',x.id,{repairId:x.id,partsCost:x.partsCost,parts:x.parts||[]})}
 for(const [old,k] of [['customers','customers'],['suppliers','suppliers'],['purchases','purchases'],['returns','returns'],['expenses','expenses'],['payments','payments'],['movements','movements'],['audit','legacyAudit'],['warranties','warranties']])for(const x of state[old])add(k,x.id,omit(x,['id']));
 add('settings','store',state.settings||{});add('counters','main',state.seq||{});
 const counts=Object.fromEntries(Object.entries(out).map(([k,v])=>[k,v.length]));
 return {collections:out,sourceCounts:tags,counts,totals:{inventoryUnits:state.products.reduce((a,p)=>a+p.qty,0),inventoryValue:Math.round(inventoryValue*1000)/1000,sales:Math.round(state.sales.reduce((a,x)=>a+(x.total||0),0)*1000)/1000,purchases:Math.round(state.purchases.reduce((a,x)=>a+(x.total||0),0)*1000)/1000,repairs:state.repairs.length,customers:state.customers.length}};
}
