import {dateKey} from './model.mjs';
const good=x=>typeof x==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(x)&&!['.','..'].includes(x);
const ts=x=>x==null?NaN:+(x?.toDate?.()??new Date(x));
const median=sorted=>sorted.length?(sorted[Math.floor((sorted.length-1)/2)]+sorted[Math.ceil((sorted.length-1)/2)])/2:null;
const p90=sorted=>sorted.length?sorted[Math.ceil(sorted.length*.9)-1]:null;
const durationStats=durations=>{const sorted=[...durations].sort((a,b)=>a-b);return {medianHours:median(sorted),p90Hours:p90(sorted),within24:sorted.filter(x=>x<=24).length,over48:sorted.filter(x=>x>48).length};};
export function technicianIntelligence(branches,{from,to}){
 const rows=[],totals={delivered:0,verified:0,unattributed:0},coverage=[],allDurations=[];let available=true;
 for(const b of branches){
  if(!Array.isArray(b.technicianEvidence)||!b.lifecycles){available=false;continue;}
  const completed=new Map([...b.lifecycles].filter(([,l])=>l.state==='delivered'&&dateKey(l.updatedAt)>=from&&dateKey(l.updatedAt)<=to));
  const byTech=new Map(),seen=new Set();let valid=[...b.lifecycles.values()].every(l=>l.state!=='delivered'||Boolean(dateKey(l.updatedAt)));
  for(const p of b.technicianEvidence){
   const l=completed.get(p.id),start=ts(p.qualityAt),end=ts(p.deliveredAt),proof=ts(p.at);
   if(!l||seen.has(p.id)||!good(p.technicianUid)||!good(p.qualityEventId)||p.deliveryEventId!==l.lastEventId||end!==ts(l.updatedAt)||!(proof>=end&&end>=start)||!Number.isSafeInteger(p.assignmentVersion)||p.assignmentVersion<1){valid=false;continue;}
   seen.add(p.id);const r=byTech.get(p.technicianUid)??{branch:b.name,uid:p.technicianUid,deliveries:0,hours:0,durations:[]};r.deliveries++;const hours=(end-start)/3600000;r.hours+=hours;r.durations.push(hours);byTech.set(p.technicianUid,r);
  }
  if(!valid){available=false;continue;}
  totals.delivered+=completed.size;totals.verified+=seen.size;totals.unattributed+=completed.size-seen.size;
  coverage.push({branch:b.name,delivered:completed.size,verified:seen.size,unattributed:completed.size-seen.size});
  rows.push(...[...byTech.values()].map(({durations,...x})=>{allDurations.push(...durations);return {...x,avgHours:x.hours/x.deliveries,...durationStats(durations)};}));
 }
 return {available,totals:available?{...totals,...durationStats(allDurations)}:null,coverage,rows:rows.sort((a,b)=>b.deliveries-a.deliveries)};
}
