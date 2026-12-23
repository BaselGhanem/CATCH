// Number-format hygiene only: no outbound URL or inference of consent.
import {validReference,kinds} from './model.mjs';
import {verifyBinding} from './document-sync.mjs?v=portalsync1';
export function jordanMobile(value){
 if(typeof value!=='string'||value.length>40)return null;
 let s=value.trim().replace(/[٠-٩]/g,x=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(x))).replace(/[۰-۹]/g,x=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(x)));
 if(!/^\+?[\d ()-]+$/.test(s))return null;
 const opens=(s.match(/\(/g)||[]).length,closes=(s.match(/\)/g)||[]).length;
 if(opens!==closes||opens>1||opens===1&&!/\(\d+\)/.test(s))return null;
 s=s.replace(/[ ()-]/g,'');
 let canonical;
 if(/^07[4-9]\d{7}$/.test(s))canonical='962'+s.slice(1);
 else if(/^\+?9627[4-9]\d{7}$/.test(s))canonical=s.replace(/^\+/,'');
 else if(/^009627[4-9]\d{7}$/.test(s))canonical=s.slice(2);
 else return null;
 // TRC NNP section 2.4: exclude paging/trunked 0745–0747 from consumer-mobile readiness.
 if(/^96274[5-7]/.test(canonical))return null;
 return '+'+canonical;
}
export function maskedJordanMobile(value){
 const n=jordanMobile(value);return n?n.slice(0,6)+' ••••• '+n.slice(-2):null;
}
export const REPLY_TEMPLATES=Object.freeze({
 appointment:'وصلنا طلب الموعد. سنراجع توفر الموعد ونحدثك من خلال البوابة.',
 feedback:'شكرا لملاحظاتك. وصلتنا وسنراجعها.',
 message:'شكرا لتواصلك معنا. وصلنا طلبك وسنتابعه من خلال البوابة.',
 consent:'اذا رغبت بالتواصل عبر WhatsApp يمكنك مراجعة تفضيلات التواصل في حسابك وتعديل موافقتك في اي وقت. الرد الحالي داخل البوابة، ولا يتم ارسال رسالة خارجية.'
});
export function replyChoices(kind){
 return [{key:'',label:'اكتب ردا خاصا بك'},...(Object.hasOwn(kinds,kind)?[{key:kind,label:'قالب متابعة '+kinds[kind]}]:[]),{key:'consent',label:'دعوة اختيارية لمراجعة تفضيلات التواصل'}];
}
export function templateText(key,kind){
 if(!key)return '';
 if(key!=='consent'&&key!==kind)throw Error('قالب غير مطابق لنوع الطلب.');
 if(!Object.hasOwn(REPLY_TEMPLATES,key))throw Error('قالب غير معروف.');
 return REPLY_TEMPLATES[key];
}
export function replyMessage(value){
 const message=String(value??'').trim();
 if(!message||message.length>300)throw Error('اكتب ردا لا يتجاوز 300 حرف.');
 return message;
}
export async function recordPortalReply({requestId,expectedKind,customerRef,message,readBinding,readContact,readRequest,readReply,write,publishedAt}){
 if(!validReference(requestId)||!Object.hasOwn(kinds,expectedKind)||!validReference(customerRef))throw Error('مرجع الطلب او العميل غير صالح.');
 const b=await readBinding();
 if(b?.active!==true||b.customerRef!==customerRef)throw Error('تغير ربط العميل او انتهت صلاحيته.');
 const [contact,request,existing]=await Promise.all([readContact(customerRef),readRequest(requestId),readReply(requestId)]);
 verifyBinding(b,contact,customerRef);
 if(request?.kind!==expectedKind)throw Error('لم يعد طلب العميل مطابقا.');
 const text=replyMessage(message);
 if(existing){if(existing.requestId===requestId&&existing.message===text)return 'recorded';throw Error('تم الرد على هذا الطلب مسبقا. حدث القائمة.');}
 await write(requestId,{message:text,requestId,at:publishedAt});return 'published';
}
