export function requestFields({from,to,kind,itemId,quantity,reason},actor,at){
 const valid=x=>typeof x==='string'&&x.length>0&&x.length<=128&&!x.includes('/');
 if(![from,to,itemId,actor].every(valid)||from===to||!['stock','repair'].includes(kind)||!Number.isSafeInteger(quantity)||quantity<1||(kind==='repair'&&quantity!==1))throw Error('تحقق من الفرعين والمرجع والكمية.');
 reason=String(reason??'').trim();if(!reason||reason.length>300)throw Error('سبب التحويل مطلوب.');
 return {from,to,kind,itemId,quantity,reason,status:'pending',actor,at,decidedBy:null,decidedAt:null,decisionReason:null};
}
export function cashSummary(rows){return rows.reduce((out,r)=>{const x=r.amount;if(typeof x!=='number'||!Number.isFinite(x))return out;if(r.direction==='in')out.in+=x;else if(r.direction==='out')out.out+=x;else out.unclassified++;return out;},{in:0,out:0,unclassified:0})}
