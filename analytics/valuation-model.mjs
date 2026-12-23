// Current recorded-cost inventory, not an accounting/lot valuation.
import {dateKey} from './model.mjs';
const money=x=>Number.isSafeInteger(x)&&x>=0;
const id=x=>typeof x==='string'&&x.length>0;
const ts=x=>x==null?NaN:(x.toMillis?.()??+new Date(x));
const sameDate=(a,b)=>Number.isFinite(ts(a))&&ts(a)===ts(b);
function versionBasis(b,sku,serial,version,seen=new Set()){
 if(!id(version)||seen.has(version)||seen.size>=25)return null;
 const c=b.costs?.get(version);
 if(!c||c.productId!==sku||(c.serial??null)!==serial||!money(c.costFils)||!Number.isFinite(ts(c.openedAt)))return null;
 if(c.capitalizedExpense!==true)return {cost:c.costFils,refurb:0,steps:0};
 // Reconstruct only from the actual immutable refurbishment chain; do not infer an expense from a price change.
 if(serial==null||c.refurbishMovementId!==version||!id(c.priorCostVersion))return null;
 const m=b.costMovements?.get(version);
 if(!m||m.kind!=='refurbish'||m.sku!==sku||m.sourceId!==serial||m.baseVersion!==c.priorCostVersion||
  m.quantity!==1||!money(m.baseCostFils)||!money(m.expenseFils)||m.expenseFils===0||m.totalFils!==m.baseCostFils+m.expenseFils||
  m.unitFils!==m.totalFils||m.remainderFils!==0||c.costFils!==m.totalFils||
  !id(m.approvedBy)||!id(m.requestActor)||m.approvedBy===m.requestActor||!sameDate(c.openedAt,m.at))return null;
 const prior=versionBasis(b,sku,serial,c.priorCostVersion,new Set([...seen,version]));
 if(!prior||prior.cost!==m.baseCostFils||!money(prior.refurb+m.expenseFils))return null;
 return {cost:c.costFils,refurb:prior.refurb+m.expenseFils,steps:prior.steps+1};
}
function freightEvidence(b,opts){
 if(!Array.isArray(b.landedVersions)||!b.costMovements)return {available:false,amount:null,rows:[]};
 const rows=[],receipts=new Set(),expenses=new Set();let valid=true,sum=0;
 for(const v of b.landedVersions){
  const m=b.costMovements.get(v.id),day=dateKey(v.at);
  if(!id(v.id)||!id(v.sourceId)||!id(v.sku)||!id(v.baseVersion)||!day||day<opts.from||day>opts.to||
    !money(v.quantity)||v.quantity===0||!money(v.baseCostFils)||!money(v.freightFils)||v.freightFils===0||!money(v.totalFils)||
    v.totalFils!==v.quantity*v.baseCostFils+v.freightFils||!money(v.unitFils)||!money(v.remainderFils)||v.remainderFils>=v.quantity||
    v.unitFils*v.quantity+v.remainderFils!==v.totalFils||!m||m.kind!=='freight'||m.expenseFils!==v.freightFils||
    !['sourceId','sku','baseVersion','baseCostFils','quantity','totalFils','unitFils','remainderFils'].every(k=>m[k]===v[k])||
    !id(m.expenseId)||!id(m.approvedBy)||!id(m.requestActor)||m.approvedBy===m.requestActor||!sameDate(v.at,m.at)||
    receipts.has(v.sourceId)||expenses.has(m.expenseId)){valid=false;continue;}
  receipts.add(v.sourceId);expenses.add(m.expenseId);sum+=v.freightFils;if(!money(sum)){valid=false;continue;}
  rows.push({branch:b.name,sku:v.sku,receipt:v.sourceId,expense:m.expenseId,movement:v.id,day,quantity:v.quantity,base:v.baseCostFils,freight:v.freightFils,total:v.totalFils});
 }
 return {available:valid,amount:valid?sum:null,rows};
}
export function recordedValuation(branches,opts={}){
 const rows=[],details=[],issues=[],freight=[];let complete=true,knownTotal=0,knownUnits=0,refurbTotal=0,unknownUnits=0,freightAmount=0,freightComplete=true;
 const match=(sku,p)=> (!opts.sku||sku===opts.sku)&&(!opts.category||p?.category===opts.category);
 for(const b of branches){
  // Freight is deliberately separate and covers the selected period across the branch.
  const f=freightEvidence(b,opts);freight.push(...f.rows);if(f.amount===null)freightComplete=false;else freightAmount+=f.amount;
  if(!b.catalog||!Array.isArray(b.inventory)||!b.costs){complete=false;issues.push(b.name+': inventory/catalog/cost source unavailable');continue;}
  const inventoryIds=new Set(),deviceIds=new Set(),devicesBySku=new Map();
  if(!Array.isArray(b.devices)){complete=false;issues.push(b.name+': device source unavailable');}
  for(const d of b.devices??[]){
   if(!id(d.id)||deviceIds.has(d.id)){complete=false;issues.push(b.name+': invalid or duplicate device identifier');continue;}
   deviceIds.add(d.id);if(d.status!=='متوفر')continue;
   const devices=devicesBySku.get(d.productId)??[];devices.push(d);devicesBySku.set(d.productId,devices);
  }
  for(const i of b.inventory){
   const sku=i.productId,p=b.catalog.get(sku);
   if(!id(sku)||i.id!==sku||inventoryIds.has(sku)){complete=false;issues.push(b.name+': duplicate or mismatched inventory record');continue;}
   inventoryIds.add(sku);if(!match(sku,p))continue;
   const r={branch:b.name,sku,name:p?.name??sku,qty:money(i.qty)?i.qty:null,valuedUnits:0,missingUnits:money(i.qty)?i.qty:null,value:null,knownValue:0,refurb:null,knownRefurb:0,scope:'unknown',reason:''};
   if(!p||typeof p.trackSerial!=='boolean'||r.qty===null){r.reason='catalog or quantity invalid';complete=false;rows.push(r);continue;}
   r.scope=p.trackSerial?'serial':'current SKU cost';
   const devices=devicesBySku.get(sku)??[];
   if(p.trackSerial&&(!Array.isArray(b.devices)||devices.length!==i.qty)||!p.trackSerial&&devices.length){r.reason='available devices and recorded quantity mismatch';}
   else if(!i.qty){r.value=0;r.refurb=0;}
   else if(p.trackSerial){
    for(const d of devices){
     const v=versionBasis(b,sku,d.id,d.costVersion);
     if(!v||!money(r.knownValue+v.cost)||!money(r.knownRefurb+v.refurb)){details.push({branch:b.name,sku,serial:d.id,version:d.costVersion,qty:1,value:null,refurb:null});continue;}
     r.valuedUnits++;r.knownValue+=v.cost;r.knownRefurb+=v.refurb;
     details.push({branch:b.name,sku,serial:d.id,version:d.costVersion,qty:1,value:v.cost,refurb:v.refurb});
    }
    if(r.valuedUnits===i.qty){r.value=r.knownValue;r.refurb=r.knownRefurb;}else r.reason='one or more exact cost versions / refurbishment chains unavailable';
   }else{
    const v=versionBasis(b,sku,null,i.costVersion);
    if(v&&money(v.cost*i.qty)&&v.refurb===0){r.valuedUnits=i.qty;r.value=r.knownValue=v.cost*i.qty;r.refurb=0;details.push({branch:b.name,sku,serial:null,version:i.costVersion,qty:i.qty,value:r.value,refurb:0});}
    else r.reason='current SKU cost version unavailable';
   }
   r.missingUnits=i.qty-r.valuedUnits;if(r.value===null)complete=false;
   knownTotal+=r.knownValue;knownUnits+=r.valuedUnits;refurbTotal+=r.knownRefurb;unknownUnits+=r.missingUnits;rows.push(r);
  }
  for(const [sku,devices] of devicesBySku)if(!inventoryIds.has(sku)&&match(sku,b.catalog.get(sku))){complete=false;issues.push(b.name+': '+sku+' available device(s) without stock record: '+devices.length);}
  for(const [sku,p] of b.catalog)if(!inventoryIds.has(sku)&&match(sku,p)&&p.active!==false){complete=false;issues.push(b.name+': '+sku+' active catalog without recorded stock');rows.push({branch:b.name,sku,name:p.name??sku,qty:null,valuedUnits:0,missingUnits:null,value:null,knownValue:0,refurb:null,knownRefurb:0,scope:'unknown',reason:'no stock document'});}
 }
 if(![knownTotal,knownUnits,refurbTotal,unknownUnits,freightAmount].every(money)){complete=false;freightComplete=false;knownTotal=null;knownUnits=null;refurbTotal=null;unknownUnits=null;}
 const hasVerified=complete||rows.some(r=>r.valuedUnits>0||r.value===0);
 return {complete,value:complete?knownTotal:null,knownTotal:hasVerified?knownTotal:null,knownUnits:hasVerified?knownUnits:null,refurbTotal:hasVerified?refurbTotal:null,unknownUnits:rows.length?unknownUnits:null,rows,details,issues,freight,freightComplete,freightAmount:freightComplete?freightAmount:null};
}
