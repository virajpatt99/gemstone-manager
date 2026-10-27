/**
 * Role authorization for category edits and inventory actions.
 * Live calls use only the local gemstone_bizref_verify API.
 * Synthetic category edits are restored before exit.
 * Does not delete products, sales, or pre-existing users.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  BASE,
  api,
  e2eMobile,
  e2eName,
  login,
  loginOwner,
} from "./e2e-helpers.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PIN = "1234";
let failed = 0;

function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed += 1;
}

function sourceChecks() {
  const auth = readFileSync(path.join(root, "artifacts/api-server/src/middlewares/auth.ts"), "utf8");
  const products = readFileSync(path.join(root, "artifacts/api-server/src/routes/products.ts"), "utf8");
  const stock = readFileSync(path.join(root, "artifacts/api-server/src/routes/stock-adjustments.ts"), "utf8");
  const sales = readFileSync(path.join(root, "artifacts/api-server/src/routes/sales.ts"), "utf8");
  const exchanges = readFileSync(path.join(root, "artifacts/api-server/src/routes/exchanges.ts"), "utf8");
  const reports = readFileSync(path.join(root, "artifacts/api-server/src/routes/inventory-reports.ts"), "utf8");
  const opening = readFileSync(path.join(root, "artifacts/api-server/src/routes/opening-stock.ts"), "utf8");
  const detail = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/products/detail.tsx"), "utf8");
  const app = readFileSync(path.join(root, "artifacts/jewelry-shop/src/App.tsx"), "utf8");

  check("staff_is_owner_manager_worker", auth.includes('requireRole("owner", "manager", "worker")'));
  check("management_is_owner_manager", auth.includes('requireRole("owner", "manager")'));
  check("product_patch_is_staff", /router\.patch\(\s*"\/products\/:id"\s*,\s*requireStaff/.test(products));
  check("product_patch_checks_role", products.includes("function productPatchAuthError"));
  check("product_delete_is_management", /router\.delete\(\s*"\/products\/:id"\s*,\s*requireManagement/.test(products));
  check("quantity_change_blocks_worker", products.includes("Only managers and owners can change product quantity"));
  check("invalid_category_rejected", products.includes('error: "Invalid category"') && products.includes("isProductCategory"));
  check("variant_post_is_management", /router\.post\(\s*"\/products\/:id\/variants"\s*,\s*requireManagement/.test(products));
  check("assign_barcode_is_owner", /router\.post\(\s*"\/products\/:id\/assign-barcode"\s*,\s*requireOwner/.test(products));
  check("stock_adjustment_is_management", /router\.post\(\s*"\/stock-adjustments"\s*,\s*requireManagement/.test(stock));
  check("sale_void_is_management", /router\.post\(\s*"\/sales\/:id\/void"\s*,\s*requireManagement/.test(sales));
  check("exchange_post_is_management", /router\.post\(\s*"\/exchanges"\s*,\s*requireManagement/.test(exchanges));
  check("inventory_reports_are_management", reports.includes('requireRole("owner", "manager")'));
  check("opening_stock_is_management", /router\.post\(\s*"\/opening-stock"\s*,\s*requireManagement/.test(opening));
  check("edit_screen_is_owner_only", detail.includes('user?.role === "owner"') && detail.includes("setIsEditing(true)"));
  check("variant_controls_are_management_ui", detail.includes('user?.role === "owner" || user?.role === "manager"'));
  check("stock_adjustment_route_is_management", app.includes('path="/products/:id/stock-adjustment"') && app.includes('roles={["owner", "manager"]}'));
  check("reports_route_is_management", app.includes('path="/reports"') && app.includes('roles={["owner", "manager"]}'));
  check("design_category_syncs_children", products.includes("updateData.category") && products.includes("parentProductId"));
}

function stable(product) {
  return {
    id: product.id,
    barcode: product.barcode ?? null,
    displayCode: product.displayCode ?? product.display_code ?? null,
    huid: product.huid ?? null,
    quantity: product.quantity,
    weight: String(product.weight),
    metal: product.metal_type ?? product.metalType ?? null,
    purity: product.purity,
    making: String(product.making_charge ?? product.makingCharge ?? ""),
    tracking: product.trackingMode ?? product.tracking_mode ?? null,
    parentId: product.parentProductId ?? product.parent_product_id ?? null,
    category: product.category,
  };
}

function fingerprint(product) {
  return {
    ...stable(product),
    name: product.name ?? null,
    color: product.variantColor ?? product.variant_color ?? null,
    inactive: Boolean(product.deactivatedAt ?? product.deactivated_at),
  };
}

function sameExcept(before, after, keys) {
  const left = { ...before };
  const right = { ...after };
  for (const key of keys) {
    delete left[key];
    delete right[key];
  }
  return JSON.stringify(left) === JSON.stringify(right);
}

async function unauth(path, method, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = await res.json().catch(() => null);
  return { status: res.status, body: payload };
}

async function liveChecks() {
  const owner = await loginOwner();
  const mgrMobile = e2eMobile("9");
  const wrkMobile = e2eMobile("8");
  const mgr = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("Auth Manager"), mobile: mgrMobile, pin: PIN, role: "manager" }),
  });
  const wrk = await api("/users", owner.cookie, {
    method: "POST",
    body: JSON.stringify({ name: e2eName("Auth Worker"), mobile: wrkMobile, pin: PIN, role: "worker" }),
  });
  check("create_manager", mgr.status === 201, String(mgr.status));
  check("create_worker", wrk.status === 201, String(wrk.status));
  const manager = await login(mgrMobile, PIN);
  const worker = await login(wrkMobile, PIN);
  check("manager_login", manager.status === 200 && manager.body?.role === "manager");
  check("worker_login", worker.status === 200 && worker.body?.role === "worker");
  console.log(`ROLE_READY manager id=${mgr.body?.id} mobile=${mgrMobile}`);
  console.log(`ROLE_READY worker id=${wrk.body?.id} mobile=${wrkMobile}`);

  const targets = [211, 201, 200, 202, 203, 205, 206, 207, 208, 85];
  const before = {};
  for (const id of targets) {
    const row = await api(`/products/${id}`, owner.cookie);
    check(`snapshot_${id}`, row.status === 200, String(row.status));
    before[id] = fingerprint(row.body);
  }
  const sale181 = await api("/sales/181", owner.cookie);
  const sale181Status = sale181.body?.status ?? null;

  const reload = async (id) => fingerprint((await api(`/products/${id}`, owner.cookie)).body);
  const unchanged = async (id) => JSON.stringify(await reload(id)) === JSON.stringify(before[id]);

  const restore = async () => {
    for (const id of targets) {
      const current = await api(`/products/${id}`, owner.cookie);
      if (current.status !== 200) continue;
      const now = fingerprint(current.body);
      const original = before[id];
      if (now.weight !== original.weight) {
        await api(`/products/${id}`, owner.cookie, {
          method: "PATCH",
          body: JSON.stringify({ weight: original.weight }),
        });
      }
      if (now.color !== original.color && original.color) {
        await api(`/products/${id}`, owner.cookie, {
          method: "PATCH",
          body: JSON.stringify({ variant_color: original.color }),
        });
      }
      if (now.inactive !== original.inactive) {
        await api(`/products/${id}`, owner.cookie, {
          method: "PATCH",
          body: JSON.stringify({ active: !original.inactive }),
        });
      }
      if ((await reload(id)).category !== original.category) {
        await api(`/products/${id}`, owner.cookie, {
          method: "PATCH",
          body: JSON.stringify({ category: original.category }),
        });
      }
    }
  };

  try {
    const anon = await unauth("/products/211", "PATCH", { category: "mala" });
    check("anonymous_category_rejected", anon.status === 401, String(anon.status));
    check("anonymous_error_is_generic", anon.body?.error === "Not authenticated" && !JSON.stringify(anon.body).includes("pin"));

    const bad = await api("/products/211", owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ category: "not_a_category" }),
    });
    check("invalid_category_400", bad.status === 400 && bad.body?.error === "Invalid category", `${bad.status} ${bad.body?.error ?? ""}`);

    const deniedMaster = [
      ["category", { category: before[211].category === "mala" ? "bracelet" : "mala" }, 211],
      ["name", { name: `${before[211].name} audit` }, 211],
      ["barcode", { barcode: "MLJAUTHPROBE" }, 211],
      ["weight", { weight: "9.999" }, 211],
      ["making_charge", { making_charge: 999, making_charge_type: "fixed" }, 211],
      ["huid", { huid: "AUTHPROBE85" }, 85],
      ["tracking", { tracking_mode: "quantity", trackingMode: "quantity" }, 201],
      ["parent", { parent_product_id: null, parentProductId: null }, 201],
    ];
    for (const [label, body, id] of deniedMaster) {
      for (const [role, session] of [["manager", manager], ["worker", worker]]) {
        const saved = await api(`/products/${id}`, session.cookie, { method: "PATCH", body: JSON.stringify(body) });
        check(`${role}_${label}_forbidden`, saved.status === 403, `${saved.status} ${saved.body?.error ?? ""}`);
        check(`${role}_${label}_unchanged`, await unchanged(id));
      }
    }

    const workerQty = await api("/products/211", worker.cookie, {
      method: "PATCH",
      body: JSON.stringify({ quantity: Number(before[211].quantity) + 5, expectedQuantity: before[211].quantity }),
    });
    check("worker_quantity_forbidden", workerQty.status === 403, String(workerQty.status));
    check("worker_quantity_unchanged", await unchanged(211));

    const nextCategory = before[211].category === "mala" ? "bracelet" : "mala";
    const ownerCategory = await api("/products/211", owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ category: nextCategory }),
    });
    const ownerCategoryNow = await reload(211);
    check("owner_category_save", ownerCategory.status === 200 && ownerCategoryNow.category === nextCategory, String(ownerCategory.status));
    check("owner_category_preserves_fields", sameExcept(before[211], ownerCategoryNow, ["category"]));
    await api("/products/211", owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ category: before[211].category }),
    });
    check("owner_category_restored", await unchanged(211));

    const colour = await api("/products/201", owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ category: "chains" }),
    });
    const colourNow = await api("/products/201", owner.cookie);
    const parentNow = await api("/products/200", owner.cookie);
    const sibling = await api("/products/202", owner.cookie);
    check("colour_category_changes_only_that_row", colour.status === 200 && colourNow.body?.category === "chains");
    check("colour_category_leaves_parent", parentNow.body?.category === before[200].category, parentNow.body?.category);
    check("colour_category_leaves_sibling", sibling.body?.category === before[202].category, sibling.body?.category);
    await api("/products/201", owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ category: before[201].category }),
    });

    const design = await api("/products/205", owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ category: "chains" }),
    });
    const kids = await Promise.all([206, 207, 208].map((id) => api(`/products/${id}`, owner.cookie)));
    check("design_category_save", design.status === 200, String(design.status));
    check("design_category_updates_colours", kids.every((row) => row.body?.category === "chains"), kids.map((row) => row.body?.category).join(","));
    await api("/products/205", owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ category: before[205].category }),
    });

    const stockPayload = {
      productId: 211,
      physicalCount: Number(before[211].quantity) + 1,
      reason: "Role audit must not apply",
      expectedQuantity: before[211].quantity,
    };
    const workerStock = await api("/stock-adjustments", worker.cookie, {
      method: "POST",
      body: JSON.stringify(stockPayload),
    });
    const managerStock = await api("/stock-adjustments", manager.cookie, {
      method: "POST",
      body: JSON.stringify({ ...stockPayload, physicalCount: before[211].quantity }),
    });
    check("worker_stock_adjustment_forbidden", workerStock.status === 403, String(workerStock.status));
    check("manager_stock_adjustment_authorized", managerStock.status === 400 && String(managerStock.body?.error ?? "").includes("no adjustment"), `${managerStock.status} ${managerStock.body?.error ?? ""}`);
    check("stock_quantity_unchanged", await unchanged(211));

    const voidPayload = { reason: "Role audit must not void this sale" };
    const workerVoid = await api("/sales/999999/void", worker.cookie, { method: "POST", body: JSON.stringify(voidPayload) });
    const managerVoid = await api("/sales/999999/void", manager.cookie, { method: "POST", body: JSON.stringify(voidPayload) });
    const sale181After = await api("/sales/181", owner.cookie);
    check("worker_void_forbidden", workerVoid.status === 403, String(workerVoid.status));
    check("manager_void_authorized_missing_sale", managerVoid.status === 404, String(managerVoid.status));
    check("sale_181_unchanged", sale181After.body?.status === sale181Status, sale181After.body?.status);

    const exchangePayload = {
      originalSaleId: 999999,
      reason: "Role audit",
      returnedItems: [{ productId: 211, metalType: "gold", quantity: 1, weight: 1, exchangeValue: 100, eligibilityConfirmed: true }],
      replacementItems: [{
        metalType: "gold", quantity: 1, weight: 1, metalRate: 1000, makingChargeType: "fixed", makingChargeValue: 0,
        metalValue: 100, makingChargeAmount: 0, taxableValue: 100, gstAmount: 0, lineTotal: 100,
      }],
      originalValueUsed: 100,
      replacementValue: 100,
    };
    const workerExchange = await api("/exchanges", worker.cookie, { method: "POST", body: JSON.stringify(exchangePayload) });
    const managerExchange = await api("/exchanges", manager.cookie, { method: "POST", body: JSON.stringify(exchangePayload) });
    check("worker_exchange_forbidden", workerExchange.status === 403, String(workerExchange.status));
    check("manager_exchange_authorized_missing_sale", managerExchange.status === 404, `${managerExchange.status} ${managerExchange.body?.error ?? ""}`);

    const workerReport = await api("/reports/stock-movements", worker.cookie);
    const managerReport = await api("/reports/inventory-summary", manager.cookie);
    const workerExport = await api("/reports/inventory-export", worker.cookie);
    check("worker_stock_report_forbidden", workerReport.status === 403, String(workerReport.status));
    check("manager_inventory_summary_allowed", managerReport.status === 200, String(managerReport.status));
    check("worker_inventory_export_forbidden", workerExport.status === 403, String(workerExport.status));

    const openingPayload = {
      productId: 85,
      quantity: 1,
      reason: "Role audit opening",
      expectedQuantity: before[85].quantity,
      effectiveDate: "2026-10-27",
    };
    const workerDelete = await api("/products/999999", worker.cookie, { method: "DELETE" });
    const workerOpening = await api("/opening-stock", worker.cookie, { method: "POST", body: JSON.stringify(openingPayload) });
    const managerOpening = await api("/opening-stock", manager.cookie, { method: "POST", body: JSON.stringify(openingPayload) });
    const workerUsers = await api("/users", worker.cookie);
    const managerUsersCreate = await api("/users", manager.cookie, {
      method: "POST",
      body: JSON.stringify({ name: "nope", mobile: "6000000000", pin: PIN, role: "worker" }),
    });
    const managerAudit = await api("/reports/audit-logs", manager.cookie);
    check("worker_delete_forbidden", workerDelete.status === 403, String(workerDelete.status));
    check("worker_opening_stock_forbidden", workerOpening.status === 403, String(workerOpening.status));
    check("manager_opening_stock_authorized", managerOpening.status === 400, `${managerOpening.status} ${managerOpening.body?.error ?? ""}`);
    check("opening_stock_quantity_unchanged", await unchanged(85));
    check("worker_user_list_forbidden", workerUsers.status === 403, String(workerUsers.status));
    check("manager_cannot_create_users", managerUsersCreate.status === 403, String(managerUsersCreate.status));
    check("manager_audit_forbidden", managerAudit.status === 403, String(managerAudit.status));

    const colourPayload = { variants: [{ color: "Auth Probe Colour", quantity: 0, weight: "1.5" }] };
    const workerVariant = await api("/products/205/variants", worker.cookie, {
      method: "POST",
      body: JSON.stringify(colourPayload),
    });
    check("worker_variant_create_forbidden", workerVariant.status === 403, String(workerVariant.status));
    const workerRename = await api("/products/201", worker.cookie, {
      method: "PATCH",
      body: JSON.stringify({ variant_color: "Audit Rename" }),
    });
    const workerDeactivate = await api("/products/203", worker.cookie, {
      method: "PATCH",
      body: JSON.stringify({ active: false }),
    });
    check("worker_variant_rename_forbidden", workerRename.status === 403, String(workerRename.status));
    check("worker_variant_deactivate_forbidden", workerDeactivate.status === 403, String(workerDeactivate.status));
    check("worker_variant_rows_unchanged", (await unchanged(201)) && (await unchanged(203)) && (await unchanged(205)));

    const managerRename = await api("/products/201", manager.cookie, {
      method: "PATCH",
      body: JSON.stringify({ variant_color: `${before[201].color} Audit` }),
    });
    const renamed = await reload(201);
    check("manager_variant_rename", managerRename.status === 200 && renamed.color === `${before[201].color} Audit`, `${managerRename.status} ${renamed.color}`);
    check("manager_variant_rename_preserves_stock", sameExcept(before[201], renamed, ["color"]));
    await api("/products/201", manager.cookie, {
      method: "PATCH",
      body: JSON.stringify({ variant_color: before[201].color }),
    });
    const managerWeight = await api("/products/201", manager.cookie, {
      method: "PATCH",
      body: JSON.stringify({ weight: "8.25" }),
    });
    check("manager_variant_weight", managerWeight.status === 200, String(managerWeight.status));
    await api("/products/201", owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ weight: before[201].weight }),
    });
    check("manager_variant_weight_restored", await unchanged(201));

    const managerDeactivate = await api("/products/203", manager.cookie, {
      method: "PATCH",
      body: JSON.stringify({ active: false }),
    });
    const inactive = await reload(203);
    const managerReactivate = await api("/products/203", manager.cookie, {
      method: "PATCH",
      body: JSON.stringify({ active: true }),
    });
    const reactivated = await reload(203);
    check("manager_variant_deactivate", managerDeactivate.status === 200 && inactive.inactive === true, String(managerDeactivate.status));
    check("manager_variant_reactivate", managerReactivate.status === 200 && reactivated.inactive === false, String(managerReactivate.status));
    check("manager_variant_reactivate_preserves_fields", sameExcept(before[203], reactivated, ["inactive"]));

    const managerCreate = await api("/products/205/variants", manager.cookie, {
      method: "POST",
      body: JSON.stringify(colourPayload),
    });
    const createdId = managerCreate.body?.variants?.[0]?.id;
    check("manager_variant_create", managerCreate.status === 201 && Number.isInteger(createdId), String(managerCreate.status));
    if (Number.isInteger(createdId)) {
      const removed = await api(`/products/${createdId}`, owner.cookie, { method: "DELETE" });
      const gone = await api(`/products/${createdId}`, owner.cookie);
      check("temporary_colour_removed", removed.status === 200 && gone.status === 404, `${removed.status} ${gone.status}`);
    }

    check("products_match_snapshot", (await unchanged(211)) && (await unchanged(201)) && (await unchanged(203)) && (await unchanged(85)));
  } finally {
    await restore();
    const finalRows = await Promise.all(targets.map((id) => api(`/products/${id}`, owner.cookie)));
    const restored = finalRows.every((row, index) => JSON.stringify(fingerprint(row.body)) === JSON.stringify(before[targets[index]]));
    check("records_restored", restored, finalRows.map((row) => `${row.body?.id}:${row.body?.category}`).join(" "));
  }
}

sourceChecks();
try {
  await liveChecks();
} catch (err) {
  console.error("LIVE_AUTH_ERROR:", err instanceof Error ? err.message : "failed");
  failed += 1;
}

if (failed) {
  console.error(`ROLE_AUTH_FAIL ${failed}`);
  process.exit(1);
}
console.log("ROLE_AUTH_PASS");
