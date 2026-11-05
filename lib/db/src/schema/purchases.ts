import { pgTable, text, serial, timestamp, numeric, integer, date } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { productsTable } from "./products";

export const purchasesTable = pgTable("purchases", {
  id: serial("id").primaryKey(),
  /** Optional supplier bill / invoice reference — never auto-generated as PUR-*. */
  billNumber: text("bill_number"),
  /** Sequential internal purchase number (PUR-009…). Allocated via business_ref_counters. */
  purchaseNumber: text("purchase_number"),
  /** Purchase book: gold | silver. Null on legacy rows until classified; required for new numbered purchases. */
  purchaseBook: text("purchase_book"),
  purchaseDate: date("purchase_date").notNull(),
  supplierName: text("supplier_name").notNull(),
  supplierMobile: text("supplier_mobile"),
  supplierAddress: text("supplier_address"),
  supplierCity: text("supplier_city"),
  totalAmount: numeric("total_amount", { precision: 12, scale: 2 }).notNull(),
  gstAmount: numeric("gst_amount", { precision: 12, scale: 2 }),
  amountPaid: numeric("amount_paid", { precision: 12, scale: 2 }).notNull().default("0"),
  remainingAmount: numeric("remaining_amount", { precision: 12, scale: 2 }).notNull(),
  status: text("status").notNull().default("pending"),
  paymentMethod: text("payment_method").default("cash"),
  notes: text("notes"),
  documentUrl: text("document_url"),
  recordedBy: integer("recorded_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const purchaseItemsTable = pgTable("purchase_items", {
  id: serial("id").primaryKey(),
  purchaseId: integer("purchase_id").notNull().references(() => purchasesTable.id, { onDelete: "cascade" }),
  /** Null for material/melt intake; required for finished/restock. */
  productId: integer("product_id").references(() => productsTable.id),
  /** material | melt | finished | restock */
  intakeType: text("intake_type").notNull().default("material"),
  itemTypeKey: text("item_type_key"),
  pcs: integer("pcs").notNull().default(1),
  grossWeight: text("gross_weight"),
  netWeight: text("net_weight"),
  purity: text("purity"),
  metalType: text("metal_type").default("gold"),
  metalRate: text("metal_rate"),
  metalValue: text("metal_value"),
  makingChargeType: text("making_charge_type").default("fixed"),
  makingChargeValue: text("making_charge_value"),
  makingChargeAmount: text("making_charge_amount"),
  gstAmount: text("gst_amount"),
  lineTotal: text("line_total"),
  description: text("description"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const purchasePaymentsTable = pgTable("purchase_payments", {
  id: serial("id").primaryKey(),
  purchaseId: integer("purchase_id").notNull().references(() => purchasesTable.id, { onDelete: "cascade" }),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
  paymentDate: date("payment_date").notNull(),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertPurchaseSchema = createInsertSchema(purchasesTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertPurchaseItemSchema = createInsertSchema(purchaseItemsTable).omit({ id: true, createdAt: true });
export const insertPurchasePaymentSchema = createInsertSchema(purchasePaymentsTable).omit({ id: true, createdAt: true });
export type InsertPurchase = z.infer<typeof insertPurchaseSchema>;
export type InsertPurchaseItem = z.infer<typeof insertPurchaseItemSchema>;
export type InsertPurchasePayment = z.infer<typeof insertPurchasePaymentSchema>;
export type Purchase = typeof purchasesTable.$inferSelect;
export type PurchaseItem = typeof purchaseItemsTable.$inferSelect;
export type PurchasePayment = typeof purchasePaymentsTable.$inferSelect;
