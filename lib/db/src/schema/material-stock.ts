import { pgTable, text, serial, timestamp, numeric, integer } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { purchasesTable } from "./purchases";
import { purchaseItemsTable } from "./purchases";

export const materialStockLotsTable = pgTable("material_stock_lots", {
  id: serial("id").primaryKey(),
  purchaseId: integer("purchase_id").references(() => purchasesTable.id, { onDelete: "cascade" }),
  purchaseItemId: integer("purchase_item_id").references(() => purchaseItemsTable.id, { onDelete: "cascade" }),
  materialName: text("material_name").notNull(),
  /** Business lot code (LOT-PUR-0001-001). Nullable until allocated or backfilled. */
  lotCode: text("lot_code"),
  itemTypeKey: text("item_type_key"),
  metalType: text("metal_type").notNull().default("gold"),
  purity: text("purity"),
  grossWeight: text("gross_weight"),
  netWeight: text("net_weight"),
  pcs: integer("pcs").notNull().default(1),
  costBasis: numeric("cost_basis", { precision: 12, scale: 2 }),
  lotOrigin: text("lot_origin").notNull().default("purchase"),
  parentMaterialLotId: integer("parent_material_lot_id"),
  sourceRefinementId: integer("source_refinement_id"),
  remainingNetWeight: numeric("remaining_net_weight", { precision: 10, scale: 3 }).notNull().default("0"),
  originalNetWeight: numeric("original_net_weight", { precision: 10, scale: 3 }),
  status: text("status").notNull().default("available"),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertMaterialStockLotSchema = createInsertSchema(materialStockLotsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertMaterialStockLot = z.infer<typeof insertMaterialStockLotSchema>;
export type MaterialStockLot = typeof materialStockLotsTable.$inferSelect;
