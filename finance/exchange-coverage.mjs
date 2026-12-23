import {classifyExchangeSources} from './exchange-reversal-model.mjs';
const channels=['cash','card','cliq'];
const millis=x=>x?.toMillis?.()??+(x?.toDate?.()??new Date(x));
const inWindow=(x,low,high)=>Number.isFinite(millis(x))&&millis(x)>=low&&millis(x)<high;
// Parent collection is queried through end of report, including prior dates.
// Payout paths are read exactly; do not infer money movement from reversal or parent date.
export async function exchangeCoverage({low,high,readParents,readPayout,readOriginal,maxParents=500}){
 if(!Number.isFinite(low)||!Number.isFinite(high)||low>=high)throw Error('Invalid exchange report period');
 const parents=await readParents(high);
 if(!Array.isArray(parents)||parents.length>maxParents)throw Error('Exchange history exceeds exact lookup limit; no incomplete report');
 const seen=new Set(),candidates=[],payouts=[],originals=new Map();
 const issues=[];
 for(let i=0;i<parents.length;i+=12){
  await Promise.all(parents.slice(i,i+12).map(async r=>{
   if(typeof r.id!=='string'||seen.has(r.id)||!Number.isFinite(millis(r.at))||millis(r.at)>=high){issues.push('Invalid exchange parent '+r.id);return;}seen.add(r.id);
   const payRows=await Promise.all(channels.map(async method=>{
    const p=await readPayout(r.id,method);return p?{...p,saleId:r.id,method}:null;
   }));
   const relevant=payRows.filter(p=>p&&inWindow(p.at,low,high));
   if(payRows.some(p=>p&&!Number.isFinite(millis(p.at))))issues.push('Invalid exchange payout timestamp '+r.id);
   if(inWindow(r.at,low,high)||relevant.length){
    const sale=await readOriginal(r.id);
    if(sale) originals.set(r.id,{...sale,id:r.id});
    candidates.push(r);payouts.push(...relevant);
   }
  }));
 }
 const source=classifyExchangeSources({reversals:candidates,payouts,originals});
 return {reversals:candidates.filter(r=>inWindow(r.at,low,high)),parents:candidates,payouts,originals,issues:[...issues,...source.issues]};
}
export const dayBounds=(from,to)=>[+new Date(from+'T00:00:00+03:00'),+new Date(to+'T00:00:00+03:00')+86400000];
