import {test} from 'node:test';
import assert from 'node:assert/strict';
import {jordanMobile,maskedJordanMobile,replyChoices,templateText,recordPortalReply,replyMessage} from './contact-workflow.mjs';
const time={seconds:1000,nanoseconds:0,toMillis:()=>1000000};
test('Jordan consumer mobile format only, not consent or verified ownership',()=>{
 for(const x of ['0791234567','+962791234567','962791234567','00962791234567','(079) 123-4567','٠٧٩١٢٣٤٥٦٧','۰۷۹۱۲۳۴۵۶۷'])assert.equal(jordanMobile(x),'+962791234567');
 for(const x of ['0711234567','0731234567','0745123456','079123456','07912345678','+9620791234567','+971791234567','0791234567 ext 1','07912345x7','0791234567<script>','+962+791234567','079(1234567','06 1234567'])assert.equal(jordanMobile(x),null,x);
 assert.equal(jordanMobile('0761234567'),'+962761234567');assert.equal(maskedJordanMobile('0791234567'),'+96279 ••••• 67');assert.equal(maskedJordanMobile('n/a'),null);
});
test('optional internal reply templates never create external links or auto sends',()=>{
 assert.equal(replyChoices('appointment')[1].key,'appointment');assert.ok(replyChoices('message').some(x=>x.key==='consent'));
 assert.match(templateText('consent','message'),/لا يتم ارسال رسالة خارجية/);
 assert.doesNotMatch(templateText('consent','message'),/https?:|wa\.me/);
 assert.throws(()=>templateText('appointment','message'));assert.throws(()=>replyMessage(' '.repeat(20)));assert.throws(()=>replyMessage('x'.repeat(301)));
});
test('reply transaction verifies active exact CRM binding and request, publishes once, refuses conflict',async()=>{
 let binding={active:true,customerRef:'customer',verifiedAt:time,verifiedBy:'owner'},contact={archived:false},existing=null,kind='message',writes=0;
 const ctx={requestId:'req',expectedKind:'message',customerRef:'customer',message:'Internal reply',readBinding:async()=>binding,readContact:async()=>contact,readRequest:async()=>({kind}),readReply:async()=>existing,write:async(id,data)=>{writes++;existing=data;},publishedAt:time};
 assert.equal(await recordPortalReply(ctx),'published');assert.equal(writes,1);
 assert.equal(await recordPortalReply(ctx),'recorded');assert.equal(writes,1);
 await assert.rejects(recordPortalReply({...ctx,message:'Different'}));assert.equal(writes,1);
 binding={...binding,active:false};await assert.rejects(recordPortalReply(ctx));
 binding={...binding,active:true,customerRef:'other'};await assert.rejects(recordPortalReply(ctx));
 binding={...binding,customerRef:'customer'};contact={archived:true};await assert.rejects(recordPortalReply(ctx));
 contact={archived:false};kind='feedback';await assert.rejects(recordPortalReply(ctx));assert.equal(writes,1);
});
