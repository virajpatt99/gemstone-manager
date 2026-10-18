import { pgTable, text, serial, timestamp, pgEnum, date } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const userRoleEnum = pgEnum("user_role", ["owner", "manager", "worker", "customer"]);

export const usersTable = pgTable("users", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  mobile: text("mobile").notNull().unique(),
  pinHash: text("pin_hash").notNull(),
  role: userRoleEnum("role").notNull().default("worker"),
  avatarUrl: text("avatar_url"),
  email: text("email"),
  address: text("address"),
  notes: text("notes"),
  joiningDate: date("joining_date"),
  status: text("status").notNull().default("active"),
  /** Set when soft-deleted/archived; login blocked while status is archived. */
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertUserSchema = createInsertSchema(usersTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof usersTable.$inferSelect;
