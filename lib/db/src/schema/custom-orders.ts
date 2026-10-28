import { pgTable, text, serial, timestamp, integer, numeric, date } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { customersTable } from "./customers";
import { salesTable } from "./sales";
import { productsTable } from "./products";

export const customOrderStatusEnum = [
  "requested",
  "in_progress",
  "ready",
  /** Created by New Sale → Customised / Add to Bill; not ready until the sale commits. */
  "bill_draft",
  "fulfilled",
  "fulfilment_review",
  "ready_for_rebill",
  "cancelled",
] as const;

export type CustomOrderStatus = (typeof customOrderStatusEnum)[number];

export const customOrdersTable = pgTable("custom_orders", {
  id: serial("id").primaryKey(),
  customerId: integer("customer_id").notNull().references(() => customersTable.id),
  saleId: integer("sale_id").references(() => salesTable.id),
  replacementSaleId: integer("replacement_sale_id").references(() => salesTable.id),
  productId: integer("product_id").references(() => productsTable.id),
  /**
   * Snapshot of the primary product image URL at handover/fulfilment.
   * Prefer an immutable copy under handovers/{orderId}/; historical rows may
   * still point at a gallery URL (storage delete skips those references).
   * Null on older orders without a photo at fulfilment.
   */
  handoverImageUrl: text("handover_image_url"),
  description: text("description").notNull(),
  category: text("category"),
  metalType: text("metal_type").default("gold"),
  purity: text("purity"),
  grossWeight: text("gross_weight"),
  netWeight: text("net_weight"),
  makingChargeType: text("making_charge_type").default("fixed"),
  makingChargeValue: text("making_charge_value"),
  agreedPrice: numeric("agreed_price", { precision: 12, scale: 2 }),
  status: text("status").notNull().default("requested"),
  notes: text("notes"),
  requestedDate: date("requested_date"),
  fulfilledDate: date("fulfilled_date"),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertCustomOrderSchema = createInsertSchema(customOrdersTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertCustomOrder = z.infer<typeof insertCustomOrderSchema>;
export type CustomOrder = typeof customOrdersTable.$inferSelect;
