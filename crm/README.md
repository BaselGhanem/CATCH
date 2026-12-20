# CATCH branch CRM (Spark)
Open `crm/` on the existing GitHub Pages site. Uses approved Firebase membership, active branch scope and the already-published rules (814c8d7). No external server, no new rules, no billing changes.
- `crmContacts`: search loaded records, paginate, add/edit name and mobile; owner-only archive/unarchive. No deletion.
- Scoped projections `customerHistory`, `customerLoyalty`, `warranties`, and `warrantyClaims`: each uses the exact CRM contact ID as the `customerId` field. Existing legacy projections lacking this relationship will not appear and are not silently matched by name/phone.
- `operationRequests`: submit a credit or loyalty request, no automatic balance or points changes. Existing rules gate reads, creation and review; this page submits, it does not post or approve requests.
- Does not migrate contacts, calculate loyalty, create warranties, change marketing consent, or send messages. Operational tests and data writes were not performed.
