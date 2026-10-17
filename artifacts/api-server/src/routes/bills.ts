import { Router } from "express";
import { db, historicalBillsTable } from "@workspace/db";
import { eq, ilike, and, gte, lte, sql, or, isNull } from "drizzle-orm";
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
import { insertAuditLog } from "../lib/auditLog";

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
      conditions.push(
        or(
          ilike(historicalBillsTable.customerName, `%${q}%`),
          ilike(historicalBillsTable.customerMobile, `%${q}%`),
          ilike(historicalBillsTable.billNumber, `%${q}%`),
          ilike(historicalBillsTable.recordId, `%${q}%`),
          ilike(historicalBillsTable.orderId, `%${q}%`),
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
    res.json(bills.map((b) => ({ ...b, ...extrasMap[b.id] })));
  } catch (err) {
    logger.error({ err }, "List bills error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/bills", requireRole("owner", "manager"), async (req, res) => {
  try {
    const { billNumber, recordId, orderId, customerName, customerMobile, city, billDate, year, item, quantity, weight, gstAmount, finalAmount, fileUrl, fileType, notes, billType, metalType } = req.body;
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
      fileUrl: fileUrl || null,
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
    res.json(bill);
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
    const { billNumber, recordId, orderId, customerName, customerMobile, city, billDate, year, item, quantity, weight, gstAmount, finalAmount, fileUrl, fileType, notes } = req.body;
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
    if (fileUrl !== undefined) updateData.fileUrl = fileUrl;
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

    const storagePath = await uploadBillWithEnvironmentFallback(buffer, originalname, mimetype);
    const loc = resolveBillStorageLocation(storagePath);
    const signedUrl = loc ? await createSignedStorageUrl(loc.bucket, loc.objectPath, 3600) : null;
    res.json({ storagePath, signedUrl, fileType });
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

    const storagePath = await uploadBillWithEnvironmentFallback(buffer, originalname, mimetype);

    const nameWithoutExt = originalname.replace(/\.[^.]+$/, "");
    const numbers = nameWithoutExt.match(/\d+/g) ?? [];
    const words = nameWithoutExt.replace(/[-_\d]+/g, " ").replace(/\s+/g, " ").trim();

    let matched: typeof historicalBillsTable.$inferSelect | null = null;
    let matchedOn: string | null = null;

    for (const num of numbers) {
      const candidates = Array.from(new Set([num, String(parseInt(num, 10))]));
      for (const candidate of candidates) {
        const [found] = await db.select().from(historicalBillsTable).where(
          and(
            or(
              eq(historicalBillsTable.billNumber, candidate),
              eq(historicalBillsTable.recordId, candidate),
            )!,
            isNull(historicalBillsTable.fileUrl),
            sql`${historicalBillsTable.importSource} LIKE 'excel:%'`,
          )!
        ).limit(1);
        if (found) { matched = found; matchedOn = "billNumber"; break; }
      }
      if (matched) break;
    }

    if (!matched && words.length > 1) {
      const [found] = await db.select().from(historicalBillsTable).where(
        and(
          ilike(historicalBillsTable.customerName, `%${words}%`),
          isNull(historicalBillsTable.fileUrl),
          sql`${historicalBillsTable.importSource} LIKE 'excel:%'`,
        )!
      ).limit(1);
      if (found) { matched = found; matchedOn = "customerName"; }
    }

    const metalType = req.body.metalType === "silver" ? "silver" : "gold";
    if (matched) {
      // Defensive: never attach files onto sale-linked index rows via this path.
      if (isSaleLinkedHistoricalBill(matched)) {
        res.status(409).json({
          error:
            "This bill is linked to a sale and cannot be edited here. Change the sale record instead (sale-linked historical bills are protected).",
        });
        return;
      }
      const [updated] = await db.update(historicalBillsTable)
        .set({ fileUrl: storagePath, fileType })
        .where(eq(historicalBillsTable.id, matched.id))
        .returning();
      await db.execute(sql`UPDATE historical_bills SET bill_type = ${billType}, metal_type = ${metalType} WHERE id = ${matched.id}`);
      res.json({ matched: true, matchedOn, bill: updated });
    } else {
      const customerName = words.length > 1 ? words : nameWithoutExt;
      const billNumber = numbers.length > 0 ? numbers[numbers.length - 1] : "N/A";
      const [created] = await db.insert(historicalBillsTable).values({
        billNumber,
        customerName: customerName || nameWithoutExt,
        fileUrl: storagePath,
        fileType,
        year: new Date().getFullYear(),
        importSource: "upload:pdf",
        uploadedBy,
      }).returning();
      await db.execute(sql`UPDATE historical_bills SET bill_type = ${billType}, metal_type = ${metalType} WHERE id = ${created.id}`);
      res.json({ matched: false, matchedOn: null, bill: created });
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
    const deletedIds: number[] = [];

    for (const pdfRow of pdfOnly) {
      if (!pdfRow.fileUrl) continue;
      // Sale-linked index rows must not be rematched away or deleted.
      if (isSaleLinkedHistoricalBill(pdfRow)) {
        protectedSaleLinked++;
        skipped++;
        continue;
      }

      const nameWithoutExt = (pdfRow.customerName ?? "").replace(/\.[^.]+$/, "");
      const numbers = nameWithoutExt.match(/\d+/g) ?? [];
      const words = nameWithoutExt.replace(/[-_\d]+/g, " ").replace(/\s+/g, " ").trim();

      let matched: typeof historicalBillsTable.$inferSelect | null = null;

      for (const num of numbers) {
        const candidates = Array.from(new Set([num, String(parseInt(num, 10))]));
        for (const candidate of candidates) {
          const [found] = await db.select().from(historicalBillsTable).where(
            and(
              or(
                eq(historicalBillsTable.billNumber, candidate),
                eq(historicalBillsTable.recordId, candidate),
              )!,
              isNull(historicalBillsTable.fileUrl),
              sql`${historicalBillsTable.importSource} LIKE 'excel:%'`,
            )!
          ).limit(1);
          if (found && found.id !== pdfRow.id) { matched = found; break; }
        }
        if (matched) break;
      }

      if (!matched && words.length > 1) {
        const [found] = await db.select().from(historicalBillsTable).where(
          and(
            ilike(historicalBillsTable.customerName, `%${words}%`),
            isNull(historicalBillsTable.fileUrl),
            sql`${historicalBillsTable.importSource} LIKE 'excel:%'`,
          )!
        ).limit(1);
        if (found && found.id !== pdfRow.id) matched = found;
      }

      if (matched) {
        if (isSaleLinkedHistoricalBill(matched)) {
          protectedSaleLinked++;
          skipped++;
          continue;
        }
        await db.update(historicalBillsTable)
          .set({ fileUrl: pdfRow.fileUrl, fileType: pdfRow.fileType })
          .where(eq(historicalBillsTable.id, matched.id));
        deletedIds.push(pdfRow.id);
        linked++;
      } else {
        skipped++;
      }
    }

    let deleted = 0;
    if (deletedIds.length > 0) {
      for (const delId of deletedIds) {
        const [row] = await db.select().from(historicalBillsTable).where(eq(historicalBillsTable.id, delId));
        if (!row || isSaleLinkedHistoricalBill(row)) {
          protectedSaleLinked++;
          continue;
        }
        await db.delete(historicalBillsTable).where(eq(historicalBillsTable.id, delId));
        deleted++;
      }
    }

    res.json({ success: true, linked, skipped, deleted, protectedSaleLinked });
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
  const map: Record<string, string> = {};
  const aliases: Record<string, string[]> = {
    recordId: ["record id", "record_id", "sr no", "sr.", "no.", "id", "sno"],
    billNumber: ["bill number", "bill no", "bill_number", "bill_no", "invoice", "invoice no", "invoice number"],
    billDate: ["bill date", "date", "bill_date", "invoice date"],
    customerName: ["customer name", "customer", "name", "party name", "client"],
    customerMobile: ["contact", "mobile", "phone", "contact number", "mobile number", "contact no", "phone no"],
    city: ["city", "location", "place"],
    item: ["item", "product", "description", "particulars", "item name"],
    quantity: ["quantity", "qty", "pcs", "pieces"],
    weight: ["weight", "wt", "gross weight", "net weight"],
    gstAmount: ["gst", "gst amount", "tax", "tax amount"],
    finalAmount: ["final amount", "amount", "total", "total amount", "net amount", "value"],
  };
  for (const h of headers) {
    const lower = h.toLowerCase().trim();
    for (const [field, names] of Object.entries(aliases)) {
      if (names.some((n) => lower === n || lower.includes(n))) {
        if (!map[field]) map[field] = h;
      }
    }
  }
  return map;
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

    const BATCH = 100;
    let inserted = 0;
    const insertedIds: number[] = [];
    for (let i = 0; i < allRecords.length; i += BATCH) {
      const batch = allRecords.slice(i, i + BATCH).map((r) => ({ ...r, uploadedBy }));
      const rows = await db.insert(historicalBillsTable).values(batch).returning({ id: historicalBillsTable.id });
      rows.forEach((r) => insertedIds.push(r.id));
      inserted += batch.length;
    }

    // Set bill_type for all inserted records
    if (insertedIds.length > 0) {
      await db.execute(sql`UPDATE historical_bills SET bill_type = ${billType} WHERE id = ANY(ARRAY[${sql.join(insertedIds.map((id) => sql`${id}`), sql`, `)}]::int[])`);
    }

    res.json({ success: true, imported: inserted, sheets: workbook.SheetNames.length });
  } catch (err) {
    logger.error({ err }, "Import bills error");
    res.status(500).json({ error: "Failed to parse Excel file. Check the format and try again." });
  }
});

export default router;
