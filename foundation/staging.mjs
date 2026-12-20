import {digest,normalize,V2_COLLECTIONS} from './model.mjs';
const compare=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0;

export async function verifyStaged(counts,load){
 const entries=[];
 for(const kind of V2_COLLECTIONS){
  const rows=await load(kind);
  if(!Number.isInteger(counts[kind])||rows.length!==counts[kind])throw Error('عدم تطابق عدد '+kind);
  entries.push([kind,[...rows].sort(compare)]);
 }
 return digest(Object.fromEntries(entries));
}

export async function stageSnapshot(source,{actor,currentSource,create,put,load,seal,fail,check=()=>{},progress=()=>{}}){
 const sourceHash=await digest(source),mapped=normalize(source);
 const sorted=Object.fromEntries(Object.entries(mapped.collections).map(([k,v])=>[k,[...v].sort(compare)]));
 const resultHash=await digest(sorted);
 const rows=Object.entries(sorted).flatMap(([kind,values])=>values.map(row=>({kind,...row})));
 check();
 await create({actor,status:'uploading',sourceHash,counts:mapped.counts,sourceCounts:mapped.sourceCounts,totals:mapped.totals});
 try{
  for(let i=0;i<rows.length;i+=10){
   check();await put(rows.slice(i,i+10));progress(Math.min(i+10,rows.length),rows.length);
  }
  if(await verifyStaged(mapped.counts,load)!==resultHash)throw Error('بصمة نسخة التجهيز لا تطابق المصدر');
  if(currentSource&&await digest(await currentSource())!==sourceHash)throw Error('تغير المصدر اثناء الترحيل. لم تعتمد النسخة.');
  check();await seal(resultHash);
  return {sourceHash,resultHash,counts:mapped.counts,totals:mapped.totals};
 }catch(error){
  try{check();await fail();}catch{}
  throw error;
 }
}
