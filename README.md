# CatchMobile ERP
Arabic RTL responsive **preview / demo**, not a production accounting or POS system yet.

## Run
Serve the repository with a local HTTP server (e.g. `python -m http.server 8765`), or publish the static site through GitHub Pages / Firebase Hosting. On Settings choose sample data to test local mode. It starts empty by default; sample and cloud workspaces never merge.

## Included
Product and SKU inventory with optional serial/IMEI tracking, serialized buying and selling, return selection, used-phone purchase, supplier payments and account statements, weighted-average purchasing cost, customers and suppliers, sales, collections, line-level partial sales returns, stock adjustments and movement ledger, repair intake/status, repair part issuance and invoice collection, repair warranties, expenses/cash movement, operating profit, audit demo, JSON backup, CSV report and print invoice.

## Firebase (catch-262b5)
1. Enable the Google provider under Firebase Authentication. Add the hosting domain (for GitHub Pages: baselghanem.github.io) to Authentication > Settings > Authorized domains. Sign in once through Google to generate the designated owner UID.
2. In Firestore create collection **members**, document ID = that user's Firebase Auth UID. Fields: `active` (boolean true), `role` (string owner). Never allow users to edit membership from the client.
3. Publish the provided `firestore.rules` after reviewing them. They restrict the preview workspace to authorized owners; all other access is denied.
4. Sign in with Google from Settings. A new empty cloud preview workspace is created only on the first successful mutation. Sign out to go back to the isolated local demo.
5. Do not use real customer information yet. No cloud validation or deployed rules have been tested.

## Known limits and next work
The single-document Firebase workspace is a bounded, transactional proof of concept for an owner; it is not a scalable database schema or tamper-proof accounting ledger. Before production split entities into collections, validate operations server-side, apply role and branch controls, protect customer portal, add per-device IMEI inventory and trade-in, approval workflows, supplier payments, warranty claims, repair advances/refunds, robust cost and tax rounding, full accounting journals, deployment and integration tests. No official tax invoicing or WhatsApp integration has been enabled. Do not enter operational data until production readiness is confirmed.

## Tests
`node tests/logic.cjs` verifies selected business rules with a mocked DOM/storage; `tests/smoke.cjs` requires Playwright Chromium and a server on localhost:8765. Live Firebase behavior is unverified.

## Phase 1 contributor release
See [foundation/PHASE1.md](foundation/PHASE1.md) for implementation, constraints, test commands, migration verification and deployment gate. The foundation page is foundation.html. Do not change the live data source until full V2 transactions and acceptance tests pass.

## Navigation

The old local/sandbox POS and repairs URLs now redirect to the branch POS or the live repair intake. Their old views are not available from navigation. No stored records, branches, or local browser data were migrated, reset, or deleted. Existing dashboard inventory and branch inventory remain separate.
