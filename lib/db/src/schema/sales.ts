import { pgTable, text, serial, timestamp, numeric, integer, pgEnum, date } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { customersTable } from "./customers";
import { productsTable } from "./products";

export const saleStatusEnum = pgEnum("sale_status", ["pending", "partial", "completed", "voided"]);

export const salesTable = pgTable("sales", {
  id: serial("id").primaryKey(),
  customerId: integer("customer_id").notNull().references(() => customersTable.id),
  productId: integer("product_id").notNull().references(() => productsTable.id),
  saleDate: date("sale_date").notNull(),
  totalAmount: numeric("total_amount", { precision: 12, scale: 2 }).notNull(),
  advancePaid: numeric("advance_paid", { precision: 12, scale: 2 }).notNull().default("0"),
  remainingAmount: numeric("remaining_amount", { precision: 12, scale: 2 }).notNull(),
  notes: text("notes"),
  status: saleStatusEnum("status").notNull().default("pending"),
  paymentMethod: text("payment_method").default("cash"),
  metalRate: text("metal_rate"),
  metalValue: text("metal_value"),
  makingChargeAmount: text("making_charge_amount"),
  makingChargeType: text("making_charge_type").default("fixed"),
  makingChargeValue: text("making_charge_value"),
  gstAmount: text("gst_amount"),
  soldBy: integer("sold_by"),
  billPhotoUrl: text("bill_photo_url"),
  /** Stored customer-facing invoice no (MLJ-028…). Null on legacy rows until remapped. */
  invoiceNumber: text("invoice_number"),
  /** Invoice book: gold | silver. Null on legacy rows until classified; required for new numbered sales. */
  invoiceBook: text("invoice_book"),
  voidedAt: timestamp("voided_at", { withTimezone: true }),
  voidedBy: integer("voided_by"),
  voidReason: text("void_reason"),
  /** Soft-delete of voided sales (owner only). Retains invoice_number so counters never reuse it. */
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  deletedBy: integer("deleted_by"),
  idempotencyKey: text("idempotency_key"),
  /** GSTIN captured on this bill (snapshot; may differ from current customer.gstin). */
  customerGstin: text("customer_gstin"),
  /** Bill-time customer demographics (immutable for reprints when present). */
  customerNameSnapshot: text("customer_name_snapshot"),
  customerMobileSnapshot: text("customer_mobile_snapshot"),
  customerCitySnapshot: text("customer_city_snapshot"),
  customerAddressSnapshot: text("customer_address_snapshot"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

// Line items for a sale. A sale (bill header) has one or more products.
// Per-line metal_rate is authoritative for pricing; header metal_rate is a legacy/summary field.
export const saleItemsTable = pgTable("sale_items", {
  id: serial("id").primaryKey(),
  saleId: integer("sale_id").notNull().references(() => salesTable.id, { onDelete: "cascade" }),
  productId: integer("product_id").notNull().references(() => productsTable.id),
  pcs: integer("pcs").notNull().default(1),
  grossWeight: text("gross_weight"),
  netWeight: text("net_weight"),
  purity: text("purity"),
  metalType: text("metal_type").default("gold"),
  /** Per-line metal rate (₹/g). Null on legacy lines — fall back to sales.metal_rate. */
  metalRate: text("metal_rate"),
  metalValue: text("metal_value"),
  makingChargeType: text("making_charge_type").default("fixed"),
  makingChargeValue: text("making_charge_value"),
  makingChargeAmount: text("making_charge_amount"),
  taxableValue: text("taxable_value"),
  gstAmount: text("gst_amount"),
  lineTotal: text("line_total"),
  description: text("description"),
  /**
   * Immutable catalogue identity at bill time. Prefer these over live products
   * for sold-product lists, sale detail, and reprints.
   */
  productName: text("product_name"),
  category: text("category"),
  itemTypeKey: text("item_type_key"),
  originType: text("origin_type"),
  /** Optional Hallmark Unique ID captured on this bill line (snapshot). */
  huid: text("huid"),
  /** HSN stored at sale time (e.g. 7113). Null on legacy lines — do not invent on reprint. */
  hsnCode: text("hsn_code"),
  /** GST rate percent as applied at sale time (e.g. "3"). Null on legacy lines. */
  gstRate: text("gst_rate"),
  /** Product barcode / display code frozen at sale time for invoice identity. */
  barcode: text("barcode"),
  displayCode: text("display_code"),
  /** Colour sold on this line. Null for products that have no colour variant. */
  variantColor: text("variant_color"),
  /** Pricing mode snapshotted at sale time. Null on lines created before fixed design pricing. */
  pricingMode: text("pricing_mode"),
  /** Per-piece pre-GST design price snapshotted at sale time. Null unless pricingMode is fixed_design_price. */
  designPrice: text("design_price"),
  /**
   * Custom order fulfilled by this line (multi-customised bills).
   * Null for ordinary inventory lines and legacy rows.
   */
  customOrderId: integer("custom_order_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const paymentsTable = pgTable("payments", {
  id: serial("id").primaryKey(),
  saleId: integer("sale_id").notNull().references(() => salesTable.id, { onDelete: "cascade" }),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
  paymentDate: date("payment_date").notNull(),
  notes: text("notes"),
  /** Tender for this payment row. Null on legacy rows — do not invent. */
  paymentMethod: text("payment_method"),
  /** User id who recorded this payment. Null on legacy rows — do not invent. */
  recordedBy: integer("recorded_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertSaleSchema = createInsertSchema(salesTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertPaymentSchema = createInsertSchema(paymentsTable).omit({ id: true, createdAt: true });
export const insertSaleItemSchema = createInsertSchema(saleItemsTable).omit({ id: true, createdAt: true });
export type InsertSale = z.infer<typeof insertSaleSchema>;
export type InsertPayment = z.infer<typeof insertPaymentSchema>;
export type InsertSaleItem = z.infer<typeof insertSaleItemSchema>;
export type Sale = typeof salesTable.$inferSelect;
export type Payment = typeof paymentsTable.$inferSelect;
export type SaleItem = typeof saleItemsTable.$inferSelect;
