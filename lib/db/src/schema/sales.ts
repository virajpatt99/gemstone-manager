import { pgTable, text, serial, timestamp, numeric, integer, pgEnum, date } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { customersTable } from "./customers";
import { productsTable } from "./products";

export const saleStatusEnum = pgEnum("sale_status", ["pending", "partial", "completed"]);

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
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const paymentsTable = pgTable("payments", {
  id: serial("id").primaryKey(),
  saleId: integer("sale_id").notNull().references(() => salesTable.id, { onDelete: "cascade" }),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
  paymentDate: date("payment_date").notNull(),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertSaleSchema = createInsertSchema(salesTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertPaymentSchema = createInsertSchema(paymentsTable).omit({ id: true, createdAt: true });
export type InsertSale = z.infer<typeof insertSaleSchema>;
export type InsertPayment = z.infer<typeof insertPaymentSchema>;
export type Sale = typeof salesTable.$inferSelect;
export type Payment = typeof paymentsTable.$inferSelect;
