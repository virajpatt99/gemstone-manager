import { Router } from "express";
import { db, historicalBillsTable, salesTable } from "@workspace/db";
import { eq, ilike, and, gte, lte, sql, or, isNull, inArray } from "drizzle-orm";
import { requireAuth, requireRole } from "../middlewares/auth";
import { logger } from "../lib/logger";
import { resolveUploadClientError } from "../lib/safeErrors";
import multer from "multer";
import * as XLSX from "xlsx";
import { randomUUID } from "crypto";
import { objectStorageClient } from "../lib/objectStorage";
import {
  uploadBillFile,
  ensureStorageBuckets,
  assertStorageAvailableForUpload,
  isProductionEnvironment,
  isSupabaseStorageConfigured,
  createSignedStorageUrl,
  deleteFromStorage,
} from "../lib/storageService";
import {
  isLegacyLocalUploadUrl,
  isLegacyReplitObjectUrl,
  resolveBillStorageLocation,
} from "../lib/storageRefs";
import { isSaleLinkedHistoricalBill, saleIdFromHistoricalBillImportSource } from "../lib/historicalBillGuards";
import { mapHistoricalExcelHeaders, matchHistoricalScan, planScanNameBackfill } from "../lib/historicalBillScanMatch";
import { assessHistoricalBillFileUrlPatch, consumeBillScanUploadGrant, issueBillScanUploadGrant } from "../lib/historicalBillFileUrl";
import { insertAuditLog } from "../lib/auditLog";

type LinkedSaleFields = {
  linkedSaleId: number | null;
  linkedSaleStatus: string | null;
  linkedSaleVoided: boolean;
  linkedSaleInvoiceNumber: string | null;
  linkedSaleInvoiceBook: string | null;
};

/** Attach live sale status for sale-linked historical bills (import_source = sale:{id}). */
async function linkedSaleFieldsForBills(
  bills: Array<{ importSource?: string | null }>,
): Promise<LinkedSaleFields[]> {
  const saleIds = [
    ...new Set(
      bills
        .map((b) => saleIdFromHistoricalBillImportSource(b))
        .filter((id): id is number => id != null && id > 0),
    ),
  ];
  const statusById = new Map<
    number,
    {
      status: string;
      voidedAt: Date | null;
      invoiceNumber: string | null;
      invoiceBook: string | null;
    }
  >();
  if (saleIds.length > 0) {
    const rows = await db
      .select({
        id: salesTable.id,
        status: salesTable.status,
        voidedAt: salesTable.voidedAt,
        invoiceNumber: salesTable.invoiceNumber,
        invoiceBook: salesTable.invoiceBook,
      })
      .from(salesTable)
      .where(inArray(salesTable.id, saleIds));
    for (const row of rows) {
      statusById.set(row.id, {
        status: String(row.status),
        voidedAt: row.voidedAt ?? null,
        invoiceNumber: row.invoiceNumber != null ? String(row.invoiceNumber).trim() || null : null,
        invoiceBook: row.invoiceBook != null ? String(row.invoiceBook).trim().toLowerCase() || null : null,
      });
    }
  }
  return bills.map((b) => {
    const linkedSaleId = saleIdFromHistoricalBillImportSource(b);
    if (linkedSaleId == null) {
      return {
        linkedSaleId: null,
        linkedSaleStatus: null,
        linkedSaleVoided: false,
        linkedSaleInvoiceNumber: null,
        linkedSaleInvoiceBook: null,
      };
    }
    const sale = statusById.get(linkedSaleId);
    if (!sale) {
      return {
        linkedSaleId,
        linkedSaleStatus: null,
        linkedSaleVoided: false,
        linkedSaleInvoiceNumber: null,
        linkedSaleInvoiceBook: null,
      };
    }
    const linkedSaleVoided = sale.status === "voided" || sale.voidedAt != null;
    return {
      linkedSaleId,
      linkedSaleStatus: sale.status,
      linkedSaleVoided,
      linkedSaleInvoiceNumber: sale.invoiceNumber,
      linkedSaleInvoiceBook: sale.invoiceBook,
    };
  });
}

async function uploadToReplitStorage(buffer: Buffer, originalname: string, mimetype: string): Promise<string> {
  const privateDir = process.env.PRIVATE_OBJECT_DIR;
  if (privateDir) {
    const ext = originalname.split(".").pop() ?? "pdf";
    const objectId = randomUUID();
    const objectName = `bills/${objectId}.${ext}`;
    const parts = privateDir.replace(/^\//, "").split("/");
    const bucketName = parts[0];
    const prefix = parts.slice(1).join("/");
    const fullObjectName = prefix ? `${prefix}/${objectName}` : objectName;
    const bucket = objectStorageClient.bucket(bucketName);
    const file = bucket.file(fullObjectName);
    await file.save(buffer, { contentType: mimetype, resumable: false });
    return `/objects/${objectName}`;
  }
  // Fallback: save to local disk
  return uploadToLocalDisk(buffer, originalname);
}

async function uploadToLocalDisk(buffer: Buffer, originalname: string): Promise<string> {
  const fs = await import("fs");
  const path = await import("path");
  const ext = originalname.split(".").pop() ?? "bin";
  const filename = `${randomUUID()}.${ext}`;
  const uploadsDir = path.join(process.cwd(), "uploads", "bills");
  fs.mkdirSync(uploadsDir, { recursive: true });
  fs.writeFileSync(path.join(uploadsDir, filename), buffer);
  return `/api/uploads/bills/${filename}`;
}

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });

if (isSupabaseStorageConfigured()) {
  ensureStorageBuckets().catch((err) => logger.error({ err }, "Failed to ensure storage buckets"));
}

async function uploadBillToPersistentStorage(buffer: Buffer, originalname: string, mimetype: string): Promise<string> {
  assertStorageAvailableForUpload();
  return uploadBillFile(buffer, originalname, mimetype);
}

async function uploadBillWithEnvironmentFallback(buffer: Buffer, originalname: string, mimetype: string): Promise<string> {
  if (isProductionEnvironment() || isSupabaseStorageConfigured()) {
    return uploadBillToPersistentStorage(buffer, originalname, mimetype);
  }
  const privateDir = process.env.PRIVATE_OBJECT_DIR;
  if (privateDir) {
    return uploadToReplitStorage(buffer, originalname, mimetype);
  }
  return uploadToLocalDisk(buffer, originalname);
}

/** Remove an upload that was not referenced by a bill row. */
async function discardUnlinkedUpload(storagePath: string): Promise<void> {
  try {
    if (storagePath.startsWith("/api/uploads/bills/")) {
      const fs = await import("fs");
      const path = await import("path");
      const name = path.basename(storagePath);
      if (!name || name !== path.basename(name)) return;
      await fs.promises.unlink(path.join(process.cwd(), "uploads", "bills", name)).catch(() => undefined);
      return;
    }
    const loc = resolveBillStorageLocation(storagePath);
    if (loc) await deleteFromStorage(loc.bucket, loc.objectPath);
  } catch (err) {
    logger.error({ err }, "Failed to discard an unlinked bill upload");
  }
}

function rememberBillScanGrant(req: { session: { billScanUploadGrants?: import("../lib/historicalBillFileUrl").BillScanUploadGrant[] } }, grant: import("../lib/historicalBillFileUrl").BillScanUploadGrant) {
  const now = Date.now();
  const open = (req.session.billScanUploadGrants ?? []).filter((row) => !row.used && row.expiresAt > now);
  req.session.billScanUploadGrants = [grant, ...open.filter((row) => row.token !== grant.token)].slice(0, 20);
}

function preservedScanNote(source: { id: number; scanFileName?: string | null; notes?: string | null }): string {
  const parts = [`Scan merged from historical bill #${source.id}`];
  if (source.scanFileName) parts.push(`scan ${source.scanFileName}`);
  if (source.notes) parts.push(`source notes: ${source.notes}`);
  return parts.join("; ");
}

router.get("/bills", requireRole("owner", "manager"), async (req, res) => {
  try {
    const { customerName, customerMobile, orderId, billNumber, recordId, year, dateFrom, dateTo, q, billType, metalType } = req.query as Record<string, string>;
    let query = db.select().from(historicalBillsTable).$dynamic();
    const conditions = [];

    if (billType === "sales" || billType === "purchase") {
      conditions.push(sql`COALESCE(bill_type, 'sales') = ${billType}`);
    }
    if (metalType === "gold" || metalType === "silver") {
      conditions.push(sql`COALESCE(metal_type, 'gold') = ${metalType}`);
    }

    if (q) {
      const like = `%${q}%`;
      const qTrim = String(q).trim();
      const bookFromQuery =
        /^(gold|silver)\b/i.test(qTrim) ? qTrim.split(/[\s·]+/)[0]!.toLowerCase() : null;
      const numberFromQuery = qTrim.replace(/^(gold|silver)\s*[·\-]?\s*/i, "").trim();
      conditions.push(
        or(
          ilike(historicalBillsTable.customerName, like),
          ilike(historicalBillsTable.customerMobile, like),
          ilike(historicalBillsTable.billNumber, like),
          ilike(historicalBillsTable.recordId, like),
          ilike(historicalBillsTable.orderId, like),
          sql`EXISTS (
            SELECT 1 FROM sales s
            WHERE historical_bills.import_source = ('sale:' || s.id::text)
              AND (
                s.invoice_number ILIKE ${like}
                OR (
                  ${bookFromQuery}::text IS NOT NULL
                  AND s.invoice_book = ${bookFromQuery}
                  AND s.invoice_number ILIKE ${`%${numberFromQuery}%`}
                )
              )
          )`,
        )!
      );
    } else {
      if (customerName) conditions.push(ilike(historicalBillsTable.customerName, `%${customerName}%`));
      if (customerMobile) conditions.push(ilike(historicalBillsTable.customerMobile, `%${customerMobile}%`));
      if (orderId) conditions.push(ilike(historicalBillsTable.orderId, `%${orderId}%`));
      if (billNumber) conditions.push(ilike(historicalBillsTable.billNumber, `%${billNumber}%`));
      if (recordId) conditions.push(ilike(historicalBillsTable.recordId, `%${recordId}%`));
    }

    if (year) conditions.push(eq(historicalBillsTable.year, parseInt(year)));
    if (dateFrom) conditions.push(gte(historicalBillsTable.billDate, dateFrom));
    if (dateTo) conditions.push(lte(historicalBillsTable.billDate, dateTo));
    if (conditions.length) query = query.where(and(...conditions));

    const bills = await query.orderBy(sql`${historicalBillsTable.billDate} desc nulls last, ${historicalBillsTable.createdAt} desc`);

    if (bills.length === 0) { res.json([]); return; }

    // Enrich with raw-SQL-only columns (metal_type, bill_type) not in Drizzle schema
    const extras = await db.execute(
      sql`SELECT id, COALESCE(metal_type, 'gold') as metal_type, COALESCE(bill_type, 'sales') as bill_type
          FROM historical_bills
          WHERE id = ANY(ARRAY[${sql.join(bills.map((b) => sql`${b.id}`), sql`, `)}]::int[])`
    );
    const extrasMap: Record<number, any> = {};
    for (const row of extras.rows) extrasMap[(row as any).id] = row;
    const linked = await linkedSaleFieldsForBills(bills);
    res.json(
      bills.map((b, i) => ({
        ...b,
        ...extrasMap[b.id],
        ...linked[i],
      })),
    );
  } catch (err) {
    logger.error({ err }, "List bills error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/bills", requireRole("owner", "manager"), async (req, res) => {
  try {
    const { billNumber, recordId, orderId, customerName, customerMobile, city, billDate, year, item, quantity, weight, gstAmount, finalAmount, fileUrl, fileType, notes, billType, metalType } = req.body;
    if (fileUrl !== undefined && fileUrl !== null && String(fileUrl).trim() !== "") {
      res.status(400).json({ error: "Attach a scan from the bill page after uploading it for that bill" });
      return;
    }
    const uploadedBy = req.session.user?.id;
    const [bill] = await db.insert(historicalBillsTable).values({
      billNumber: billNumber || "N/A",
      recordId: recordId || null,
      orderId: orderId || null,
      customerName,
      customerMobile: customerMobile || null,
      city: city || null,
      billDate: billDate || null,
      year: year ? parseInt(year) : null,
      item: item || null,
      quantity: quantity ? String(quantity) : null,
      weight: weight ? String(weight) : null,
      gstAmount: gstAmount ? String(gstAmount) : null,
      finalAmount: finalAmount ? String(finalAmount) : null,
      fileUrl: null,
      fileType: fileType || null,
      notes: notes || null,
      importSource: "manual",
      uploadedBy,
    }).returning();
    const resolvedBillType = billType === "purchase" ? "purchase" : "sales";
    const resolvedMetal = metalType === "silver" ? "silver" : "gold";
    await db.execute(sql`UPDATE historical_bills SET bill_type = ${resolvedBillType}, metal_type = ${resolvedMetal} WHERE id = ${bill.id}`);
    res.status(201).json({ ...bill, bill_type: resolvedBillType, metal_type: resolvedMetal });
  } catch (err) {
    logger.error({ err }, "Create bill error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/bills/:id", requireRole("owner", "manager"), async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    const [bill] = await db.select().from(historicalBillsTable).where(eq(historicalBillsTable.id, id));
    if (!bill) { res.status(404).json({ error: "Not found" }); return; }
    const [linked] = await linkedSaleFieldsForBills([bill]);
    res.json({ ...bill, ...linked });
  } catch (err) {
    logger.error({ err }, "Get bill error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.patch("/bills/:id", requireRole("owner", "manager"), async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    const [existing] = await db.select().from(historicalBillsTable).where(eq(historicalBillsTable.id, id));
    if (!existing) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    if (isSaleLinkedHistoricalBill(existing)) {
      const sessionUser = req.session.user;
      await insertAuditLog(
        db,
        sessionUser?.id ?? null,
        sessionUser?.name ?? null,
        "historical_bill_mutation_blocked",
        "historical_bill",
        id,
        {
          action: "PATCH",
          importSource: existing.importSource,
          saleId: saleIdFromHistoricalBillImportSource(existing),
        },
      );
      res.status(409).json({
        error:
          "This bill is linked to a sale and cannot be edited here. Change the sale record instead (sale-linked historical bills are protected).",
      });
      return;
    }
    const { billNumber, recordId, orderId, customerName, customerMobile, city, billDate, year, item, quantity, weight, gstAmount, finalAmount, fileUrl, fileType, notes, uploadToken } = req.body;
    const updateData: Record<string, any> = {};
    if (billNumber !== undefined) updateData.billNumber = billNumber;
    if (recordId !== undefined) updateData.recordId = recordId;
    if (orderId !== undefined) updateData.orderId = orderId;
    if (customerName !== undefined) updateData.customerName = customerName;
    if (customerMobile !== undefined) updateData.customerMobile = customerMobile;
    if (city !== undefined) updateData.city = city;
    if (billDate !== undefined) updateData.billDate = billDate;
    if (year !== undefined) updateData.year = year ? parseInt(year) : null;
    if (item !== undefined) updateData.item = item;
    if (quantity !== undefined) updateData.quantity = quantity ? String(quantity) : null;
    if (weight !== undefined) updateData.weight = weight ? String(weight) : null;
    if (gstAmount !== undefined) updateData.gstAmount = gstAmount ? String(gstAmount) : null;
    if (finalAmount !== undefined) updateData.finalAmount = finalAmount ? String(finalAmount) : null;
    const fileDecision = assessHistoricalBillFileUrlPatch(existing.fileUrl, fileUrl);
    if (fileDecision.action === "reject") {
      res.status(fileDecision.status).json({ error: fileDecision.error });
      return;
    }
    if (fileDecision.action === "set" && fileDecision.fileUrl !== existing.fileUrl?.trim()) {
      const consumed = consumeBillScanUploadGrant(req.session.billScanUploadGrants ?? [], {
        token: uploadToken,
        billId: id,
        fileUrl: fileDecision.fileUrl,
      });
      if (!consumed.ok) {
        res.status(consumed.status).json({ error: consumed.error });
        return;
      }
      req.session.billScanUploadGrants = consumed.grants;
    }
    if (fileDecision.action === "set") updateData.fileUrl = fileDecision.fileUrl;
    if (fileType !== undefined) updateData.fileType = fileType;
    if (notes !== undefined) updateData.notes = notes;
    const [bill] = await db.update(historicalBillsTable).set(updateData).where(eq(historicalBillsTable.id, id)).returning();
    if (!bill) { res.status(404).json({ error: "Not found" }); return; }
    res.json(bill);
  } catch (err) {
    logger.error({ err }, "Update bill error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.delete("/bills/:id", requireRole("owner", "manager"), async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    const [bill] = await db.select().from(historicalBillsTable).where(eq(historicalBillsTable.id, id));
    if (!bill) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    if (isSaleLinkedHistoricalBill(bill)) {
      const sessionUser = req.session.user;
      await insertAuditLog(
        db,
        sessionUser?.id ?? null,
        sessionUser?.name ?? null,
        "historical_bill_mutation_blocked",
        "historical_bill",
        id,
        {
          action: "DELETE",
          importSource: bill.importSource,
          saleId: saleIdFromHistoricalBillImportSource(bill),
        },
      );
      res.status(409).json({
        error:
          "This bill is linked to a sale and cannot be deleted. Void or manage the sale instead (sale-linked historical bills are protected).",
      });
      return;
    }
    if (bill.fileUrl) {
      const loc = resolveBillStorageLocation(bill.fileUrl);
      if (loc) {
        await deleteFromStorage(loc.bucket, loc.objectPath).catch((e) => logger.warn({ e }, "Could not delete storage object"));
      }
    }
    await db.delete(historicalBillsTable).where(eq(historicalBillsTable.id, id));
    res.json({ success: true });
  } catch (err) {
    logger.error({ err }, "Delete bill error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/bills/:id/signed-url", requireRole("owner", "manager"), async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    const [bill] = await db.select().from(historicalBillsTable).where(eq(historicalBillsTable.id, id));
    if (!bill) { res.status(404).json({ error: "Not found" }); return; }
    if (!bill.fileUrl) { res.status(400).json({ error: "No file attached to this bill" }); return; }
    if (isLegacyLocalUploadUrl(bill.fileUrl)) {
      res.json({ signedUrl: bill.fileUrl, expiresIn: 3600, accessMode: "app" });
      return;
    }
    if (isLegacyReplitObjectUrl(bill.fileUrl)) {
      res.status(400).json({ error: "This file is stored in legacy storage" });
      return;
    }
    const loc = resolveBillStorageLocation(bill.fileUrl);
    if (!loc) {
      res.status(400).json({ error: "Unsupported file reference" });
      return;
    }
    const signedUrl = await createSignedStorageUrl(loc.bucket, loc.objectPath, 3600);
    res.json({ signedUrl, expiresIn: 3600 });
  } catch (err) {
    logger.error({ err }, "Signed URL error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/bills/:id/share", requireRole("owner", "manager"), async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    const [bill] = await db.select().from(historicalBillsTable).where(eq(historicalBillsTable.id, id));
    if (!bill) { res.status(404).json({ error: "Not found" }); return; }

    let signedUrl: string | null = null;
    const loc = bill.fileUrl ? resolveBillStorageLocation(bill.fileUrl) : null;
    if (loc) {
      signedUrl = await createSignedStorageUrl(loc.bucket, loc.objectPath, 7 * 24 * 3600);
    }

    const mobile = req.body.mobile ?? bill.customerMobile ?? "";
    const cleanMobile = mobile.replace(/\D/g, "");
    const indiaNumber = cleanMobile.startsWith("91") ? cleanMobile : `91${cleanMobile}`;

    const lines: string[] = [
      `*Bill Details — Mavji Laxman Jewellers*`,
      ``,
      `Customer: ${bill.customerName}`,
    ];
    if (bill.billNumber && bill.billNumber !== "N/A") lines.push(`Bill No: ${bill.billNumber}`);
    if (bill.billDate) lines.push(`Date: ${new Date(bill.billDate).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}`);
    if (bill.item) lines.push(`Item: ${bill.item}`);
    if (bill.finalAmount) lines.push(`Amount: ₹${Number(bill.finalAmount).toLocaleString("en-IN")}`);
    if (signedUrl) {
      lines.push(``);
      lines.push(`📎 View Bill: ${signedUrl}`);
    }
    lines.push(``);
    lines.push(`_Shared via Mavji Laxman Jewellers App_`);

    const message = lines.join("\n");
    const whatsappUrl = cleanMobile
      ? `https://wa.me/${indiaNumber}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`;

    res.json({ whatsappUrl, message, signedUrl });
  } catch (err) {
    logger.error({ err }, "Share bill error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/bills/upload", requireRole("owner", "manager"), upload.single("file"), async (req, res) => {
  try {
    if (!req.file) { res.status(400).json({ error: "No file uploaded" }); return; }
    const { originalname, buffer, mimetype } = req.file;
    const fileType = mimetype.includes("pdf") ? "pdf" : "image";
    const rawBillId = req.body?.billId;
    const targetBillId = rawBillId === undefined || rawBillId === null || String(rawBillId).trim() === ""
      ? null
      : Number(rawBillId);
    if (targetBillId !== null && (!Number.isInteger(targetBillId) || targetBillId <= 0)) {
      res.status(400).json({ error: "Invalid bill id" });
      return;
    }
    if (targetBillId !== null) {
      const [target] = await db.select().from(historicalBillsTable).where(eq(historicalBillsTable.id, targetBillId));
      if (!target) {
        res.status(404).json({ error: "Not found" });
        return;
      }
      if (isSaleLinkedHistoricalBill(target) || target.fileUrl) {
        res.status(409).json({
          error: target.fileUrl
            ? "This bill already has a scan; refusing to overwrite"
            : "This bill is linked to a sale and cannot be edited here. Change the sale record instead (sale-linked historical bills are protected).",
          stored: false,
        });
        return;
      }
    }

    const storagePath = await uploadBillWithEnvironmentFallback(buffer, originalname, mimetype);
    if (targetBillId === null) {
      const loc = resolveBillStorageLocation(storagePath);
      const signedUrl = loc ? await createSignedStorageUrl(loc.bucket, loc.objectPath, 3600) : null;
      res.json({ storagePath, signedUrl, fileType });
      return;
    }
    const grant = issueBillScanUploadGrant(targetBillId, storagePath);
    rememberBillScanGrant(req, grant);
    const loc = resolveBillStorageLocation(storagePath);
    const signedUrl = loc ? await createSignedStorageUrl(loc.bucket, loc.objectPath, 3600) : null;
    res.json({ storagePath, signedUrl, fileType, uploadToken: grant.token, billId: targetBillId });
  } catch (err) {
    logger.error({ err }, "Upload bill file error");
    const { status, error } = resolveUploadClientError(err, {
      storageUnconfiguredStatus: isProductionEnvironment() && !isSupabaseStorageConfigured() ? 503 : 500,
    });
    res.status(status).json({ error });
  }
});

router.post("/bills/upload-and-match", requireRole("owner", "manager"), upload.single("file"), async (req, res) => {
  try {
    if (!req.file) { res.status(400).json({ error: "No file uploaded" }); return; }
    const { originalname, buffer, mimetype } = req.file;
    const fileType = mimetype.includes("pdf") ? "pdf" : "image";
    const uploadedBy = req.session.user?.id;
    const billType = req.body.billType === "purchase" ? "purchase" : "sales";

    const nameWithoutExt = originalname.replace(/\.[^.]+$/, "");
    const excelRows = await db.select().from(historicalBillsTable).where(
      sql`${historicalBillsTable.importSource} LIKE 'excel:%'`,
    );
    const decision = matchHistoricalScan(originalname, excelRows.map((row) => ({
      id: row.id,
      recordId: row.recordId,
      billNumber: row.billNumber,
      year: row.year,
      scanFileName: row.scanFileName,
      fileUrl: row.fileUrl,
    })));

    const metalType = req.body.metalType === "silver" ? "silver" : "gold";
    const sessionUser = req.session.user;
    // historical_bills.file_url holds one scan. Decide before uploading so a refusal
    // does not leave an unreferenced storage object or replace the existing file.
    if (decision.status === "ambiguous") {
      res.status(409).json({
        error: decision.reason,
        ambiguous: true,
        candidateIds: decision.candidateIds,
        stored: false,
      });
      return;
    }
    if (decision.status === "unmatched" && decision.reason.includes("already linked")) {
      res.status(409).json({
        error: decision.reason,
        alreadyLinked: true,
        stored: false,
      });
      return;
    }

    if (decision.status === "matched") {
      const matched = excelRows.find((row) => row.id === decision.id) ?? null;
      if (!matched || matched.fileUrl) {
        res.status(409).json({ error: "Bill already has a scan; refusing to overwrite", stored: false });
        return;
      }
      if (isSaleLinkedHistoricalBill(matched)) {
        res.status(409).json({
          error:
            "This bill is linked to a sale and cannot be edited here. Change the sale record instead (sale-linked historical bills are protected).",
          stored: false,
        });
        return;
      }
      const storagePath = await uploadBillWithEnvironmentFallback(buffer, originalname, mimetype);
      try {
        const updated = await db.transaction(async (tx) => {
          const [row] = await tx.update(historicalBillsTable)
            .set({ fileUrl: storagePath, fileType })
            .where(and(eq(historicalBillsTable.id, matched.id), isNull(historicalBillsTable.fileUrl))!)
            .returning();
          if (!row) return null;
          await insertAuditLog(tx, sessionUser?.id ?? null, sessionUser?.name ?? null, "historical_bill_scan_attached", "historical_bill", row.id, {
            matchedOn: decision.matchedOn,
            fileUrl: storagePath,
            scanFileName: nameWithoutExt,
          });
          return row;
        });
        if (!updated) {
          await discardUnlinkedUpload(storagePath);
          res.status(409).json({ error: "Bill already has a scan; refusing to overwrite", stored: false });
          return;
        }
        await db.execute(sql`UPDATE historical_bills SET bill_type = ${billType}, metal_type = ${metalType} WHERE id = ${matched.id}`);
        res.json({ matched: true, matchedOn: decision.matchedOn, bill: updated });
      } catch (err) {
        await discardUnlinkedUpload(storagePath);
        throw err;
      }
      return;
    }

    const storagePath = await uploadBillWithEnvironmentFallback(buffer, originalname, mimetype);
    try {
      const customerName = nameWithoutExt;
      const [created] = await db.insert(historicalBillsTable).values({
        billNumber: "N/A",
        customerName: customerName || nameWithoutExt,
        fileUrl: storagePath,
        fileType,
        year: new Date().getFullYear(),
        importSource: "upload:pdf",
        uploadedBy,
        scanFileName: nameWithoutExt,
      }).returning();
      await db.execute(sql`UPDATE historical_bills SET bill_type = ${billType}, metal_type = ${metalType} WHERE id = ${created.id}`);
      res.json({ matched: false, matchedOn: null, reason: decision.reason, bill: created });
    } catch (err) {
      await discardUnlinkedUpload(storagePath);
      throw err;
    }
  } catch (err) {
    logger.error({ err }, "Upload and match error");
    const { status, error } = resolveUploadClientError(err, {
      storageUnconfiguredStatus: isProductionEnvironment() && !isSupabaseStorageConfigured() ? 503 : 500,
    });
    res.status(status).json({ error });
  }
});

router.post("/bills/rematch", requireRole("owner", "manager"), async (req, res) => {
  try {
    const pdfOnly = await db.select().from(historicalBillsTable).where(
      and(
        sql`${historicalBillsTable.fileUrl} is not null`,
        sql`(${historicalBillsTable.importSource} IS NULL OR ${historicalBillsTable.importSource} NOT LIKE 'excel:%')`,
      )!
    );

    let linked = 0;
    let skipped = 0;
    let protectedSaleLinked = 0;
    const merges: Array<{ sourceId: number; targetId: number; fileUrl: string; sourceScanFileName: string | null; targetRecordId: string | null }> = [];
    const excelRows = await db.select().from(historicalBillsTable).where(
      sql`${historicalBillsTable.importSource} LIKE 'excel:%'`,
    );
    const sessionUser = req.session.user;

    for (const pdfRow of pdfOnly) {
      if (!pdfRow.fileUrl) continue;
      if (isSaleLinkedHistoricalBill(pdfRow)) {
        protectedSaleLinked++;
        skipped++;
        continue;
      }

      const filename = pdfRow.scanFileName || pdfRow.customerName || "";
      const decision = matchHistoricalScan(filename, excelRows.map((row) => ({
        id: row.id,
        recordId: row.recordId,
        billNumber: row.billNumber,
        year: row.year,
        scanFileName: row.scanFileName,
        fileUrl: row.fileUrl,
      })));
      if (decision.status !== "matched") {
        skipped++;
        continue;
      }
      const matched = excelRows.find((row) => row.id === decision.id);
      if (!matched || matched.id === pdfRow.id || matched.fileUrl) {
        skipped++;
        continue;
      }
      if (isSaleLinkedHistoricalBill(matched)) {
        protectedSaleLinked++;
        skipped++;
        continue;
      }

      const sourceFileUrl = pdfRow.fileUrl;
      try {
        const merged = await db.transaction(async (tx) => {
          const patch: { fileUrl: string; fileType: string | null; notes: string; scanFileName?: string | null } = {
            fileUrl: sourceFileUrl,
            fileType: pdfRow.fileType,
            notes: [matched.notes, preservedScanNote(pdfRow)].filter(Boolean).join("\n"),
          };
          if (!matched.scanFileName?.trim() && pdfRow.scanFileName) patch.scanFileName = pdfRow.scanFileName;
          const [target] = await tx.update(historicalBillsTable)
            .set(patch)
            .where(and(eq(historicalBillsTable.id, matched.id), isNull(historicalBillsTable.fileUrl))!)
            .returning();
          if (!target?.fileUrl || target.fileUrl !== sourceFileUrl) return null;
          const [source] = await tx.select().from(historicalBillsTable).where(eq(historicalBillsTable.id, pdfRow.id));
          if (!source?.fileUrl || source.fileUrl !== sourceFileUrl || isSaleLinkedHistoricalBill(source)) {
            throw new Error("Source scan was not safe to remove");
          }
          await insertAuditLog(tx, sessionUser?.id ?? null, sessionUser?.name ?? null, "historical_bill_scan_merged", "historical_bill", target.id, {
            sourceId: source.id,
            targetId: target.id,
            fileUrl: source.fileUrl,
            sourceScanFileName: source.scanFileName,
            sourceCustomerName: source.customerName,
            sourceNotes: source.notes,
            sourceImportSource: source.importSource,
            matchedOn: decision.matchedOn,
          });
          await tx.delete(historicalBillsTable).where(eq(historicalBillsTable.id, source.id));
          return {
            sourceId: source.id,
            targetId: target.id,
            fileUrl: source.fileUrl,
            sourceScanFileName: source.scanFileName,
            targetRecordId: target.recordId,
          };
        });
        if (!merged) {
          skipped++;
          continue;
        }
        matched.fileUrl = sourceFileUrl;
        merges.push(merged);
        linked++;
      } catch (err) {
        logger.error({ err, sourceId: pdfRow.id, targetId: matched.id }, "Historical scan merge rolled back");
        skipped++;
      }
    }

    res.json({ success: true, linked, skipped, deleted: linked, protectedSaleLinked, merges });
  } catch (err) {
    logger.error({ err }, "Rematch error");
    res.status(500).json({ error: "Internal server error" });
  }
});

function parseExcelDate(value: any): string | null {
  if (!value) return null;
  if (typeof value === "number") {
    const date = XLSX.SSF.parse_date_code(value);
    if (date) {
      const m = String(date.m).padStart(2, "0");
      const d = String(date.d).padStart(2, "0");
      return `${date.y}-${m}-${d}`;
    }
  }
  if (typeof value === "string") {
    const cleaned = value.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) return cleaned;
    const d = new Date(cleaned);
    if (!isNaN(d.getTime())) return d.toISOString().split("T")[0];
  }
  return null;
}

function normalize(val: any): string | null {
  if (val === undefined || val === null || val === "") return null;
  return String(val).trim() || null;
}

function headerAlias(headers: string[]): Record<string, string> {
  return mapHistoricalExcelHeaders(headers);
}

function parseSheet(rows: any[], sheetName: string, yearHint?: number): any[] {
  if (rows.length < 2) return [];
  const headers = rows[0].map((h: any) => normalize(h) ?? "");
  const alias = headerAlias(headers);
  const records: any[] = [];

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const get = (field: string) => {
      const col = alias[field];
      if (!col) return null;
      const idx = headers.indexOf(col);
      return idx >= 0 ? row[idx] : null;
    };

    const customerName = normalize(get("customerName"));
    if (!customerName) continue;

    const dateRaw = get("billDate");
    const billDate = parseExcelDate(dateRaw);
    const year = billDate ? parseInt(billDate.split("-")[0]) : yearHint ?? null;

    records.push({
      recordId: normalize(get("recordId")),
      scanFileName: normalize(get("scanFileName")),
      billNumber: normalize(get("billNumber")) ?? "N/A",
      customerName,
      customerMobile: normalize(get("customerMobile")),
      city: normalize(get("city")),
      billDate,
      year,
      item: normalize(get("item")),
      quantity: normalize(get("quantity")),
      weight: normalize(get("weight")),
      gstAmount: normalize(get("gstAmount")),
      finalAmount: normalize(get("finalAmount")),
      importSource: `excel:${sheetName}`,
    });
  }
  return records;
}

router.post("/bills/import", requireRole("owner", "manager"), upload.single("file"), async (req, res) => {
  try {
    if (!req.file) { res.status(400).json({ error: "No file uploaded" }); return; }

    const workbook = XLSX.read(req.file.buffer, { type: "buffer", cellDates: false });
    const uploadedBy = req.session.user?.id;
    const yearHint = req.body.year ? parseInt(req.body.year) : undefined;
    const billType = req.body.billType === "purchase" ? "purchase" : "sales";

    let allRecords: any[] = [];
    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      const rows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
      const yearFromSheet = /\d{4}/.exec(sheetName)?.[0] ? parseInt(/\d{4}/.exec(sheetName)![0]) : yearHint;
      const records = parseSheet(rows, sheetName, yearFromSheet);
      allRecords = allRecords.concat(records);
    }

    if (allRecords.length === 0) {
      res.status(400).json({ error: "No valid records found. Ensure headers include Customer Name and Bill Date." });
      return;
    }

    const existingRows = await db
      .select({
        id: historicalBillsTable.id,
        recordId: historicalBillsTable.recordId,
        scanFileName: historicalBillsTable.scanFileName,
      })
      .from(historicalBillsTable)
      .where(sql`${historicalBillsTable.recordId} IS NOT NULL`);
    const byRecord = new Map<string, { id: number; scanFileName: string | null } | "ambiguous">();
    for (const row of existingRows) {
      if (!row.recordId) continue;
      if (byRecord.has(row.recordId)) byRecord.set(row.recordId, "ambiguous");
      else byRecord.set(row.recordId, { id: row.id, scanFileName: row.scanFileName });
    }
    const already = new Set(byRecord.keys());
    const fresh = allRecords.filter((row) => !row.recordId || !already.has(row.recordId));
    const skippedExisting = allRecords.length - fresh.length;

    const namePlan = planScanNameBackfill(
      existingRows.filter((row): row is { id: number; recordId: string; scanFileName: string | null } => !!row.recordId),
      allRecords
        .filter((row) => row.recordId && row.scanFileName)
        .map((row) => ({ recordId: String(row.recordId), scanFileName: String(row.scanFileName) })),
    );
    let scanNamesFilled = 0;
    const scanNamesAmbiguous = namePlan.ambiguousRecordIds.length;
    for (const item of namePlan.eligible) {
      const updated = await db
        .update(historicalBillsTable)
        .set({ scanFileName: item.scanFileName })
        .where(and(
          eq(historicalBillsTable.id, item.id),
          or(isNull(historicalBillsTable.scanFileName), eq(historicalBillsTable.scanFileName, "")),
        ))
        .returning({ id: historicalBillsTable.id });
      if (updated.length > 0) scanNamesFilled++;
    }

    const BATCH = 100;
    let inserted = 0;
    const insertedIds: number[] = [];
    for (let i = 0; i < fresh.length; i += BATCH) {
      const batch = fresh.slice(i, i + BATCH).map((r) => ({ ...r, uploadedBy }));
      const rows = await db.insert(historicalBillsTable).values(batch).returning({ id: historicalBillsTable.id });
      rows.forEach((r) => insertedIds.push(r.id));
      inserted += batch.length;
    }

    // Set bill_type for all inserted records
    if (insertedIds.length > 0) {
      await db.execute(sql`UPDATE historical_bills SET bill_type = ${billType} WHERE id = ANY(ARRAY[${sql.join(insertedIds.map((id) => sql`${id}`), sql`, `)}]::int[])`);
    }

    res.json({ success: true, imported: inserted, skippedExisting, scanNamesFilled, scanNamesAmbiguous, sheets: workbook.SheetNames.length });
  } catch (err) {
    logger.error({ err }, "Import bills error");
    res.status(500).json({ error: "Failed to parse Excel file. Check the format and try again." });
  }
});

export default router;
