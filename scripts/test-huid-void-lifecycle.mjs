/**
 * HUID lifecycle after sale void: ownership, release, reuse, duplicates, idempotent void.
 * Isolated logic + source contracts only — no production DB / no Sale #938.
 *
 * Run: node --experimental-strip-types scripts/test-huid-void-lifecycle.mjs
 */
import {
  isActiveInventoryHuidOwner,
  normalizeHuid,
  shouldReleaseProductHuidAfterVoid,
} from "../artifacts/api-server/src/lib/huid.ts";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

// --- Ownership helpers ---
check("in_stock_with_huid_is_active", isActiveInventoryHuidOwner({ huid: "ABC123", quantity: 1, status: "in_stock" }));
check("sold_qty0_not_active", !isActiveInventoryHuidOwner({ huid: "ABC123", quantity: 0, status: "sold" }));
check("void_restore_active", isActiveInventoryHuidOwner({ huid: "ABC123", quantity: 1, status: "in_stock" }));
check("no_huid_not_active", !isActiveInventoryHuidOwner({ huid: null, quantity: 1, status: "in_stock" }));
check("deactivated_not_active", !isActiveInventoryHuidOwner({
  huid: "ABC123",
  quantity: 1,
  status: "in_stock",
  deactivated_at: "2026-01-01",
}));

// Release rules after void
check(
  "release_when_unowned_after_void",
  shouldReleaseProductHuidAfterVoid({ productStillActiveOwner: false, otherActiveOwner: null }),
);
check(
  "release_even_when_restored_piece_had_huid",
  shouldReleaseProductHuidAfterVoid({ productStillActiveOwner: true, otherActiveOwner: null }),
);
check(
  "no_release_when_other_product_owns",
  !shouldReleaseProductHuidAfterVoid({
    productStillActiveOwner: false,
    otherActiveOwner: { kind: "product", productId: 9 },
  }),
);
check(
  "no_release_when_other_sale_owns",
  !shouldReleaseProductHuidAfterVoid({
    productStillActiveOwner: false,
    otherActiveOwner: { kind: "sale", saleId: 3, saleItemId: 7 },
  }),
);

// Simulate lifecycle: assign → void releases sale claim → sold leftover may clear → reuse OK
{
  const huid = normalizeHuid("hj-938x");
  check("normalize_lifecycle_huid", huid === "HJ-938X");

  // After sale: product qty 0 still has huid text, but is not an active inventory owner.
  const afterSaleProduct = { huid, quantity: 0, status: "sold" };
  check("after_sale_product_not_active_owner", !isActiveInventoryHuidOwner(afterSaleProduct));

  // Active sale would block reuse (modeled as otherActiveOwner).
  check(
    "active_sale_blocks_release",
    !shouldReleaseProductHuidAfterVoid({
      productStillActiveOwner: false,
      otherActiveOwner: { kind: "sale", saleId: 938, saleItemId: 1 },
    }),
  );

  // Valid void: sale claim gone; product still qty 0 → release catalogue hold.
  check(
    "valid_void_releases_unowned_huid",
    shouldReleaseProductHuidAfterVoid({ productStillActiveOwner: false, otherActiveOwner: null }),
  );

  // After release + new eligible item: no active owner → assign allowed (logic level).
  check(
    "released_huid_reusable",
    shouldReleaseProductHuidAfterVoid({ productStillActiveOwner: false, otherActiveOwner: null })
      && !isActiveInventoryHuidOwner({ huid: null, quantity: 0, status: "sold" }),
  );

  // After void, catalogue HUID is released even if stock was restored — so
  // replacement bills can re-enter the same HUID. Other active owners still block.
  check(
    "restored_stock_releases_own_huid_after_void",
    isActiveInventoryHuidOwner({ huid, quantity: 1, status: "in_stock" })
      && shouldReleaseProductHuidAfterVoid({
        productStillActiveOwner: true,
        otherActiveOwner: null,
      }),
  );
  check(
    "other_active_owner_still_blocks_release",
    !shouldReleaseProductHuidAfterVoid({
      productStillActiveOwner: false,
      otherActiveOwner: { kind: "product", productId: 99 },
    }),
  );
}

const sales = readFileSync(path.join(root, "artifacts/api-server/src/routes/sales.ts"), "utf8");
const products = readFileSync(path.join(root, "artifacts/api-server/src/routes/products.ts"), "utf8");
const ownership = readFileSync(path.join(root, "artifacts/api-server/src/lib/huidOwnership.ts"), "utf8");
const schema = readFileSync(path.join(root, "artifacts/api-server/src/lib/startupSchema.ts"), "utf8");
const safeErrors = readFileSync(path.join(root, "artifacts/api-server/src/lib/safeErrors.ts"), "utf8");

// Void releases HUID atomically inside void txn; does not rewrite sale/history
check("void_calls_release_helper", sales.includes("releaseProductHuidIfUnowned"));
check("void_marks_voided_before_or_with_release", sales.includes('status: "voided"') && sales.includes("releasedHuids"));
check("void_never_deletes_sale", !/delete\(salesTable\)/.test(sales) && !/DELETE FROM sales/i.test(sales));
check("void_preserves_sale_items_huid", !/sale_items[\s\S]{0,80}huid\s*=\s*null/i.test(sales));
check("void_idempotent_already_voided", sales.includes("ALREADY_VOIDED") && sales.includes("isSaleVoided"));
check("void_stock_restore_in_same_txn", sales.includes("sale_void") && sales.includes("aggregateSaleItemQuantities"));

// Active ownership checks on assign
check("sale_uses_assert_active_huid", sales.includes("assertActiveHuidAvailable"));
check("products_uses_assert_active_huid", products.includes("assertActiveHuidAvailable"));
check(
  "ownership_ignores_voided_sales",
  ownership.includes("voided_at IS NULL")
    && ownership.includes("s.status <> 'voided'")
    && !ownership.includes("COALESCE(s.status, '')"),
);
check("ownership_requires_qty_gt_0", ownership.includes("quantity > 0"));
check("concurrent_lock", ownership.includes("pg_advisory_xact_lock"));
check("active_huid_unique_index", schema.includes("products_active_huid_unique") && schema.includes("step_179"));
check("huid_taken_409_on_sale", safeErrors.includes('domain?.code === "HUID_TAKEN"') && sales.includes("isActiveHuidUniqueViolation"));
check("idempotency_not_confused_with_huid_unique", sales.includes("idempotency") && sales.includes("products_active_huid_unique"));

// Migration safety: actionable diagnostic, no silent cleanup
check(
  "step179_preflight_duplicate_active_huids",
  schema.includes("duplicateActiveHuids")
    && schema.includes("Cannot add products_active_huid_unique")
    && schema.includes("no automatic cleanup"),
);
check(
  "step179_preflight_reports_ids_qty_status",
  schema.includes("product_ids") && schema.includes("quantities") && schema.includes("statuses"),
);
check(
  "step179_no_auto_clear_on_conflict",
  !/duplicateActiveHuids[\s\S]{0,800}UPDATE products SET huid/i.test(schema)
    && !/duplicateActiveHuids[\s\S]{0,800}DELETE FROM products/i.test(schema),
);
check(
  "release_clears_even_when_qty_restored",
  ownership.includes("releaseProductHuidIfUnowned")
    && !/AND quantity <= 0\s*\n\s*RETURNING id/.test(ownership),
);
check(
  "restored_inventory_huid_released_after_void_policy",
  shouldReleaseProductHuidAfterVoid({
    productStillActiveOwner: isActiveInventoryHuidOwner({ huid: "KEEP1", quantity: 1, status: "in_stock" }),
    otherActiveOwner: null,
  }),
);
check(
  "sold_out_catalogue_not_permanent_owner",
  !isActiveInventoryHuidOwner({ huid: "OLD1", quantity: 0, status: "sold" }),
);
check(
  "voided_sale_excluded_from_owner_query",
  ownership.includes("s.status <> 'voided'") && ownership.includes("s.voided_at IS NULL"),
);
check(
  "active_sale_or_inventory_still_blocks",
  !shouldReleaseProductHuidAfterVoid({
    productStillActiveOwner: false,
    otherActiveOwner: { kind: "sale", saleId: 12, saleItemId: 4 },
  })
    && !shouldReleaseProductHuidAfterVoid({
      productStillActiveOwner: false,
      otherActiveOwner: { kind: "product", productId: 88 },
    }),
);
check(
  "advisory_lock_before_owner_lookup",
  /lockHuidForAssignment[\s\S]*findActiveHuidOwner/.test(ownership)
    || /await lockHuidForAssignment[\s\S]{0,120}findActiveHuidOwner/.test(ownership),
);
check(
  "assert_locks_then_checks",
  /assertActiveHuidAvailable[\s\S]*lockHuidForAssignment[\s\S]*findActiveHuidOwner/.test(ownership),
);

// Exact business workflow: void incorrect bill → release HUID → rebill same/different product
{
  const huid = "HUID12345";
  // After void + stock restore, catalogue may still show qty>0, but void must release HUID.
  const restoredBeforeRelease = { huid, quantity: 1, status: "in_stock" };
  check("rebill_restored_piece_was_active_before_release", isActiveInventoryHuidOwner(restoredBeforeRelease));
  check(
    "rebill_void_releases_restored_piece_huid",
    shouldReleaseProductHuidAfterVoid({
      productStillActiveOwner: isActiveInventoryHuidOwner(restoredBeforeRelease),
      otherActiveOwner: null,
    }),
  );
  const restoredAfterRelease = { huid: null, quantity: 1, status: "in_stock" };
  check("rebill_after_release_not_active_owner", !isActiveInventoryHuidOwner(restoredAfterRelease));
  // Sale create excludes the product being billed — same-product rebill is not "another piece".
  check(
    "rebill_sale_route_excludes_product_id",
    sales.includes("exceptProductId: it.productId") && sales.includes("assertActiveHuidAvailable"),
  );
  check(
    "rebill_sale_route_excludes_current_sale",
    sales.includes("exceptSaleId: created.id"),
  );
}

// Failed void leaves state unchanged = DomainError before mutations / txn rollback
check("failed_void_checks_before_restore", /isSaleVoided\(saleRow\)[\s\S]*aggregateSaleItemQuantities/.test(sales));
check("exchange_blocks_void_before_restore", sales.includes("EXCHANGE_EXISTS"));

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll HUID void lifecycle checks passed");
