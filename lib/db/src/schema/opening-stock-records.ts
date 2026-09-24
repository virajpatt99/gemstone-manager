import { pgTable, text, serial, timestamp, integer, date, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { productsTable } from "./products";
import { usersTable } from "./users";

export const openingStockRecordsTable = pgTable("opening_stock_records", {
  id: serial("id").primaryKey(),
  productId: integer("product_id").notNull().references(() => productsTable.id, { onDelete: "restrict" }),
  quantity: integer("quantity").notNull(),
  effectiveDate: date("effective_date").notNull(),
  reason: text("reason").notNull(),
  reference: text("reference").notNull().unique(),
  createdBy: integer("created_by").references(() => usersTable.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  metadata: jsonb("metadata"),
});

export const insertOpeningStockRecordSchema = createInsertSchema(openingStockRecordsTable).omit({
  id: true,
  createdAt: true,
});

export type InsertOpeningStockRecord = z.infer<typeof insertOpeningStockRecordSchema>;
export type OpeningStockRecord = typeof openingStockRecordsTable.$inferSelect;
