import { Router } from "express";
import {
  db,
  purchasesTable,
  purchaseItemsTable,
  purchasePaymentsTable,
  productsTable,
  materialStockLotsTable,
} from "@workspace/db";
import { appendProductImageUrls, listProductImages } from "../lib/productImages";
import { eq, desc, and, or, ilike, gte, lte, sql, inArray, sum } from "drizzle-orm";
import { requireRole, requireStaff } from "../middlewares/auth";
import { logger } from "../lib/logger";
import { DomainError, resolvePurchaseCreateError, resolvePurchasePaymentError } from "../lib/safeErrors";
import {
  defaultBarcodeForId,
  normalizeBarcode,
  parseWeight,
  statusFromQuantity,
} from "../lib/productHelpers";
import {
  allocateMaterialLotCode,
  allocateProductDisplayCode,
  allocatePurchaseNumber,
  allocatedNumberBlockedByExistingBooks,
  getJewelleryItemType,
  lineMetalForClassification,
  normalizeInvoiceBook,
  resolveInvoiceBook,
  validateMetalPurity,
  type InvoiceBook,
  type ProductMetal,
} from "@workspace/jewellery-items";
import { createPostgresBusinessRefCounterAdapter } from "../lib/businessRefCounter";

async function allocatePurchaseNumberSafe(
  refCounter: ReturnType<typeof createPostgresBusinessRefCounterAdapter>,
  tx: { execute: (q: any) => Promise<{ rows: unknown[] }> },
  purchaseBook: InvoiceBook,
): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const purchaseNumber = await allocatePurchaseNumber(refCounter, purchaseBook);
    const existing = await tx.execute(sql`
      SELECT purchase_book FROM purchases
      WHERE purchase_number = ${purchaseNumber}
        AND TRIM(purchase_number) <> ''
    `);
    const books = existing.rows.map((r) => (r as { purchase_book?: string | null }).purchase_book);
    if (!allocatedNumberBlockedByExistingBooks(purchaseBook, books)) {
      return purchaseNumber;
    }
  }
  throw new DomainError(
    "PURCHASE_NUMBER_EXHAUSTED",
    "Could not allocate a unique purchase number for this book",
  );
}
import { computeTotalMaterialConsumption, weightToDbString } from "../lib/weightMath";
import { insertAuditLog } from "../lib/auditLog";
import { insertStockMovement } from "../lib/stockLedger";
import { insertMaterialLotMovement } from "../lib/materialLedger";
import { derivePaymentState } from "../lib/saleCalculation";
import {
  assertSubmittedMoney,
  computePurchaseLineItem,
  computePurchaseTotals,
  roundMoney,
  type ComputedPurchaseLine,
} from "../lib/purchaseCalculation";

const router = Router();

type PurchaseStatus = "pending" | "partial" | "completed";
type IntakeType = "material" | "melt" | "finished" | "restock";

const INTAKE_TYPES: IntakeType[] = ["material", "melt", "finished", "restock"];

function paymentStatus(total: number, paid: number): PurchaseStatus {
  const remaining = total - paid;
  if (remaining <= 0) return "completed";
  if (paid > 0) return "partial";
  return "pending";
}

function normalizeIntakeType(value: unknown): IntakeType {
  const s = String(value ?? "material").toLowerCase();
  return INTAKE_TYPES.includes(s as IntakeType) ? (s as IntakeType) : "material";
}

/** Explicit gold/silver only — never invents Gold for missing/invalid values. */
function resolveMetal(value: unknown): ProductMetal | null {
  return normalizeInvoiceBook(value);
}

function materialNameFromLine(
  description: string | null | undefined,
  itemTypeKey: string | null | undefined,
  fallback: string,
): string {
  const desc = description?.trim();
  if (desc) return desc;
  const master = getJewelleryItemType(itemTypeKey);
  if (master) return master.en;
  return fallback;
}

async function enrichPurchase(p: typeof purchasesTable.$inferSelect) {
  const items = await db
    .select({
      id: purchaseItemsTable.id,
      purchaseId: purchaseItemsTable.purchaseId,
      productId: purchaseItemsTable.productId,
      intakeType: purchaseItemsTable.intakeType,
      itemTypeKey: purchaseItemsTable.itemTypeKey,
      pcs: purchaseItemsTable.pcs,
      grossWeight: purchaseItemsTable.grossWeight,
      netWeight: purchaseItemsTable.netWeight,
      purity: purchaseItemsTable.purity,
      metalType: purchaseItemsTable.metalType,
      metalRate: purchaseItemsTable.metalRate,
      metalValue: purchaseItemsTable.metalValue,
      makingChargeType: purchaseItemsTable.makingChargeType,
      makingChargeValue: purchaseItemsTable.makingChargeValue,
      makingChargeAmount: purchaseItemsTable.makingChargeAmount,
      gstAmount: purchaseItemsTable.gstAmount,
      lineTotal: purchaseItemsTable.lineTotal,
      description: purchaseItemsTable.description,
      productName: productsTable.name,
      productItemTypeKey: productsTable.itemTypeKey,
      productBarcode: productsTable.barcode,
      productDisplayCode: productsTable.displayCode,
      productCategory: productsTable.category,
      materialLotId: materialStockLotsTable.id,
      materialLotStatus: materialStockLotsTable.status,
      materialLotName: materialStockLotsTable.materialName,
      materialLotCode: materialStockLotsTable.lotCode,
    })
    .from(purchaseItemsTable)
    .leftJoin(productsTable, eq(purchaseItemsTable.productId, productsTable.id))
    .leftJoin(materialStockLotsTable, eq(materialStockLotsTable.purchaseItemId, purchaseItemsTable.id))
    .where(eq(purchaseItemsTable.purchaseId, p.id));

  let recordedByName: string | null = null;
  if (p.recordedBy) {
    const userRes = await db.execute(sql`SELECT name FROM users WHERE id = ${p.recordedBy}`);
    recordedByName = (userRes.rows[0] as { name?: string } | undefined)?.name ?? null;
  }

  const productIds = [
    ...new Set(items.map((it) => it.productId).filter((id): id is number => id != null && id > 0)),
  ];
  const imagesByProduct = new Map<number, Awaited<ReturnType<typeof listProductImages>>>();
  await Promise.all(
    productIds.map(async (pid) => {
      imagesByProduct.set(pid, await listProductImages(pid));
    }),
  );

  return {
    ...p,
    supplier_name: p.supplierName,
    supplier_mobile: p.supplierMobile,
    supplier_address: p.supplierAddress,
    supplier_city: p.supplierCity,
    bill_number: p.billNumber,
    purchase_number: p.purchaseNumber,
    purchase_book: p.purchaseBook ?? null,
    purchaseBook: p.purchaseBook ?? null,
    purchase_date: p.purchaseDate,
    total_amount: p.totalAmount,
    gst_amount: p.gstAmount,
    amount_paid: p.amountPaid,
    remaining_amount: p.remainingAmount,
    payment_method: p.paymentMethod,
    document_url: p.documentUrl,
    recorded_by: p.recordedBy,
    recordedByName,
    items: items.map((it) => ({
      ...it,
      intake_type: it.intakeType,
      item_type_key: it.itemTypeKey ?? it.productItemTypeKey,
      product_id: it.productId,
      product_barcode: it.productBarcode,
      product_display_code: it.productDisplayCode,
      material_lot_id: it.materialLotId,
      material_lot_status: it.materialLotStatus,
      material_lot_name: it.materialLotName,
      material_lot_code: it.materialLotCode,
      productImages: it.productId != null ? (imagesByProduct.get(it.productId) ?? []) : [],
    })),
  };
}

router.get("/purchases", requireStaff, async (req, res) => {
  try {
    const { q, status, dateFrom, dateTo } = req.query as Record<string, string>;
    let query = db.select().from(purchasesTable).$dynamic();
    const conditions = [];

    if (q?.trim()) {
      const term = `%${q.trim()}%`;
      conditions.push(or(
        ilike(purchasesTable.supplierName, term),
        ilike(purchasesTable.supplierMobile, term),
        ilike(purchasesTable.billNumber, term),
        ilike(purchasesTable.purchaseNumber, term),
        ilike(purchasesTable.purchaseBook, term),
      ));
    }
    if (status && ["pending", "partial", "completed"].includes(status)) {
      conditions.push(eq(purchasesTable.status, status));
    }
    if (dateFrom) conditions.push(gte(purchasesTable.purchaseDate, dateFrom));
    if (dateTo) conditions.push(lte(purchasesTable.purchaseDate, dateTo));
    if (conditions.length) query = query.where(and(...conditions));

    const rows = await query.orderBy(desc(purchasesTable.purchaseDate), desc(purchasesTable.createdAt));

    const summaryById = new Map<number, string[]>();
    if (rows.length) {
      const itemRows = await db
        .select({
          purchaseId: purchaseItemsTable.purchaseId,
          intakeType: purchaseItemsTable.intakeType,
        })
        .from(purchaseItemsTable)
        .where(inArray(purchaseItemsTable.purchaseId, rows.map((r) => r.id)));
      for (const row of itemRows) {
        const list = summaryById.get(row.purchaseId) ?? [];
        if (row.intakeType && !list.includes(row.intakeType)) list.push(row.intakeType);
        summaryById.set(row.purchaseId, list);
      }
    }

    res.json(rows.map((p) => ({
      ...p,
      supplier_name: p.supplierName,
      bill_number: p.billNumber,
      purchase_number: p.purchaseNumber,
      purchaseNumber: p.purchaseNumber,
      purchase_book: p.purchaseBook ?? null,
      purchaseBook: p.purchaseBook ?? null,
      purchase_date: p.purchaseDate,
      total_amount: p.totalAmount,
      amount_paid: p.amountPaid,
      remaining_amount: p.remainingAmount,
      intake_types: summaryById.get(p.id) ?? [],
    })));
  } catch (err) {
    logger.error({ err }, "List purchases error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/purchases/:id", requireStaff, async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    if (Number.isNaN(id)) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }
    const [purchase] = await db.select().from(purchasesTable).where(eq(purchasesTable.id, id));
    if (!purchase) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.json(await enrichPurchase(purchase));
  } catch (err) {
    logger.error({ err }, "Get purchase error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/purchases", requireRole("owner", "manager", "worker"), async (req, res) => {
  try {
    const {
      billNumber, purchaseDate, supplierName, supplierMobile, supplierAddress, supplierCity,
      totalAmount, gstAmount, amountPaid, paymentMethod, notes, documentUrl, items,
    } = req.body;

    if (!supplierName?.trim() || !purchaseDate) {
      res.status(400).json({ error: "Supplier name and purchase date are required" });
      return;
    }

    const lineItems: any[] = Array.isArray(items) ? items : [];
    if (lineItems.length === 0) {
      res.status(400).json({ error: "At least one purchase item is required" });
      return;
    }

    const recordedBy = req.session.user?.id ?? null;
    // Supplier bill is optional — never invent a PUR-/timestamp fallback.
    const supplierBillNumber = String(billNumber ?? "").trim() || null;

    // Never invent Gold — missing/invalid metal must fail before numbering.
    const lineMetals = lineItems.map((it) =>
      lineMetalForClassification(it.metalType ?? it.metal_type),
    );
    const bookResult = resolveInvoiceBook({
      explicitBook: req.body.purchaseBook ?? req.body.purchase_book ?? req.body.invoiceBook ?? req.body.invoice_book,
      lineMetals,
    });
    if (!bookResult.ok) {
      res.status(400).json({ error: bookResult.message, code: bookResult.code });
      return;
    }
    const purchaseBook: InvoiceBook = bookResult.book;

    // Pre-validate all lines before transaction.
    for (const it of lineItems) {
      const intake = normalizeIntakeType(it.intakeType ?? it.intake_type);
      const metal = resolveMetal(it.metalType ?? it.metal_type);
      if (!metal) {
        res.status(400).json({
          error:
            "Each line item must have an explicit Gold or Silver metal (missing or invalid metal is not allowed)",
          code: "INVOICE_BOOK_UNKNOWN_METAL",
        });
        return;
      }
      if (metal !== purchaseBook) {
        res.status(400).json({
          error: `Line metal (${metal}) does not match ${purchaseBook} purchase book`,
          code: "INVOICE_BOOK_METAL_MISMATCH",
        });
        return;
      }
      const purityRaw = String(it.purity ?? it.newProduct?.purity ?? "").trim();
      if (!purityRaw) {
        res.status(400).json({ error: "Purity is required for each purchase item" });
        return;
      }
      const purityCheck = validateMetalPurity(metal, purityRaw);
      if (!purityCheck.valid) {
        res.status(400).json({ error: purityCheck.error ?? "Invalid purity for metal" });
        return;
      }
      it._normalizedPurity = purityCheck.normalized ?? purityRaw;
      it._intake = intake;

      if (intake === "restock") {
        if (!it.productId) {
          res.status(400).json({ error: "Restock requires an existing productId" });
          return;
        }
        if (it.newProduct) {
          res.status(400).json({ error: "Restock cannot include newProduct" });
          return;
        }
      } else if (intake === "finished") {
        if (!it.newProduct && !it.productId) {
          res.status(400).json({ error: "Finished for resale requires newProduct details" });
          return;
        }
      } else {
        if (it.productId || it.newProduct) {
          res.status(400).json({ error: `${intake} intake cannot create or link retail products` });
          return;
        }
      }
    }

    const computedLines: ComputedPurchaseLine[] = [];
    const pricingErrors: string[] = [];

    for (const it of lineItems) {
      const intake = it._intake as IntakeType;
      let netWeight = it.netWeight ?? it.net_weight;
      if (
        intake === "finished" &&
        (netWeight == null || String(netWeight).trim() === "")
      ) {
        netWeight = it.newProduct?.weight ?? it.newProduct?.netWeight;
      }
      const grossWeight =
        it.grossWeight ??
        it.gross_weight ??
        it.newProduct?.gross_weight ??
        it.newProduct?.grossWeight;

      const computed = computePurchaseLineItem({
        intakeType: intake,
        pcs: it.pcs,
        netWeight,
        grossWeight,
        metalRate: it.metalRate ?? it.metal_rate,
        makingChargeType: it.makingChargeType ?? it.making_charge_type,
        makingChargeValue: it.makingChargeValue ?? it.making_charge_value,
        gstPercent: it.gstPercent ?? it.gst_percent,
      });

      if (!computed.valid) {
        pricingErrors.push("Invalid net weight or pricing for a purchase item");
      }

      for (const [label, submitted, value] of [
        ["metalValue", it.metalValue ?? it.metal_value, computed.metalValue],
        ["makingChargeAmount", it.makingChargeAmount ?? it.making_charge_amount, computed.makingChargeAmount],
        ["gstAmount", it.gstAmount ?? it.gst_amount, computed.gstAmount],
        ["lineTotal", it.lineTotal ?? it.line_total, computed.lineTotal],
      ] as const) {
        const err = assertSubmittedMoney(label, submitted, value);
        if (err) pricingErrors.push(err);
      }

      it._computed = computed;
      computedLines.push(computed);
    }

    if (pricingErrors.length > 0) {
      res.status(400).json({ error: pricingErrors[0] });
      return;
    }

    const { serverTotal, serverGst } = computePurchaseTotals(computedLines);
    if (serverTotal <= 0) {
      res.status(400).json({ error: "Total amount must be greater than zero" });
      return;
    }

    const totalErr = assertSubmittedMoney("totalAmount", totalAmount, serverTotal);
    if (totalErr) {
      res.status(400).json({ error: totalErr });
      return;
    }

    const gstErr = assertSubmittedMoney("gstAmount", gstAmount, serverGst);
    if (gstErr) {
      res.status(400).json({ error: gstErr });
      return;
    }

    const rawPaid = parseFloat(String(amountPaid ?? 0));
    if (amountPaid != null && amountPaid !== "" && !Number.isFinite(rawPaid)) {
      res.status(400).json({ error: "Invalid payment amount" });
      return;
    }
    if (Number.isFinite(rawPaid) && rawPaid < 0) {
      res.status(400).json({ error: "Payment amount cannot be negative" });
      return;
    }

    let paymentState;
    try {
      paymentState = derivePaymentState(
        serverTotal,
        Number.isFinite(rawPaid) ? rawPaid : 0,
      );
    } catch (payErr) {
      res.status(400).json({
        error: payErr instanceof Error ? payErr.message : "Invalid payment amount",
      });
      return;
    }

    const paid = paymentState.advancePaid;
    const remaining = paymentState.remainingAmount;
    const status = paymentState.status;

    const purchase = await db.transaction(async (tx) => {
      for (const it of lineItems) {
        if (it._intake === "restock" || it._intake === "finished") {
          const pid = it._intake === "restock" ? it.productId : null;
          if (pid) {
            const locked = await tx.execute(
              sql`SELECT id FROM products WHERE id = ${pid as number} FOR UPDATE`,
            );
            if (!locked.rows[0]) throw new DomainError("PRODUCT_NOT_FOUND", `Product ${pid} not found`);
          }
        }
      }

      const refCounter = createPostgresBusinessRefCounterAdapter(tx);
      const purchaseNumber = await allocatePurchaseNumberSafe(refCounter, tx, purchaseBook);

      const [created] = await tx.insert(purchasesTable).values({
        billNumber: supplierBillNumber,
        purchaseNumber,
        purchaseBook,
        purchaseDate,
        supplierName: supplierName.trim(),
        supplierMobile: supplierMobile?.trim() || null,
        supplierAddress: supplierAddress?.trim() || null,
        supplierCity: supplierCity?.trim() || null,
        totalAmount: String(serverTotal),
        gstAmount: String(serverGst),
        amountPaid: String(paid),
        remainingAmount: String(remaining),
        status,
        paymentMethod: paymentMethod || "cash",
        notes: notes?.trim() || null,
        documentUrl: documentUrl || null,
        recordedBy,
      }).returning();

      const stockAdds = new Map<number, number>();

      for (const it of lineItems) {
        const intake = it._intake as IntakeType;
        const computed = it._computed as ComputedPurchaseLine;
        const pcs = computed.pcs;
        const metal = resolveMetal(it.metalType ?? it.metal_type);
        if (!metal) {
          throw new DomainError(
            "INVOICE_BOOK_UNKNOWN_METAL",
            "Each line item must have an explicit Gold or Silver metal (missing or invalid metal is not allowed)",
          );
        }
        if (metal !== purchaseBook) {
          throw new DomainError(
            "INVOICE_BOOK_METAL_MISMATCH",
            `Line metal (${metal}) does not match ${purchaseBook} purchase book`,
          );
        }
        const purity = it._normalizedPurity as string;
        const itemTypeKey = (it.itemTypeKey ?? it.item_type_key ?? it.newProduct?.item_type_key)?.trim() || null;
        if (itemTypeKey && !getJewelleryItemType(itemTypeKey)) {
          throw new Error("Unknown item type key");
        }

        let productId: number | null = null;

        if (intake === "finished") {
          const np = it.newProduct ?? {};
          const netWeight = parseWeight(it.netWeight ?? np.weight ?? np.netWeight);
          if (netWeight == null || netWeight <= 0) {
            throw new Error("Net weight must be greater than zero for finished items");
          }
          const grossWeight = it.grossWeight != null ? parseWeight(it.grossWeight) : parseWeight(np.gross_weight);
          const master = getJewelleryItemType(itemTypeKey);
          const productName = np.name?.trim() || it.description?.trim() || master?.en || "";
          if (!productName || !np.category) {
            throw new Error("Finished item requires name and category");
          }

          const { displayCode } = await allocateProductDisplayCode(refCounter, {
            itemTypeKey,
            metalType: metal,
            legacyCategory: np.category,
          });

          const [product] = await tx.insert(productsTable).values({
            name: productName,
            itemTypeKey,
            category: np.category,
            displayCode,
            weight: String(netWeight),
            purity,
            quantity: 0,
            notes: np.notes?.trim() || null,
            metalType: metal,
            grossWeight: grossWeight != null ? String(grossWeight) : null,
            makingCharge: np.making_charge != null ? String(np.making_charge) : "0",
            makingChargeType: np.making_charge_type === "percentage" ? "percentage" : "fixed",
            status: "sold",
          }).returning();

          let assignedBarcode = normalizeBarcode(np.barcode ?? "");
          if (assignedBarcode) {
            const taken = await tx.select({ id: productsTable.id })
              .from(productsTable)
              .where(eq(productsTable.barcode, assignedBarcode))
              .limit(1);
            if (taken.length) throw new Error(`Barcode "${assignedBarcode}" is already assigned`);
          } else {
            assignedBarcode = defaultBarcodeForId(product.id);
          }
          await tx.update(productsTable).set({ barcode: assignedBarcode }).where(eq(productsTable.id, product.id));
          productId = product.id;
          stockAdds.set(productId, (stockAdds.get(productId) ?? 0) + pcs);

          const imageUrls: string[] = Array.isArray(it.imageUrls)
            ? it.imageUrls
            : Array.isArray(it.image_urls)
              ? it.image_urls
              : [];
          await appendProductImageUrls(tx, product.id, imageUrls);
        } else if (intake === "restock") {
          productId = it.productId as number;
          stockAdds.set(productId, (stockAdds.get(productId) ?? 0) + pcs);
          // Optional photos for an existing SKU — never create a new product; skip duplicate URLs.
          const imageUrls: string[] = Array.isArray(it.imageUrls)
            ? it.imageUrls
            : Array.isArray(it.image_urls)
              ? it.image_urls
              : [];
          await appendProductImageUrls(tx, productId, imageUrls);
        }

        const [purchaseItem] = await tx.insert(purchaseItemsTable).values({
          purchaseId: created.id,
          productId: productId ?? undefined,
          intakeType: intake,
          itemTypeKey,
          pcs,
          grossWeight: it.grossWeight != null ? String(it.grossWeight) : null,
          netWeight: it.netWeight != null ? String(it.netWeight) : null,
          purity,
          metalType: metal,
          metalRate: it.metalRate != null ? String(it.metalRate) : null,
          metalValue: String(computed.metalValue),
          makingChargeType: it.makingChargeType === "percentage" ? "percentage" : "fixed",
          makingChargeValue: it.makingChargeValue != null ? String(it.makingChargeValue) : null,
          makingChargeAmount: String(computed.makingChargeAmount),
          gstAmount: String(computed.gstAmount),
          lineTotal: String(computed.lineTotal),
          description: it.description?.trim() || null,
        }).returning();

        if (intake === "material" || intake === "melt") {
          const lotName = materialNameFromLine(
            it.description,
            itemTypeKey,
            intake === "melt" ? "Melt/Rework Material" : "Purchased Material",
          );
          const lotNet = parseWeight(it.netWeight);
          const lotNetStr = lotNet != null ? String(lotNet) : null;
          const totalLotWeight =
            lotNet != null ? computeTotalMaterialConsumption(lotNet, pcs) : null;
          const totalLotWeightStr =
            totalLotWeight != null && Number.isFinite(totalLotWeight)
              ? weightToDbString(totalLotWeight)
              : "0";
          const { lotCode } = await allocateMaterialLotCode(refCounter, { purchaseNumber });

          const [materialLot] = await tx.insert(materialStockLotsTable).values({
            purchaseId: created.id,
            purchaseItemId: purchaseItem.id,
            materialName: lotName,
            itemTypeKey,
            metalType: metal,
            purity,
            grossWeight: it.grossWeight != null ? String(it.grossWeight) : null,
            netWeight: lotNetStr,
            pcs,
            costBasis: String(computed.lineTotal),
            lotOrigin: "purchase",
            lotCode,
            remainingNetWeight: totalLotWeightStr,
            originalNetWeight: totalLotWeightStr,
            status: "available",
          }).returning();
          const totalWeight = parseFloat(totalLotWeightStr);
          await insertMaterialLotMovement(tx, {
            movementType: "purchase_material",
            entityType: "purchase",
            entityId: created.id,
            materialLotId: materialLot.id,
            weightDelta: totalWeight,
            weightBefore: 0,
            weightAfter: totalWeight,
            pcsDelta: pcs,
            reference: purchaseNumber,
            userId: recordedBy,
            userName: req.session.user?.name ?? null,
          });
        }
      }

      for (const [productId, addQty] of stockAdds) {
        const locked = await tx.execute(
          sql`SELECT id, quantity FROM products WHERE id = ${productId} FOR UPDATE`,
        );
        const row = locked.rows[0] as { id: number; quantity: number } | undefined;
        if (!row) throw new DomainError("PRODUCT_NOT_FOUND", `Product ${productId} not found`);
        const beforeQty = row.quantity;
        const newQty = beforeQty + addQty;
        await tx.execute(sql`
          UPDATE products
          SET quantity = ${newQty},
              status = ${statusFromQuantity(newQty)},
              original_stocked_quantity = GREATEST(original_stocked_quantity, 0) + ${addQty},
              updated_at = NOW()
          WHERE id = ${productId}
        `);
        await insertStockMovement(tx, {
          movementType: "purchase_restock",
          entityType: "purchase",
          entityId: created.id,
          productId,
          quantityDelta: addQty,
          quantityBefore: beforeQty,
          quantityAfter: newQty,
          reference: purchaseNumber,
          userId: recordedBy,
          userName: req.session.user?.name ?? null,
        });
      }

      await insertAuditLog(
        tx,
        recordedBy,
        req.session.user?.name ?? null,
        "purchase_created",
        "purchase",
        created.id,
        {
          purchaseNumber,
          billNumber: supplierBillNumber,
          totalAmount: String(serverTotal),
          itemCount: lineItems.length,
        },
      );

      if (paid > 0) {
        await tx.insert(purchasePaymentsTable).values({
          purchaseId: created.id,
          amount: String(paid),
          paymentDate: purchaseDate,
          notes: "Initial payment",
        });
      }

      return created;
    });

    res.status(201).json(await enrichPurchase(purchase));
  } catch (err) {
    const resolved = resolvePurchaseCreateError(err);
    if (resolved) {
      res.status(resolved.status).json({ error: resolved.error });
      return;
    }
    logger.error({ err }, "Create purchase error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.patch("/purchases/:id", requireRole("owner", "manager"), async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    if (Number.isNaN(id)) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }
    const [existing] = await db.select().from(purchasesTable).where(eq(purchasesTable.id, id));
    if (!existing) {
      res.status(404).json({ error: "Not found" });
      return;
    }

    const { supplierName, supplierMobile, supplierAddress, supplierCity, notes, documentUrl } = req.body;
    const updateData: Partial<typeof purchasesTable.$inferInsert> = {};

    if (supplierName !== undefined) updateData.supplierName = String(supplierName).trim();
    if (supplierMobile !== undefined) updateData.supplierMobile = supplierMobile?.trim() || null;
    if (supplierAddress !== undefined) updateData.supplierAddress = supplierAddress?.trim() || null;
    if (supplierCity !== undefined) updateData.supplierCity = supplierCity?.trim() || null;
    if (notes !== undefined) updateData.notes = notes?.trim() || null;
    if (documentUrl !== undefined) updateData.documentUrl = documentUrl || null;

    if (Object.keys(updateData).length === 0) {
      res.status(400).json({ error: "Nothing to update" });
      return;
    }

    const [updated] = await db.update(purchasesTable).set(updateData).where(eq(purchasesTable.id, id)).returning();
    res.json(await enrichPurchase(updated));
  } catch (err) {
    logger.error({ err }, "Update purchase error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/purchases/:id/payments", requireStaff, async (req, res) => {
  try {
    const purchaseId = parseInt(req.params.id as string);
    const payments = await db.select().from(purchasePaymentsTable)
      .where(eq(purchasePaymentsTable.purchaseId, purchaseId))
      .orderBy(desc(purchasePaymentsTable.createdAt));
    res.json(payments);
  } catch (err) {
    logger.error({ err }, "Get purchase payments error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/purchases/:id/payments", requireRole("owner", "manager", "worker"), async (req, res) => {
  try {
    const purchaseId = parseInt(req.params.id as string, 10);
    if (!Number.isFinite(purchaseId) || purchaseId <= 0) {
      res.status(400).json({ error: "Invalid purchase ID" });
      return;
    }
    const { amount, paymentDate, notes } = req.body;
    const payAmount = parseFloat(String(amount));
    if (!Number.isFinite(payAmount) || payAmount <= 0) {
      res.status(400).json({ error: "Payment amount must be greater than zero" });
      return;
    }
    const roundedAmount = roundMoney(payAmount);
    const payDate = paymentDate || new Date().toISOString().split("T")[0];

    const payment = await db.transaction(async (tx) => {
      const locked = await tx.execute(
        sql`SELECT id, total_amount FROM purchases WHERE id = ${purchaseId} FOR UPDATE`,
      );
      const purchaseRow = locked.rows[0] as { id: number; total_amount: string } | undefined;
      if (!purchaseRow) {
        throw new DomainError("NOT_FOUND");
      }

      const [paidRow] = await tx
        .select({ total: sum(purchasePaymentsTable.amount) })
        .from(purchasePaymentsTable)
        .where(eq(purchasePaymentsTable.purchaseId, purchaseId));
      const currentPaid = roundMoney(parseFloat(String(paidRow?.total ?? 0)));
      const total = roundMoney(parseFloat(String(purchaseRow.total_amount)));
      const remaining = roundMoney(Math.max(0, total - currentPaid));

      if (roundedAmount > remaining) {
        throw new DomainError("OVERPAYMENT");
      }

      const [createdPayment] = await tx.insert(purchasePaymentsTable).values({
        purchaseId,
        amount: String(roundedAmount),
        paymentDate: payDate,
        notes: notes?.trim() || null,
      }).returning();

      const newPaid = roundMoney(currentPaid + roundedAmount);
      const newRemaining = roundMoney(Math.max(0, total - newPaid));
      await tx.update(purchasesTable).set({
        amountPaid: String(newPaid),
        remainingAmount: String(newRemaining),
        status: paymentStatus(total, newPaid),
      }).where(eq(purchasesTable.id, purchaseId));

      return createdPayment;
    });

    res.status(201).json(payment);
  } catch (err) {
    const resolved = resolvePurchasePaymentError(err);
    if (resolved) {
      res.status(resolved.status).json({ error: resolved.error });
      return;
    }
    logger.error({ err }, "Add purchase payment error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
