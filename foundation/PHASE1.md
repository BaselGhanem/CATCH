# CATCH / Phase 1 on Firebase Spark

Project: `catch-262b5`. No paid services, new billing, real-data test, or production cutover. Keep the current owner-only prototype untouched until an explicit transition.

| Roadmap | Delivered in this change | Limits / launch gate |
|---|---|---|
| 1.1 Data and migration | Isolated, immutable import runs per attempt; split entity collections and separated sensitive cost documents; source hash, counts and totals; server read-back and verification; source is never overwritten. | Live business records still use the legacy owner-only document. Runtime Phase 2 transactions would be needed to serve V2 business data. |
| 1.2 Identity | Google sign-in, owner-approved membership, disabling staff, re-checks when membership changes, Firestore enforcement on every read/write. | No app-wide mandatory MFA or Auth refresh-token revocation service; account MFA can be applied at Google account level. |
| 1.3–1.4 Roles and permissions | Nine roles and per-capability grants limited by role; owner and area-scoped branch-manager delegation; deny-by-default access. | Operational posting actions are denied until their complete inventory/accounting transactions are implemented. |
| 1.5 Branches | Branch management and scoped branch workspace, owner comparison of records, independent stock/cash reads, central or branch price list reads, stock and repair transfer requests. | Approving a request never moves inventory or a repair. No synthetic data is inserted into production and an empty V2 branch is shown as empty. |
| 1.6 Audit | Paired member/branch changes with actual before/after, actor and server timestamp; immutable request decisions with creator, source/destination, decision-maker, timestamp and reasons. | Legacy operational audit remains the prototype, not an immutable accounting ledger. |
| 1.7 Approvals | Discount, return, price and invoice-cancellation queues; separate request/review rights; no self-approval; decisions immutable; deletes and direct V2 business writes denied. | Approval records intent/decision only. Applying it to an invoice or price is a distinct Phase 2 transaction. |
| 1.8 Backup | Manual encrypted export; local recovery drill; isolated Firestore restoration with checksum, counts and balance checks. | Managed automatic backups and retention are not enabled. Store backups privately and passphrases separately. No live restore or custom field-level encryption. |

## Use after reviewer has deployed the matching Rules

1. Use the existing Google owner in `foundation.html`. Keep the existing owner UID and membership; never grant owner from this application.
2. Create an active branch `main`. A staff member opens admin, signs in with Google, then shares their UID privately. Assign roles, exact branch IDs and capabilities. For transfer approval a manager must scope **both** branches and have the transfer approval grant. For a branch request appoint a different eligible reviewer.
3. Use `branches.html` for branch-specific read views and approval queues. Prices use `centralPrices` or branch `priceLists`. The comparison reports record counts, not consolidated financial balances.
4. From admin → migration, export an encrypted copy using a unique passphrase of at least 14 characters. Run the browser-local restore first, then optionally restore into isolated Firestore staging, never directly into production records.
5. Compare source counts, balances and hashes. A failed/partial run is never active or deleted automatically. Source and read-back fingerprints must match, and the live source must remain unchanged.

## Verification and publication

- `node tests/foundation.mjs`
- `node tests/logic.cjs`
- `node --test tests/backup.test.mjs`
- `npm ci --prefix tests` then `firebase emulators:exec --only firestore --project demo-catchmobile "node --test tests/firestore-rules.test.mjs"` using a disposable local emulator and Java 21.
- Review the change and independently inspect the existing live rules. Back up privately before deployment. Publish only to `catch-262b5` in Firebase Console → Firestore → Rules, using this change's `firestore.rules`. Verify the owner can still open the legacy site and verify two isolated test accounts on different branches before authorizing any real data or cutover.
- [Managed scheduled exports require Blaze](https://firebase.google.com/docs/firestore/solutions/schedule-export). App MFA requires the Firebase Authentication with Identity Platform setup described by the [Firebase web MFA guide](https://firebase.google.com/docs/auth/web/multi-factor). Neither was enabled here.
