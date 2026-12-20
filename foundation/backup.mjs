import {normalize,digest} from './model.mjs';

const TYPE='catch-mobile-private-backup';
const ITERATIONS=600_000;
const MAX_BYTES=4*1024*1024;
export const MAX_BACKUP_FILE_BYTES=6*1024*1024;
const encoder=new TextEncoder();
const decoder=new TextDecoder('utf-8',{fatal:true});
const to64=bytes=>{let out='';for(let i=0;i<bytes.length;i+=8192)out+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(out)};
function from64(s,max){
 if(typeof s!=='string'||s.length>Math.ceil(max/3)*4||s.length%4!==0)throw Error('حجم او ترميز النسخة غير صالح');
 const data=Uint8Array.from(atob(s),c=>c.charCodeAt(0));
 if(data.length>max)throw Error('حجم النسخة غير صالح');
 return data;
}
async function derive(passphrase,salt){
 if(typeof passphrase!=='string'||Array.from(passphrase).length<14||passphrase.length>512)throw Error('استخدم عبارة مرور خاصة بطول 14 حرفا على الاقل');
 const base=await crypto.subtle.importKey('raw',encoder.encode(passphrase),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:ITERATIONS},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
const aad=encoder.encode(TYPE+':1:'+ITERATIONS);
export async function inspectBackupSource(state){
 const mapped=normalize(state);
 for(const n of Object.values(mapped.totals))if(!Number.isFinite(n))throw Error('ارصدة المصدر غير صالحة');
 const sorted=Object.fromEntries(Object.entries(mapped.collections).map(([key,rows])=>[key,[...rows].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)]));
 const [sourceHash,normalizedHash]=await Promise.all([digest(state),digest(sorted)]);
 return {sourceHash,normalizedHash,sourceCounts:mapped.sourceCounts,counts:mapped.counts,totals:mapped.totals};
}
export async function sealBackup(state,passphrase){
 const snapshot=JSON.parse(JSON.stringify(state));
 const metadata=await inspectBackupSource(snapshot);
 const plain=encoder.encode(JSON.stringify({state:snapshot,metadata,createdAt:new Date().toISOString()}));
 if(plain.length>MAX_BYTES)throw Error('النسخة اكبر من الحد المسموح');
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
 const key=await derive(passphrase,salt);
 const sealed=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},key,plain));
 return {format:TYPE,version:1,iterations:ITERATIONS,salt:to64(salt),iv:to64(iv),sealed:to64(sealed)};
}
export async function openBackup(envelope,passphrase){
 if(envelope?.format!==TYPE||envelope.version!==1||envelope.iterations!==ITERATIONS)throw Error('صيغة النسخة غير مدعومة');
 const salt=from64(envelope.salt,16),iv=from64(envelope.iv,12),sealed=from64(envelope.sealed,MAX_BYTES+16);
 if(salt.length!==16||iv.length!==12||sealed.length<16)throw Error('ملف النسخة ناقص');
 const key=await derive(passphrase,salt);let plaintext;
 try{plaintext=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:aad},key,sealed)}catch{throw Error('كلمة المرور غير صحيحة او الملف تالف')}
 const payload=JSON.parse(decoder.decode(plaintext)),metadata=await inspectBackupSource(payload.state);
 if(await digest(metadata)!==await digest(payload.metadata))throw Error('فشل تطابق البصمة او الارصدة');
 return {state:payload.state,metadata,createdAt:payload.createdAt};
}
export function downloadBackup(data,filename){
 const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'})),a=document.createElement('a');
 a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
