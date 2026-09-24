import { pgTable, text, serial, timestamp, integer, numeric, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { materialStockLotsTable } from "./material-stock";
import { usersTable } from "./users";

export const materialAdjustmentsTable = pgTable("material_adjustments", {
  id: serial("id").primaryKey(),
  materialLotId: integer("material_lot_id")
    .notNull()
    .references(() => materialStockLotsTable.id, { onDelete: "restrict" }),
  systemWeight: numeric("system_weight", { precision: 10, scale: 3 }).notNull(),
  physicalWeight: numeric("physical_weight", { precision: 10, scale: 3 }).notNull(),
  adjustmentDelta: numeric("adjustment_delta", { precision: 10, scale: 3 }).notNull(),
  remainingAfter: numeric("remaining_after", { precision: 10, scale: 3 }).notNull(),
  reason: text("reason").notNull(),
  reference: text("reference").notNull().unique(),
  createdBy: integer("created_by").references(() => usersTable.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  metadata: jsonb("metadata"),
});

export const insertMaterialAdjustmentSchema = createInsertSchema(materialAdjustmentsTable).omit({
  id: true,
  createdAt: true,
});

export type InsertMaterialAdjustment = z.infer<typeof insertMaterialAdjustmentSchema>;
export type MaterialAdjustment = typeof materialAdjustmentsTable.$inferSelect;
