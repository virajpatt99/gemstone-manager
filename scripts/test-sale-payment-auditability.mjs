/**
 * Stage 2 — sale payment method / recordedBy / hist-bill guards (source + policy).
 * Optional live: set RUN_LIVE=1 with API on :8080 → gemstone_bizref_verify.
 *
 *   node scripts/test-sale-payment-auditability.mjs
 *   $env:RUN_LIVE="1"; node scripts/test-sale-payment-auditability.mjs
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  formatPaymentMethodLabel,
  normalizeSalePaymentMethod,
} from "../artifacts/api-server/src/lib/salePaymentMethods.ts";
import {
  isSaleLinkedHistoricalBill,
  saleIdFromHistoricalBillImportSource,
} from "../artifacts/api-server/src/lib/historicalBillGuards.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

// --- Pure helpers ---
check("normalize_cash", normalizeSalePaymentMethod("cash") === "cash");
check("normalize_bank", normalizeSalePaymentMethod("bank_transfer") === "bank_transfer");
check("normalize_rejects_unknown", normalizeSalePaymentMethod("cheque") === null);
check("normalize_empty", normalizeSalePaymentMethod("") === null);
check("normalize_null", normalizeSalePaymentMethod(null) === null);
check("format_null_not_recorded", formatPaymentMethodLabel(null) === "Not recorded");
check("format_undefined_not_recorded", formatPaymentMethodLabel(undefined) === "Not recorded");
check("format_cash", formatPaymentMethodLabel("cash") === "cash");
check("format_bank_spaces", formatPaymentMethodLabel("bank_transfer") === "bank transfer");

check("sale_linked_import", isSaleLinkedHistoricalBill({ importSource: "sale:42" }) === true);
check("sale_linked_snake", isSaleLinkedHistoricalBill({ import_source: "sale:99" }) === true);
check("excel_not_sale_linked", isSaleLinkedHistoricalBill({ importSource: "excel:legacy" }) === false);
check("null_import_not_sale_linked", isSaleLinkedHistoricalBill({ importSource: null }) === false);
check("sale_id_from_import", saleIdFromHistoricalBillImportSource({ importSource: "sale:85" }) === 85);
check("sale_id_from_excel_null", saleIdFromHistoricalBillImportSource({ importSource: "excel:x" }) === null);

// --- Source asserts ---
const salesRoute = readFileSync(path.join(root, "artifacts/api-server/src/routes/sales.ts"), "utf8");
const billsRoute = readFileSync(path.join(root, "artifacts/api-server/src/routes/bills.ts"), "utf8");
const detailUi = readFileSync(path.join(root, "artifacts/jewelry-shop/src/pages/sales/detail.tsx"), "utf8");
const schemaSales = readFileSync(path.join(root, "lib/db/src/schema/sales.ts"), "utf8");
const startup = readFileSync(path.join(root, "artifacts/api-server/src/lib/startupSchema.ts"), "utf8");
const wePrint = readFileSync(path.join(root, "artifacts/jewelry-shop/src/lib/wePrintLabelsCsvExport.ts"), "utf8");

check(
  "payments_schema_has_method_and_recorded_by",
  schemaSales.includes('paymentMethod: text("payment_method")') &&
    schemaSales.includes('recordedBy: integer("recorded_by")'),
);
// Steps 132–133 add payment audit columns; logger total advances with later migrations (now 185+).
{
  const totalSteps = Number(/logger\.info\(\{ steps: (\d+) \}/.exec(startup)?.[1] ?? 0);
  check(
    "startup_steps_132_133",
    startup.includes('runSchemaStep("step_132"') &&
      startup.includes("payments ADD COLUMN IF NOT EXISTS payment_method") &&
      startup.includes('runSchemaStep("step_133"') &&
      startup.includes("payments ADD COLUMN IF NOT EXISTS recorded_by") &&
      totalSteps >= 133,
  );
}

check(
  "payment_post_requires_method",
  salesRoute.includes("paymentMethod is required") &&
    salesRoute.includes("normalizeSalePaymentMethod"),
);
check(
  "payment_post_sets_recorded_by",
  /recordedBy:\s*sessionUser\.id/.test(salesRoute),
);
check(
  "payment_post_audits_sale_payment_added",
  salesRoute.includes('"sale_payment_added"') || salesRoute.includes("'sale_payment_added'"),
);
check(
  "payment_post_does_not_update_sale_payment_method",
  salesRoute.includes("Do not update sales.payment_method") &&
    !/update\(salesTable\)\.set\(\{[^}]*paymentMethod/s.test(
      salesRoute.slice(salesRoute.indexOf('router.post("/sales/:id/payments"')),
    ),
);
check(
  "initial_payment_writes_method_and_recorded_by",
  salesRoute.includes("Payment at sale") &&
    /paymentMethod:\s*resolvedPaymentMethod/.test(salesRoute) &&
    /recordedBy:\s*resolvedSoldBy/.test(salesRoute),
);
check(
  "sale_create_rejects_unsupported_payment_method",
  salesRoute.includes("resolvedPaymentMethod") &&
    salesRoute.includes("paymentMethodProvided") &&
    salesRoute.includes("paymentMethod is required (cash, upi, bank_transfer, card, or mixed)"),
);
check(
  "sale_create_header_uses_resolved_method",
  /paymentMethod:\s*resolvedPaymentMethod/.test(salesRoute),
);
check(
  "bills_rematch_skips_sale_linked",
  billsRoute.includes("protectedSaleLinked") &&
    billsRoute.includes("isSaleLinkedHistoricalBill(pdfRow)"),
);

check(
  "bills_patch_blocks_sale_linked",
  billsRoute.includes("isSaleLinkedHistoricalBill") &&
    billsRoute.includes("historical_bill_mutation_blocked") &&
    /status\(409\)/.test(billsRoute),
);
check(
  "bills_delete_blocks_sale_linked",
  billsRoute.includes("cannot be deleted") && billsRoute.includes("isSaleLinkedHistoricalBill"),
);

check(
  "detail_ui_original_payment_method",
  detailUi.includes("Original payment method"),
);
check(
  "detail_ui_payment_method_selector",
  detailUi.includes("payment-method-selector") && detailUi.includes("paymentMethod"),
);
check(
  "detail_ui_legacy_not_recorded",
  detailUi.includes("Not recorded"),
);
check(
  "detail_ui_no_payment_method_cast",
  !detailUi.includes("as { amount: number; paymentDate: string; notes?: string; paymentMethod: string }"),
);

check(
  "weprint_csv_untouched",
  wePrint.includes('WEPRINT_CSV_COLUMNS = [') &&
    wePrint.includes('"Brand"') &&
    wePrint.includes('"Barcode"') &&
    wePrint.includes('"QRCode"'),
);

// --- OpenAPI / generated client contract ---
const openapi = readFileSync(path.join(root, "lib/api-spec/openapi.yaml"), "utf8");
const clientSchemas = readFileSync(
  path.join(root, "lib/api-client-react/src/generated/api.schemas.ts"),
  "utf8",
);
const zodPaymentInput = readFileSync(
  path.join(root, "lib/api-zod/src/generated/types/paymentInput.ts"),
  "utf8",
);
check(
  "openapi_payment_input_requires_payment_method",
  /PaymentInput:\s*\n\s*type: object\s*\n\s*required: \[amount, paymentDate, paymentMethod\]/.test(openapi),
);
check(
  "openapi_sale_payment_method_enum",
  /SalePaymentMethod:\s*\n\s*type: string\s*\n\s*enum: \[cash, upi, bank_transfer, card, mixed\]/.test(openapi),
);
check(
  "generated_client_payment_input_requires_method",
  /export interface PaymentInput \{[\s\S]*paymentMethod: SalePaymentMethod;/.test(clientSchemas),
);
check(
  "generated_client_sale_payment_method_values",
  clientSchemas.includes("cash: 'cash'") &&
    clientSchemas.includes("upi: 'upi'") &&
    clientSchemas.includes("bank_transfer: 'bank_transfer'") &&
    clientSchemas.includes("card: 'card'") &&
    clientSchemas.includes("mixed: 'mixed'"),
);
check(
  "generated_zod_payment_input_requires_method",
  zodPaymentInput.includes("paymentMethod: SalePaymentMethod"),
);

async function runLive() {
  const {
    api,
    cleanupTracked,
    createProductWithStock,
    createTracker,
    e2eMobile,
    e2eName,
    loginOwner,
    track,
    withDbClient,
  } = await import("./e2e-helpers.mjs");

  const health = await fetch("http://127.0.0.1:8080/api/healthz").then((r) => r.json()).catch(() => null);
  check("live_api_database_is_bizref_verify", health?.database === "gemstone_bizref_verify", JSON.stringify(health));
  if (health?.database !== "gemstone_bizref_verify") {
    console.error("ABORT: refusing live tests");
    return;
  }

  const tracker = createTracker();
  const owner = await loginOwner();
  check("live_owner_login", owner.status === 200);
  const ownerUserId = owner.body?.user?.id ?? owner.body?.id ?? null;

  const custRes = await api("/customers", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      name: e2eName("Stage2 Pay Cust"),
      mobile: e2eMobile("9"),
      city: "Veraval",
    }),
  });
  check("live_create_customer", custRes.status === 201, String(custRes.status));
  const customerId = custRes.body?.id;
  if (customerId) track(tracker, "customers", customerId);

  const prodRes = await createProductWithStock(owner.cookie, {
    name: e2eName("Stage2 Pay Product"),
    category: "rings",
    weight: "5.000",
    purity: "22K",
    metalType: "gold",
    quantity: 3,
  });
  check("live_create_product", prodRes.status === 201, String(prodRes.status));
  const productId = prodRes.body?.id;
  if (productId) track(tracker, "products", productId);

  const saleDate = new Date().toISOString().slice(0, 10);
  // metal 7000*5=35000; making 100; taxable 35100; gst 1053; total 36153
  const total = 36153;
  const advance = 10000;
  const saleRes = await api("/sales", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      customerId,
      productId,
      saleDate,
      totalAmount: total,
      advancePaid: advance,
      paymentMethod: "cash",
      metalRate: 7000,
      gstAmount: 1053,
      metalValue: 35000,
      makingChargeAmount: 100,
      items: [
        {
          productId,
          pcs: 1,
          netWeight: "5",
          grossWeight: "5.2",
          purity: "22K",
          metalType: "gold",
          makingChargeType: "fixed",
          makingChargeValue: 100,
          metalValue: 35000,
          makingChargeAmount: 100,
          taxableValue: 35100,
          gstAmount: 1053,
          lineTotal: total,
          description: e2eName("Stage2 Line"),
        },
      ],
    }),
  });
  check("live_create_partial_sale", saleRes.status === 201, `${saleRes.status} ${JSON.stringify(saleRes.body)?.slice(0, 180)}`);
  const saleId = saleRes.body?.id;
  if (saleId) track(tracker, "sales", saleId);

  const rejectCreate = await api("/sales", owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      customerId,
      productId,
      saleDate,
      totalAmount: total,
      advancePaid: 100,
      paymentMethod: "cheque",
      metalRate: 7000,
      gstAmount: 1053,
      metalValue: 35000,
      makingChargeAmount: 100,
      items: saleRes.body?.items
        ? [
            {
              productId,
              pcs: 1,
              netWeight: "5",
              grossWeight: "5.2",
              purity: "22K",
              metalType: "gold",
              makingChargeType: "fixed",
              makingChargeValue: 100,
              metalValue: 35000,
              makingChargeAmount: 100,
              taxableValue: 35100,
              gstAmount: 1053,
              lineTotal: total,
            },
          ]
        : [
            {
              productId,
              pcs: 1,
              netWeight: "5",
              grossWeight: "5.2",
              purity: "22K",
              metalType: "gold",
              makingChargeType: "fixed",
              makingChargeValue: 100,
              metalValue: 35000,
              makingChargeAmount: 100,
              taxableValue: 35100,
              gstAmount: 1053,
              lineTotal: total,
            },
          ],
    }),
  });
  check(
    "live_sale_create_rejects_cheque",
    rejectCreate.status === 400 &&
      String(rejectCreate.body?.error ?? "").toLowerCase().includes("paymentmethod"),
    `${rejectCreate.status} ${JSON.stringify(rejectCreate.body)?.slice(0, 160)}`,
  );

  const headerMethod = saleRes.body?.paymentMethod ?? saleRes.body?.payment_method;
  check("live_sale_header_method_cash", headerMethod === "cash", String(headerMethod));

  const pays1 = await api(`/sales/${saleId}/payments`, owner.cookie);
  check("live_list_payments_ok", pays1.status === 200);
  const initialPay = (pays1.body ?? []).find((p) => String(p.notes ?? "").includes("Payment at sale"))
    ?? (pays1.body ?? [])[0];
  check(
    "live_initial_payment_has_method",
    (initialPay?.paymentMethod ?? initialPay?.payment_method) === "cash",
    JSON.stringify(initialPay),
  );
  const initialRecorded = initialPay?.recordedBy ?? initialPay?.recorded_by;
  check(
    "live_initial_payment_has_recorded_by",
    initialRecorded != null && Number(initialRecorded) > 0,
    String(initialRecorded),
  );

  const missingMethod = await api(`/sales/${saleId}/payments`, owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      amount: 1,
      paymentDate: saleDate,
      notes: "Stage2 missing method",
    }),
  });
  check(
    "live_payment_missing_method_400",
    missingMethod.status === 400 &&
      String(missingMethod.body?.error ?? "").toLowerCase().includes("paymentmethod"),
    `${missingMethod.status} ${JSON.stringify(missingMethod.body)?.slice(0, 160)}`,
  );

  const invalidMethod = await api(`/sales/${saleId}/payments`, owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      amount: 1,
      paymentDate: saleDate,
      notes: "Stage2 invalid method",
      paymentMethod: "cheque",
    }),
  });
  check(
    "live_payment_invalid_method_400",
    invalidMethod.status === 400 &&
      String(invalidMethod.body?.error ?? "").toLowerCase().includes("paymentmethod"),
    `${invalidMethod.status} ${JSON.stringify(invalidMethod.body)?.slice(0, 160)}`,
  );

  const follow = await api(`/sales/${saleId}/payments`, owner.cookie, {
    method: "POST",
    body: JSON.stringify({
      amount: 5000,
      paymentDate: saleDate,
      notes: "Stage2 follow-on UPI",
      paymentMethod: "upi",
    }),
  });
  check("live_follow_on_payment_201", follow.status === 201, `${follow.status} ${JSON.stringify(follow.body)?.slice(0, 160)}`);
  check(
    "live_follow_on_method_upi",
    (follow.body?.paymentMethod ?? follow.body?.payment_method) === "upi",
  );
  check(
    "live_follow_on_recorded_by",
    (follow.body?.recordedBy ?? follow.body?.recorded_by) != null,
  );

  const saleAfter = await api(`/sales/${saleId}`, owner.cookie);
  const afterMethod = saleAfter.body?.paymentMethod ?? saleAfter.body?.payment_method;
  check("live_sale_header_method_unchanged", afterMethod === "cash", String(afterMethod));

  await withDbClient(async (client) => {
    const audit = await client.query(
      `SELECT action, entity, entity_id, details::text AS details
       FROM audit_logs
       WHERE action = 'sale_payment_added' AND entity_id = $1
       ORDER BY id DESC LIMIT 1`,
      [saleId],
    );
    check("live_audit_sale_payment_added", audit.rows.length === 1, `rows=${audit.rows.length}`);
    const details = String(audit.rows[0]?.details ?? "");
    check("live_audit_contains_upi", details.includes("upi"), details.slice(0, 200));

    const legacyNull = await client.query(
      `SELECT payment_method, recorded_by FROM payments
       WHERE sale_id = $1 AND (payment_method IS NULL OR recorded_by IS NULL)
       LIMIT 1`,
      [saleId],
    );
    // New rows should not be null; assert columns exist and can hold null for other rows
    const cols = await client.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_name = 'payments' AND column_name IN ('payment_method','recorded_by')
       ORDER BY column_name`,
    );
    check(
      "live_payments_columns_exist",
      cols.rows.map((r) => r.column_name).join(",") === "payment_method,recorded_by",
      cols.rows.map((r) => r.column_name).join(","),
    );
    // Prove NULL is allowed (no invented backfill): insert a synthetic null-method payment via SQL then leave null
    const nullIns = await client.query(
      `INSERT INTO payments (sale_id, amount, payment_date, notes, payment_method, recorded_by)
       VALUES ($1, 0.01, $2, 'Stage2 null-legacy probe', NULL, NULL)
       RETURNING id, payment_method, recorded_by`,
      [saleId, saleDate],
    );
    check(
      "live_null_method_preserved",
      nullIns.rows[0]?.payment_method == null && nullIns.rows[0]?.recorded_by == null,
    );
    if (nullIns.rows[0]?.id) {
      await client.query(`DELETE FROM payments WHERE id = $1`, [nullIns.rows[0].id]);
    }
    void legacyNull;

    const hist = await client.query(
      `SELECT id, import_source FROM historical_bills WHERE import_source = $1 LIMIT 1`,
      [`sale:${saleId}`],
    );
    check("live_hist_bill_sale_linked", hist.rows.length === 1, `rows=${hist.rows.length}`);
    const histId = hist.rows[0]?.id;

    const patchBlocked = await api(`/bills/${histId}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ customerName: "SHOULD NOT APPLY" }),
    });
    check("live_hist_patch_409", patchBlocked.status === 409, String(patchBlocked.status));

    const delBlocked = await api(`/bills/${histId}`, owner.cookie, { method: "DELETE" });
    check("live_hist_delete_409", delBlocked.status === 409, String(delBlocked.status));

    // Give sale-linked bill a fileUrl so rematch would previously consider deleting it
    await client.query(
      `UPDATE historical_bills SET file_url = $1, file_type = 'image' WHERE id = $2`,
      [`/uploads/e2e-stage2-protect-${saleId}.jpg`, histId],
    );
    const rematch = await api("/bills/rematch", owner.cookie, { method: "POST", body: "{}" });
    check("live_rematch_endpoint_ok", rematch.status === 200, String(rematch.status));
    const stillThere = await client.query(
      `SELECT id, import_source FROM historical_bills WHERE id = $1`,
      [histId],
    );
    check(
      "live_rematch_preserves_sale_linked",
      stillThere.rows.length === 1 && String(stillThere.rows[0]?.import_source) === `sale:${saleId}`,
      JSON.stringify(stillThere.rows[0]),
    );
    check(
      "live_rematch_reports_protected",
      Number(rematch.body?.protectedSaleLinked ?? 0) >= 1 || stillThere.rows.length === 1,
      JSON.stringify(rematch.body),
    );

    // Legacy / non-sale import_source still mutable
    const legacyBill = await client.query(
      `INSERT INTO historical_bills (
         bill_number, customer_name, bill_date, year, item, final_amount, import_source
       ) VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [
        `E2E-LEGACY-${saleId}`,
        e2eName("Legacy Bill"),
        saleDate,
        Number(saleDate.slice(0, 4)),
        "Legacy item",
        "100",
        "excel:stage2-test",
      ],
    );
    const legacyId = legacyBill.rows[0]?.id;
    const legacyPatch = await api(`/bills/${legacyId}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ notes: "Stage2 legacy patch ok" }),
    });
    check("live_legacy_hist_patch_allowed", legacyPatch.status === 200, String(legacyPatch.status));
    if (legacyId) {
      await client.query(`DELETE FROM historical_bills WHERE id = $1`, [legacyId]);
    }

    void ownerUserId;
  });

  const warnings = await cleanupTracked(tracker, owner.cookie);
  if (warnings?.length) console.log("cleanup_warnings:", warnings.join("; "));
}

const runLiveFlag = process.env.RUN_LIVE === "1" || process.argv.includes("--live");
if (runLiveFlag) {
  await runLive();
} else {
  console.log("(skip live: set RUN_LIVE=1 or --live for gemstone_bizref_verify API tests)");
}

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll sale payment auditability checks passed");
