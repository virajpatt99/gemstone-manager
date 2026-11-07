/**
 * Contract: staff Add to Bill may POST /custom-orders; commercial field PATCH stays owner-only;
 * Custom Orders dedicated New/Edit/Recreate stay owner-gated in the UI.
 * Role matrix documented from auth middleware source. No DB / no production writes.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

const auth = readFileSync(path.join(root, "artifacts/api-server/src/middlewares/auth.ts"), "utf8");
const route = readFileSync(path.join(root, "artifacts/api-server/src/routes/custom-orders.ts"), "utf8");
const sheet = readFileSync(path.join(root, "artifacts/jewelry-shop/src/components/SaleAddProductSheet.tsx"), "utf8");
const salesNew = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/sales/new.tsx"), "utf8");
const indexPage = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/custom-orders/index.tsx"), "utf8");
const newPage = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/custom-orders/new.tsx"), "utf8");
const detail = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/custom-orders/detail.tsx"), "utf8");
const salesRoute = readFileSync(path.join(root, "artifacts/api-server/src/routes/sales.ts"), "utf8");
const opening = readFileSync(path.join(root, "artifacts/api-server/src/routes/opening-stock.ts"), "utf8");

check("requireStaff_roles", auth.includes('requireRole("owner", "manager", "worker")'));
check("requireManagement_roles", auth.includes('requireRole("owner", "manager")'));
check("requireOwner_role", auth.includes('requireRole("owner")') && auth.includes("export const requireOwner"));

check("post_custom_orders_require_staff", /router\.post\(\s*"\/custom-orders"\s*,\s*requireStaff/.test(route));
check("post_not_owner_only", !/router\.post\(\s*"\/custom-orders"\s*,\s*requireOwner/.test(route));
check("patch_owner_only_commercial_fields", route.includes("touchesOwnerDraftFields") && route.includes('role !== "owner"'));
check("delete_require_owner", /router\.delete\(\s*"\/custom-orders\/:id"\s*,\s*requireOwner/.test(route));
check("delete_not_management_only", !/router\.delete\(\s*"\/custom-orders\/:id"\s*,\s*requireManagement/.test(route));
check("owner_edit_eligibility_enforced", route.includes("canOwnerEditDraftCustomOrder"));
check("owner_delete_eligibility_enforced", route.includes("canOwnerDeleteDraftCustomOrder"));
check("link_sale_require_management", route.includes('"/custom-orders/:id/link-sale", requireManagement'));
check("approve_rebill_require_management", route.includes('"/custom-orders/:id/approve-rebill", requireManagement'));
check("export_require_staff", /router\.get\(\s*"\/custom-orders\/export"\s*,\s*requireStaff/.test(route));

check("sale_sheet_creates_custom_order", sheet.includes('fetch("/api/custom-orders"') && sheet.includes("createCustomOrderForBill"));
check("sale_sheet_clear_403_message", sheet.includes("You do not have permission to create a custom order for this bill"));
check("sale_post_require_staff", /router\.post\(\s*"\/sales"\s*,\s*requireStaff/.test(salesRoute));
check("sale_idempotency_required", salesRoute.includes("Idempotency key is required"));
check("sale_idempotency_replay", salesRoute.includes("findSaleByIdempotencyKey") && salesRoute.includes("isIdempotencyUniqueViolation"));
check("sale_custom_order_link_in_txn", salesRoute.includes("custom_orders WHERE id") && salesRoute.includes("FOR UPDATE"));
check("sale_void_require_management", /router\.post\(\s*"\/sales\/:id\/void"\s*,\s*requireManagement/.test(salesRoute));

check("opening_stock_management_only", /router\.post\(\s*"\/opening-stock"\s*,\s*requireManagement/.test(opening));
check("sales_new_workers_cannot_manage_stock", salesNew.includes('authUser?.role === "owner" || authUser?.role === "manager"'));
check("sales_new_default_customised_mode", salesNew.includes('"customisedProduct"'));

check("co_index_new_owner_only", indexPage.includes("isOwner") && indexPage.includes("customOrderNew"));
check("co_new_page_owner_guard", newPage.includes("useAuth") && newPage.includes("!isOwner") && newPage.includes('navigate("/custom-orders")'));
check("co_new_submit_owner_guard", newPage.includes("if (!isOwner)") && newPage.includes("submit"));
check("co_detail_edit_owner_only", detail.includes("fieldsEditable") && detail.includes("isOwner") && detail.includes("canDeleteDraftCustomOrder"));
check("co_detail_recreate_owner_only", detail.includes('isOwner && order.status === "cancelled"'));

// Denied roles inferred from middleware composition (customers never in requireStaff).
check("customer_role_not_in_staff", !auth.includes('requireRole("owner", "manager", "worker", "customer")'));

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll staff custom-order bill auth checks passed");
