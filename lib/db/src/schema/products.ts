import { pgTable, text, serial, timestamp, numeric, integer, pgEnum } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const productCategoryEnum = pgEnum("product_category", ["chains", "earrings", "pendants", "rings", "bangles", "necklaces"]);

export const productsTable = pgTable("products", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  /** Optional — item type is primary classification; category may be unset on material-origin products. */
  category: productCategoryEnum("category"),
  weight: numeric("weight", { precision: 10, scale: 3 }).notNull(),
  purity: text("purity").notNull(),
  quantity: integer("quantity").notNull().default(0),
  notes: text("notes"),
  metalType: text("metal_type").default("gold"),
  barcode: text("barcode"),
  /** Optional Hallmark Unique ID (HUID) for jewellery tags / invoices. */
  huid: text("huid"),
  /** Shop display code (GR0001, …). Nullable until allocated or backfilled; does not replace barcode/QR. */
  displayCode: text("display_code"),
  /** Optional link to @workspace/jewellery-items master key (e.g. jhumka). */
  itemTypeKey: text("item_type_key"),
  grossWeight: text("gross_weight"),
  makingCharge: text("making_charge").default("0"),
  makingChargeType: text("making_charge_type").default("fixed"),
  status: text("status").default("in_stock"),
  /** Traceability: product created from owned material (not a new purchase). FK enforced in SQL migration. */
  sourceMaterialLotId: integer("source_material_lot_id"),
  sourceRefinementId: integer("source_refinement_id"),
  sourcePurchaseItemId: integer("source_purchase_item_id"),
  originType: text("origin_type"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const productImagesTable = pgTable("product_images", {
  id: serial("id").primaryKey(),
  productId: integer("product_id").notNull().references(() => productsTable.id, { onDelete: "cascade" }),
  url: text("url").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertProductSchema = createInsertSchema(productsTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertProductImageSchema = createInsertSchema(productImagesTable).omit({ id: true, createdAt: true });
export type InsertProduct = z.infer<typeof insertProductSchema>;
export type InsertProductImage = z.infer<typeof insertProductImageSchema>;
export type Product = typeof productsTable.$inferSelect;
export type ProductImage = typeof productImagesTable.$inferSelect;
