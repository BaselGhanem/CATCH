# CATCH Mobile ERP
Live application: https://baselghanem.github.io/CATCH/ — GitHub Pages and Firebase project `catch-262b5` on Spark. One authenticated staff workspace; the customer portal is a separate, Google-authenticated access boundary, not a test page.

## Run and use
- Staff sign in with the approved Google account and receive only authorized operations. Owner navigation groups Store records and Branch operations in the same workspace.
- Existing store records (the prior owner-only Firestore document) remain unchanged. Branch operations use the newer scoped collections. They are distinct sources, not automatically merged or migrated. Finance and Intelligence read the scoped branch sources; do not confuse the existing store dashboard with branch totals.
- Real branch POS, inventory opening, returns, credit, procurement, repairs, warranty and CRM are reached from the same workspace. Opening stock and price configuration are required for a new branch. Posted data is never deleted by the application upgrade.
- Finance: actual branch sales/returns, expense receipt posting after independent approval, payment breakdown, credit aging and source-derived accounting entries; the entries are not a posted general ledger.
- Intelligence: cross-filtered branch sales/returns and available stock, repair metrics and alerts, source definitions, deterministic decision brief, Excel/CSV and printing.
- Customer portal: exact Google UID binding to a verified CRM contact, own approved quotes/requests/replies, manual status publication, QR. Access is not granted by knowing a URL.

## Rules publication
Publish the complete [firestore.rules](firestore.rules) once to Firestore for `catch-262b5` using the existing owner account. The new expense and portal administration features require this rules revision; no plan upgrade. Do not paste the individual snippets. Until the revised rules are published, those operations will be denied rather than bypassed.
See [roadmap status](ROADMAP-STATUS.md), [rules contract](FIREBASE-ROADMAP.md), [Finance](finance/README.md), [Intelligence](analytics/README.md), and [Customer Portal](portal/README.md).

## Acceptance
The user is handling operational acceptance directly on the live application. Local syntax checks and rules compilation are not evidence of an approved production release. The project still requires the remaining items listed in the roadmap status before being certified as a complete commercial ERP. No production data was added, changed or deleted by the latest implementation.
