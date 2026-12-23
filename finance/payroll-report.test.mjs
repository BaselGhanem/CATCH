import test from 'node:test';import assert from 'node:assert/strict';import {payrollMath} from './payroll-model.mjs';import {approvedPayrollSummary} from './payroll-report-model.mjs';
const at=new Date('2026-12-01T12:00Z'),payAt=new Date('2026-12-02T12:00Z');
const d=(id,employee,status='approved')=>{const a={id,employee,employeeName:id,branch:'main',month:'2026-11',mode:'none',base:600000,allowance:50000,rateBps:0,jobRate:0,salesBasis:0,jobs:0,deduction:10000,social:42000,tax:3000,actor:'maker',decidedBy:'reviewer',decidedAt:at,status};return {...a,...payrollMath(a),paid:null}};
const lock=x=>({branch:x.branch,month:x.month,employee:x.employee,draftId:x.id,approvedBy:x.decidedBy,at});
test('verified payroll sums only exact independent approved locks and actual cash payments, no employer rate assumption',()=>{
 const a=d('a','emp-a'),b=d('b','emp-b'),c=d('c','emp-c','pending');a.paid={amount:a.net,method:'bank',approvedBy:a.decidedBy,at:payAt};
 const r=approvedPayrollSummary([a,b,c],new Map([[a.id,lock(a)],[b.id,lock(b)]]),'main','2026-11');
 assert.equal(r.records.length,2);assert.equal(r.pending,1);assert.equal(r.totals.gross,1300000);assert.equal(r.totals.social,84000);assert.equal(r.totals.tax,6000);assert.equal(r.totals.net,1190000);assert.equal(r.totals.paid,595000);assert.equal(r.totals.outstanding,595000);assert.equal(r.totals.employerSocial,undefined);assert.ok(r.complete);
});
test('missing approval source excludes record; mismatched payment does not manufacture zero',()=>{
 const a=d('a','emp-a'),b=d('b','emp-b');a.paid={amount:1,method:'bank',approvedBy:a.decidedBy,at:payAt};
 const r=approvedPayrollSummary([a,b],new Map([[a.id,lock(a)]]),'main','2026-11');assert.equal(r.records.length,1);assert.equal(r.totals.net,a.net);assert.equal(r.totals.paid,null);assert.equal(r.totals.outstanding,null);assert.equal(r.issues.length,2);assert.equal(r.complete,false);
});
