# Phase 3 finance: operational source report

This module consumes the **existing** roadmap read contract and operationRequests approval rules. It requires the expense rules addition only and does not enable paid services, or create database records automatically. The owner or a scoped finance+sales reader sees the selected active non-test branch. Cost reads additionally require cost.read; purchase and repair sources require their own corresponding permissions. No personal customer details are requested by the report.

- 3.1: Invoice tender breakdown, NOT cash drawer balance. Cash drawer opening and closing are immutable recorded counts; no cash-transfer posting.
- 3.2: Expense exact request, independent review and immutable posted receipt; vouchers and transfers remain request-only. Decisions alone do not post.
- 3.3: Current outstanding and due aging for credit invoices created during the selected period, where exact authorized plan and balance reads succeed. Due installments allocated oldest first. No supplier payable statement (supplier settlement is not established).
- 3.4: Owner-only payroll/commission requests, not payroll calculation/posting.
- 3.5: Balanced read-time journal projection: sale/tender/credit/trade, tax recorded on receipt, returned goods and recoverable stock, COGS from immutable cost version, procurement stock receipt/return, repair-part issue, opening inventory. Refund liability is separate from cash; do not assume refund execution. Not a posted journal or general ledger, and incomplete sources are surfaced.
- 3.6: Actual per-actor/branch opening and closing sessions, with source comparison from sales, installment collections and posted expenses. Differences are not certified settlements; refund disbursement and cash transfers are not evidenced.
- 3.7: No claim of tax compliance or fiscal invoice approval; accountant validation and official integration remain required.
- 3.8: Net sales and gross profit from sale/return records with available tax/cost refs; not total net profit or financial statements.
- 3.9–3.10: Read-time account movements and CSV extract, not formal trial balance, balance sheet, cash-flow statement, budgets, supplier statement, or financial reconciliation. No manufactured balances.

Report uses server reads and Amman dates. It refuses a source window with >500 records and does not substitute unverified demo transactions or partial data for a ledger. No records from old single-document preview workspace are used. Need an authenticated real user to verify actual data access. Run `node finance/model.test.mjs` for local pure calculation assertions.

Integration: allow `finance/index.html` in unified-shell and direct owner Finance section to this path (instead of legacy preview finance). Staff with finance.read or finance.write may open the report/requests; preserve existing live payments/index.html, credit and collect routes as distinct sections. The correct condition for menu is finance.read OR finance.write (the report itself requires sales.read AND finance.read). No external service or live write testing was performed.

### Approved expense workflow

The consolidated root `firestore.rules` contains the required rules and must be published by the owner. It does not open generic journal writes. Before publication the expense source will display unavailable and expense requests cannot be posted; all existing report sources remain available. The submitter enters a unique branch expense reference, exact positive fils amount, category, method and description. The deterministic `exp-<reference>` document pair is created atomically, reusing the same ID on retry. A different authorized reviewer reads the exact immutable details before approving. The requester then confirms the physical disbursement and writes one immutable receipt tied to the original request. The system does not transfer money. Review approvals without an expense intent cannot post. No update/delete/grant expansion. Ledger projections show posted receipts as expense debit and recorded payment-method credit, not an official journal, and do not assert cash drawer balance.

### Drawer workflow
A transaction opens one session per actor and branch with a recorded opening count and closes it once with physical cash and net card/CliQ amounts. A different authorized reviewer can attest to checking the immutable count; no journal is posted. Comparisons read immutable receipts server-side for the session's timestamp interval (inclusive start, exclusive close), filter by actual actor, and refuse sources exceeding 500 or unavailable. Unrecorded payments, register transfers, refund disbursements, bank fees, and legacy store records are excluded. This does not gate existing sales.
