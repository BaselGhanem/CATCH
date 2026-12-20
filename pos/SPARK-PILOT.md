# CATCH — Spark checkout acceptance pilot

This page checks real Firestore transactions in an explicitly named test branch, not production catalog or sales. Only an enabled CATCH owner or an enabled, scoped cashier with sales and payments permissions can use it. The existing local POS demo is unaffected. No plan change, Cloud Functions, charge, or external payment is involved.

## Prepare
1. Publish the repository's matching `firestore.rules` in the Firestore Rules tab for `catch-262b5`. The project owner does this; do not change billing.
2. In [CATCH administration](../foundation.html), sign in as the already authorized owner using Google. Create an active branch with ID `pos-test-demo` (or another unique lower-case `pos-test-` ID).
3. Open [the Spark pilot](./spark.html), enter that branch ID, and load it. The owner can seed the two fixed fictional stock records and initial counter once. Reinitializing never alters existing pilot records.
4. Complete a test purchase. The receipt, simulated payment breakdown, next branch-specific number, and stock decrement commit together. The page shows the latest 25 test receipts and the subtotals for those displayed, not a full period total. Use the same request when retrying an ambiguous response.
5. For cross-user acceptance, use a separately authorized cashier scoped to this test branch only. Once done, stop access by deactivating the test branch using its existing audited administration flow; do not delete records as part of checkout.

## Limits
One item type per receipt; one test device is tracked as a single stock unit. Payments are fully paid using cash, card, or CliQ allocations; no real funds move. This release does not enable live inventory posting, open balances, tax invoices, multiple-item checkout, installments, or reversals. Test records stay out of the existing operational reports. A test-only report is present in the checkout page.

## Verification
`node --test tests/pos.test.mjs` covers the local pilot. The CI job uses a disposable Firebase Emulator with synthetic users, never the live project. Production acceptance requires separate Google sign-in to the authorized CATCH account on a test branch after rules publication.
