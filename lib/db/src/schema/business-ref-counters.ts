import { integer, pgTable, text } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

/**
 * Stage 2A — Drizzle model for review. Column exists in DB only after approved DDL
 * (see scripts/schema-review/business-reference-stage-2a.sql / future startupSchema steps).
 */
export const businessRefCountersTable = pgTable("business_ref_counters", {
  namespace: text("namespace").primaryKey(),
  lastValue: integer("last_value").notNull().default(0),
});

export const insertBusinessRefCounterSchema = createInsertSchema(businessRefCountersTable);
export type InsertBusinessRefCounter = z.infer<typeof insertBusinessRefCounterSchema>;
export type BusinessRefCounter = typeof businessRefCountersTable.$inferSelect;
