// Owner's existing cloud store record. No mutation, migration or merging with staged ERP sources.
const integer=Number.isSafeInteger;
const money=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&integer(Math.round(v*1000))&&Math.abs(v*1000-Math.round(v*1000))<.0001?Math.round(v*1000):null;
const day=v=>typeof v==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const validQty=v=>integer(v)&&v>0;
const key=v=>typeof v==='string'&&v.length>0;
const zero=()=>({sales:0,returns:0,cost:0,restored:0,units:0});
function finish(r,valid=true){return {...r,net:valid?r.sales-r.returns:null,cogs:valid?r.cost-r.restored:null,profit:valid?r.sales-r.returns-r.cost+r.restored:null};}
export function currentStoreReport(state,{from,to,sku='',category=''}){
 let valid=state?.version===1&&['products','sales','returns'].every(k=>Array.isArray(state[k]));let issues=0;const bad=()=>{valid=false;issues++;};
 const products=new Map(),sales=new Map(),rows=new Map(),seenRet=new Set(),returnsBySale=new Map(),total=zero(),trend=new Map(),invoiceSet=new Set();
 if(!valid)return {valid:false,issues:1,total:finish(total,false),rows:[],products:[],trend:[],invoices:null,stock:null,invoiceDetails:[]};
 for(const p of state.products){if(!key(p.id)||products.has(p.id)||!key(p.name)){bad();continue;}products.set(p.id,p);}
 const matched=id=>(!sku||id===sku)&&(!category||products.get(id)?.category===category);
 const within=d=>d>=from&&d<=to;
 const row=(id,name)=>{if(!rows.has(id))rows.set(id,{id,name:products.get(id)?.name??name??id,...zero()});return rows.get(id);};
 const add=(r,date,field,n)=>{r[field]+=n;total[field]+=n;if(field==='sales'||field==='returns'){const d=trend.get(date)??0;trend.set(date,d+(field==='sales'?n:-n));}};
 for(const s of state.sales){
  const gross=money(s.subtotal),net=money(s.total),discount=money(s.discount),cost=money(s.cost);
  if(!key(s.id)||sales.has(s.id)||!day(s.date)||![gross,net,discount,cost].every(integer)||gross-discount!==net||!Array.isArray(s.items)||!s.items.length){bad();continue;}
  const lines=new Map();let sum=0,sumCost=0,ok=true;
  for(const l of s.items){const u=money(l.unit),c=money(l.cost);
   if(!key(l.id)||lines.has(l.id)||!validQty(l.qty)||u===null||c===null){ok=false;continue;}
   const base=u*l.qty;let lc=c*l.qty;
   if(l.soldUnits?.length){if(l.soldUnits.length!==l.qty||l.soldUnits.some(x=>money(x.cost)===null)){ok=false;continue;}lc=l.soldUnits.reduce((n,x)=>n+money(x.cost),0);}
   sum+=base;sumCost+=lc;lines.set(l.id,{l,base,cost:lc});
  }
  if(!ok||sum!==gross||sumCost!==cost){bad();continue;}
  let cumulative=0,allocated=0;
  for(const [id,v] of lines){cumulative+=v.base;const next=gross?Number(BigInt(net)*BigInt(cumulative)/BigInt(gross)):0;v.amount=next-allocated;allocated=next;}
  if(allocated!==net){bad();continue;}
  sales.set(s.id,{s,lines,net});
  if(!within(s.date))continue;
  for(const [id,v] of lines){if(!matched(id))continue;invoiceSet.add(s.id);const r=row(id,v.l.name);add(r,s.date,'sales',v.amount);add(r,s.date,'cost',v.cost);add(r,s.date,'units',v.l.qty);}
 }
 for(const v of state.returns){
  const orig=sales.get(v.saleId),l=orig?.lines.get(v.productId),amt=money(v.total),cost=money(v.costRestored);
  if(!key(v.id)||seenRet.has(v.id)||!day(v.date)||!l||v.date<orig.s.date||v.saleRef!==orig.s.ref||!validQty(v.qty)||amt===null||cost===null||typeof v.restock!=='boolean'||(!v.restock&&cost!==0)){bad();continue;}
  seenRet.add(v.id);const a=returnsBySale.get(v.saleId)??{total:0,items:new Map()},i=a.items.get(v.productId)??{qty:0,cost:0};a.total+=amt;i.qty+=v.qty;i.cost+=cost;a.items.set(v.productId,i);returnsBySale.set(v.saleId,a);
  if(a.total>orig.net||i.qty>l.l.qty||i.cost>l.cost){bad();continue;}
  if(!within(v.date)||!matched(v.productId))continue;
  const r=row(v.productId,v.name);add(r,v.date,'returns',amt);add(r,v.date,'restored',cost);add(r,v.date,'units',-v.qty);
 }
 let stockQty=0,stockValue=0,stockValid=true;
 for(const p of products.values()){if(!matched(p.id))continue;if(!integer(p.qty)||p.qty<0){stockValid=false;continue;}stockQty+=p.qty;
  if(p.trackSerial){const avail=(p.units??[]).filter(x=>x.status==='متوفر');if(avail.length!==p.qty||new Set(avail.map(x=>x.serial)).size!==avail.length||avail.some(x=>money(x.cost)===null)){stockValid=false;continue;}stockValue+=avail.reduce((n,x)=>n+money(x.cost),0);}
  else{const c=money(p.cost);if(c===null)stockValid=false;else stockValue+=p.qty*c;}
 }
 const invoiceDetails=valid?[...sales.values()].filter(({s,lines})=>within(s.date)&&[...lines.keys()].some(matched)).map(({s,lines,net})=>{
  const returned=returnsBySale.get(s.id)?.total??0,paid=money(s.paid);
  return {id:s.id,ref:key(s.ref)?s.ref:null,date:s.date,subtotal:money(s.subtotal),discount:money(s.discount),total:net,paid:paid!==null&&paid<=net?paid:null,method:key(s.method)?s.method:null,returned,
   lines:[...lines.values()].map(({l,base})=>({name:key(l.name)?l.name:products.get(l.id)?.name??l.id,qty:l.qty,unit:money(l.unit),base}))};
 }).sort((a,b)=>b.date.localeCompare(a.date)||String(a.ref??a.id).localeCompare(String(b.ref??b.id))):[];
 return {valid,issues,total:finish(total,valid),invoiceDetails,rows:[...rows.values()].map(r=>finish(r,valid)).sort((a,b)=>(b.profit??0)-(a.profit??0)),products:[...products.values()].map(p=>({id:p.id,name:p.name,category:p.category??''})),trend:valid?[...trend].sort(([a],[b])=>a.localeCompare(b)):[],invoices:valid?invoiceSet.size:null,stock:stockValid?{qty:stockQty,value:stockValue}:null};
}
