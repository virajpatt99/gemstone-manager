/**
 * Session-scoped unfinished bill draft helper contracts.
 * Run: node --experimental-strip-types --import ./scripts/lib/node-ts-resolve-hook.mjs scripts/test-sale-bill-draft.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  SALE_BILL_DRAFT_TYPE,
  clearSaleBillDraft,
  loadSaleBillDraft,
  saleBillDraftHasContent,
  saleBillDraftStorageKey,
  saveSaleBillDraft,
} from "../artifacts/jewelry-shop/src/lib/saleBillDraft.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed += 1;
}

const memory = new Map();
globalThis.sessionStorage = {
  getItem: (k) => (memory.has(k) ? memory.get(k) : null),
  setItem: (k, v) => {
    memory.set(k, String(v));
  },
  removeItem: (k) => {
    memory.delete(k);
  },
};

const userA = 11;
const userB = 22;
const keyA = saleBillDraftStorageKey(userA);
check("key_isolated_by_user", keyA.includes(`u${userA}`) && keyA.includes(SALE_BILL_DRAFT_TYPE));
check("key_differs_across_users", keyA !== saleBillDraftStorageKey(userB));

const empty = {
  v: 1,
  type: SALE_BILL_DRAFT_TYPE,
  userId: userA,
  savedAt: new Date().toISOString(),
  fulfilmentOrderId: null,
  selectedCustomer: null,
  customerGstin: "",
  customerSearch: "",
  lineItems: [],
  paymentMethod: "cash",
  advancePaid: "",
  saleDate: "2026-11-16",
  notes: "",
  soldBy: userA,
  soldByName: "Owner",
  billPhotoUrl: null,
  billPhotoPreview: null,
  customOrderBanner: null,
  customOrderLockCustomer: false,
  selectedExistingOrderLabel: null,
  sheetCreatedOrderIds: [],
  itemKeyCounter: 0,
};
check("empty_shell_not_content", !saleBillDraftHasContent(empty));

const withLines = {
  ...empty,
  selectedCustomer: { id: 5, name: "Test", mobile: "9876543210" },
  lineItems: [
    {
      key: "1",
      product: { id: 9, name: "Ring", metal_type: "gold" },
      pcs: "1",
      netWeight: "4.2",
      grossWeight: "4.5",
      metalRate: "6500",
      makingChargeType: "fixed",
      makingChargeValue: "200",
      displayNameOverride: "Ring",
      huid: "AB12CD",
      photoUrl: "/api/storage/products/9/a.jpg",
      customOrderId: 77,
    },
  ],
  advancePaid: "1000.00",
  fulfilmentOrderId: 77,
};
check("with_lines_is_content", saleBillDraftHasContent(withLines));
check("save_ok", saveSaleBillDraft(withLines) === true);
const loaded = loadSaleBillDraft(userA);
check("load_roundtrip_customer", loaded?.selectedCustomer?.id === 5);
check("load_roundtrip_huid", loaded?.lineItems?.[0]?.huid === "AB12CD");
check("load_roundtrip_photo", loaded?.lineItems?.[0]?.photoUrl?.includes("/api/storage/"));
check("load_roundtrip_book_fields", loaded?.lineItems?.[0]?.metalRate === "6500");
check("user_b_cannot_read_user_a", loadSaleBillDraft(userB) == null);

clearSaleBillDraft(userA);
check("clear_removes", loadSaleBillDraft(userA) == null);

// No invoice number fields in draft type / helper
const draftSrc = fs.readFileSync(path.join(root, "artifacts/jewelry-shop/src/lib/saleBillDraft.ts"), "utf8");
check("draft_helper_no_invoice_reservation", !/invoiceNumber|invoice_number|reserveInvoice/i.test(draftSrc));

const newSale = fs.readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/sales/new.tsx"), "utf8");
check("new_sale_uses_draft_helper", newSale.includes("saveSaleBillDraft") && newSale.includes("loadSaleBillDraft"));
check("new_sale_clears_on_success", newSale.includes("clearSaleBillDraft(authUser?.id)"));
check("new_sale_discard_control", newSale.includes("button-discard-sale-draft"));
check("logout_clears_draft", fs.readFileSync(path.join(root, "artifacts/jewelry-shop/src/components/LogoutButton.tsx"), "utf8").includes("clearAllSaleBillDraftsForUser"));

try {
  assert.ok(failed === 0);
} catch {
  /* counted below */
}

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll sale bill draft checks passed");
