import {before,after,test} from 'node:test';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc,updateDoc,deleteDoc,getDocs,collection,serverTimestamp,Bytes,writeBatch} from 'firebase/firestore';
let env;const root='erp/catchmobile/branches',b='main',grants=['branch.read','repair.read','repair.write'];
const member=(role,permissions=grants,branchIds=[b],active=true)=>({role,active,permissions,branchIds});
const db=u=>u?env.authenticatedContext(u,{firebase:{sign_in_provider:'google.com'}}).firestore():env.unauthenticatedContext().firestore();
function ref(d,slot='front',intake='job',branch=b){return doc(d,root,branch,'repairIntakes',intake,'photos',slot);}
const jpeg=Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAAYABgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD57ooor+kTxwooooAKKKKACiiigD//2Q==','base64');
const data=(actor='tech',image=jpeg,extra={})=>({image:Bytes.fromUint8Array(image),actor,at:serverTimestamp(),...extra});
before(async()=>{env=await initializeTestEnvironment({projectId:'demo-repair-media',firestore:{rules:readFileSync(process.env.CATCH_RULES_FILE||new URL('../firestore.publish.rules',import.meta.url),'utf8')}});
 await env.withSecurityRulesDisabled(async ctx=>{const d=ctx.firestore(),batch=writeBatch(d);
 for(const [uid,m] of Object.entries({tech:member('technician'),owner:member('owner'),read:member('auditor',['branch.read','repair.read']),cashier:member('cashier',['branch.read','sales.read','sales.write']),foreign:member('technician',grants,['foreign']),disabled:member('technician',grants,[b],false)}))batch.set(doc(d,'members',uid),m);
 batch.set(doc(d,root,b),{active:true,pricing:'central'});batch.set(doc(d,root,'closed'),{active:false});
 batch.set(doc(d,root,b,'repairIntakes','job'),{model:'Synthetic device',state:'received',actor:'tech'});await batch.commit();});
});after(async()=>env?.cleanup());
test('authorized private fixed-slot JPEG only; no update, bulk list, unrelated read or arbitrary slot',async()=>{
 await assertSucceeds(setDoc(ref(db('tech')),data()));
 await assertSucceeds(getDoc(ref(db('tech'))));await assertSucceeds(getDoc(ref(db('read'))));await assertSucceeds(getDoc(ref(db('owner'))));
 for(const u of [null,'foreign','cashier','disabled'])await assertFails(getDoc(ref(db(u))));
 await assertFails(getDocs(collection(db('tech'),root,b,'repairIntakes','job','photos')));
 await assertFails(updateDoc(ref(db('tech')),{image:Bytes.fromUint8Array(jpeg),at:serverTimestamp()}));
 await assertFails(deleteDoc(ref(db('tech'))));
 await assertFails(setDoc(ref(db('tech'),'fourth'),data()));
 await assertFails(setDoc(ref(db('tech'),'back','missing'),data()));
 await assertFails(setDoc(ref(db('read'),'back'),data('read')));
 await assertFails(setDoc(ref(db('tech'),'back'),data('someone')));
 await assertFails(setDoc(ref(db('tech'),'back'),data('tech',jpeg,{url:'https://example.invalid/photo'})));
 await assertFails(setDoc(ref(db('tech'),'back'),{image:jpeg.toString('base64'),actor:'tech',at:serverTimestamp()}));
 await assertFails(setDoc(ref(db('tech'),'back'),data('tech',Buffer.from('<html>'.repeat(50)))));
 await assertFails(setDoc(ref(db('tech'),'back'),data('tech',jpeg.subarray(0,jpeg.length-2))));
 const tooBig=Buffer.alloc(80001);jpeg.subarray(0,20).copy(tooBig);jpeg.subarray(-2).copy(tooBig,79999);
 await assertFails(setDoc(ref(db('tech'),'back'),data('tech',tooBig)));
 // Valid JPEG with two harmless COM padding segments exercises the exact ceiling;
 // the browser production path strips metadata and does not write COM payloads.
 const blocks=[];let pad=80000-jpeg.length;while(pad>0){const size=Math.min(65535,pad);const part=Buffer.alloc(size);part[0]=255;part[1]=254;part.writeUInt16BE(size-2,2);blocks.push(part);pad-=size;}
 const boundary=Buffer.concat([jpeg.subarray(0,20),...blocks,jpeg.subarray(20)]);
 await assertSucceeds(setDoc(ref(db('tech'),'back'),data('tech',boundary)));
 await assertSucceeds(setDoc(ref(db('tech'),'after'),data()));
 await assertSucceeds(deleteDoc(ref(db('owner'),'front')));
 await assertSucceeds(setDoc(ref(db('tech'),'front'),data()));
});
