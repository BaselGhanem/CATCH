import {createServer} from 'node:http';
import {applicationDefault,initializeApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getFirestore} from 'firebase-admin/firestore';
import {postBranchSale} from './sale.mjs';

const projectId='catch-262b5';
const enabled=process.env.CATCH_POS_POSTING==='enabled';
const app=initializeApp({projectId,credential:applicationDefault()});
const port=Number(process.env.PORT??8080);
if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid PORT');
function reply(res,status,data){
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
 res.end(JSON.stringify(data));
}
async function body(req){
 if(!String(req.headers['content-type']).toLowerCase().startsWith('application/json'))throw Object.assign(Error('نوع الطلب غير صالح.'),{status:415});
 let count=0;const chunks=[];
 for await(const c of req){count+=c.length;if(count>32768)throw Object.assign(Error('الطلب اكبر من الحد.'),{status:413});chunks.push(c);}
 try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw Object.assign(Error('تعذر قراءة الطلب.'),{status:400});}
}
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname.replace(/^\/CATCH(?=\/api\/)/,'');
 if(path==='/api/pos/status'&&req.method==='GET')return reply(res,200,{postingEnabled:enabled});
 if(path!=='/api/pos/sales'||req.method!=='POST')return reply(res,404,{error:'المسار غير موجود.'});
 if(!enabled)return reply(res,503,{error:'خدمة ترحيل المبيعات غير مفعلة.'});
 try{
  const token=/^Bearer ([^ ]+)$/.exec(req.headers.authorization??'')?.[1];
  if(!token||token.length>8192)return reply(res,401,{error:'سجل الدخول مجددا.'});
  let identity;try{identity=await getAuth(app).verifyIdToken(token,true);}catch{return reply(res,401,{error:'جلسة الدخول غير صالحة.'});}
  if(identity.firebase?.sign_in_provider!=='google.com'||identity.email_verified!==true)return reply(res,403,{error:'الدخول بحساب Google معتمد مطلوب.'});
  return reply(res,200,await postBranchSale(getFirestore(app),identity.uid,await body(req)));
 }catch(e){
  if(e.status)return reply(res,e.status,{error:e.message});
  console.error('POS posting failed',e.code??e.name);
  return reply(res,503,{error:'لم يتأكد تسجيل الفاتورة. اعد نفس العملية، ولا تنشئ فاتورة جديدة.'});
 }
});
server.requestTimeout=15000;server.headersTimeout=10000;
server.listen(port,'127.0.0.1',()=>console.log('CATCH POS API listening on local loopback.'));
