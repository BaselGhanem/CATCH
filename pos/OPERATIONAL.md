# CATCH POS on GitHub Pages + Firestore Spark

The active branch POS uses the Firebase browser SDK and one atomic Firestore transaction. No separate app hosting, no Node deployment and no plan upgrade. `server/pos/` is an inactive earlier design, not a dependency of the active page. This release does not switch on a branch, publish rules, import stock, or create records on a live project.

## What works once the branch is configured and the rules are published

A member with the owner role, or an approved cashier with branch.read, inventory.read, sales.write and finance.write for their active branch, can post one SKU per invoice. Quantity items can have multiple units, serialized items require exactly one available IMEI. Cash, card and CliQ are recorded as payment methods, not charged. Firestore ties the invoice, invoice counter, stock deduction and sold IMEI into a single transaction. It rejects negative stock, repeated serial sales, quotes that no longer match the approved price, and prices below cost. A remembered checkout ID is reused on a connection failure. The immutable receipt keeps the applied price and points to an immutable cost version without exposing private cost to cashiers.

## One-time setup for an operational branch

1. Manually publish the full root `firestore.rules` to the existing project `catch-262b5`. Keep Spark. The test branch is separate.
2. Use an approved active branch. Review operational `catalog/{sku}`, `inventory/{sku}` and (for serialized items) `devices/{serial}`. The current migration tool stages only; do not mistake staging for approved operational stock.
3. Set explicit `trackSerial` on each catalog item. Populate the authoritative price document at the exact SKU ID in `centralPrices` or the branch `priceLists`, as selected by branch pricing mode. Use `sellFils` in integer fils and an approved `taxBps`; the page will not guess taxes or use floats to approve a sale. One JOD is 1000 fils.
4. Seed private `costVersions/{version}` with `productId`, `costFils`, and for a specific device, its `serial`. Point the inventory document (quantity goods) or device document (serialized goods) to its `costVersion`. These references are visible but cost documents are restricted. Never edit an existing cost-version record, including through privileged maintenance: create a new version for a cost change. The current rules do not permit browser clients to seed or edit those versions.
5. The owner must activate `branches/{branchId}/settings/pos` by setting `enabled: true` only after reviewing the branch data and authorization. Do not use pos-test stock. Open `pos/branch.html` under CATCH.

Operational multi-SKU checkout, refunds, partial shipments, exchange, installments, automated payment/fiscal integrations, and accounting remain outside this transaction. The pilot retains its existing test features, but it is not used by the live POS. User acceptance and Firestore publication are outstanding; no runtime test or production write was performed.
