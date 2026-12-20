# Phase 1 - Spark-safe foundation

This branch does not deploy or migrate live data by itself. The existing owner-only demoWorkspaces/catchmobile remains unchanged. It is not a production cutover.

## Implemented on staging
- Separate administrative page foundation.html: Google login, own-UID display for users not yet approved, 9 roles (existing owner is protected), selectable role-bounded permissions, memberships by branch, active flag.
- Owner can add/edit branch metadata (central/independent pricing mode); non-owner sees assigned branches. Owner can add or disable staff by UID; scoped branch manager can maintain staff using their UID, cannot appoint a branch manager/owner or grant permissions they lack.
- New branch/member mutations are atomic Firestore transactions paired with immutable administrative audit documents containing actual before/after, authenticated actor, target and server timestamp. Legacy audit remains separate; global administrative audit is owner-only.
- Migration staging reads legacy, validates identifiers, nonnegative stock and serialized inventory, normalizes into entity collections including sensitive cost collections. For each immutable import run, writes source counts, source hash and totals, writes records in small batches, reads them back, checks normalized hash and unchanged source, then seals verification. It never activates the data or deletes the original. Failed or interrupted runs remain non-active. Manual JSON backup of legacy data is available. Backups contain private data; store securely outside public GitHub.
- Firestore rules preserve current legacy access for owner only, enforce admin role/scope/capabilities, isolate imported snapshots to owner, deny direct v2 business writes until Phase 2 validated operational transactions are ready. Read rules for future branch collections are scope restricted and cost-sensitive fields are isolated.

## Important limitations
- Live business screens still operate on the owner-only legacy datastore. Distributed V2 operational transactions, real stock/repair transfers, per-branch POS/cash/financial reporting and independent pricing enforcement are not enabled. No cutover or destructive migration was done.
- Detailed operational action permissions are defined as capabilities, but their enforcement on sales/repair/finance writes will be added with the actual V2 transaction workflows. Branch manager staff lookup is by UID, not a broad query; owner manages global membership. Auditors do not see the global staff/branch audit, which is owner-only.
- Firebase Google authentication is enabled; application-level MFA and automatic cloud backup/restore are not enabled on Spark. Manual export plus migration readback verification are available; restoration into a production database still requires a controlled drill. User information in migration staging is not exposed to other members. No app-level encryption key management has been implemented.
- Do not expose sensitive records by embedding cost fields in operational non-cost-readable documents; use the separated cost collections. Do not approve production use until Firebase emulator and live integration tests pass.

## Test
From repository root: node tests/foundation.mjs and node tests/logic.cjs.
For actual rules evaluation, install test dependencies using cd tests && npm install, then from root run:
    firebase emulators:exec --only firestore --project demo-catchmobile "node --test tests/firestore-rules.test.mjs"

Install Firebase CLI and a supported Java runtime first. Use only the demo project for tests. No paid resources needed to run emulator locally. Do not publish rules until these tests pass.

## Deploy and test safely
1. Save a private JSON backup from the existing version. Confirm that no staff are using the legacy system.
2. After emulator tests, review the diff of firestore.rules, then publish it in the same catch-262b5 database. Existing owner membership stays as-is. Rules keep legacy application functional.
3. Publish the staging branch for an isolated review (or review locally). Open foundation.html; log in with the existing owner.
4. Create branch main; optionally create more branches. Have a staff member sign in with Google and copy their UID. Approve by UID, select role and permitted branches, test access separately in a different browser.
5. Open migration, inspect source, then make a staging copy. Compare counts/totals and hash. No live data is switched. Obtain owner approval and complete V2 operational logic before cutover.
6. Test disabled accounts, branch isolation, cost visibility and append-only administrative audit. Do not publish real data in the public Git repository.

## Backup policy
On Spark use private manual exports until a managed backup plan is explicitly approved. If later moving to a billing-enabled plan, evaluate official scheduled Firestore backups and test restoration on a separate database. No billing, function deployment or backup schedule is activated here.
