import { pgTable, text, serial, integer, timestamp, jsonb, numeric, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { materialStockLotsTable } from "./material-stock";

export const materialLotMovementsTable = pgTable(
  "material_lot_movements",
  {
    id: serial("id").primaryKey(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    movementType: text("movement_type").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: integer("entity_id").notNull(),
    materialLotId: integer("material_lot_id").notNull().references(() => materialStockLotsTable.id),
    weightDelta: numeric("weight_delta", { precision: 12, scale: 3 }).notNull(),
    weightBefore: numeric("weight_before", { precision: 12, scale: 3 }).notNull(),
    weightAfter: numeric("weight_after", { precision: 12, scale: 3 }).notNull(),
    pcsDelta: integer("pcs_delta"),
    reference: text("reference"),
    userId: integer("user_id"),
    userName: text("user_name"),
    reason: text("reason"),
    metadata: jsonb("metadata"),
  },
  (table) => [
    index("idx_material_lot_movements_lot_created").on(table.materialLotId, table.createdAt),
    index("idx_material_lot_movements_entity").on(table.entityType, table.entityId),
  ],
);

export const insertMaterialLotMovementSchema = createInsertSchema(materialLotMovementsTable).omit({
  id: true,
  createdAt: true,
});

export type InsertMaterialLotMovement = z.infer<typeof insertMaterialLotMovementSchema>;
export type MaterialLotMovement = typeof materialLotMovementsTable.$inferSelect;
