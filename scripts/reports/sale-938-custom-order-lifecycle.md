# Investigation: Custom order Fulfilled vs sale #938 voided

**Scope:** code + lifecycle analysis only. No production SQL executed. No records modified.

## Observed symptom

A custom order appears **Fulfilled** while linked sale **#938** shows **Sale Voided / Awaiting Owner Approval**.

## Intended lifecycle (current code)

1. Bill fulfilment sets `custom_orders.sale_id` (or `replacement_sale_id` on rebill) and `status = 'fulfilled'`.
2. Voiding that sale (`POST` void path in `artifacts/api-server/src/routes/sales.ts`):
   - Marks the sale `status = 'voided'` / `voided_at`.
   - Selects linked orders where `sale_id = :id OR replacement_sale_id = :id` and status ∈ (`fulfilled`, `ready_for_rebill`).
   - Applies `decideCustomOrderStateAfterSaleVoid` → **`fulfilment_review`**.
   - Original void: keep `sale_id`, set status `fulfilment_review`.
   - Replacement void: clear `replacement_sale_id`, set status `fulfilment_review`.
3. UI (`customOrderRebillDisplayStatus` / detail banner) shows **Sale Voided / Awaiting Owner Approval** when:
   - `status === 'fulfilment_review'`, **or**
   - `fulfilmentSaleVoided === true` (linked original sale is voided), even if status was not updated.

## Verdict

**This is a genuine inconsistency when the order status badge remains `fulfilled` after the linked sale is voided.**

It is **not** intended steady-state. Intended steady-state after void is:

| Field | Expected |
|-------|----------|
| `sales.status` / `voided_at` | voided |
| `custom_orders.status` | `fulfilment_review` |
| UI banner / list label | Sale voided / awaiting owner approval |
| Status chip | Fulfilment review (not Fulfilled) |

## Why the UI can look mixed today

`enrichOrder` sets `fulfilmentSaleVoided` from the linked sale independently of order status. The detail page banner uses:

`order.status === "fulfilment_review" || order.fulfilmentSaleVoided`

So the **amber void banner** can appear while the **status chip still says Fulfilled** if `custom_orders.status` was never moved to `fulfilment_review`.

## Likely causes for sale #938 (to confirm with read-only prod query later)

1. **Sale voided before void→`fulfilment_review` recovery shipped** — order left at `fulfilled` with voided `sale_id`.
2. **Void UPDATE did not match** — e.g. order status was not in (`fulfilled`, `ready_for_rebill`) at void time, or link only via `sale_items.custom_order_id` without `custom_orders.sale_id`/`replacement_sale_id` (current void path only uses header FKs).
3. **Display-only confusion** — status already `fulfilment_review` but operators read an older “Fulfilled” label elsewhere; less likely if chip literally shows Fulfilled.

## Recommended read-only diagnostic (do not run from this agent against production)

```sql
SELECT co.id, co.status, co.sale_id, co.replacement_sale_id,
       s.id AS sale_id, s.status AS sale_status, s.voided_at
FROM custom_orders co
LEFT JOIN sales s ON s.id = co.sale_id
WHERE co.sale_id = 938 OR co.replacement_sale_id = 938
   OR EXISTS (
     SELECT 1 FROM sale_items si
     WHERE si.sale_id = 938 AND si.custom_order_id = co.id
   );
```

## Remediation policy

- **Do not** auto-update production rows from this hotfix without owner approval.
- If diagnostic confirms `status = 'fulfilled'` + voided sale #938 and header FK matches, a one-row update to `fulfilment_review` (preserving `sale_id`) matches current lifecycle and is the correct repair.
- If only `sale_items.custom_order_id` links the order, treat as a separate linkage bug — fix code path first, then repair data deliberately.

## Code change in this hotfix

No order/sale mutation for #938. Investigation only; lifecycle rules already encode the correct target state.
