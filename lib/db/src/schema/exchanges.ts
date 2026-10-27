import { pgTable, text, serial, timestamp, numeric, integer, date, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { customersTable } from "./customers";
import { salesTable } from "./sales";
import { productsTable } from "./products";

export const exchangesTable = pgTable("exchanges", {
  id: serial("id").primaryKey(),
  exchangeNumber: text("exchange_number"),
  originalSaleId: integer("original_sale_id").notNull().references(() => salesTable.id),
  customerId: integer("customer_id").notNull().references(() => customersTable.id),
  exchangeDate: date("exchange_date").notNull(),
  status: text("status").notNull().default("draft"),
  reason: text("reason"),
  notes: text("notes"),
  originalValueUsed: numeric("original_value_used", { precision: 12, scale: 2 }).notNull().default("0"),
  replacementValue: numeric("replacement_value", { precision: 12, scale: 2 }).notNull().default("0"),
  differenceAmount: numeric("difference_amount", { precision: 12, scale: 2 }).notNull().default("0"),
  differenceDirection: text("difference_direction").notNull().default("even"),
  customerDueAmount: numeric("customer_due_amount", { precision: 12, scale: 2 }).notNull().default("0"),
  ownerExceptionUsed: boolean("owner_exception_used").notNull().default(false),
  approvedBy: integer("approved_by"),
  confirmedBy: integer("confirmed_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const exchangeReturnedItemsTable = pgTable("exchange_returned_items", {
  id: serial("id").primaryKey(),
  exchangeId: integer("exchange_id").notNull().references(() => exchangesTable.id, { onDelete: "cascade" }),
  originalSaleItemId: integer("original_sale_item_id"),
  productId: integer("product_id").notNull().references(() => productsTable.id),
  metalType: text("metal_type").notNull().default("gold"),
  quantity: integer("quantity").notNull().default(1),
  weight: text("weight"),
  exchangeValue: numeric("exchange_value", { precision: 12, scale: 2 }).notNull().default("0"),
  eligibilityConfirmed: boolean("eligibility_confirmed").notNull().default(false),
  eligibilityNotes: text("eligibility_notes"),
  notes: text("notes"),
});

export const exchangeReplacementItemsTable = pgTable("exchange_replacement_items", {
  id: serial("id").primaryKey(),
  exchangeId: integer("exchange_id").notNull().references(() => exchangesTable.id, { onDelete: "cascade" }),
  productId: integer("product_id").references(() => productsTable.id),
  metalType: text("metal_type").notNull().default("gold"),
  quantity: integer("quantity").notNull().default(1),
  weight: text("weight"),
  purity: text("purity"),
  description: text("description"),
  metalRate: text("metal_rate"),
  metalValue: text("metal_value"),
  makingChargeType: text("making_charge_type").default("percentage"),
  makingChargeValue: text("making_charge_value"),
  makingChargeAmount: text("making_charge_amount"),
  taxableValue: text("taxable_value"),
  gstAmount: text("gst_amount"),
  lineTotal: text("line_total"),
  pricingMode: text("pricing_mode"),
  designPrice: text("design_price"),
  notes: text("notes"),
});

export const insertExchangeSchema = createInsertSchema(exchangesTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertExchangeReturnedItemSchema = createInsertSchema(exchangeReturnedItemsTable).omit({ id: true });
export const insertExchangeReplacementItemSchema = createInsertSchema(exchangeReplacementItemsTable).omit({ id: true });
export type InsertExchange = z.infer<typeof insertExchangeSchema>;
export type InsertExchangeReturnedItem = z.infer<typeof insertExchangeReturnedItemSchema>;
export type InsertExchangeReplacementItem = z.infer<typeof insertExchangeReplacementItemSchema>;
export type Exchange = typeof exchangesTable.$inferSelect;
export type ExchangeReturnedItem = typeof exchangeReturnedItemsTable.$inferSelect;
export type ExchangeReplacementItem = typeof exchangeReplacementItemsTable.$inferSelect;
