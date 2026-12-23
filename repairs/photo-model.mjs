/** JPEG-only photo evidence. Do not display or preserve original uploaded files. */
export const PHOTO_LIMIT=80000;
export const PHOTO_SLOTS=Object.freeze([['front','صورة الجهاز من الامام'],['back','صورة الجهاز من الخلف'],['after','صورة الجهاز بعد الصيانة']]);
export const INPUT_LIMIT=10*1024*1024;
export const MAX_PIXELS=20000000;
const starts=(a,s)=>s.every((v,i)=>a[i]===v);
export function allowedRaster(a){
 return a instanceof Uint8Array&&(
  starts(a,[255,216,255])||starts(a,[137,80,78,71,13,10,26,10])||
  (starts(a,[82,73,70,70])&&starts(a.subarray(8),[87,69,66,80]))
 );
}
export function canonicalJpeg(a){
 return a instanceof Uint8Array&&a.length>=100&&a.length<=PHOTO_LIMIT&&
  starts(a,[255,216,255,224,0,16,74,70,73,70,0])&&a.at(-2)===255&&a.at(-1)===217;
}
export function sizing(width,height,maxEdge){
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width*height>MAX_PIXELS)throw Error('ابعاد الصورة كبيرة جدا او غير صالحة.');
 const ratio=Math.min(1,maxEdge/Math.max(width,height));
 return [Math.max(1,Math.round(width*ratio)),Math.max(1,Math.round(height*ratio))];
}
