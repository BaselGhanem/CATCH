/** Owner encrypted backup envelope for actual live operational records; not a restore API. */
export const LIVE_FORMAT='catch-mobile-live-backup';
export const LIVE_MAX_BYTES=16*1024*1024;
export const LIVE_MAX_FILE_BYTES=23*1024*1024;
export const LIVE_MAX_DOCS=2500;
export const LIVE_READ_BUDGET=3000;
const iterations=600000,enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
const aad=enc.encode(LIVE_FORMAT+':1:'+iterations);
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const plain=value=>value!==null&&typeof value==='object'&&(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null);
const byteLength=x=>enc.encode(x).length;
export const sizeOf=x=>byteLength(JSON.stringify(x));
const to64=bytes=>{let out='';for(let i=0;i<bytes.length;i+=8192)out+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(out);};
function from64(s,max){
 check(typeof s==='string'&&s.length%4===0&&s.length<=Math.ceil(max/3)*4&&/^[A-Za-z0-9+/]*={0,2}$/.test(s),'ترميز النسخة غير صالح.');
 let b;try{b=Uint8Array.from(atob(s),c=>c.charCodeAt(0));}catch{throw Error('ترميز النسخة غير صالح.');}
 check(b.length<=max&&to64(b)===s,'ترميز النسخة غير مطابق.');return b;
}
const pathOk=(p,document)=>typeof p==='string'&&p.length<=4096&&p.split('/').length%2===(document?0:1)&&p.split('/').every(k=>k&&k!=='.'&&k!=='..'&&!/[\u0000-\u001f\u007f]/u.test(k)&&byteLength(k)<=1500);
export const documentPathOk=p=>pathOk(p,true);
export const collectionPathOk=p=>pathOk(p,false);
function typeOf(x,types,name){return !!types[name]&&x instanceof types[name];}
export function encodeValue(x,types={},depth=0){
 check(depth<=21,'بيانات متداخلة اكثر من الحد المتوقع.');
 if(x===null)return ['null'];
 if(typeof x==='string')return ['string',x];
 if(typeof x==='boolean')return ['bool',x];
 if(typeof x==='number'){
  check(Number.isFinite(x)&&(!Number.isInteger(x)||Number.isSafeInteger(x)),'رقم غير قابل للحفظ بدقة في المتصفح.');
  return ['num',Object.is(x,-0)?'-0':x];
 }
 if(typeOf(x,types,'Timestamp')||x instanceof Date){
  const sec=x instanceof Date?Math.floor(x.getTime()/1000):x.seconds,nano=x instanceof Date?(x.getTime()-sec*1000)*1000000:x.nanoseconds;
  check(Number.isSafeInteger(sec)&&Number.isInteger(nano)&&nano>=0&&nano<1e9,'تاريخ غير صالح.');return ['timestamp',sec,nano];
 }
 if(typeOf(x,types,'Bytes')||x instanceof Uint8Array)return ['bytes',to64(x instanceof Uint8Array?x:x.toUint8Array())];
 if(typeOf(x,types,'GeoPoint'))return ['geo',x.latitude,x.longitude];
 if(typeOf(x,types,'DocumentReference'))throw Error('مراجع Firestore غير مدعومة في هذه النسخة؛ تم تسجيل نقص المصدر.');
 if(Array.isArray(x))return ['array',x.map(v=>encodeValue(v,types,depth+1))];
 check(plain(x),'نوع Firestore غير مدعوم في النسخة.');
 return ['map',Object.keys(x).sort().map(k=>[k,encodeValue(x[k],types,depth+1)])];
}
/** Decode into isolated, immutable-meaning records (not Firebase SDK references). */
export function decodeValue(x,depth=0){
 check(depth<=21&&Array.isArray(x)&&typeof x[0]==='string','نوع بيانات غير معروف.');
 switch(x[0]){
 case 'null':check(x.length===1,'ترميز null غير صحيح.');return null;
 case 'string':check(x.length===2&&typeof x[1]==='string','نص غير صالح.');return x[1];
 case 'bool':check(x.length===2&&typeof x[1]==='boolean','قيمة منطقية غير صالحة.');return x[1];
 case 'num':check(x.length===2&&(x[1]==='-0'||(typeof x[1]==='number'&&Number.isFinite(x[1])&&(!Number.isInteger(x[1])||Number.isSafeInteger(x[1])))),'رقم غير صالح.');return x[1]==='-0'?-0:x[1];
 case 'timestamp':check(x.length===3&&Number.isSafeInteger(x[1])&&x[1]>=-62135596800&&x[1]<=253402300799&&Number.isInteger(x[2])&&x[2]>=0&&x[2]<1e9,'تاريخ غير صالح.');return Object.freeze({kind:'timestamp',seconds:x[1],nanoseconds:x[2]});
 case 'bytes':check(x.length===2,'بيانات ثنائية غير صالحة.');return from64(x[1],1048487);
 case 'geo':check(x.length===3&&Number.isFinite(x[1])&&Math.abs(x[1])<=90&&Number.isFinite(x[2])&&Math.abs(x[2])<=180,'موقع غير صالح.');return Object.freeze({kind:'geo',latitude:x[1],longitude:x[2]});
 case 'array':check(x.length===2&&Array.isArray(x[1]),'قائمة غير صالحة.');return x[1].map(v=>decodeValue(v,depth+1));
 case 'map':{
  check(x.length===2&&Array.isArray(x[1]),'سجل غير صالح.');
  const out=Object.create(null);let last=null;
  for(const pair of x[1]){
   check(Array.isArray(pair)&&pair.length===2&&typeof pair[0]==='string'&&(last===null||last<pair[0]),'حقول غير مرتبة او مكررة.');
   last=pair[0];Object.defineProperty(out,last,{enumerable:true,value:decodeValue(pair[1],depth+1)});
  }
  return out;
 }
 default:throw Error('نوع بيانات غير مدعوم.');
 }
}
const digest=async obj=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(JSON.stringify(obj)))),n=>n.toString(16).padStart(2,'0')).join('');
const statuses=['complete','known','partial','unavailable','skipped'];
const safeDate=s=>typeof s==='string'&&Number.isFinite(Date.parse(s));
const uniq=xs=>new Set(xs).size===xs.length;
export async function verifyLiveSnapshot(snapshot){
 check(plain(snapshot)&&snapshot.schema===1&&snapshot.project==='catch-262b5'&&snapshot.branch==='main'&&safeDate(snapshot.startedAt)&&safeDate(snapshot.endedAt)&&Date.parse(snapshot.startedAt)<=Date.parse(snapshot.endedAt),'تعريف النسخة غير صالح.');
 check(Array.isArray(snapshot.selected)&&snapshot.selected.length&&uniq(snapshot.selected)&&snapshot.selected.every(x=>['sales','inventory','purchasing','repairs','finance','customers','admin'].includes(x)),'نطاق النسخة غير صالح.');
 check(Array.isArray(snapshot.exclusions)&&snapshot.exclusions.every(x=>typeof x==='string'),'تعريف الاستثناءات غير صالح.');
 check(Array.isArray(snapshot.coverage)&&Array.isArray(snapshot.records)&&snapshot.records.length<=LIVE_MAX_DOCS&&sizeOf(snapshot)<=LIVE_MAX_BYTES,'حجم النسخة غير صالح.');
 const byScope=new Map(),local=new Map();
 for(const c of snapshot.coverage){
  check(plain(c)&&typeof c.id==='string'&&!byScope.has(c.id)&&snapshot.selected.includes(c.group)&&statuses.includes(c.status)&&['list','known'].includes(c.kind)&&Number.isSafeInteger(c.count)&&c.count>=0&&Number.isSafeInteger(c.missing)&&c.missing>=0&&Number.isSafeInteger(c.expected)&&c.expected>=0&&typeof c.note==='string','بيان تغطية غير صالح.');
  if(c.kind==='list')check(collectionPathOk(c.path)&&c.count<=c.expected&&(c.status!=='complete'||c.count===c.expected),'تغطية مجموعة غير صالحة.');
  else check(Array.isArray(c.paths)&&c.paths.every(documentPathOk)&&uniq(c.paths)&&c.expected===c.paths.length&&c.count+c.missing<=c.expected,'نطاق مفاتيح معروف غير صالح.');
  byScope.set(c.id,{scope:c,actual:0});
 }
 for(const r of snapshot.records){
  check(plain(r)&&documentPathOk(r.path)&&!local.has(r.path)&&Array.isArray(r.value)&&r.value[0]==='map','مستند غير صالح او مكرر.');
  const c=byScope.get(r.scope);check(c,'مستند بلا بيان تغطية.');
  const path=r.path.split('/').slice(0,-1).join('/');
  check(c.scope.kind==='list'?path===c.scope.path:c.scope.paths.includes(r.path),'مستند خارج النطاق الموثق.');
  const decoded=decodeValue(r.value);local.set(r.path,decoded);c.actual++;
 }
 for(const {scope,actual} of byScope.values()){
  check(actual===scope.count&&(scope.kind==='known'&&scope.status==='known'?actual+scope.missing===scope.expected:true),'عدد المستندات غير مطابق.');
  check(scope.status!=='unavailable'||actual===0,'تغطية غير متسقة.');
  check(scope.status!=='skipped'||actual===0,'تغطية غير متسقة.');
 }
 return {selected:snapshot.selected,exclusions:snapshot.exclusions,documentCount:local.size,digest:await digest(snapshot),coverage:snapshot.coverage.map(c=>({id:c.id,group:c.group,kind:c.kind,status:c.status,count:c.count,missing:c.missing,expected:c.expected,note:c.note})),partial:snapshot.coverage.some(c=>['partial','unavailable','skipped'].includes(c.status))};
}
async function derive(pass,salt){
 check(typeof pass==='string'&&Array.from(pass).length>=14&&pass.length<=512,'عبارة مرور خاصة لا تقل عن 14 حرفا.');
 const base=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function sealLiveBackup(snapshot,pass){
 const report=await verifyLiveSnapshot(snapshot);
 const raw=enc.encode(JSON.stringify({snapshot,digest:report.digest}));check(raw.length<=LIVE_MAX_BYTES+128,'حجم النسخة يتجاوز الحد.');
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),key=await derive(pass,salt);
 const sealed=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},key,raw));
 return {format:LIVE_FORMAT,version:1,iterations,salt:to64(salt),iv:to64(iv),sealed:to64(sealed)};
}
export async function openLiveBackup(envelope,pass){
 check(plain(envelope)&&envelope.format===LIVE_FORMAT&&envelope.version===1&&envelope.iterations===iterations,'صيغة النسخة غير مدعومة.');
 const salt=from64(envelope.salt,16),iv=from64(envelope.iv,12),sealed=from64(envelope.sealed,LIVE_MAX_BYTES+144);
 check(salt.length===16&&iv.length===12&&sealed.length>=16,'ملف النسخة ناقص.');
 const key=await derive(pass,salt);let raw;
 try{raw=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:aad},key,sealed);}catch{throw Error('كلمة المرور غير صحيحة او الملف تالف.');}
 let payload;try{payload=JSON.parse(dec.decode(raw));}catch{throw Error('محتوى النسخة غير صالح.');}
 const report=await verifyLiveSnapshot(payload.snapshot);check(payload.digest===report.digest,'بصمة المستندات غير مطابقة.');
 // Return verification metadata only. Decoded local records are never written or rendered.
 return {...report,selected:payload.snapshot.selected,startedAt:payload.snapshot.startedAt,endedAt:payload.snapshot.endedAt,branch:payload.snapshot.branch};
}
