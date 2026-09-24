import { pgTable, text, serial, timestamp, integer, numeric, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { materialStockLotsTable } from "./material-stock";
import { usersTable } from "./users";

export const materialOpeningRecordsTable = pgTable("material_opening_records", {
  id: serial("id").primaryKey(),
  materialLotId: integer("material_lot_id")
    .notNull()
    .references(() => materialStockLotsTable.id, { onDelete: "restrict" }),
  openingWeight: numeric("opening_weight", { precision: 10, scale: 3 }).notNull(),
  reason: text("reason").notNull(),
  reference: text("reference").notNull().unique(),
  createdBy: integer("created_by").references(() => usersTable.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  metadata: jsonb("metadata"),
});

export const insertMaterialOpeningRecordSchema = createInsertSchema(materialOpeningRecordsTable).omit({
  id: true,
  createdAt: true,
});

export type InsertMaterialOpeningRecord = z.infer<typeof insertMaterialOpeningRecordSchema>;
export type MaterialOpeningRecord = typeof materialOpeningRecordsTable.$inferSelect;
