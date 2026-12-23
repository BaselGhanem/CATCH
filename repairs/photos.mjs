import {PHOTO_LIMIT,PHOTO_SLOTS,INPUT_LIMIT,allowedRaster,canonicalJpeg,sizing} from './photo-model.mjs';
const make=(tag,text)=>{const x=document.createElement(tag);if(text!=null)x.textContent=text;return x;};
function asJpeg(canvas,quality){return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('تعذر تجهيز الصورة.')),'image/jpeg',quality));}
export async function sanitize(source,limit=INPUT_LIMIT){
 if(!(source instanceof Blob)||source.size<1||source.size>limit)throw Error('اختر صورة بحجم مناسب (الحد الاصلي 10 MB).');
 if(!allowedRaster(new Uint8Array(await source.slice(0,16).arrayBuffer())))throw Error('يدعم صور JPEG وPNG وWebP فقط؛ لا يقبل المستندات.');
 let bitmap;
 try{
  // Decoder validates raster; canvas re-encoding strips source metadata, filename and embedded payloads.
  bitmap=await createImageBitmap(source);
  sizing(bitmap.width,bitmap.height,1000);
  const cv=document.createElement('canvas'),ctx=cv.getContext('2d',{alpha:false});
  if(!ctx)throw Error('متصفحك لا يدعم معالجة الصور.');
  for(const edge of [1000,850,700,550,420]){
   [cv.width,cv.height]=sizing(bitmap.width,bitmap.height,edge);ctx.fillStyle='#fff';ctx.fillRect(0,0,cv.width,cv.height);ctx.drawImage(bitmap,0,0,cv.width,cv.height);
   for(const quality of [.82,.68,.52,.4]){
    const b=await asJpeg(cv,quality);if(b.size>PHOTO_LIMIT)continue;
    const bytes=new Uint8Array(await b.arrayBuffer());
    if(canonicalJpeg(bytes))return {blob:b,bytes};
   }
  }
  throw Error('تعذر ضغط الصورة الى الحجم المسموح. التقط صورة اوضح بحجم اصغر.');
 }finally{bitmap?.close();}
}
export function mountRepairPhotos({container,fs,db,branch,intakeId,uid,write,owner,isCurrent}){
 const wrap=make('details'),heading=make('summary','صور الجهاز الخاصة'),message=make('p'),notice=make('p','3 صور اختيارية، حتى 80 KB للصورة بعد الضغط. صور الجهاز فقط؛ لا ترفع هوية او وجوه او محادثات او كلمات مرور. لا تعرض للعميل او في التقارير العامة.');
 message.setAttribute('role','status');wrap.append(heading,notice,message);container.append(wrap);
 const current=()=>isCurrent()&&container.isConnected, R=slot=>fs.doc(db,'erp','catchmobile','branches',branch,'repairIntakes',intakeId,'photos',slot);
 let busy=false;
 async function work(fn){if(busy||!current())return;busy=true;const all=[...wrap.querySelectorAll('button,input')];all.forEach(x=>x.disabled=true);try{await fn();}catch(e){if(current())message.textContent=e.code==='permission-denied'?'صلاحية الصيانة او الفرع غير متاحة لهذه الصورة.':e.message;}finally{busy=false;all.forEach(x=>x.disabled=false);}}
 function showImage(parent,blob){
  if(!current())return;
  const url=URL.createObjectURL(blob),image=make('img');image.alt='صورة جهاز موثقة';image.width=320;image.loading='eager';image.style.cssText='display:block;max-width:100%;height:auto;object-fit:contain;border-radius:12px;margin:8px 0';
  image.onload=image.onerror=()=>URL.revokeObjectURL(url);parent.replaceChildren(image);image.src=url;
 }
 for(const [slot,title] of PHOTO_SLOTS){
  const item=make('section'),label=make('h4',title),actions=make('div'),preview=make('div'),view=make('button','عرض الصورة'),input=make('input'),save=make('button','حفظ الصورة'),remove=make('button','حذف الصورة (المالك)');
  view.type=save.type=remove.type='button';input.type='file';input.accept='image/jpeg,image/png,image/webp';input.setAttribute('aria-label',title);
  view.onclick=()=>work(async()=>{
   const snap=await fs.getDocFromServer(R(slot));if(!current())return;
   if(!snap.exists()){preview.replaceChildren(make('p','لا توجد صورة محفوظة.'));return;}
   const bytes=snap.data().image?.toUint8Array?.();
   if(!canonicalJpeg(bytes))throw Error('الصورة المحفوظة لا تطابق صيغة العرض الآمنة.');
   const result=await sanitize(new Blob([bytes],{type:'image/jpeg'}),PHOTO_LIMIT);
   if(current())showImage(preview,result.blob);
  });
  save.onclick=()=>work(async()=>{
   const file=input.files?.[0];if(!file)throw Error('اختر صورة الجهاز اولا.');
   const data=await sanitize(file);if(!current())return;
   const ref=R(slot);
   await fs.runTransaction(db,async tx=>{const old=await tx.get(ref);if(old.exists())throw Error('الصورة محفوظة سابقا. يمكن للمالك حذفها عند الحاجة.');if(!current())throw Error('تغير الحساب او الفرع.');tx.set(ref,{image:fs.Bytes.fromUint8Array(data.bytes),actor:uid,at:fs.serverTimestamp()});});
   if(current()){input.value='';showImage(preview,data.blob);message.textContent='تم حفظ صورة الجهاز في هذا الاستلام.';}
  });
  remove.onclick=()=>work(async()=>{
   if(!confirm('حذف الصورة المختارة نهائيا من ملف الصيانة؟'))return;
   await fs.deleteDoc(R(slot));if(current()){preview.replaceChildren();message.textContent='تم حذف الصورة المختارة.';}
  });
  actions.append(view);if(write)actions.append(input,save);if(owner)actions.append(remove);
  item.append(label,actions,preview);wrap.append(item);
 }
 // No image reads until staff explicitly chooses View; prevents downloading photos for every job in queue.
}
