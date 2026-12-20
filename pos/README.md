# CATCH Phase 2 — POS pilot
This pilot is intentionally marked as a test in the public application. It works with built-in fictional products only and stores test data in an isolated browser database. It does not communicate with Firebase, reserve any live inventory, send receipts, or generate legal tax invoices. No billing or rules changes are required for this release.

## Verification
Run `node --test tests/pos.test.mjs`. Test from the home page using "نقطة البيع التجريبية".
- Enter the exact barcode 100000000002 and sell 2 cables by cash.
- Hold a phone, reload, then resume and choose a serial. Holding a cart does not reserve stock.
- Split payment across cash/card/CliQ or select credit and identify the test customer.
- Confirm an already-sold device cannot be selected or posted again. Reusing the same checkout ID with the same cart returns the same invoice.
- Print the explicitly marked test receipt. Clear test data only through the browser's site-data tools if needed; do not clear the entire production application's site data.

## Remaining for operational POS
- Convert POS posting to Firestore transactions. Create immutable receipts, per-branch invoice counter, device availability, signed stock movements, and recorded payments together. An idempotency key identifies one checkout; a duplicate must not mutate balances. Re-read prices and stock immediately before posting. Retry and concurrency tests must run against the emulator and authorized test branch before allowing operations.
- Keep costs and profit separate from sales-facing documents. Keep rules closed to writes until they enforce transaction invariants, exact role/branch access, and any required approval. Do not assume JavaScript alone enforces permissions. Any new rules require Basel’s publication.
- Add returns, swaps, installment schedules, approved discounts/price overrides, and customer delivery. Use a separate operating role for approvals; do not allow self-approval or silently edit posted receipts.
- No switch to real data until Phase 1 live checks and these Phase 2 acceptance checks succeed. Spark only; no Cloud Functions or paid services were enabled.
