import test from 'node:test';
import assert from 'node:assert/strict';
import {validBranch,validReference,intent,quoteState,sameIntent} from './model.mjs';
test('branch and quote paths reject traversal and invalid segments',()=>{
 assert(validBranch('jordan-amman_1'));assert(!validBranch('../another'));assert(!validBranch('a/b'));assert(!validBranch(''));
 assert(validReference('quote-1'));assert(!validReference('..'));assert(!validReference('a/b'));
});
test('inbox data matches strict rules and respects bounds',()=>{
 assert.deepEqual(intent('appointment',' a ','  morning '),{kind:'appointment',reference:'a',comment:'morning'});
 assert.throws(()=>intent('payment','','charge'));assert.throws(()=>intent('message','',' '));assert.throws(()=>intent('message','x'.repeat(129),'ok'));assert.throws(()=>intent('feedback','','x'.repeat(301)));
 assert(sameIntent({kind:'message',reference:'',comment:'ok',at:123},{kind:'message',reference:'',comment:'ok'}));assert(!sameIntent({comment:'other'},{comment:'ok'}));
});
test('quote validity and immutable response state',()=>{
 const now=1000,q={kind:'repair_quote',status:'pending',totalMills:1250,expiresAt:{toMillis:()=>1001}};
 assert.equal(quoteState(q,null,now),'pending');assert.equal(quoteState(q,{decision:'accept'},now),'accepted');assert.equal(quoteState(q,{decision:'decline'},now),'declined');assert.equal(quoteState(q,null,1001),'unavailable');
 assert.equal(quoteState({...q,totalMills:-1},null,now),'unavailable');assert.equal(quoteState({...q,totalMills:1.2},null,now),'unavailable');assert.equal(quoteState({...q,expiresAt:null},null,now),'unavailable');
});
