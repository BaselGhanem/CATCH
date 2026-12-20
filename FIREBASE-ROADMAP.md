# CATCH Firebase rules | Roadmap 1.0

Project: **catch-262b5**. Publish only the complete root `firestore.rules` in **Firestore Database → Rules**. Do not replace it with a fragment. Publishing rules does not migrate, delete, seed or restore any document. Existing login, approvals, imports, transfers and the restricted POS pilot are retained. No billing plan change is part of this release.

## What the rules cover

| Roadmap | Already implemented in rules or app | Stable reserved boundary |
| --- | --- | --- |
| 1 Foundation | Existing membership/roles, branch scope, audit pairing, request decisions, owner staging | Private backup/recovery payloads and verification remain privileged. Rules do not schedule backups or enforce MFA by themselves. |
| 2 Commercial | Restricted pilot sales, two-SKU checkout, receipts, return limits and stock reversal; existing operational read gates | Scoped read-only projections for sales, stock, IMEI availability, purchases, repair workflow, warranties, CRM and costs. No browser can post to the operational ledger. |
| 3 Finance | Existing finance read grants remain intact | Restricted projections for vouchers, cash, receivables/payables, instalments, periods, journals, financial statements, payroll and tax records. No browser posting or editing. |
| 4 Reporting/UI | Adds own-user preferences for language/theme/density; documented projection paths | Sales, inventory, repair and profit datasets are separated by capability. Offline drafts do not commit stock; posting must be acknowledged by the trusted transaction service. |
| 5 Portal/integrations | Portal denied unless a trusted service created an active branch/UID access record | A customer can read only their verified branch/UID projections, not staff records. Provider credentials, raw webhooks and payment callbacks never get client grants. A QR code alone is not authentication. |
| 6 Release | Default deny, scoped release/reconciliation/audit records and immutable existing records | The rules file is not a replacement for Firebase rule compilation, role acceptance, end-to-end reconciliation, backup restoration or owner approval. |

## Data contract for later development

Use the exact allowed collection names in `roadmapModuleRead` beneath `erp/catchmobile/branches/{branchId}`. Keep each sensitive field out of any document readable at a lower privilege: a Firestore rules read grants access to the **entire** document. For example, do not put invoice cost or private customer/contact details on sales report documents; put margins into `profitAnalytics`, costs into the restricted cost collection, and customer information into the customer scope. Never persist card credentials, device passcodes or integration secrets in a client-readable document.

The future trusted transaction service will authenticate the member, check current role, branch, per-operation grants and approvals, and validate fields on the server. It will perform an idempotent transaction for invoice numbering, stock or serial changes, returns, cash allocation, approvals, and balanced ledger entries, including the corresponding immutable event. Browser code cannot impersonate this service. Server SDKs bypass these rules; use a dedicated service identity, narrow production permissions, reduced payloads, and authorization in the service itself. No service, integrations, scheduled backups or paid Firebase services were activated. Keep Spark and the existing pilot until an authorized deployment path is selected. If the production design remains browser-only, critical future write flows need their own verified, narrowly scoped rules; this release does not grant those writes in advance.

For the customer portal, publish only sanitized records in `erp/catchmobile/branches/{branchId}/portalUsers/{uid}/{section}/{entry}`; `portalAccess/{uid}` can only be written by the trusted service. The portal remains denied with no active access document; unavailability does not imply the customer has no records. Raw documents, private media, external messages and payment confirmation are not part of this Firestore release. Firebase Storage, Google Authentication configuration and integrations are separate controls.

In future builds, use this contract rather than adding a rules exception for each screen. A new security boundary or a new client-write workflow can still require a deliberate rules change. No broad wildcard grants are allowed.

Sources: CatchMobile_ERP_Implementation_Roadmap.pdf v1.0 (2026-12-20); [Firestore rules conditions](https://firebase.google.com/docs/firestore/security/rules-conditions); [secure query patterns](https://firebase.google.com/docs/firestore/security/rules-query).
