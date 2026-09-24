import { pgTable, text, serial, timestamp, integer, numeric } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";
import { purchasesTable, purchaseItemsTable } from "./purchases";
import { materialStockLotsTable } from "./material-stock";

/** Records refine/rework processing of an existing material stock lot (not a new purchase). */
export const materialRefinementsTable = pgTable("material_refinements", {
  id: serial("id").primaryKey(),
  refinementNumber: text("refinement_number").notNull(),
  materialLotId: integer("material_lot_id")
    .notNull()
    .references(() => materialStockLotsTable.id, { onDelete: "cascade" }),
  purchaseId: integer("purchase_id").references(() => purchasesTable.id, { onDelete: "cascade" }),
  purchaseItemId: integer("purchase_item_id").references(() => purchaseItemsTable.id, { onDelete: "cascade" }),
  processedBy: integer("processed_by").references(() => usersTable.id, { onDelete: "set null" }),
  notes: text("notes"),
  inputWeight: numeric("input_weight", { precision: 10, scale: 3 }),
  outputWeight: numeric("output_weight", { precision: 10, scale: 3 }),
  wastageWeight: numeric("wastage_weight", { precision: 10, scale: 3 }),
  inputPurity: text("input_purity"),
  outputPurity: text("output_purity"),
  metalType: text("metal_type").default("gold"),
  resultingMaterialLotId: integer("resulting_material_lot_id"),
  /** Finished product created from this refinement (if applicable). */
  resultingProductId: integer("resulting_product_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertMaterialRefinementSchema = createInsertSchema(materialRefinementsTable).omit({
  id: true,
  createdAt: true,
});

export type InsertMaterialRefinement = z.infer<typeof insertMaterialRefinementSchema>;
export type MaterialRefinement = typeof materialRefinementsTable.$inferSelect;
