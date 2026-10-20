import { pgTable, text, serial, integer, timestamp, date, numeric } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const historicalBillsTable = pgTable("historical_bills", {
  id: serial("id").primaryKey(),
  recordId: text("record_id"),
  billNumber: text("bill_number").notNull(),
  orderId: text("order_id"),
  customerName: text("customer_name").notNull(),
  customerMobile: text("customer_mobile"),
  city: text("city"),
  billDate: date("bill_date"),
  year: integer("year"),
  item: text("item"),
  quantity: numeric("quantity", { precision: 10, scale: 3 }),
  weight: numeric("weight", { precision: 10, scale: 3 }),
  gstAmount: numeric("gst_amount", { precision: 12, scale: 2 }),
  finalAmount: numeric("final_amount", { precision: 12, scale: 2 }),
  fileUrl: text("file_url"),
  fileType: text("file_type"),
  /** Excel Scan_File basename. Matching uses this, not upload order. */
  scanFileName: text("scan_file_name"),
  notes: text("notes"),
  importSource: text("import_source"),
  uploadedBy: integer("uploaded_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertHistoricalBillSchema = createInsertSchema(historicalBillsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertHistoricalBill = z.infer<typeof insertHistoricalBillSchema>;
export type HistoricalBill = typeof historicalBillsTable.$inferSelect;
