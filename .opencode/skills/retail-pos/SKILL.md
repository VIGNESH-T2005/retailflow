---
name: Retail POS
description: Implement and review RetailFlow point-of-sale behavior for barcode scanning, cart calculation, discounts, tax, payments, invoice generation, returns, and stock adjustments. Use when changing checkout, sale lifecycle, receipts, or POS domain rules.
---

# Retail POS

Use this skill for any change that affects how a sale is scanned, priced,
discounted, taxed, paid, invoiced, returned, or reflected in inventory.

## Domain assumptions

- RetailFlow is a multi-tenant retail POS. Every sale, payment, invoice,
  return, and stock movement belongs to exactly one tenant and one store.
- The API is authoritative. The client sends intent (barcode, product ID,
  quantity, tender), never trusted prices, tax, totals, or `tenantId`.
- Store money as integer minor units (cents). Use PostgreSQL `BIGINT` and
  `bigint` in TypeScript domain code where possible. Never use floats for
  money or tax rates. Rates are integer basis points (1250 = 12.50%).
- If the repository already has money, tax, or pricing helpers, extend them.
  Do not introduce a second calculation path.
- Persist a snapshot of names, prices, discounts, tax rates, and totals on the
  sale line. Historical documents must not change when a product changes.

## Non-negotiable rules

1. The server recalculates every total at checkout. Reject or reprice a cart
   when the client total, price, or tax differs from the server result.
2. Calculation order is fixed: unit price, line discount, cart discount
   allocation, tax, total, then payments.
3. All monetary arithmetic is integer and deterministic. Round only at the
   documented boundaries, using one shared rounding helper.
4. A completed sale, its stock ledger entries, its payments, and its invoice
   number are committed in one database transaction.
5. Every state change is explicit and guarded. Never move a sale directly from
   draft to completed without a captured payment.
6. Checkout, payment capture, refunds, and adjustments accept an idempotency
   key. A replay returns the original result and must not duplicate money or
   stock movements.
7. Stock is changed only through ledger entries with a reason, reference, and
   actor. Never overwrite an on-hand quantity directly.
8. Financial records are append-only. Correct a completed sale with a return,
   void, or credit note; never edit or delete it.
9. Every query and mutation is scoped by the authenticated tenant and store.
   A client-supplied tenant or store ID is untrusted input.
10. Discounts, refunds, voids, and stock adjustments are permissioned actions.
    Record who approved them and why.

## Sale lifecycle

Use the project's existing state names if they differ, but keep these
invariants:

| State | Meaning | Allowed next states |
| --- | --- | --- |
| `draft` | Cart is editable; no financial effect | `pending_payment`, `voided` |
| `pending_payment` | Totals are frozen; payment attempts exist | `completed`, `draft`, `voided` |
| `completed` | Payment captured, stock posted, invoice issued | `partially_returned`, `returned`, `voided` |
| `partially_returned` | Some sale lines or quantities refunded | `returned` |
| `returned` | Full value refunded | terminal |
| `voided` | Sale reversed by a compensating record | terminal |

- Guard every transition in the service layer and test illegal transitions.
- Do not decrement stock merely because a cart exists. Post stock when the
  sale is completed, or use an explicit reservation with an expiry.
- A failed or declined payment leaves the sale payable; it must never leave a
  completed sale without captured funds.

## Barcode scanning

- Normalize scans before lookup: trim whitespace, strip control characters,
  and apply the project's case policy consistently. Preserve leading zeros.
- Resolve exact barcode within the tenant. Fall back to SKU only if product
  policy explicitly allows it. Never fuzzy-match a scan to a product.
- Inactive, deleted, or store-unavailable products must produce a clear
  rejection, not a silent add.
- Hardware scanners behave like a keyboard: they type quickly and usually end
  with Enter. Support both Enter-terminated scans and manual entry. Prevent
  the scan handler from submitting the surrounding form twice.
- Keep scan focus predictable. After add, error, or dialog close, restore focus
  to the scan field unless the user intentionally moved elsewhere.
- A repeated scan of the same barcode normally increments quantity. Prevent
  duplicate processing caused by key repeat, a double Enter, or a retried
  request; do not block deliberate rescans.
- Handle ambiguous barcodes (same code on a variant or pack) with an explicit
  disambiguation step. Handle weight or price embedded barcodes only with a
  configured symbology parser; otherwise ask for the quantity or price.
- Enforce a maximum quantity per line and check availability. Show which
  product failed and why.
- Unknown barcode: clear the buffer, show a non-blocking error, and keep the
  scanner ready for the next item.

## Cart calculation

Calculate on the server in this order:

1. Resolve the current product, variant, store price, and tax category.
2. `lineSubtotal = unitPriceMinor * quantity`.
3. Apply the line discount, if any.
4. Allocate any cart or order discount across lines in proportion to their
   discounted net amounts. Use largest-remainder allocation so the allocated
   parts sum exactly to the cart discount. Never allocate more than a line's
   net amount and never produce a negative line.
5. Calculate tax per line from the discounted amount.
6. Sum line totals. Assert `sum(lineTotal) == saleTotal`.

Use integer formulas with `rateBps`:

```text
exclusive tax: net = discounted
               tax = roundHalfUp(net * rateBps / 10_000)
               total = net + tax

inclusive tax: gross = discounted
               tax = roundHalfUp(gross * rateBps / (10_000 + rateBps))
               net = gross - tax
               total = gross
```

- Use one documented rounding policy (round half up is the default). Do not
  round intermediate values differently in different modules.
- Store the rate, tax amount, net, and gross on each sale line. Recalculate
  invoices from the snapshot, not from current catalog data.
- Recompute totals when quantity, price, discount, customer, store, or
  fulfillment changes. Never trust a client-calculated total.
- If the catalog price changed since the cart was built, return a conflict
  with the repriced cart and require confirmation. Do not silently charge a
  different amount.
- Format currency for display with `Intl.NumberFormat`; keep minor units in
  transport and storage.

## Discounts

- Support explicit types: manual line, manual order, promotion, loyalty,
  employee, and manager override. Store the type and reason.
- Represent percentages as basis points and fixed discounts as minor units.
  Cap every discount at the line or order net amount.
- Define stacking and exclusivity rules in one policy module. Do not let
  individual UI screens decide whether promotions combine.
- Apply discounts before tax. Never discount the tax amount directly.
- Order-level discounts must be allocated to lines for tax, returns, and
  reporting. Store both the order discount and its line allocation.
- Require permission and an approver for discounts above configured limits.
  Record actor, approver, reason, and timestamp.
- Coupons and promotions must be validated server-side for tenant, store,
  date window, usage limit, minimum spend, and eligible items.
- Refunds reverse discounts proportionally based on the original allocation.

## Tax calculation

- Store the tax rate and jurisdiction snapshot used for the sale. Rate changes
  must not rewrite historical sales.
- Support tax-inclusive and tax-exclusive pricing per store or jurisdiction,
  but never mix modes within one sale unless the tax engine explicitly models
  it.
- Tax rates are integer basis points. Categories may be exempt, zero-rated, or
  reduced-rate. Exempt items still need a recorded reason/category.
- Calculate tax on the post-discount amount, per line. Do not calculate tax on
  the undiscounted subtotal.
- Handle rounding at the line level and sum; do not round the order total a
  second time in a conflicting way.
- Invoice and receipt output must show taxable base, rate, tax amount, and
  total per rate, plus any exemption or reverse-charge text required by the
  jurisdiction.
- Tax rules vary by country and state. Confirm requirements with the project's
  tax specification; do not invent legal rules in code comments.

## Payments

- Support multiple tenders per sale (cash, card, mobile, store credit, gift
  card) and record each as a separate payment row.
- A sale is paid only when the sum of captured payments covers the total.
  Pending authorizations are not captured funds.
- Record method, amount, currency, status, provider reference, authorization
  code, and timestamps. Never store full card numbers, CVV, or magnetic-stripe
  data.
- Cash: record amount tendered and change given. Change cannot exceed the cash
  tendered and is never issued for non-cash tenders.
- Card and external tenders: confirm capture or an explicitly accepted
  authorized state before completing the sale. Handle decline, timeout,
  cancellation, and duplicate capture.
- Make capture idempotent with the provider and locally. A retry must not
  double-charge.
- Failed payments remain attempts on a payable sale. Do not mark the sale
  completed or post stock until the payment rule succeeds.
- Refunds go to the original tender by default. Any alternative refund method
  requires permission and an audit record.
- Reconcile payment records against provider settlements; never edit a settled
  payment to force a match. Add a correcting record.

## Invoice generation

- Allocate invoice numbers atomically per tenant (and per store/legal entity
  if required) inside the sale transaction. Never use `max(number) + 1`.
- Enforce a unique constraint on `(tenantId, invoiceNumber)` (plus store or
  series where applicable).
- Snapshot seller legal details, customer details, line items, discounts,
  taxes, payments, currency, and tax identifiers at issue time.
- Render PDFs and receipts from the stored snapshot, not live product data.
  A reprint must be labeled as a reprint/duplicate.
- Do not mutate an issued invoice. Void it with a credit note or a legally
  valid cancellation document and retain the original.
- If the jurisdiction requires gapless sequences, allocate numbers only when
  the document is finalized and keep voided documents in the sequence.
- Show the sale reference, invoice number, date/time with timezone, taxable
  base, tax rate and amount, discounts, total, payments, and change.

## Returns and refunds

- Locate the original sale by invoice, receipt, or sale ID and verify tenant
  and store authorization.
- Return against a specific sale line. `returnable = sold - alreadyReturned`.
  Reject quantities above that, including concurrent requests.
- Refund from the original line snapshot, including the proportional share of
  order-level discounts and tax. Do not use the current catalog price.
- Capture reason, condition, disposition, actor, approver, and idempotency key.
- Restock only items that are sellable. Send damaged, expired, or opened items
  to quarantine or write-off with a stock ledger reason; never silently restock.
- Create a return record and credit note. Do not edit the original sale lines.
- Default to refunding the original tender. Cash refunds above a threshold and
  no-receipt returns require manager approval.
- Post the stock ledger entries, refund record, credit note, and sale status
  update in one transaction.
- Make retries safe: the same idempotency key must not refund twice.

## Stock adjustments

- Model stock as a ledger: `sale`, `return`, `adjustment`, `count`, `transfer`,
  `damage`, `write_off`, and `receive`. Each entry has a delta, reason,
  reference, actor, and timestamp.
- Compute on-hand from the ledger, or maintain a cached quantity updated in the
  same transaction as the ledger entry. Add a database constraint or check to
  detect negative stock.
- Allow negative stock only if the tenant explicitly enables it; otherwise
  reject the operation with a clear conflict.
- Require a reason code for manual adjustments and approval above configured
  thresholds. Record before and after quantities.
- Use row locks, a version column, or serializable transactions to prevent lost
  updates during concurrent sales, returns, and counts.
- Cycle counts create adjustment entries for discrepancies. They never rewrite
  historical sale or return movements.
- Reconcile inventory regularly; do not "fix" discrepancies by editing the
  ledger.

## Workflow

1. Read the existing sale schema, money helpers, tax policy, permission model,
   and tests. Reuse established names and modules.
2. Write or update tests for the rule you are changing before implementation.
   Include at least one failure path.
3. Define the state transition and transaction boundary. List every row that
   must change atomically.
4. Implement server-side validation and domain logic in the service layer.
5. Add idempotency, audit records, and permission checks.
6. Run unit and integration tests, including concurrency and cross-tenant
   cases.
7. Verify the receipt/invoice output and the UI's error, retry, and reprint
   paths.

## Validation requirements

Before considering the change complete:

- Property or table tests prove discount allocation sums exactly, totals are
  never negative, and line totals sum to the sale total.
- Tests cover tax-inclusive and tax-exclusive modes, zero/exempt rates, and
  half-cent rounding boundaries.
- Tests cover partial and full returns, already-returned quantities, refund
  math, and idempotent replay.
- Tests cover payment failure, split tender, overpayment/change, and duplicate
  capture attempts.
- Two concurrent checkouts cannot oversell the same stock, and concurrent
  invoice creation cannot produce duplicate numbers.
- Cross-tenant access to a sale, return, payment, or invoice is denied.
- A reprint and a credit note reflect the original snapshot after catalog
  prices and tax rates change.
- Manual smoke check: scan, edit quantity, apply discount, pay split, print,
  return one item, and verify on-hand stock.

## Common mistakes

- Using JavaScript floats or storing money as `numeric` in one layer and
  `number` in another without an exact conversion policy.
- Calculating totals on the client and posting them to the server.
- Applying tax before discounts or recalculating historical invoices from the
  current catalog.
- Rounding each discount allocation independently so the parts do not sum to
  the order discount.
- Marking a sale paid on an authorization, timeout, or UI success alone.
- Decrementing stock when an item is scanned, or allowing direct quantity
  updates that bypass the ledger.
- Using `max(invoiceNumber) + 1`, or allocating numbers outside the sale
  transaction.
- Refunding the current price, ignoring original discounts and tax, or allowing
  returns above the sold quantity.
- Letting a retry create a second payment, refund, or stock movement.
- Treating discounts or refunds as UI-only restrictions instead of server-side
  permissioned operations.
