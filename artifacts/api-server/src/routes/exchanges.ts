import { Router } from "express";
import {
  db,
  exchangesTable,
  exchangeReturnedItemsTable,
  exchangeReplacementItemsTable,
  salesTable,
  saleItemsTable,
  customersTable,
  productsTable,
  historicalBillsTable,
} from "@workspace/db";
import { eq, desc, and, sql, or, ilike, gt, inArray, isNull } from "drizzle-orm";
import { requireAuth, requireManagement } from "../middlewares/auth";
import { logger } from "../lib/logger";
import { DomainError, resolveExchangeConfirmError } from "../lib/safeErrors";
import { resolveCustomerIdForUser, customerOwnsRecord } from "../lib/customerAccess";
import { getSaleItems } from "../lib/saleItems";
import {
  computeExchangeDifference,
  calendarDaysBetween,
  isWithinExchangeWindow,
  normalizeMetalType,
  parseMoney,
  isSaleVoided,
  validateReturnedItemsAgainstSale,
  validateExchangeItemWeights,
  buildPriorReturnedQuantities,
} from "../lib/exchangeHelpers";
import { roundWeight3 } from "../lib/weightMath";
import { insertAuditLog } from "../lib/auditLog";
import { insertStockMovement } from "../lib/stockLedger";
import { productTracksInventoryStock } from "../lib/inventoryStock";
import {
  applyProductPricingToReplacementLine,
  sumReplacementLineTotal,
  sumReturnedExchangeValue,
  validateExchangeFinancials,
  validateStoredExchangeTotals,
  type ReplacementLineInput,
  type ReturnedLineInput,
} from "../lib/exchangePricing";
import { moneyMatches, roundMoney } from "../lib/saleCalculation";
import { PRICING_FIXED_DESIGN_PRICE, PRICING_METAL_PLUS_MAKING } from "@workspace/jewellery-items";

const router = Router();

type ReturnedInput = ReturnedLineInput;
type ReplacementInput = ReplacementLineInput;

async function enrichExchange(row: typeof exchangesTable.$inferSelect) {
  const [customer] = await db.select().from(customersTable).where(eq(customersTable.id, row.customerId));
  const [sale] = await db.select().from(salesTable).where(eq(salesTable.id, row.originalSaleId));

  const returned = await db
    .select({
      id: exchangeReturnedItemsTable.id,
      exchangeId: exchangeReturnedItemsTable.exchangeId,
      originalSaleItemId: exchangeReturnedItemsTable.originalSaleItemId,
      productId: exchangeReturnedItemsTable.productId,
      metalType: exchangeReturnedItemsTable.metalType,
      quantity: exchangeReturnedItemsTable.quantity,
      weight: exchangeReturnedItemsTable.weight,
      exchangeValue: exchangeReturnedItemsTable.exchangeValue,
      eligibilityConfirmed: exchangeReturnedItemsTable.eligibilityConfirmed,
      eligibilityNotes: exchangeReturnedItemsTable.eligibilityNotes,
      notes: exchangeReturnedItemsTable.notes,
      productName: productsTable.name,
    })
    .from(exchangeReturnedItemsTable)
    .innerJoin(productsTable, eq(exchangeReturnedItemsTable.productId, productsTable.id))
    .where(eq(exchangeReturnedItemsTable.exchangeId, row.id));

  const replacement = await db
    .select({
      id: exchangeReplacementItemsTable.id,
      exchangeId: exchangeReplacementItemsTable.exchangeId,
      productId: exchangeReplacementItemsTable.productId,
      metalType: exchangeReplacementItemsTable.metalType,
      quantity: exchangeReplacementItemsTable.quantity,
      weight: exchangeReplacementItemsTable.weight,
      purity: exchangeReplacementItemsTable.purity,
      description: exchangeReplacementItemsTable.description,
      metalRate: exchangeReplacementItemsTable.metalRate,
      metalValue: exchangeReplacementItemsTable.metalValue,
      makingChargeType: exchangeReplacementItemsTable.makingChargeType,
      makingChargeValue: exchangeReplacementItemsTable.makingChargeValue,
      makingChargeAmount: exchangeReplacementItemsTable.makingChargeAmount,
      taxableValue: exchangeReplacementItemsTable.taxableValue,
      gstAmount: exchangeReplacementItemsTable.gstAmount,
      lineTotal: exchangeReplacementItemsTable.lineTotal,
      notes: exchangeReplacementItemsTable.notes,
      pricingMode: exchangeReplacementItemsTable.pricingMode,
      designPrice: exchangeReplacementItemsTable.designPrice,
      productName: productsTable.name,
      itemTypeKey: productsTable.itemTypeKey,
      productBarcode: productsTable.barcode,
      variantColor: productsTable.variantColor,
    })
    .from(exchangeReplacementItemsTable)
    .leftJoin(productsTable, eq(exchangeReplacementItemsTable.productId, productsTable.id))
    .where(eq(exchangeReplacementItemsTable.exchangeId, row.id));

  let approvedByName: string | null = null;
  let confirmedByName: string | null = null;
  if (row.approvedBy) {
    const res = await db.execute(sql`SELECT name FROM users WHERE id = ${row.approvedBy}`);
    approvedByName = (res.rows[0] as { name?: string } | undefined)?.name ?? null;
  }
  if (row.confirmedBy) {
    const res = await db.execute(sql`SELECT name FROM users WHERE id = ${row.confirmedBy}`);
    confirmedByName = (res.rows[0] as { name?: string } | undefined)?.name ?? null;
  }

  return {
    ...row,
    customerName: customer?.name ?? null,
    customerMobile: customer?.mobile ?? null,
    customerAddress: customer?.address ?? null,
    customerCity: customer?.city ?? null,
    originalSaleDate: sale?.saleDate ?? null,
    approvedByName,
    confirmedByName,
    returnedItems: returned,
    replacementItems: replacement,
  };
}

function exchangeListSelect() {
  return {
    id: exchangesTable.id,
    exchangeNumber: exchangesTable.exchangeNumber,
    originalSaleId: exchangesTable.originalSaleId,
    customerId: exchangesTable.customerId,
    exchangeDate: exchangesTable.exchangeDate,
    status: exchangesTable.status,
    originalValueUsed: exchangesTable.originalValueUsed,
    replacementValue: exchangesTable.replacementValue,
    differenceAmount: exchangesTable.differenceAmount,
    differenceDirection: exchangesTable.differenceDirection,
    customerDueAmount: exchangesTable.customerDueAmount,
    ownerExceptionUsed: exchangesTable.ownerExceptionUsed,
    createdAt: exchangesTable.createdAt,
    updatedAt: exchangesTable.updatedAt,
    customerName: customersTable.name,
    customerMobile: customersTable.mobile,
  };
}

function validateExchangePayload(
  returnedItems: ReturnedInput[],
  replacementItems: ReplacementInput[],
  opts?: { originalValueUsed?: unknown; replacementValue?: unknown },
) {
  if (!Array.isArray(returnedItems) || returnedItems.length === 0) {
    return "At least one returned item is required";
  }
  if (!Array.isArray(replacementItems) || replacementItems.length === 0) {
    return "At least one replacement item is required";
  }
  const returnedMetal = normalizeMetalType(returnedItems[0].metalType);
  for (const it of returnedItems) {
    if (normalizeMetalType(it.metalType) !== returnedMetal) {
      return "All returned items must be the same metal type";
    }
  }
  for (const it of replacementItems) {
    const replMetal = normalizeMetalType(it.metalType);
    if (replMetal !== returnedMetal) {
      return "Replacement metal type must match returned item metal type";
    }
  }
  return validateExchangeFinancials(returnedItems, replacementItems, opts);
}

type ExchangeTx = Pick<typeof db, "delete" | "insert">;

async function replaceExchangeItems(
  tx: ExchangeTx,
  exchangeId: number,
  returnedItems: ReturnedInput[],
  replacementItems: ReplacementInput[],
) {
  await tx.delete(exchangeReturnedItemsTable).where(eq(exchangeReturnedItemsTable.exchangeId, exchangeId));
  await tx.delete(exchangeReplacementItemsTable).where(eq(exchangeReplacementItemsTable.exchangeId, exchangeId));

  for (const it of returnedItems) {
    await tx.insert(exchangeReturnedItemsTable).values({
      exchangeId,
      originalSaleItemId: it.originalSaleItemId ?? null,
      productId: it.productId,
      metalType: normalizeMetalType(it.metalType),
      quantity: Math.max(1, parseInt(String(it.quantity ?? 1), 10) || 1),
      weight: it.weight != null ? String(it.weight) : null,
      exchangeValue: String(parseMoney(it.exchangeValue)),
      eligibilityConfirmed: !!it.eligibilityConfirmed,
      eligibilityNotes: it.eligibilityNotes ?? null,
      notes: it.notes ?? null,
    });
  }

  for (const it of replacementItems) {
    await tx.insert(exchangeReplacementItemsTable).values({
      exchangeId,
      productId: it.productId ?? null,
      metalType: normalizeMetalType(it.metalType),
      quantity: Math.max(1, parseInt(String(it.quantity ?? 1), 10) || 1),
      weight: it.weight != null ? String(it.weight) : null,
      purity: it.purity ?? null,
      description: it.description ?? null,
      metalRate: it.metalRate != null ? String(it.metalRate) : null,
      metalValue: it.metalValue != null ? String(it.metalValue) : null,
      makingChargeType: it.makingChargeType ?? "percentage",
      makingChargeValue: it.makingChargeValue != null ? String(it.makingChargeValue) : null,
      makingChargeAmount: it.makingChargeAmount != null ? String(it.makingChargeAmount) : null,
      taxableValue: it.taxableValue != null ? String(it.taxableValue) : null,
      gstAmount: it.gstAmount != null ? String(it.gstAmount) : null,
      lineTotal: it.lineTotal != null ? String(it.lineTotal) : null,
      pricingMode: it.pricingMode ?? null,
      designPrice: it.designPrice ?? null,
      notes: it.notes ?? null,
    });
  }
}

async function resolveReplacementItems(items: ReplacementInput[]): Promise<{ lines: ReplacementInput[]; error: string | null }> {
  const ids = [...new Set(items
    .map((it) => it.productId)
    .filter((id): id is number => id != null && id > 0))];
  const rows = ids.length > 0
    ? await db.select({
      id: productsTable.id,
      name: productsTable.name,
      pricingMode: productsTable.pricingMode,
      designPrice: productsTable.designPrice,
      trackingMode: productsTable.trackingMode,
      deactivatedAt: productsTable.deactivatedAt,
      variantColor: productsTable.variantColor,
    }).from(productsTable).where(inArray(productsTable.id, ids))
    : [];
  const byId = new Map(rows.map((row) => [row.id, row]));
  const lines: ReplacementInput[] = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const productId = item.productId != null && item.productId > 0 ? item.productId : null;
    if (productId && !byId.has(productId)) {
      return { lines: [], error: `Replacement product ${productId} not found` };
    }
    const applied = applyProductPricingToReplacementLine(item, productId ? byId.get(productId)! : null, i);
    if (applied.error) return { lines: [], error: applied.error };
    lines.push(applied.line);
  }
  return { lines, error: null };
}

async function allocateExchangeNumber(tx: Parameters<Parameters<typeof db.transaction>[0]>[0]): Promise<string> {
  const result = await tx.execute(sql`SELECT nextval('exchange_number_seq') AS next_num`);
  const next = Number((result.rows[0] as { next_num?: number | string } | undefined)?.next_num ?? 1);
  return `MLJ-EX-${String(next).padStart(5, "0")}`;
}

router.get("/exchanges", requireAuth, async (req, res) => {
  try {
    const sessionUser = req.session.user!;
    const listQuery = db
      .select(exchangeListSelect())
      .from(exchangesTable)
      .leftJoin(customersTable, eq(exchangesTable.customerId, customersTable.id))
      .$dynamic();

    if (sessionUser.role === "customer") {
      const customerId = await resolveCustomerIdForUser(sessionUser);
      if (!customerId) { res.json([]); return; }
      const rows = await listQuery
        .where(and(eq(exchangesTable.customerId, customerId), eq(exchangesTable.status, "confirmed")))
        .orderBy(desc(exchangesTable.exchangeDate), desc(exchangesTable.createdAt));
      res.json(rows);
      return;
    }
    if (sessionUser.role !== "owner" && sessionUser.role !== "manager") {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    const rows = await listQuery.orderBy(desc(exchangesTable.createdAt));
    res.json(rows);
  } catch (err) {
    logger.error({ err }, "List exchanges error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/exchange-products/search", requireManagement, async (req, res) => {
  try {
    const { q, metalType } = req.query as Record<string, string>;
    const normalizedMetal = normalizeMetalType(metalType || "gold");
    const conditions = [
      gt(productsTable.quantity, 0),
      eq(productsTable.status, "in_stock"),
      eq(productsTable.metalType, normalizedMetal),
    ];
    if (q?.trim()) {
      const term = `%${q.trim()}%`;
      conditions.push(or(
        ilike(productsTable.name, term),
        ilike(productsTable.barcode, term),
        eq(productsTable.barcode, q.trim()),
      )!);
    }
    const rows = await db
      .select({
        id: productsTable.id,
        name: productsTable.name,
        purity: productsTable.purity,
        weight: productsTable.weight,
        grossWeight: productsTable.grossWeight,
        quantity: productsTable.quantity,
        metalType: productsTable.metalType,
        barcode: productsTable.barcode,
        category: productsTable.category,
        status: productsTable.status,
        pricingMode: productsTable.pricingMode,
        designPrice: productsTable.designPrice,
        variantColor: productsTable.variantColor,
      })
      .from(productsTable)
      .where(and(
        ...conditions,
        isNull(productsTable.deactivatedAt),
        sql`COALESCE(${productsTable.trackingMode}, '') <> 'design'`,
      ))
      .orderBy(desc(productsTable.updatedAt))
      .limit(25);
    res.json(rows);
  } catch (err) {
    logger.error({ err }, "Exchange product search error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/exchanges/:id", requireAuth, async (req, res) => {
  try {
    const id = parseInt(req.params.id as string, 10);
    const [row] = await db.select().from(exchangesTable).where(eq(exchangesTable.id, id));
    if (!row) { res.status(404).json({ error: "Not found" }); return; }

    const sessionUser = req.session.user!;
    if (sessionUser.role === "customer") {
      const owns = await customerOwnsRecord(sessionUser, row.customerId);
      if (!owns || row.status !== "confirmed") {
        res.status(403).json({ error: "Forbidden" });
        return;
      }
    } else if (sessionUser.role !== "owner" && sessionUser.role !== "manager") {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    res.json(await enrichExchange(row));
  } catch (err) {
    logger.error({ err }, "Get exchange error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/exchanges", requireManagement, async (req, res) => {
  try {
    const {
      originalSaleId,
      reason,
      notes,
      returnedItems,
      replacementItems,
      originalValueUsed,
      replacementValue,
      ownerExceptionUsed,
    } = req.body;

    if (!originalSaleId) {
      res.status(400).json({ error: "Original sale is required" });
      return;
    }

    const resolvedReplacement = await resolveReplacementItems(replacementItems ?? []);
    if (resolvedReplacement.error) {
      res.status(400).json({ error: resolvedReplacement.error });
      return;
    }

    const payloadError = validateExchangePayload(returnedItems ?? [], resolvedReplacement.lines, {
      originalValueUsed,
      replacementValue,
    });
    if (payloadError) {
      res.status(400).json({ error: payloadError });
      return;
    }

    const [sale] = await db.select().from(salesTable).where(eq(salesTable.id, originalSaleId));
    if (!sale) {
      res.status(404).json({ error: "Original sale not found" });
      return;
    }
    if (sale.status === "voided" || sale.voidedAt) {
      res.status(400).json({ error: "Cannot create exchange for a voided sale" });
      return;
    }

    const serverExchangeDate = new Date().toISOString().split("T")[0];
    if (!isWithinExchangeWindow(String(sale.saleDate), serverExchangeDate)) {
      res.status(400).json({ error: "Exchange is only allowed within 7 calendar days of the original sale date" });
      return;
    }

    const computedOriginal = sumReturnedExchangeValue(returnedItems);
    const computedReplacement = sumReplacementLineTotal(resolvedReplacement.lines);
    const diff = computeExchangeDifference(computedOriginal, computedReplacement);

    const created = await db.transaction(async (tx) => {
      const [row] = await tx.insert(exchangesTable).values({
        originalSaleId,
        customerId: sale.customerId,
        exchangeDate: serverExchangeDate,
        status: "draft",
        reason: reason ?? null,
        notes: notes ?? null,
        originalValueUsed: String(diff.originalValueUsed),
        replacementValue: String(diff.replacementValue),
        differenceAmount: String(diff.differenceAmount),
        differenceDirection: diff.differenceDirection,
        customerDueAmount: String(diff.customerDueAmount),
        ownerExceptionUsed: !!ownerExceptionUsed,
        approvedBy: req.session.user?.id ?? null,
      }).returning();

      await replaceExchangeItems(tx, row.id, returnedItems, resolvedReplacement.lines);
      return row;
    });

    res.status(201).json(await enrichExchange(created));
  } catch (err) {
    logger.error({ err }, "Create exchange error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.patch("/exchanges/:id", requireManagement, async (req, res) => {
  try {
    const id = parseInt(req.params.id as string, 10);
    const [existing] = await db.select().from(exchangesTable).where(eq(exchangesTable.id, id));
    if (!existing) { res.status(404).json({ error: "Not found" }); return; }
    if (existing.status !== "draft") {
      res.status(400).json({ error: "Only draft exchanges can be updated" });
      return;
    }

    const {
      exchangeDate,
      reason,
      notes,
      returnedItems,
      replacementItems,
      originalValueUsed,
      replacementValue,
      ownerExceptionUsed,
    } = req.body;

    const nextReturned = returnedItems ?? (await db.select().from(exchangeReturnedItemsTable).where(eq(exchangeReturnedItemsTable.exchangeId, id)));
    const nextReplacement = replacementItems ?? (await db.select().from(exchangeReplacementItemsTable).where(eq(exchangeReplacementItemsTable.exchangeId, id)));

    const effectiveReturned = Array.isArray(returnedItems)
      ? returnedItems
      : (nextReturned as typeof exchangeReturnedItemsTable.$inferSelect[]).map((r) => ({
        originalSaleItemId: r.originalSaleItemId,
        productId: r.productId,
        metalType: r.metalType,
        quantity: r.quantity,
        weight: r.weight,
        exchangeValue: r.exchangeValue,
        eligibilityConfirmed: r.eligibilityConfirmed,
        eligibilityNotes: r.eligibilityNotes,
        notes: r.notes,
      }));
    const effectiveReplacement = Array.isArray(replacementItems)
      ? replacementItems
      : (nextReplacement as typeof exchangeReplacementItemsTable.$inferSelect[]).map((r) => ({
        productId: r.productId,
        metalType: r.metalType,
        quantity: r.quantity,
        weight: r.weight,
        purity: r.purity,
        description: r.description,
        metalRate: r.metalRate,
        metalValue: r.metalValue,
        makingChargeType: r.makingChargeType,
        makingChargeValue: r.makingChargeValue,
        makingChargeAmount: r.makingChargeAmount,
        taxableValue: r.taxableValue,
        gstAmount: r.gstAmount,
        lineTotal: r.lineTotal,
        pricingMode: r.pricingMode,
        designPrice: r.designPrice,
        notes: r.notes,
      }));

    const resolvedReplacement = await resolveReplacementItems(effectiveReplacement);
    if (resolvedReplacement.error) {
      res.status(400).json({ error: resolvedReplacement.error });
      return;
    }

    const payloadError = validateExchangePayload(effectiveReturned, resolvedReplacement.lines, {
      originalValueUsed,
      replacementValue,
    });
    if (payloadError) {
      res.status(400).json({ error: payloadError });
      return;
    }

    const [sale] = await db.select().from(salesTable).where(eq(salesTable.id, existing.originalSaleId));
    const effectiveDate = new Date().toISOString().split("T")[0];
    if (sale && !isWithinExchangeWindow(String(sale.saleDate), effectiveDate)) {
      res.status(400).json({ error: "Exchange is only allowed within 7 calendar days of the original sale date" });
      return;
    }

    const computedOriginal = sumReturnedExchangeValue(effectiveReturned);
    const computedReplacement = sumReplacementLineTotal(resolvedReplacement.lines);
    const diff = computeExchangeDifference(computedOriginal, computedReplacement);

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx.update(exchangesTable).set({
        exchangeDate: effectiveDate,
        reason: reason !== undefined ? reason : existing.reason,
        notes: notes !== undefined ? notes : existing.notes,
        originalValueUsed: String(diff.originalValueUsed),
        replacementValue: String(diff.replacementValue),
        differenceAmount: String(diff.differenceAmount),
        differenceDirection: diff.differenceDirection,
        customerDueAmount: String(diff.customerDueAmount),
        ownerExceptionUsed: ownerExceptionUsed !== undefined ? !!ownerExceptionUsed : existing.ownerExceptionUsed,
        approvedBy: req.session.user?.id ?? existing.approvedBy,
      }).where(eq(exchangesTable.id, id)).returning();

      if (Array.isArray(returnedItems) && Array.isArray(replacementItems)) {
        await replaceExchangeItems(tx, id, returnedItems, resolvedReplacement.lines);
      }

      return row;
    });

    res.json(await enrichExchange(updated));
  } catch (err) {
    logger.error({ err }, "Update exchange error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/exchanges/:id/confirm", requireManagement, async (req, res) => {
  try {
    const id = parseInt(req.params.id as string, 10);
    const sessionUser = req.session.user!;

    const confirmed = await db.transaction(async (tx) => {
      const lockedExchange = await tx.execute(
        sql`SELECT * FROM exchanges WHERE id = ${id} FOR UPDATE`,
      );
      const rawExchange = lockedExchange.rows[0] as Record<string, unknown> | undefined;
      if (!rawExchange) throw new DomainError("NOT_FOUND");

      const exchangeRow = {
        id: Number(rawExchange.id),
        originalSaleId: Number(rawExchange.original_sale_id),
        customerId: Number(rawExchange.customer_id),
        exchangeDate: String(rawExchange.exchange_date),
        status: String(rawExchange.status),
        ownerExceptionUsed: !!rawExchange.owner_exception_used,
        originalValueUsed: String(rawExchange.original_value_used),
        replacementValue: String(rawExchange.replacement_value),
        differenceDirection: String(rawExchange.difference_direction),
      };
      if (exchangeRow.status !== "draft") throw new DomainError("ALREADY_CONFIRMED");

      const lockedSale = await tx.execute(
        sql`SELECT id, customer_id, product_id, sale_date, total_amount, advance_paid, remaining_amount, status, voided_at FROM sales WHERE id = ${exchangeRow.originalSaleId} FOR UPDATE`,
      );
      const saleRow = lockedSale.rows[0] as {
        id: number;
        customer_id: number;
        product_id: number;
        sale_date: string;
        total_amount: string;
        advance_paid: string;
        remaining_amount: string;
        status: string;
        voided_at: string | null;
      } | undefined;
      if (!saleRow) throw new DomainError("ORIGINAL_SALE_NOT_FOUND");
      if (isSaleVoided(saleRow)) throw new DomainError("SALE_VOIDED");

      const confirmWindowDate = new Date().toISOString().split("T")[0];
      if (!isWithinExchangeWindow(String(saleRow.sale_date), confirmWindowDate)) {
        throw new DomainError("OUTSIDE_WINDOW");
      }

      const returned = await tx.select().from(exchangeReturnedItemsTable).where(eq(exchangeReturnedItemsTable.exchangeId, id));
      const replacement = await tx.select().from(exchangeReplacementItemsTable).where(eq(exchangeReplacementItemsTable.exchangeId, id));
      if (returned.length === 0 || replacement.length === 0) throw new DomainError("MISSING_ITEMS");

      const saleItemRows = await tx.select().from(saleItemsTable).where(eq(saleItemsTable.saleId, exchangeRow.originalSaleId));
      const saleLinesForValidation = saleItemRows.length > 0
        ? saleItemRows.map((it) => ({
            id: it.id,
            productId: it.productId,
            pcs: Math.max(1, it.pcs),
          }))
        : [{
            id: 0,
            productId: saleRow.product_id,
            pcs: 1,
          }];

      const priorReturned = exchangeRow.ownerExceptionUsed
        ? { bySaleItemId: new Map<number, number>(), byProductId: new Map<number, number>() }
        : buildPriorReturnedQuantities(
            (await tx.execute(sql`
              SELECT eri.original_sale_item_id, eri.product_id, eri.quantity
              FROM exchange_returned_items eri
              INNER JOIN exchanges e ON e.id = eri.exchange_id
              WHERE e.status = 'confirmed'
                AND e.original_sale_id = ${exchangeRow.originalSaleId}
                AND e.id <> ${id}
            `)).rows as Array<{
              original_sale_item_id: number | null;
              product_id: number;
              quantity: number | string | null;
            }>,
          );

      const returnedValidationError = validateReturnedItemsAgainstSale(
        saleLinesForValidation,
        returned.map((r) => ({
          originalSaleItemId: r.originalSaleItemId,
          productId: r.productId,
          quantity: r.quantity,
        })),
        priorReturned,
      );
      if (returnedValidationError) throw new DomainError("INVALID_RETURNED", returnedValidationError);

      const weightProductIds = [
        ...returned.map((r) => r.productId),
        ...replacement.map((r) => r.productId).filter((id): id is number => id != null && id > 0),
      ];
      const weightProductRows = weightProductIds.length > 0
        ? await tx
            .select({ id: productsTable.id, weight: productsTable.weight })
            .from(productsTable)
            .where(inArray(productsTable.id, [...new Set(weightProductIds)]))
        : [];
      const productWeights = new Map<number, number>(
        weightProductRows.map((p) => [p.id, roundWeight3(parseFloat(String(p.weight ?? 0)))]),
      );

      const saleLinesWithWeight = saleItemRows.length > 0
        ? saleItemRows.map((it) => ({
            id: it.id,
            productId: it.productId,
            netWeight: it.netWeight,
          }))
        : [{
            id: 0,
            productId: saleRow.product_id,
            netWeight: null,
          }];

      const weightValidationError = validateExchangeItemWeights(
        returned.map((r) => ({
          originalSaleItemId: r.originalSaleItemId,
          productId: r.productId,
          weight: r.weight,
        })),
        replacement.map((r) => ({
          productId: r.productId,
          weight: r.weight,
        })),
        saleLinesWithWeight,
        productWeights,
      );
      if (weightValidationError) throw new DomainError("INVALID_RETURNED", weightValidationError);

      const returnedInputs: ReturnedInput[] = returned.map((r) => ({
        originalSaleItemId: r.originalSaleItemId,
        productId: r.productId,
        metalType: r.metalType,
        quantity: r.quantity,
        weight: r.weight,
        exchangeValue: r.exchangeValue,
        eligibilityConfirmed: r.eligibilityConfirmed,
        eligibilityNotes: r.eligibilityNotes,
        notes: r.notes,
      }));
      const replacementInputs: ReplacementInput[] = replacement.map((r) => ({
        productId: r.productId,
        metalType: r.metalType,
        quantity: r.quantity,
        weight: r.weight,
        purity: r.purity,
        description: r.description,
        metalRate: r.metalRate,
        metalValue: r.metalValue,
        makingChargeType: r.makingChargeType,
        makingChargeValue: r.makingChargeValue,
        makingChargeAmount: r.makingChargeAmount,
        taxableValue: r.taxableValue,
        gstAmount: r.gstAmount,
        lineTotal: r.lineTotal,
        pricingMode: r.pricingMode,
        designPrice: r.designPrice,
        notes: r.notes,
      }));

      const pricingError = validateExchangeFinancials(returnedInputs, replacementInputs)
        ?? validateStoredExchangeTotals(
          exchangeRow.originalValueUsed,
          exchangeRow.replacementValue,
          returnedInputs,
          replacementInputs,
        );
      if (pricingError) throw new DomainError("INVALID_PRICING", pricingError);

      for (const it of returned) {
        if (!it.eligibilityConfirmed) throw new DomainError("ELIGIBILITY_REQUIRED");
      }

      const returnedMetal = normalizeMetalType(returned[0].metalType);
      for (const it of returned) {
        if (normalizeMetalType(it.metalType) !== returnedMetal) throw new DomainError("RETURNED_METAL_MISMATCH");
      }
      for (const it of replacement) {
        if (normalizeMetalType(it.metalType) !== returnedMetal) throw new DomainError("REPLACEMENT_METAL_MISMATCH");
      }

      if (exchangeRow.ownerExceptionUsed && sessionUser.role !== "owner") {
        throw new DomainError("OWNER_EXCEPTION_REQUIRED");
      }

      for (const it of returned) {
        const saleItemId = it.originalSaleItemId != null ? Number(it.originalSaleItemId) : null;
        const dup = saleItemId && saleItemId > 0
          ? await tx.execute(sql`
              SELECT e.id
              FROM exchange_returned_items eri
              INNER JOIN exchanges e ON e.id = eri.exchange_id
              WHERE e.status = 'confirmed'
                AND e.id <> ${id}
                AND eri.original_sale_item_id = ${saleItemId}
                AND e.owner_exception_used = false
              LIMIT 1
            `)
          : await tx.execute(sql`
              SELECT e.id
              FROM exchange_returned_items eri
              INNER JOIN exchanges e ON e.id = eri.exchange_id
              WHERE e.status = 'confirmed'
                AND e.id <> ${id}
                AND eri.product_id = ${it.productId}
                AND e.original_sale_id = ${exchangeRow.originalSaleId}
                AND e.owner_exception_used = false
              LIMIT 1
            `);
        if (dup.rows[0] && !exchangeRow.ownerExceptionUsed) {
          throw new DomainError("ALREADY_EXCHANGED");
        }
      }

      for (const it of replacement) {
        if (!it.productId) continue;
        const locked = await tx.execute(
          sql`SELECT id, name, quantity, origin_type, tracking_mode, variant_color, deactivated_at, pricing_mode, design_price FROM products WHERE id = ${it.productId} FOR UPDATE`,
        );
        const prod = locked.rows[0] as {
          id: number;
          name: string;
          quantity: number;
          origin_type?: string | null;
          tracking_mode?: string | null;
          variant_color?: string | null;
          deactivated_at?: Date | string | null;
          pricing_mode?: string | null;
          design_price?: string | null;
        } | undefined;
        if (!prod) throw new DomainError("PRODUCT_NOT_FOUND", `Replacement product ${it.productId} not found`);
        if (prod.tracking_mode === "design") {
          throw new DomainError("DESIGN_NOT_SELLABLE", `Choose a colour of ${prod.name}`);
        }
        if (prod.deactivated_at) {
          const inactiveLabel = prod.variant_color ? `${prod.name} · ${prod.variant_color}` : prod.name;
          throw new DomainError("VARIANT_INACTIVE", `${inactiveLabel} is not available for new sales`);
        }
        const storedMode = it.pricingMode ?? PRICING_METAL_PLUS_MAKING;
        const currentMode = prod.pricing_mode ?? PRICING_METAL_PLUS_MAKING;
        const storedDesign = it.designPrice != null && String(it.designPrice).trim() !== ""
          ? roundMoney(parseFloat(String(it.designPrice)))
          : null;
        const currentDesign = prod.design_price != null && String(prod.design_price).trim() !== ""
          ? roundMoney(parseFloat(String(prod.design_price)))
          : null;
        if (
          storedMode !== currentMode
          || (currentMode === PRICING_FIXED_DESIGN_PRICE && !moneyMatches(storedDesign ?? 0, currentDesign ?? 0))
        ) {
          throw new DomainError("PRICING_CHANGED", "This product's price changed. Add it to the bill again.");
        }
        if (!productTracksInventoryStock(prod)) {
          throw new DomainError("INSUFFICIENT_STOCK", `${prod.name} is not inventory stock`);
        }
        const needed = Math.max(1, it.quantity);
        if (prod.quantity < needed) {
          throw new DomainError(
            "INSUFFICIENT_STOCK",
            `Insufficient stock for ${prod.name} (need ${needed}, have ${prod.quantity})`,
          );
        }
      }

      for (const it of returned) {
        const locked = await tx.execute(
          sql`SELECT id, quantity, origin_type FROM products WHERE id = ${it.productId} FOR UPDATE`,
        );
        const prod = locked.rows[0] as { id: number; quantity: number; origin_type?: string | null } | undefined;
        if (!prod) throw new DomainError("PRODUCT_NOT_FOUND", `Returned product ${it.productId} not found`);
        const qty = Math.max(1, it.quantity);
        const tracksStock = productTracksInventoryStock(prod);
        const beforeQty = prod.quantity;
        const newQty = tracksStock ? beforeQty + qty : beforeQty;
        await tx.update(productsTable).set({
          quantity: newQty,
          status: tracksStock
            ? newQty > 0
              ? "in_stock"
              : "sold"
            : prod.origin_type === "bill_only"
              ? "bill_only"
              : beforeQty > 0
                ? "in_stock"
                : "sold",
        }).where(eq(productsTable.id, it.productId));
        if (tracksStock) {
          await insertStockMovement(tx, {
            movementType: "exchange_return",
            entityType: "exchange",
            entityId: id,
            productId: it.productId,
            quantityDelta: qty,
            quantityBefore: beforeQty,
            quantityAfter: newQty,
            userId: sessionUser.id,
            userName: sessionUser.name ?? null,
          });
        }
      }

      for (const it of replacement) {
        if (!it.productId) continue;
        const locked = await tx.execute(
          sql`SELECT id, quantity, origin_type FROM products WHERE id = ${it.productId} FOR UPDATE`,
        );
        const prod = locked.rows[0] as { id: number; quantity: number; origin_type?: string | null } | undefined;
        if (!prod) continue;
        const tracksStock = productTracksInventoryStock(prod);
        const needed = Math.max(1, it.quantity);
        const beforeQty = prod.quantity;
        const newQty = tracksStock ? Math.max(0, beforeQty - needed) : beforeQty;
        await tx.update(productsTable).set({
          quantity: newQty,
          status: tracksStock
            ? newQty > 0
              ? "in_stock"
              : "sold"
            : prod.origin_type === "bill_only"
              ? "bill_only"
              : beforeQty > 0
                ? "in_stock"
                : "sold",
        }).where(eq(productsTable.id, it.productId));
        if (tracksStock) {
          await insertStockMovement(tx, {
            movementType: "exchange_replacement",
            entityType: "exchange",
            entityId: id,
            productId: it.productId,
            quantityDelta: -needed,
            quantityBefore: beforeQty,
            quantityAfter: newQty,
            userId: sessionUser.id,
            userName: sessionUser.name ?? null,
          });
        }
      }

      const exchangeNumber = await allocateExchangeNumber(tx);
      const confirmDate = new Date().toISOString().split("T")[0];
      const [updatedExchange] = await tx.update(exchangesTable).set({
        exchangeNumber,
        status: "confirmed",
        confirmedBy: sessionUser.id ?? null,
        exchangeDate: confirmDate,
      }).where(eq(exchangesTable.id, id)).returning();

      const [customer] = await tx.select().from(customersTable).where(eq(customersTable.id, exchangeRow.customerId));
      if (!updatedExchange) throw new DomainError("NOT_FOUND");
      const itemDesc = replacement.map((it) => it.description ?? "Replacement item").join("  |  ");
      const totalGst = roundMoney(replacement.reduce((sum, it) => sum + parseMoney(it.gstAmount), 0));

      await tx.insert(historicalBillsTable).values({
        billNumber: exchangeNumber,
        customerName: customer?.name ?? "Unknown",
        customerMobile: customer?.mobile ?? null,
        billDate: exchangeRow.exchangeDate,
        year: parseInt(String(exchangeRow.exchangeDate).split("-")[0], 10),
        item: itemDesc || "Exchange replacement",
        weight: (() => {
          const w = replacement.reduce((sum, it) => sum + parseFloat(String(it.weight ?? 0)), 0);
          return w ? String(w) : null;
        })(),
        gstAmount: String(totalGst),
        finalAmount: String(exchangeRow.replacementValue),
        notes: `Exchange from sale #${exchangeRow.originalSaleId}. Original value used: ${exchangeRow.originalValueUsed}. Direction: ${exchangeRow.differenceDirection}.`,
        importSource: `exchange:${id}`,
        uploadedBy: sessionUser.id ?? undefined,
      });

      await insertAuditLog(
        tx,
        sessionUser.id,
        sessionUser.name ?? null,
        "exchange_confirmed",
        "exchange",
        id,
        {
          exchangeNumber,
          originalSaleId: exchangeRow.originalSaleId,
          returnedCount: returned.length,
          replacementCount: replacement.length,
        },
      );

      return updatedExchange;
    });

    res.json(await enrichExchange(confirmed));
  } catch (err) {
    const resolved = resolveExchangeConfirmError(err);
    if (resolved) {
      res.status(resolved.status).json({ error: resolved.error });
      return;
    }
    logger.error({ err }, "Confirm exchange error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/sales/:id/exchange-eligibility", requireManagement, async (req, res) => {
  try {
    const saleId = parseInt(req.params.id as string, 10);
    if (!Number.isFinite(saleId) || saleId <= 0) {
      res.status(400).json({ error: "Invalid sale ID" });
      return;
    }
    const [sale] = await db.select().from(salesTable).where(eq(salesTable.id, saleId));
    if (!sale) { res.status(404).json({ error: "Sale not found" }); return; }
    if (sale.status === "voided" || sale.voidedAt) {
      res.status(400).json({ error: "Sale is voided" });
      return;
    }

    const [product] = await db.select().from(productsTable).where(eq(productsTable.id, sale.productId));
    const extras = await db.execute(sql`
      SELECT payment_method, metal_rate, metal_value, making_charge_amount,
             making_charge_type, making_charge_value, gst_amount
      FROM sales WHERE id = ${saleId}
    `);
    const items = await getSaleItems(sale, product, extras.rows[0]);

    const exchangedRows = await db.execute(sql`
      SELECT eri.original_sale_item_id, eri.product_id, e.original_sale_id
      FROM exchange_returned_items eri
      INNER JOIN exchanges e ON e.id = eri.exchange_id
      WHERE e.status = 'confirmed' AND e.original_sale_id = ${saleId} AND e.owner_exception_used = false
    `);

    const exchangedKeys = new Set(
      (exchangedRows.rows as Array<{ original_sale_item_id: number | null; product_id: number }>).map((r) =>
        r.original_sale_item_id ? `item:${r.original_sale_item_id}` : `product:${r.product_id}`,
      ),
    );

    const today = new Date().toISOString().split("T")[0];
    const daysSinceSale = calendarDaysBetween(String(sale.saleDate), today);
    const withinWindow = isWithinExchangeWindow(String(sale.saleDate), today);

    const extraRow = (extras.rows[0] ?? {}) as { metal_rate?: string };
    res.json({
      saleId,
      saleDate: sale.saleDate,
      customerId: sale.customerId,
      metalRate: extraRow.metal_rate ?? null,
      withinWindow,
      daysSinceSale,
      daysRemaining: Math.max(0, 7 - daysSinceSale),
      items: items.map((it) => {
        const key = it.id ? `item:${it.id}` : `product:${it.productId}`;
        return {
          ...it,
          alreadyExchanged: exchangedKeys.has(key),
          suggestedExchangeValue: parseMoney(it.lineTotal ?? sale.totalAmount),
        };
      }),
    });
  } catch (err) {
    logger.error({ err }, "Exchange eligibility error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
