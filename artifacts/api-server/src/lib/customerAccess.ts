import { db, customersTable } from "@workspace/db";
import { eq, and, isNull } from "drizzle-orm";
import type { SessionUser } from "../middlewares/auth";

/**
 * Maps a customer-role login user to their customers-table record.
 * 1. Explicit FK: customers.user_id = users.id (preferred)
 * 2. Mobile match (compatibility fallback for unlinked legacy accounts)
 * 3. Id match only when customer.user_id IS NULL (legacy/test; never overrides FK)
 */
export async function resolveCustomerIdForUser(user: SessionUser): Promise<number | null> {
  if (user.role !== "customer") return null;

  const [byFk] = await db
    .select({ id: customersTable.id })
    .from(customersTable)
    .where(eq(customersTable.userId, user.id))
    .limit(1);
  if (byFk) return byFk.id;

  const byMobile = await db
    .select({ id: customersTable.id })
    .from(customersTable)
    .where(eq(customersTable.mobile, user.mobile));
  if (byMobile.length > 1) return null;
  if (byMobile.length === 1) return byMobile[0].id;

  const [byId] = await db
    .select({ id: customersTable.id })
    .from(customersTable)
    .where(and(eq(customersTable.id, user.id), isNull(customersTable.userId)))
    .limit(1);
  return byId?.id ?? null;
}

export async function customerOwnsRecord(user: SessionUser, customerId: number): Promise<boolean> {
  if (user.role !== "customer") return false;

  const [byFk] = await db
    .select({ id: customersTable.id })
    .from(customersTable)
    .where(and(eq(customersTable.id, customerId), eq(customersTable.userId, user.id)))
    .limit(1);
  if (byFk) return true;

  const resolved = await resolveCustomerIdForUser(user);
  return resolved != null && resolved === customerId;
}

/** Link a customer record to a customer-role user (owner action). Returns false if already linked. */
export async function linkCustomerToUser(customerId: number, userId: number): Promise<boolean> {
  const [updated] = await db
    .update(customersTable)
    .set({ userId })
    .where(and(eq(customersTable.id, customerId), isNull(customersTable.userId)))
    .returning({ id: customersTable.id });
  return Boolean(updated);
}
