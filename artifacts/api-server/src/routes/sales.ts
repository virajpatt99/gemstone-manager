import { Router } from "express";
import { db, salesTable, saleItemsTable, paymentsTable, customersTable, productsTable, historicalBillsTable, customOrdersTable } from "@workspace/db";
import { eq, desc, sql, and, inArray } from "drizzle-orm";
import { requireAuth, requireStaff, requireManagement, requireOwner } from "../middlewares/auth";
import { logger } from "../lib/logger";
import { parseRequiredAdvancePaid } from "../lib/paymentAmount";
import {
  DomainError,
  resolveSaleCreateError,
  resolveSalePaymentError,
  resolveSaleVoidError,
} from "../lib/safeErrors";
import { aggregateSaleItemQuantities, getSaleItems } from "../lib/saleItems";
import { statusFromQuantity } from "../lib/productHelpers";
import { insertAuditLog } from "../lib/auditLog";
import { insertStockMovement } from "../lib/stockLedger";
import { resolveCustomerIdForUser, customerOwnsRecord } from "../lib/customerAccess";
import {
  roundMoney,
  computeSaleLineItem,
  assertSubmittedMoney,
  derivePaymentState,
  SALE_LINE_DEFAULT_HSN,
  SALE_LINE_GST_RATE_PERCENT,
  type ComputedSaleLine,
} from "../lib/saleCalculation";
import {
  decideCustomOrderStateAfterSaleVoid,
  isRebillFulfilment,
  validateCustomOrderSaleLink,
} from "../lib/customOrderRules";
import {
  findDuplicateHuidInBill,
  parsePositiveIntId,
  resolveCustomOrderFulfilmentMappings,
} from "../lib/customOrderSaleLink";
import { productTracksInventoryStock } from "../lib/inventoryStock";
import { isActiveInventoryHuidOwner, normalizeHuid, validateHuidInput } from "../lib/huid";
import { assertActiveHuidAvailable, releaseProductHuidIfUnowned } from "../lib/huidOwnership";
import {
  allocateSaleInvoiceNumber,
  allocatedNumberBlockedByExistingBooks,
  decideVoidedInvoiceDelete,
  legacySaleMovementRef,
  lineMetalForClassification,
  normalizeInvoiceBook,
  parseSaleInvoiceSequence,
  PRICING_FIXED_DESIGN_PRICE,
  resolveInvoiceBook,
  salesBookCounterNamespace,
  type InvoiceBook,
} from "@workspace/jewellery-items";
import { createPostgresBusinessRefCounterAdapter } from "../lib/businessRefCounter";

/** Allocate an MLJ invoice that does not collide with same-book or legacy NULL-book rows. */
async function allocateSaleInvoiceNumberSafe(
  refCounter: ReturnType<typeof createPostgresBusinessRefCounterAdapter>,
  tx: { execute: (q: any) => Promise<{ rows: unknown[] }> },
  invoiceBook: InvoiceBook,
): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const invoiceNumber = await allocateSaleInvoiceNumber(refCounter, invoiceBook);
    const existing = await tx.execute(sql`
      SELECT invoice_book FROM sales
      WHERE invoice_number = ${invoiceNumber}
        AND TRIM(invoice_number) <> ''
    `);
    const books = existing.rows.map((r) => (r as { invoice_book?: string | null }).invoice_book);
    if (!allocatedNumberBlockedByExistingBooks(invoiceBook, books)) {
      return invoiceNumber;
    }
  }
  throw new DomainError(
    "INVOICE_NUMBER_EXHAUSTED",
    "Could not allocate a unique invoice number for this book",
  );
}
import { normalizeSalePaymentMethod } from "../lib/salePaymentMethods";
import { snapshotHandoverImageFromUrl } from "../lib/handoverImageSnapshot";

const router = Router();

/** Prefer bill-time customer snapshots; fall back to live customer only when snapshot is missing. */
function customerFieldsForSale(saleRow: any, customer: any) {
  const snapName = saleRow.customerNameSnapshot ?? saleRow.customer_name_snapshot ?? null;
  const snapMobile = saleRow.customerMobileSnapshot ?? saleRow.customer_mobile_snapshot ?? null;
  const snapCity = saleRow.customerCitySnapshot ?? saleRow.customer_city_snapshot ?? null;
  const snapAddress = saleRow.customerAddressSnapshot ?? saleRow.customer_address_snapshot ?? null;
  return {
    customerName: (snapName != null && String(snapName).trim() !== "" ? String(snapName) : null) ?? customer?.name ?? null,
    customerMobile: (snapMobile != null && String(snapMobile).trim() !== "" ? String(snapMobile) : null) ?? customer?.mobile ?? null,
    customerCity: (snapCity != null && String(snapCity).trim() !== "" ? String(snapCity) : null) ?? customer?.city ?? null,
    customerAddress: (snapAddress != null && String(snapAddress).trim() !== "" ? String(snapAddress) : null) ?? customer?.address ?? null,
  };
}

const FINANCIAL_PATCH_FIELDS = [
  "advancePaid",
  "remainingAmount",
  "status",
  "totalAmount",
  "paymentMethod",
  "metalRate",
  "metalValue",
  "makingChargeAmount",
  "makingChargeType",
  "makingChargeValue",
  "gstAmount",
  "invoiceNumber",
  "invoice_number",
] as const;

async function enrichSale(s: any) {
  const [customer] = await db.select().from(customersTable).where(eq(customersTable.id, s.customerId));
  const [product] = await db.select().from(productsTable).where(eq(productsTable.id, s.productId));

  const extras = await db.execute(sql`
    SELECT payment_method, metal_rate, metal_value, making_charge_amount,
           making_charge_type, making_charge_value, gst_amount,
           sold_by, bill_photo_url, invoice_number, invoice_book
    FROM sales WHERE id = ${s.id}
  `);
  const extra = (extras.rows[0] ?? {}) as any;

  let soldByName: string | null = null;
  if (extra.sold_by) {
    const workerRes = await db.execute(sql`SELECT name FROM users WHERE id = ${extra.sold_by}`);
    soldByName = (workerRes.rows[0] as any)?.name ?? null;
  }

  let voidedByName: string | null = null;
  const voidedBy = s.voidedBy ?? (extra as any).voided_by ?? null;
  if (voidedBy) {
    const voidRes = await db.execute(sql`SELECT name FROM users WHERE id = ${voidedBy}`);
    voidedByName = (voidRes.rows[0] as any)?.name ?? null;
  }

  const items = await getSaleItems(s, product, extra);
  const customerFields = customerFieldsForSale(s, customer);

  const invoiceNumber =
    (s.invoiceNumber ?? s.invoice_number ?? extra.invoice_number ?? null) != null
      ? String(s.invoiceNumber ?? s.invoice_number ?? extra.invoice_number).trim() || null
      : null;
  const invoiceBookRaw = s.invoiceBook ?? s.invoice_book ?? extra.invoice_book ?? null;
  const invoiceBook =
    invoiceBookRaw != null && String(invoiceBookRaw).trim() !== ""
      ? String(invoiceBookRaw).trim().toLowerCase()
      : null;

  return {
    ...s,
    ...customerFields,
    productName: items[0]?.productName ?? product?.name ?? null,
    // Prefer line snapshot category; live product only when no sale_items snapshots exist.
    productCategory: items[0]?.productCategory ?? product?.category ?? null,
    ...extra,
    // Keep camelCase + snake_case aliases in sync for list/detail/print clients.
    invoiceNumber,
    invoice_number: invoiceNumber,
    invoiceBook,
    invoice_book: invoiceBook,
    soldByName,
    voidedByName,
    items,
  };
}

function isSaleVoided(row: { status?: string | null; voided_at?: unknown; voidedAt?: unknown }): boolean {
  return row.status === "voided" || row.voided_at != null || row.voidedAt != null;
}

async function findSaleByIdempotencyKey(idempotencyKey: string) {
  const [sale] = await db.select().from(salesTable).where(eq(salesTable.idempotencyKey, idempotencyKey)).limit(1);
  return sale ?? null;
}

/** Walk Drizzle/pg error cause chain for Postgres code/constraint fields. */
function pgErrorFields(err: unknown): { code?: string; constraint?: string } {
  let cur: unknown = err;
  for (let i = 0; i < 4 && cur && typeof cur === "object"; i++) {
    const e = cur as { code?: unknown; constraint?: unknown; cause?: unknown };
    const code = typeof e.code === "string" ? e.code : undefined;
    const constraint = typeof e.constraint === "string" ? e.constraint : undefined;
    if (code || constraint) {
      return { code, constraint };
    }
    cur = e.cause;
  }
  return {};
}

function isUniqueViolation(err: unknown): boolean {
  return pgErrorFields(err).code === "23505";
}

function uniqueViolationConstraint(err: unknown): string {
  return String(pgErrorFields(err).constraint ?? "");
}

function isIdempotencyUniqueViolation(err: unknown): boolean {
  if (!isUniqueViolation(err)) return false;
  const constraint = uniqueViolationConstraint(err);
  // Prefer named constraint; fall back only when constraint metadata is absent.
  if (!constraint) return true;
  return constraint.includes("idempotency");
}

function isActiveHuidUniqueViolation(err: unknown): boolean {
  if (!isUniqueViolation(err)) return false;
  return uniqueViolationConstraint(err).includes("products_active_huid_unique");
}

router.get("/sales/stats/by-worker", requireManagement, async (req, res) => {
  try {
    const stats = await db.execute(sql`
      SELECT s.sold_by as user_id, u.name as user_name,
             COUNT(s.id)::int as sales_count,
             COALESCE(SUM(CAST(s.total_amount AS DECIMAL)), 0)::text as total_amount
      FROM sales s
      LEFT JOIN users u ON u.id = s.sold_by
      WHERE s.sold_by IS NOT NULL
        AND s.status IN ('pending', 'partial', 'completed')
        AND s.voided_at IS NULL
      GROUP BY s.sold_by, u.name
      ORDER BY COUNT(s.id) DESC
    `);
    res.json(stats.rows);
  } catch (err) {
    logger.error({ err }, "Worker sales stats error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/sales", requireAuth, async (req, res) => {
  try {
    const { status, soldBy, q } = req.query as Record<string, string>;
    const sessionUser = req.session.user!;

    const conditions: any[] = [
      // Soft-deleted voided sales stay in DB (invoice numbers reserved) but leave the list.
      sql`${salesTable.deletedAt} IS NULL`,
    ];
    if (status) conditions.push(eq(salesTable.status, status as any));
    if (sessionUser.role === "customer") {
      const customerId = await resolveCustomerIdForUser(sessionUser);
      if (!customerId) { res.json([]); return; }
      conditions.push(eq(salesTable.customerId, customerId));
    }
    if (soldBy) conditions.push(sql`sold_by = ${parseInt(soldBy)}`);
    const term = String(q ?? "").trim();
    if (term) {
      const like = `%${term}%`;
      conditions.push(sql`(
        ${salesTable.invoiceNumber} ILIKE ${like}
        OR ${salesTable.invoiceBook} ILIKE ${like}
        OR ${salesTable.customerNameSnapshot} ILIKE ${like}
        OR ${salesTable.customerMobileSnapshot} ILIKE ${like}
        OR CAST(${salesTable.id} AS TEXT) = ${term}
      )`);
    }

    let query = db.select().from(salesTable).$dynamic();
    if (conditions.length) query = query.where(and(...conditions));
    const sales = await query.orderBy(desc(salesTable.createdAt));
    const enriched = await Promise.all(sales.map(enrichSale));
    res.json(enriched);
  } catch (err) {
    logger.error({ err }, "List sales error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/sales", requireStaff, async (req, res) => {
  try {
    const { customerId, productId, saleDate, totalAmount, advancePaid, notes,
      paymentMethod, metalRate, makingChargeType, makingChargeValue, gstAmount,
      soldBy, billPhotoUrl, items, idempotencyKey, customOrderId, customOrderIds } = req.body;

    const idemKey = String(idempotencyKey ?? "").trim();
    if (!idemKey) {
      res.status(400).json({ error: "Idempotency key is required" });
      return;
    }

    if (!customerId || !saleDate) {
      res.status(400).json({ error: "Customer and sale date are required" });
      return;
    }

    // Same validated tender for sale header + initial payment row.
    // Missing/blank → default cash (existing create behaviour). Explicit unsupported → 400.
    const paymentMethodRaw = paymentMethod ?? req.body.payment_method;
    const paymentMethodProvided =
      paymentMethodRaw != null && String(paymentMethodRaw).trim() !== "";
    const resolvedPaymentMethod = paymentMethodProvided
      ? normalizeSalePaymentMethod(paymentMethodRaw)
      : normalizeSalePaymentMethod("cash");
    if (!resolvedPaymentMethod) {
      res.status(400).json({
        error: "paymentMethod is required (cash, upi, bank_transfer, card, or mixed)",
      });
      return;
    }

    const existingSale = await findSaleByIdempotencyKey(idemKey);
    if (existingSale) {
      res.status(200).json(await enrichSale(existingSale));
      return;
    }

    const lineItems: any[] = (Array.isArray(items) && items.length > 0)
      ? items
      : [{ productId, pcs: 1 }];

    if (lineItems.length === 0 || lineItems.some((it) => !it.productId)) {
      res.status(400).json({ error: "At least one valid product item is required" });
      return;
    }

    const headerRate = metalRate != null && String(metalRate).trim() !== ""
      ? parseFloat(String(metalRate))
      : NaN;

    const productIds = [...new Set(lineItems.map((it) => it.productId as number))];
    const products = await db.select().from(productsTable).where(inArray(productsTable.id, productIds));
    const productMap = new Map(products.map((p) => [p.id, p]));

    // Never invent Gold — missing/invalid metal must fail before numbering.
    const lineMetals = lineItems.map((it) => {
      const prod = productMap.get(it.productId as number);
      return lineMetalForClassification(
        it.metalType ?? it.metal_type,
        prod?.metalType,
      );
    });
    const bookResult = resolveInvoiceBook({
      explicitBook: req.body.invoiceBook ?? req.body.invoice_book,
      lineMetals,
    });
    if (!bookResult.ok) {
      res.status(400).json({ error: bookResult.message, code: bookResult.code });
      return;
    }
    const invoiceBook: InvoiceBook = bookResult.book;

    // Reject invalid / duplicate HUIDs before pricing so failed bills do not look like money mismatches.
    const lineHuids: Array<string | null> = [];
    for (const it of lineItems) {
      const huidErr = validateHuidInput(it.huid);
      if (huidErr) {
        res.status(400).json({ error: huidErr });
        return;
      }
      lineHuids.push(normalizeHuid(it.huid));
    }
    const duplicateHuid = findDuplicateHuidInBill(lineHuids);
    if (duplicateHuid) {
      res.status(400).json({ error: "Duplicate HUID on this bill — each piece must have a unique HUID" });
      return;
    }

    const computedLines: ComputedSaleLine[] = [];
    const lineMetalRates: number[] = [];
    const pricingErrors: string[] = [];

    for (const it of lineItems) {
      const prod = productMap.get(it.productId);
      if (!prod) {
        res.status(400).json({ error: `Product ${it.productId} not found` });
        return;
      }

      const fixedDesign = prod.pricingMode === PRICING_FIXED_DESIGN_PRICE;
      const rawLineRate = it.metalRate ?? it.metal_rate;
      const lineRateParsed = rawLineRate != null && String(rawLineRate).trim() !== ""
        ? parseFloat(String(rawLineRate))
        : NaN;
      const rate = Number.isFinite(lineRateParsed) && lineRateParsed > 0
        ? lineRateParsed
        : (Number.isFinite(headerRate) && headerRate > 0 ? headerRate : NaN);

      if (!fixedDesign && (!Number.isFinite(rate) || rate <= 0)) {
        pricingErrors.push(`Metal rate must be greater than zero for product ${prod.name}`);
        lineMetalRates.push(0);
        computedLines.push(computeSaleLineItem(
          {
            pcs: it.pcs,
            netWeight: it.netWeight,
            grossWeight: it.grossWeight,
            makingChargeType: it.makingChargeType,
            makingChargeValue: it.makingChargeValue,
            productWeight: prod.weight,
            pricingMode: prod.pricingMode,
            designPrice: null,
          },
          0,
        ));
        continue;
      }

      const resolvedRate = fixedDesign ? 0 : rate;
      lineMetalRates.push(resolvedRate);

      const computed = computeSaleLineItem(
        {
          pcs: it.pcs,
          netWeight: it.netWeight,
          grossWeight: it.grossWeight,
          makingChargeType: fixedDesign ? "fixed" : it.makingChargeType,
          makingChargeValue: fixedDesign ? 0 : it.makingChargeValue,
          productWeight: prod.weight,
          pricingMode: fixedDesign ? PRICING_FIXED_DESIGN_PRICE : prod.pricingMode,
          designPrice: fixedDesign ? prod.designPrice : null,
        },
        resolvedRate,
      );

      if (!computed.valid) {
        pricingErrors.push(`Invalid net weight or pricing for product ${prod.name}`);
      }

      for (const [label, submitted, value] of [
        ["metalValue", it.metalValue, computed.metalValue],
        ["makingChargeAmount", it.makingChargeAmount, computed.makingChargeAmount],
        ["taxableValue", it.taxableValue, computed.taxableValue],
        ["gstAmount", it.gstAmount, computed.gstAmount],
        ["lineTotal", it.lineTotal, computed.lineTotal],
      ] as const) {
        const err = assertSubmittedMoney(label, submitted, value);
        if (err) pricingErrors.push(err);
      }

      computedLines.push(computed);
    }

    if (pricingErrors.length > 0) {
      res.status(400).json({ error: pricingErrors[0] });
      return;
    }

    const serverTotal = roundMoney(computedLines.reduce((a, c) => a + c.lineTotal, 0));
    if (serverTotal <= 0) {
      res.status(400).json({ error: "Total amount must be greater than zero" });
      return;
    }

    const totalErr = assertSubmittedMoney("totalAmount", totalAmount, serverTotal);
    if (totalErr) {
      res.status(400).json({ error: totalErr });
      return;
    }

    const serverGst = roundMoney(computedLines.reduce((a, c) => a + c.gstAmount, 0));
    const gstErr = assertSubmittedMoney("gstAmount", gstAmount, serverGst);
    if (gstErr) {
      res.status(400).json({ error: gstErr });
      return;
    }

    const advanceParsed = parseRequiredAdvancePaid(advancePaid);
    if (!advanceParsed.ok) {
      res.status(400).json({ error: advanceParsed.error });
      return;
    }

    let paymentState;
    try {
      paymentState = derivePaymentState(serverTotal, advanceParsed.value);
    } catch (payErr) {
      res.status(400).json({ error: payErr instanceof Error ? payErr.message : "Invalid payment amount" });
      return;
    }

    const resolvedSoldBy = soldBy ? parseInt(soldBy) : (req.session.user?.id ?? null);
    const aggMetalValue = roundMoney(computedLines.reduce((a, c) => a + c.metalValue, 0));
    const aggMaking = roundMoney(computedLines.reduce((a, c) => a + c.makingChargeAmount, 0));
    const headerMetalRateForStore = (() => {
      const firstPositive = lineMetalRates.find((r) => r > 0);
      if (firstPositive != null) return firstPositive;
      if (Number.isFinite(headerRate) && headerRate > 0) return headerRate;
      return null;
    })();

    const customOrderMappings = resolveCustomOrderFulfilmentMappings({
      customOrderId,
      customOrderIds,
      items: lineItems,
    });
    if (customOrderMappings.error) {
      res.status(400).json({ error: customOrderMappings.error });
      return;
    }
    const fulfilmentMappings = customOrderMappings.mappings;
    const productIdByCustomOrder = new Map(
      fulfilmentMappings.map((m) => [m.orderId, m.productId] as const),
    );

    const sale = await db.transaction(async (tx) => {
      const dup = await tx.execute(sql`
        SELECT id FROM sales WHERE idempotency_key = ${idemKey} LIMIT 1
      `);
      if (dup.rows.length > 0) {
        const saleId = (dup.rows[0] as { id: number }).id;
        const [existing] = await tx.select().from(salesTable).where(eq(salesTable.id, saleId));
        if (existing) return existing;
      }

      const customerGstinRaw =
        req.body.customerGstin != null
          ? String(req.body.customerGstin).trim().toUpperCase()
          : req.body.customer_gstin != null
            ? String(req.body.customer_gstin).trim().toUpperCase()
            : "";
      const customerGstinSnapshot = customerGstinRaw || null;
      const updateCustomerGstinExplicit =
        req.body.updateCustomerGstin === true || req.body.update_customer_gstin === true;

      const [custForSnapshot] = await tx
        .select()
        .from(customersTable)
        .where(eq(customersTable.id, customerId))
        .limit(1);
      if (!custForSnapshot) {
        throw new DomainError("NOT_FOUND", "Customer not found");
      }

      const refCounter = createPostgresBusinessRefCounterAdapter(tx);
      const invoiceNumber = await allocateSaleInvoiceNumberSafe(refCounter, tx, invoiceBook);

      const [created] = await tx.insert(salesTable).values({
        customerId,
        productId: lineItems[0].productId,
        saleDate,
        totalAmount: String(serverTotal),
        advancePaid: String(paymentState.advancePaid),
        remainingAmount: String(paymentState.remainingAmount),
        notes,
        status: paymentState.status,
        paymentMethod: resolvedPaymentMethod,
        metalRate: headerMetalRateForStore != null ? String(headerMetalRateForStore) : null,
        metalValue: String(aggMetalValue),
        makingChargeAmount: String(aggMaking),
        makingChargeType: makingChargeType || lineItems[0].makingChargeType || "fixed",
        makingChargeValue: makingChargeValue != null
          ? String(makingChargeValue)
          : lineItems[0].makingChargeValue != null
            ? String(lineItems[0].makingChargeValue)
            : null,
        gstAmount: String(serverGst),
        soldBy: resolvedSoldBy,
        billPhotoUrl: billPhotoUrl || null,
        invoiceNumber,
        invoiceBook,
        idempotencyKey: idemKey,
        customerGstin: customerGstinSnapshot,
        customerNameSnapshot: custForSnapshot.name ?? null,
        customerMobileSnapshot: custForSnapshot.mobile ?? null,
        customerCitySnapshot: custForSnapshot.city ?? null,
        customerAddressSnapshot: custForSnapshot.address ?? null,
      }).returning();

      // Sale-time GSTIN snapshot is authoritative for the invoice.
      // Customer master: fill only when empty, or overwrite only when explicitly requested; always audit.
      if (customerGstinSnapshot) {
        const existingGstin = String(custForSnapshot.gstin ?? "").trim().toUpperCase();
        const sessionUser = req.session.user;
        if (!existingGstin) {
          await tx
            .update(customersTable)
            .set({ gstin: customerGstinSnapshot })
            .where(eq(customersTable.id, customerId));
          await insertAuditLog(
            tx,
            sessionUser?.id ?? null,
            sessionUser?.name ?? null,
            "customer_gstin_filled_from_sale",
            "customer",
            customerId,
            { saleId: created.id, gstin: customerGstinSnapshot, policy: "fill_if_empty" },
          );
        } else if (updateCustomerGstinExplicit && existingGstin !== customerGstinSnapshot) {
          await tx
            .update(customersTable)
            .set({ gstin: customerGstinSnapshot })
            .where(eq(customersTable.id, customerId));
          await insertAuditLog(
            tx,
            sessionUser?.id ?? null,
            sessionUser?.name ?? null,
            "customer_gstin_updated_from_sale",
            "customer",
            customerId,
            {
              saleId: created.id,
              previous: existingGstin,
              gstin: customerGstinSnapshot,
              policy: "explicit_updateCustomerGstin",
            },
          );
        }
      }

      const itemDescParts: string[] = [];
      const headerMetalType = invoiceBook;
      const stockLedgerByProduct = new Map<number, { before: number; after: number; delta: number }>();

      const pcsNeeded = new Map<number, number>();
      for (const it of lineItems) {
        const pid = it.productId as number;
        const pcs = Math.max(1, parseInt(it.pcs) || 1);
        pcsNeeded.set(pid, (pcsNeeded.get(pid) ?? 0) + pcs);
      }

      for (const [pid, needed] of pcsNeeded) {
        const locked = await tx.execute(
          sql`SELECT id, name, quantity, origin_type, huid, tracking_mode, variant_color, deactivated_at FROM products WHERE id = ${pid} FOR UPDATE`,
        );
        const row = locked.rows[0] as {
          id: number;
          name: string;
          quantity: number;
          origin_type?: string | null;
          huid?: string | null;
          tracking_mode?: string | null;
          variant_color?: string | null;
          deactivated_at?: Date | string | null;
        } | undefined;
        if (!row) throw new DomainError("PRODUCT_NOT_FOUND", `Product ${pid} not found`);
        if (row.tracking_mode === "design") {
          throw new DomainError("DESIGN_NOT_SELLABLE", `Choose a colour of ${row.name}`);
        }
        const stockLabel = row.variant_color ? `${row.name} · ${row.variant_color}` : row.name;
        if (row.deactivated_at) {
          throw new DomainError("VARIANT_INACTIVE", `${stockLabel} is not available for new sales`);
        }
        if (row.origin_type === "bill_only") continue;
        if (row.huid && String(row.huid).trim() && needed !== 1) {
          throw new DomainError(
            "HUID_PIECE",
            `HUID piece ${row.name} can only be sold as one item`,
          );
        }
        if (row.quantity < needed) {
          throw new DomainError(
            "INSUFFICIENT_STOCK",
            `Insufficient stock for ${stockLabel} (need ${needed}, have ${row.quantity})`,
          );
        }
      }

      for (const [idx, it] of lineItems.entries()) {
        const locked = await tx.execute(
          sql`SELECT id, name, quantity, weight, gross_weight, purity, metal_type, origin_type, category, item_type_key, barcode, display_code, huid, tracking_mode, variant_color, deactivated_at, pricing_mode, design_price FROM products WHERE id = ${it.productId} FOR UPDATE`,
        );
        const prodRow = locked.rows[0] as Record<string, unknown> | undefined;
        if (!prodRow) {
          throw new DomainError("PRODUCT_NOT_FOUND", `Product ${it.productId} not found`);
        }
        const prod = {
          id: prodRow.id as number,
          name: prodRow.name as string,
          quantity: prodRow.quantity as number,
          weight: prodRow.weight as string,
          grossWeight: prodRow.gross_weight as string | null,
          purity: prodRow.purity as string,
          metalType: prodRow.metal_type as string,
          category: (prodRow.category as string | null) ?? null,
          itemTypeKey: (prodRow.item_type_key as string | null) ?? null,
          originType: (prodRow.origin_type as string | null) ?? null,
          barcode: (prodRow.barcode as string | null) ?? null,
          displayCode: (prodRow.display_code as string | null) ?? null,
          huid: (prodRow.huid as string | null) ?? null,
        };
        const computed = computedLines[idx];
        const lineRate = lineMetalRates[idx] ?? 0;
        const metalType = normalizeInvoiceBook(
          lineMetalForClassification(it.metalType ?? it.metal_type, prod.metalType),
        );
        if (!metalType) {
          throw new DomainError(
            "INVOICE_BOOK_UNKNOWN_METAL",
            "Each line item must have an explicit Gold or Silver metal (missing or invalid metal is not allowed)",
          );
        }
        if (metalType !== invoiceBook) {
          throw new DomainError(
            "INVOICE_BOOK_METAL_MISMATCH",
            `Line metal (${metalType}) does not match ${invoiceBook} invoice book`,
          );
        }
        if (prodRow.tracking_mode === "design") {
          throw new DomainError("DESIGN_NOT_SELLABLE", `Choose a colour of ${prod.name}`);
        }
        const lockedMode = String(prodRow.pricing_mode ?? "metal_plus_making");
        const lockedPrice = prodRow.design_price == null ? "" : String(prodRow.design_price);
        const computedPrice = computed.designPrice == null ? "" : computed.designPrice.toFixed(2);
        if (lockedMode !== computed.pricingMode || (computed.pricingMode === PRICING_FIXED_DESIGN_PRICE && lockedPrice !== computedPrice)) {
          throw new DomainError("PRICING_CHANGED", "This product's price changed. Add it to the bill again.");
        }
        const variantColor = String(prodRow.variant_color ?? "").trim();
        if (prodRow.deactivated_at) {
          const inactiveLabel = variantColor ? `${prod.name} · ${variantColor}` : prod.name;
          throw new DomainError("VARIANT_INACTIVE", `${inactiveLabel} is not available for new sales`);
        }

        // Prefer bill-time entry; else verified product HUID — never invent.
        const enteredHuid = lineHuids[idx] ?? null;
        const productHuid =
          enteredHuid == null && prod.huid != null && validateHuidInput(prod.huid) == null
            ? normalizeHuid(prod.huid)
            : null;
        const lineHuid = enteredHuid ?? productHuid;
        if (lineHuid != null) {
          try {
            await assertActiveHuidAvailable(tx, lineHuid, {
              exceptProductId: it.productId,
              exceptSaleId: created.id,
            });
          } catch (err) {
            if (err instanceof Error && err.message === "HUID_TAKEN") {
              throw new DomainError("HUID_TAKEN", "This HUID is already assigned to another piece");
            }
            throw err;
          }
        }
        const lineHsnRaw = it.hsnCode != null ? String(it.hsnCode).trim() : it.hsn_code != null ? String(it.hsn_code).trim() : "";
        const lineHsn = lineHsnRaw || SALE_LINE_DEFAULT_HSN;
        const lineCustomOrderId = parsePositiveIntId(it.customOrderId ?? it.custom_order_id);
        const billDescription = variantColor
          ? `${prod.name} · ${variantColor}`
          : (it.description ?? prod.name ?? null);
        await tx.insert(saleItemsTable).values({
          saleId: created.id,
          productId: it.productId,
          pcs: computed.pcs,
          grossWeight: it.grossWeight != null ? String(it.grossWeight) : String(computed.grossWeight),
          netWeight: it.netWeight != null ? String(it.netWeight) : String(computed.netWeight),
          purity: it.purity ?? prod.purity ?? null,
          metalType,
          metalRate: computed.pricingMode === PRICING_FIXED_DESIGN_PRICE
            ? null
            : (lineRate > 0 ? String(lineRate) : null),
          metalValue: String(computed.metalValue),
          makingChargeType: computed.pricingMode === PRICING_FIXED_DESIGN_PRICE ? "fixed" : (it.makingChargeType || "fixed"),
          makingChargeValue: computed.pricingMode === PRICING_FIXED_DESIGN_PRICE
            ? null
            : (it.makingChargeValue != null ? String(it.makingChargeValue) : null),
          makingChargeAmount: String(computed.makingChargeAmount),
          pricingMode: computed.pricingMode,
          designPrice: computed.designPrice != null ? computed.designPrice.toFixed(2) : null,
          taxableValue: String(computed.taxableValue),
          gstAmount: String(computed.gstAmount),
          lineTotal: String(computed.lineTotal),
          description: billDescription,
          // Immutable catalogue identity at bill time (do not re-read products later).
          productName: prod.name || null,
          category: prod.category,
          itemTypeKey: prod.itemTypeKey,
          originType: prod.originType,
          huid: lineHuid,
          hsnCode: lineHsn,
          gstRate: String(SALE_LINE_GST_RATE_PERCENT),
          barcode: prod.barcode,
          displayCode: prod.displayCode,
          variantColor: variantColor || null,
          customOrderId: lineCustomOrderId,
        });

        const originType = prodRow.origin_type as string | null | undefined;
        const newQty = Math.max(0, prod.quantity - computed.pcs);
        const productPatch: Partial<typeof productsTable.$inferInsert> = {
          quantity: newQty,
          status: originType === "bill_only" ? "bill_only" : newQty > 0 ? "in_stock" : "sold",
        };
        // A HUID belongs to one piece. Do not copy it onto a bulk product that still has other pieces.
        const canStoreHuidOnProduct = prod.huid != null || (prod.quantity === 1 && computed.pcs === 1);
        if (lineHuid != null && canStoreHuidOnProduct) {
          productPatch.huid = lineHuid;
        }
        await tx.update(productsTable).set(productPatch).where(eq(productsTable.id, it.productId));
        const pid = it.productId as number;
        if (originType !== "bill_only") {
          const ledgerEntry = stockLedgerByProduct.get(pid);
          if (!ledgerEntry) {
            stockLedgerByProduct.set(pid, { before: prod.quantity, after: newQty, delta: -computed.pcs });
          } else {
            ledgerEntry.after = newQty;
            ledgerEntry.delta -= computed.pcs;
          }
        }
        itemDescParts.push(`${prod.name}${variantColor ? ` · ${variantColor}` : ""} · ${prod.purity ?? ""} · ${prod.weight}g`);
      }

      // Legacy SALE-###### kept for historical_bills + stock_movements (alias of same sales.id as MLJ-######).
      const billNum = legacySaleMovementRef(created.id);
      const itemDesc = itemDescParts.length ? itemDescParts.join("  |  ") : "Jewelry Item";
      const [histBill] = await tx.insert(historicalBillsTable).values({
        billNumber: billNum,
        customerName: custForSnapshot.name ?? "Unknown",
        customerMobile: custForSnapshot.mobile ?? null,
        billDate: saleDate || null,
        year: saleDate ? parseInt(saleDate.split("-")[0]) : new Date().getFullYear(),
        item: itemDesc,
        weight: (() => {
          const w = computedLines.reduce((a, c) => a + c.netWeight * c.pcs, 0);
          return w ? String(w) : null;
        })(),
        gstAmount: String(serverGst),
        finalAmount: String(serverTotal),
        notes: notes || null,
        fileUrl: billPhotoUrl || null,
        fileType: billPhotoUrl ? "image" : null,
        importSource: `sale:${created.id}`,
        uploadedBy: resolvedSoldBy ?? undefined,
      }).returning();
      if (histBill) {
        await tx.execute(sql`UPDATE historical_bills SET bill_type = 'sales', metal_type = ${headerMetalType} WHERE id = ${histBill.id}`);
      }

      const sessionUser = req.session.user;

      if (paymentState.advancePaid > 0) {
        await tx.insert(paymentsTable).values({
          saleId: created.id,
          amount: String(paymentState.advancePaid),
          paymentDate: saleDate,
          notes: "Payment at sale",
          paymentMethod: resolvedPaymentMethod,
          recordedBy: resolvedSoldBy ?? sessionUser?.id ?? null,
        });
      }
      for (const [productId, mov] of stockLedgerByProduct) {
        await insertStockMovement(tx, {
          movementType: "sale",
          entityType: "sale",
          entityId: created.id,
          productId,
          quantityDelta: mov.delta,
          quantityBefore: mov.before,
          quantityAfter: mov.after,
          reference: billNum,
          userId: sessionUser?.id ?? resolvedSoldBy,
          userName: sessionUser?.name ?? null,
        });
      }
      await insertAuditLog(
        tx,
        sessionUser?.id ?? resolvedSoldBy,
        sessionUser?.name ?? null,
        "sale_created",
        "sale",
        created.id,
        { billNumber: billNum, totalAmount: String(serverTotal), itemCount: lineItems.length },
      );

      // Fulfil every custom order with an explicit per-line (or safe legacy) product mapping.
      // Missing / ambiguous mappings are rejected before this transaction starts.
      for (const { orderId: parsedCustomOrderId, productId: bindProductId } of fulfilmentMappings) {
        const orderLocked = await tx.execute(
          sql`SELECT id, customer_id, status, sale_id, replacement_sale_id, product_id FROM custom_orders WHERE id = ${parsedCustomOrderId} FOR UPDATE`,
        );
        const orderRow = orderLocked.rows[0] as {
          id: number;
          customer_id: number;
          status: string;
          sale_id: number | null;
          replacement_sale_id: number | null;
          product_id: number | null;
        } | undefined;
        if (!orderRow) {
          throw new DomainError("CUSTOM_ORDER_NOT_FOUND", "Custom order not found");
        }
        if (productIdByCustomOrder.get(parsedCustomOrderId) !== bindProductId) {
          throw new DomainError("CUSTOM_ORDER_INVALID", "Custom order is missing a valid sale-item mapping");
        }
        const orderSnapshot = {
          id: orderRow.id,
          customerId: orderRow.customer_id,
          status: orderRow.status,
          saleId: orderRow.sale_id,
          replacementSaleId: orderRow.replacement_sale_id,
        };
        // Initial fulfilment must not bind a different catalogue product than the order already owns.
        // Rebill may attach a replacement piece on a new line.
        if (
          !isRebillFulfilment(orderSnapshot)
          && orderRow.product_id != null
          && Number(orderRow.product_id) !== bindProductId
        ) {
          throw new DomainError(
            "CUSTOM_ORDER_INVALID",
            "Sale item product does not match the custom order product",
          );
        }
        const linkErr = validateCustomOrderSaleLink(orderSnapshot, customerId);
        if (linkErr) {
          throw new DomainError("CUSTOM_ORDER_INVALID", linkErr);
        }
        const fulfilDate = saleDate || new Date().toISOString().split("T")[0];
        let handoverImageUrl: string | null = null;
        const snap = await tx.execute(sql`
          SELECT url
          FROM product_images
          WHERE product_id = ${bindProductId}
          ORDER BY COALESCE(sort_order, 0) ASC, id ASC
          LIMIT 1
        `);
        const url = (snap.rows[0] as { url?: string } | undefined)?.url;
        const sourceUrl = typeof url === "string" && url.trim() ? url.trim() : null;
        if (sourceUrl) {
          handoverImageUrl = await snapshotHandoverImageFromUrl(sourceUrl, parsedCustomOrderId);
        }
        if (isRebillFulfilment(orderSnapshot)) {
          const rebill = await tx.execute(sql`
            UPDATE custom_orders
            SET replacement_sale_id = ${created.id},
                product_id = COALESCE(product_id, ${bindProductId}),
                handover_image_url = COALESCE(handover_image_url, ${handoverImageUrl}),
                status = 'fulfilled',
                fulfilled_date = ${fulfilDate}::date,
                updated_at = now()
            WHERE id = ${parsedCustomOrderId}
              AND status = 'ready_for_rebill'
              AND sale_id IS NOT NULL
              AND replacement_sale_id IS NULL
            RETURNING id
          `);
          if (rebill.rows.length === 0) {
            throw new DomainError("CUSTOM_ORDER_INVALID", "Custom order is no longer eligible for rebill");
          }
        } else {
          const linked = await tx.execute(sql`
            UPDATE custom_orders
            SET sale_id = ${created.id},
                product_id = COALESCE(product_id, ${bindProductId}),
                handover_image_url = COALESCE(handover_image_url, ${handoverImageUrl}),
                status = 'fulfilled',
                fulfilled_date = ${fulfilDate}::date,
                updated_at = now()
            WHERE id = ${parsedCustomOrderId}
              AND sale_id IS NULL
              AND replacement_sale_id IS NULL
              AND status IN ('ready', 'in_progress', 'bill_draft', 'requested')
            RETURNING id
          `);
          if (linked.rows.length === 0) {
            throw new DomainError("CUSTOM_ORDER_INVALID", "Custom order is no longer eligible for fulfilment");
          }
        }
      }

      return created;
    });

    res.status(201).json(await enrichSale(sale));
  } catch (err) {
    if (isIdempotencyUniqueViolation(err)) {
      const idemKey = String(req.body?.idempotencyKey ?? "").trim();
      if (idemKey) {
        const existingSale = await findSaleByIdempotencyKey(idemKey);
        if (existingSale) {
          res.status(200).json(await enrichSale(existingSale));
          return;
        }
      }
    }
    if (isActiveHuidUniqueViolation(err)) {
      res.status(409).json({ error: "This HUID is already assigned to another piece" });
      return;
    }
    const resolved = resolveSaleCreateError(err);
    if (resolved) {
      res.status(resolved.status).json({ error: resolved.error });
      return;
    }
    logger.error({ err }, "Create sale error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/sales/:id", requireAuth, async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    const [sale] = await db.select().from(salesTable).where(eq(salesTable.id, id));
    if (!sale) { res.status(404).json({ error: "Not found" }); return; }
    if (sale.deletedAt != null) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const sessionUser = req.session.user!;
    if (sessionUser.role === "customer") {
      const owns = await customerOwnsRecord(sessionUser, sale.customerId);
      if (!owns) { res.status(403).json({ error: "Forbidden" }); return; }
    } else if (sessionUser.role !== "owner" && sessionUser.role !== "manager" && sessionUser.role !== "worker") {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    res.json(await enrichSale(sale));
  } catch (err) {
    logger.error({ err }, "Get sale error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.patch("/sales/:id", requireStaff, async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    const blocked = FINANCIAL_PATCH_FIELDS.filter((field) => req.body[field] !== undefined);
    if (blocked.length > 0) {
      res.status(400).json({
        error: `Cannot update financial fields via PATCH (${blocked.join(", ")}). Use the payment endpoint for payments.`,
      });
      return;
    }

    const { notes } = req.body;
    if (notes === undefined) {
      res.status(400).json({ error: "No updatable fields provided" });
      return;
    }

    const [sale] = await db.update(salesTable).set({ notes }).where(eq(salesTable.id, id)).returning();
    if (!sale) { res.status(404).json({ error: "Not found" }); return; }
    res.json(await enrichSale(sale));
  } catch (err) {
    logger.error({ err }, "Update sale error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/sales/:id/payments", requireAuth, async (req, res) => {
  try {
    const saleId = parseInt(req.params.id as string);
    const [sale] = await db.select().from(salesTable).where(eq(salesTable.id, saleId));
    if (!sale) { res.status(404).json({ error: "Not found" }); return; }
    const sessionUser = req.session.user!;
    if (sessionUser.role === "customer") {
      const owns = await customerOwnsRecord(sessionUser, sale.customerId);
      if (!owns) { res.status(403).json({ error: "Forbidden" }); return; }
    } else if (!["owner", "manager", "worker"].includes(sessionUser.role)) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    const payments = await db.select().from(paymentsTable).where(eq(paymentsTable.saleId, saleId)).orderBy(desc(paymentsTable.createdAt));
    res.json(payments);
  } catch (err) {
    logger.error({ err }, "Get payments error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/sales/:id/payments", requireStaff, async (req, res) => {
  try {
    const saleId = parseInt(req.params.id as string);
    const { amount, paymentDate, notes } = req.body;
    const paymentMethodNorm = normalizeSalePaymentMethod(
      req.body.paymentMethod ?? req.body.payment_method,
    );
    if (!paymentMethodNorm) {
      res.status(400).json({
        error: "paymentMethod is required (cash, upi, bank_transfer, card, or mixed)",
      });
      return;
    }

    const payAmount = parseFloat(String(amount));
    if (!Number.isFinite(payAmount) || payAmount <= 0) {
      res.status(400).json({ error: "Payment amount must be greater than zero" });
      return;
    }
    if (!paymentDate) {
      res.status(400).json({ error: "Payment date is required" });
      return;
    }

    const roundedAmount = roundMoney(payAmount);
    const sessionUser = req.session.user!;

    const payment = await db.transaction(async (tx) => {
      const locked = await tx.execute(
        sql`SELECT id, total_amount, advance_paid, status, voided_at, payment_method FROM sales WHERE id = ${saleId} FOR UPDATE`,
      );
      const saleRow = locked.rows[0] as {
        id: number;
        total_amount: string;
        advance_paid: string;
        status: string;
        voided_at: string | null;
        payment_method: string | null;
      } | undefined;
      if (!saleRow) {
        throw new DomainError("NOT_FOUND");
      }
      if (isSaleVoided(saleRow)) {
        throw new DomainError("VOIDED");
      }

      const total = parseFloat(String(saleRow.total_amount));
      const currentAdvance = parseFloat(String(saleRow.advance_paid));
      const remaining = roundMoney(Math.max(0, total - currentAdvance));

      if (roundedAmount > remaining) {
        throw new DomainError("OVERPAYMENT");
      }

      // Do not update sales.payment_method — original tender stays immutable.
      const [createdPayment] = await tx.insert(paymentsTable).values({
        saleId,
        amount: String(roundedAmount),
        paymentDate,
        notes: notes || null,
        paymentMethod: paymentMethodNorm,
        recordedBy: sessionUser.id,
      }).returning();

      const paymentState = derivePaymentState(total, currentAdvance + roundedAmount);
      await tx.update(salesTable).set({
        advancePaid: String(paymentState.advancePaid),
        remainingAmount: String(paymentState.remainingAmount),
        status: paymentState.status,
      }).where(eq(salesTable.id, saleId));

      await insertAuditLog(
        tx,
        sessionUser.id,
        sessionUser.name ?? null,
        "sale_payment_added",
        "sale",
        saleId,
        {
          paymentId: createdPayment.id,
          amount: String(roundedAmount),
          paymentDate,
          paymentMethod: paymentMethodNorm,
          recordedBy: sessionUser.id,
          originalSalePaymentMethod: saleRow.payment_method ?? null,
        },
      );

      return createdPayment;
    });

    res.status(201).json(payment);
  } catch (err) {
    const resolved = resolveSalePaymentError(err);
    if (resolved) {
      res.status(resolved.status).json({ error: resolved.error });
      return;
    }
    logger.error({ err }, "Add payment error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/sales/:id/void", requireManagement, async (req, res) => {
  try {
    const saleId = parseInt(req.params.id as string, 10);
    if (!Number.isFinite(saleId) || saleId <= 0) {
      res.status(400).json({ error: "Invalid sale ID" });
      return;
    }

    const reason = String(req.body?.reason ?? "").trim();
    if (!reason) {
      res.status(400).json({ error: "Void reason is required" });
      return;
    }

    const sessionUser = req.session.user!;

    await db.transaction(async (tx) => {
      const locked = await tx.execute(
        sql`SELECT id, product_id, status, voided_at, total_amount, advance_paid, remaining_amount FROM sales WHERE id = ${saleId} FOR UPDATE`,
      );
      const saleRow = locked.rows[0] as {
        id: number;
        product_id: number;
        status: string;
        voided_at: string | null;
        total_amount: string;
        advance_paid: string;
        remaining_amount: string;
      } | undefined;
      if (!saleRow) {
        throw new DomainError("NOT_FOUND");
      }
      if (isSaleVoided(saleRow)) {
        throw new DomainError("ALREADY_VOIDED");
      }

      const associatedExchange = await tx.execute(sql`
        SELECT id, status FROM exchanges
        WHERE original_sale_id = ${saleId}
        LIMIT 1
      `);
      if (associatedExchange.rows[0]) {
        throw new DomainError("EXCHANGE_EXISTS");
      }

      const itemRows = await tx.select().from(saleItemsTable).where(eq(saleItemsTable.saleId, saleId));
      const restoreMap = aggregateSaleItemQuantities(itemRows, saleRow.product_id);
      const restoredProducts: Array<{ productId: number; productName: string; restoredQty: number; newQty: number }> = [];

      const productStateAfterRestore = new Map<number, {
        id: number;
        name: string;
        quantity: number;
        status: string;
        huid: string | null;
        origin_type?: string | null;
      }>();

      for (const [productId, restoreQty] of restoreMap) {
        const prodLocked = await tx.execute(
          sql`SELECT id, name, quantity, origin_type, huid, status FROM products WHERE id = ${productId} FOR UPDATE`,
        );
        const prod = prodLocked.rows[0] as {
          id: number;
          name: string;
          quantity: number;
          origin_type?: string | null;
          huid?: string | null;
          status?: string | null;
        } | undefined;
        if (!prod) {
          throw new DomainError("PRODUCT_NOT_FOUND", `Product ${productId} not found`);
        }
        const tracksStock = productTracksInventoryStock(prod);
        const newQty = tracksStock ? prod.quantity + restoreQty : prod.quantity;
        const newStatus = tracksStock
          ? statusFromQuantity(newQty)
          : prod.origin_type === "bill_only"
            ? "bill_only"
            : statusFromQuantity(prod.quantity);
        await tx.update(productsTable).set({
          quantity: newQty,
          status: newStatus,
        }).where(eq(productsTable.id, productId));
        if (tracksStock) {
          await insertStockMovement(tx, {
            movementType: "sale_void",
            entityType: "sale",
            entityId: saleId,
            productId,
            quantityDelta: restoreQty,
            quantityBefore: prod.quantity,
            quantityAfter: newQty,
            reference: legacySaleMovementRef(saleId),
            userId: sessionUser.id,
            userName: sessionUser.name ?? null,
            reason,
          });
        }
        productStateAfterRestore.set(productId, {
          id: prod.id,
          name: prod.name,
          quantity: newQty,
          status: newStatus,
          huid: prod.huid ?? null,
          origin_type: prod.origin_type,
        });
        restoredProducts.push({
          productId,
          productName: prod.name,
          restoredQty: tracksStock ? restoreQty : 0,
          newQty,
        });
      }

      await tx.update(salesTable).set({
        status: "voided",
        voidedAt: new Date(),
        voidedBy: sessionUser.id,
        voidReason: reason,
      }).where(eq(salesTable.id, saleId));

      // Release catalogue HUID after void when no *other* active owner remains.
      // Restored stock on this product must not keep the HUID registered — replacement
      // bills need to re-enter it. sale_items.huid stays immutable for invoice history.
      const releasedHuids: string[] = [];
      for (const item of itemRows) {
        const lineHuid = normalizeHuid((item as { huid?: string | null }).huid);
        if (!lineHuid) continue;
        const productId = Number((item as { productId?: number }).productId);
        if (!Number.isFinite(productId) || productId <= 0) continue;
        const prodState = productStateAfterRestore.get(productId);
        if (!prodState) continue;

        const productStillActiveOwner = isActiveInventoryHuidOwner({
          huid: prodState.huid,
          quantity: prodState.quantity,
          status: prodState.status,
        }) && normalizeHuid(prodState.huid) === lineHuid;

        const release = await releaseProductHuidIfUnowned(tx, {
          productId,
          huid: lineHuid,
          productStillActiveOwner,
          exceptSaleId: saleId,
        });
        if (release.released) {
          releasedHuids.push(lineHuid);
          prodState.huid = null;
        }
      }

      const billNumber = legacySaleMovementRef(saleId);
      await insertAuditLog(
        tx,
        sessionUser.id,
        sessionUser.name ?? null,
        "sale_voided",
        "sale",
        saleId,
        {
          billNumber,
          reason,
          restoredProducts,
          releasedHuids,
          totalAmount: saleRow.total_amount,
          advancePaid: saleRow.advance_paid,
          remainingAmount: saleRow.remaining_amount,
        },
      );

      const linkedOrders = await tx.execute(sql`
        SELECT id, status, sale_id, replacement_sale_id
        FROM custom_orders
        WHERE (sale_id = ${saleId} OR replacement_sale_id = ${saleId})
          AND status IN ('fulfilled', 'ready_for_rebill')
        FOR UPDATE
      `);

      for (const raw of linkedOrders.rows) {
        const row = raw as {
          id: number;
          status: string;
          sale_id: number | null;
          replacement_sale_id: number | null;
        };
        const decision = decideCustomOrderStateAfterSaleVoid(
          {
            status: row.status,
            saleId: row.sale_id,
            replacementSaleId: row.replacement_sale_id,
          },
          saleId,
        );
        if (!decision?.applies) continue;

        if (decision.clearReplacementSaleId) {
          // Free the replacement slot so owner can approve and create a new replacement.
          // Preserve original sale_id (historical voided fulfilment). Do not touch stock/HUID here.
          const cleared = await tx.execute(sql`
            UPDATE custom_orders
            SET status = 'fulfilment_review',
                replacement_sale_id = NULL,
                updated_at = now()
            WHERE id = ${row.id}
              AND replacement_sale_id = ${saleId}
              AND status IN ('fulfilled', 'ready_for_rebill')
            RETURNING id
          `);
          if (!cleared.rows[0]) continue;
        } else {
          const updated = await tx.execute(sql`
            UPDATE custom_orders
            SET status = 'fulfilment_review',
                updated_at = now()
            WHERE id = ${row.id}
              AND sale_id = ${saleId}
              AND status IN ('fulfilled', 'ready_for_rebill')
            RETURNING id
          `);
          if (!updated.rows[0]) continue;
        }

        await insertAuditLog(
          tx,
          sessionUser.id,
          sessionUser.name ?? null,
          "custom_order_rebill_reopened",
          "custom_order",
          row.id,
          {
            previousStatus: row.status,
            newStatus: "fulfilment_review",
            voidedSaleId: saleId,
            clearedReplacementSaleId: decision.clearReplacementSaleId,
            preservedOriginalSaleId: decision.preservedOriginalSaleId,
            voidedReplacementSaleId: decision.voidedReplacementSaleId,
          },
        );
      }
    });

    const [updated] = await db.select().from(salesTable).where(eq(salesTable.id, saleId));
    if (!updated) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.json(await enrichSale(updated));
  } catch (err) {
    const resolved = resolveSaleVoidError(err);
    if (resolved) {
      res.status(resolved.status).json({ error: resolved.error });
      return;
    }
    logger.error({ err }, "Void sale error");
    res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * Owner-only soft-delete of an already-voided sale.
 * Retains the row (and invoice_number) so numbering never reuses the MLJ value.
 * Does not restore stock or re-release HUIDs (void already did that).
 * Blocked when any later invoice (or counter allocation) exists in the same bill book.
 */
router.delete("/sales/:id", requireOwner, async (req, res) => {
  try {
    const saleId = parseInt(String(req.params.id), 10);
    if (!Number.isFinite(saleId) || saleId <= 0) {
      res.status(400).json({ error: "Invalid sale ID" });
      return;
    }
    const confirmInvoice = String(req.body?.confirmInvoiceNumber ?? req.query?.confirmInvoiceNumber ?? "").trim();
    if (!confirmInvoice) {
      res.status(400).json({ error: "Confirm invoice number is required" });
      return;
    }

    const sessionUser = req.session.user!;
    await db.transaction(async (tx) => {
      const locked = await tx.execute(
        sql`SELECT id, status, voided_at, deleted_at, invoice_number, invoice_book, total_amount, advance_paid
            FROM sales WHERE id = ${saleId} FOR UPDATE`,
      );
      const row = locked.rows[0] as {
        id: number;
        status: string;
        voided_at: string | null;
        deleted_at: string | null;
        invoice_number: string | null;
        invoice_book: string | null;
        total_amount: string;
        advance_paid: string;
      } | undefined;
      if (!row) throw new DomainError("NOT_FOUND");
      if (row.deleted_at != null) throw new DomainError("ALREADY_DELETED");
      if (row.status !== "voided" && row.voided_at == null) {
        throw new DomainError("NOT_VOIDED");
      }
      const storedInvoice = String(row.invoice_number ?? "").trim();
      if (!storedInvoice || storedInvoice !== confirmInvoice) {
        throw new DomainError("INVOICE_CONFIRM_MISMATCH");
      }

      const sequence = parseSaleInvoiceSequence(storedInvoice);
      if (sequence == null) {
        throw new DomainError("INVALID_INVOICE_NUMBER");
      }
      const book = normalizeInvoiceBook(row.invoice_book);
      const counterNs = salesBookCounterNamespace(book);
      if (!book || !counterNs) {
        throw new DomainError("INVOICE_BOOK_REQUIRED");
      }

      // Lock the book counter so a concurrent sale cannot allocate a later number mid-delete.
      const counterLocked = await tx.execute(sql`
        SELECT last_value FROM business_ref_counters
        WHERE namespace = ${counterNs}
        FOR UPDATE
      `);
      const counterRow = counterLocked.rows[0] as { last_value?: unknown } | undefined;
      const counterLastValue = counterRow?.last_value != null
        ? Number(counterRow.last_value)
        : sequence;

      // Any later issued number in this book (voided, completed, or soft-deleted) blocks deletion.
      const later = await tx.execute(sql`
        SELECT id, invoice_number
        FROM sales
        WHERE invoice_book = ${book}
          AND id <> ${saleId}
          AND invoice_number ~ '^MLJ-[0-9]+$'
          AND CAST(substring(invoice_number from 5) AS integer) > ${sequence}
        ORDER BY CAST(substring(invoice_number from 5) AS integer) DESC
        LIMIT 1
      `);
      const laterRow = later.rows[0] as { id?: number; invoice_number?: string } | undefined;
      const maxLater = laterRow?.invoice_number
        ? parseSaleInvoiceSequence(String(laterRow.invoice_number))
        : null;

      const decision = decideVoidedInvoiceDelete({
        sequence,
        counterLastValue: Number.isFinite(counterLastValue) ? counterLastValue : sequence,
        hasLaterStoredInvoice: laterRow != null,
        maxLaterStoredSequence: maxLater,
      });
      if (!decision.allowed) {
        throw new DomainError("LATER_INVOICE_EXISTS", decision.message);
      }

      await tx.update(salesTable).set({
        deletedAt: new Date(),
        deletedBy: sessionUser.id,
      }).where(eq(salesTable.id, saleId));

      // Hide linked historical bill without destroying archive scan rows elsewhere.
      await tx.execute(sql`
        UPDATE historical_bills
        SET notes = COALESCE(notes, '') || ' [sale soft-deleted]'
        WHERE import_source = ${`sale:${saleId}`}
      `);

      await insertAuditLog(
        tx,
        sessionUser.id,
        sessionUser.name ?? null,
        "sale_voided_deleted",
        "sale",
        saleId,
        {
          invoiceNumber: storedInvoice,
          invoiceBook: row.invoice_book,
          sequence,
          totalAmount: row.total_amount,
          advancePaid: row.advance_paid,
          note: "Soft-delete retains invoice number; counters not decreased; stock/HUID unchanged; latest-in-book only",
        },
      );
    });

    res.json({ ok: true, id: saleId });
  } catch (err) {
    if (err instanceof DomainError) {
      const map: Record<string, { status: number; error: string }> = {
        NOT_FOUND: { status: 404, error: "Not found" },
        ALREADY_DELETED: { status: 409, error: "Sale is already deleted" },
        NOT_VOIDED: { status: 409, error: "Only voided sales can be deleted" },
        INVOICE_CONFIRM_MISMATCH: { status: 400, error: "Invoice number confirmation does not match" },
        INVALID_INVOICE_NUMBER: { status: 400, error: "Invoice number format is invalid" },
        INVOICE_BOOK_REQUIRED: { status: 409, error: "Invoice book is required to verify sequence before delete" },
        LATER_INVOICE_EXISTS: {
          status: 409,
          error:
            err.message
            || "Cannot delete this voided invoice because a later invoice has already been issued in this bill book. The voided invoice must remain in the records to preserve invoice sequence.",
        },
      };
      const resolved = map[err.code] ?? { status: 400, error: err.code };
      res.status(resolved.status).json({ error: resolved.error });
      return;
    }
    logger.error({ err }, "Delete voided sale error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
