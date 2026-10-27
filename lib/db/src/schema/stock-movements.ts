import { pgTable, text, serial, integer, timestamp, jsonb, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { productsTable } from "./products";

export const stockMovementsTable = pgTable(
  "stock_movements",
  {
    id: serial("id").primaryKey(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    movementType: text("movement_type").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: integer("entity_id").notNull(),
    productId: integer("product_id").notNull().references(() => productsTable.id),
    quantityDelta: integer("quantity_delta").notNull(),
    quantityBefore: integer("quantity_before").notNull(),
    quantityAfter: integer("quantity_after").notNull(),
    reference: text("reference"),
    userId: integer("user_id"),
    userName: text("user_name"),
    reason: text("reason"),
    /** Name and colour at the time of the movement. Null on older rows. */
    productLabel: text("product_label"),
    variantColor: text("variant_color"),
    metadata: jsonb("metadata"),
  },
  (table) => [
    index("idx_stock_movements_product_created").on(table.productId, table.createdAt),
    index("idx_stock_movements_entity").on(table.entityType, table.entityId),
  ],
);

export const insertStockMovementSchema = createInsertSchema(stockMovementsTable).omit({
  id: true,
  createdAt: true,
});

export type InsertStockMovement = z.infer<typeof insertStockMovementSchema>;
export type StockMovement = typeof stockMovementsTable.$inferSelect;
