import test from 'node:test';import assert from 'node:assert/strict';
import {parseStatement,matchStatement,matchFingerprint} from './statement-match-model.mjs';
const date='2026-12-01',end='2026-12-02';const details=[[date,'SALE/a',1000,0],[date,'SALE/b',1000,0],[end,'EXPENSE/c',0,2500],[end,'TRANSFER/d',2000,0]];
test('exact reference and amount only, separate duplicate and mismatched and candidate',()=>{
 const source=parseStatement('Date,Reference,Amount,LedgerReference\n2026-12-01,ext1,1,SALE/a\n2026-12-01,ext2,1,\n2026-12-02,ext3,-2.5,EXPENSE/c\n2026-12-02,ext4,3,TRANSFER/d',date,end);
 const r=matchStatement(source,details);assert.deepEqual(r.results.map(x=>x.status),['matched','ambiguous','matched','reference_mismatch']);assert.equal(r.matched,2);assert.equal(r.unmatchedLedger.length,2);assert.deepEqual(r.statementTotals,{inflow:5000,outflow:2500});assert.deepEqual(r.matchedTotals,{inflow:1000,outflow:2500});
});
test('duplicate references are never auto-matched; amount-only unique remains candidate',()=>{
 const rows=parseStatement('Date,Reference,Amount,LedgerReference\n2026-12-01,x,1,SALE/a\n2026-12-01,x,1,SALE/b\n2026-12-02,y,-2.500,',date,end);const r=matchStatement(rows,details);assert.deepEqual(r.results.map(x=>x.status),['duplicate_statement','duplicate_statement','candidate_only']);assert.equal(r.matched,0);
});
test('real dates, bounded amounts, quoted commas, exact headers and period',()=>{
 const result=parseStatement('\uFEFFDate,Reference,Amount\r\n2026-12-01,"Bank,ref",-1.050\r\n',date,end);assert.equal(result[0].reference,'Bank,ref');assert.equal(result[0].amount,-1050);
 for(const line of ['2026-02-30,x,1','2026-12-03,x,1','2026-12-01,x,1.0001','2026-12-01,x,0','2026-12-01,,1','2026-12-01,x,1,extra','2026-12-01,"x,1'])assert.throws(()=>parseStatement('Date,Reference,Amount\n'+line,date,end));
 assert.throws(()=>parseStatement('Date,Reference,Amount,Account\n2026-12-01,x,1,private',date,end));
});
test('fingerprint deterministic and changes when file changes',async()=>{const a=parseStatement('Date,Reference,Amount,LedgerReference\n2026-12-01,x,1,SALE/a',date,end);const r=matchStatement(a,details),h=await matchFingerprint(r,'b',date,end,'bank','abc');assert.equal(h.length,64);assert.equal(h,await matchFingerprint(r,'b',date,end,'bank','abc'));assert.notEqual(h,await matchFingerprint(matchStatement([{...a[0],amount:2000}],details),'b',date,end,'bank','abc'));});
