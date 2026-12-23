# CATCH | Single Firestore baseline for the roadmap

**Project: catch-262b5. Plan: Firebase Spark. Site: GitHub Pages.**
Publish the entire root `firestore.rules` as one release; it replaces all earlier copies. This does not enable real branches, migrate stock or activate a paid service. No runtime tests or live writes were performed for this revision.

## Contract by roadmap phase

| Phase | Writes allowed to existing/authorized clients | Writes intentionally not allowed |
| --- | --- | --- |
| 1 Foundation | Existing roles/branches, paired audit, restore staging and branch transfers/approval requests | Deleting posted records, production restore, privileged credentials |
| 2 POS, repairs, stock, purchasing, CRM | Existing pilot, narrow active-branch Spark checkout, held-cart metadata, repair intake, purchase drafts, customer contacts, classified approval requests | Browser writes to operational balance sheets, multi-item posting without proofs, unapproved refund, arbitrary IMEI changes, stock correction, warranty execution |
| 3 Finance | Finance requests for tender, cash, expense, reconciliation, payroll and closing/approval with role-specific review | Posting arbitrary journal entries, updating balances/payroll or unlocking a closed period through general client permissions |
| 4 Analytics and UI | Personal preferences and own branch notification acknowledgment | Client-authored analytics and profit/cost metrics |
| 5 Portal and integrations | With an active individualized membership: appointment/message requests, quote responses and explicit communication preferences | Staff data access, private media, payment/provider secrets, outbound messages or raw integration logs |
| 6 Release | Requests to review restore/release; owner-only reporting | Automatic activation, public backup downloads, or certification of untested rules |

## Development rules to minimize repeat publication

- Route new screens using these exact collection paths. Rules are not filters: list requests about one actor must constrain the query accordingly. Restricted metrics and personal data need separate documents, not hidden UI columns.
- `operationRequests` is an immutable request/decision boundary. Code must treat `approved` as authorization to consider an operation, **not** as proof of execution. The transaction must check exact amount, branch and reference, applicable approvals and replay protection before changing anything. Do not use a request as a generic authorization to update an unrelated document. The branch manager cannot approve their own requests; a separate reviewer is necessary. Use existing dual-branch rules for transfers. Operational accounting and refund transactions still require deliberately designed atomic rules while the app remains browser-only.
- Cost versions for live Spark sales are immutable client-side; use a fresh authorized cost-version ID on each adjustment, never rewrite historical versions. See [the operational POS setup](pos/OPERATIONAL.md). Active branch POS remains one SKU per transaction for now. Test mode remains separate.
- Customer portal needs verified access documents and sanitized projections set by a trusted process. Its underlying SMS/WhatsApp, online payments, mandatory tax/fiscal integrations, backups and AI do not activate from Firestore rules. Cloud Storage, if used later, needs its own rules.
- This is the shared boundary for multiple stages, not a declaration that all modules are built. A changed security boundary or a new atomic client-side posting workflow can still require a deliberate rules update. Collect such changes into one reviewed release rather than publish per screen.

Roadmap reference: CatchMobile_ERP_Implementation_Roadmap.pdf, v1.0, dated 2026-12-20.

## 2026-12-23 addition — consolidated release
The root rules now include `expenseIntents` and `expenseReceipts` with immutable exact-value approval links and one-time posting; no generic arbitrary ledger write. Owner-only exact portalAccess creation/revocation, per-customer inbox reading and immutable replies, and source-matched repair-state projections are added. Publish this full file once. New owner-verified customer access additionally checks the active CRM contact. No automated managed backups/provider integration/paid service, tax certification or posted general ledger is enabled. See ROADMAP-STATUS.md.
