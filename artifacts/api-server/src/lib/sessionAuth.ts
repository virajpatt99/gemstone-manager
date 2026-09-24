import { type Request } from "express";
import { sql } from "drizzle-orm";
import { db, usersTable, type User } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "./logger";
import type { SessionUser, UserRole } from "../middlewares/auth";

type DbExecutor = Pick<typeof db, "execute">;

export function toSessionUser(user: User): SessionUser {
  return {
    id: user.id,
    name: user.name,
    mobile: user.mobile,
    role: user.role as UserRole,
    avatarUrl: user.avatarUrl ?? null,
  };
}

export function destroySession(req: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.destroy((err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

/**
 * Loads the current user from PostgreSQL, refreshes req.session.user, or
 * destroys the session when the user is missing or inactive.
 */
export async function refreshCurrentUser(req: Request): Promise<SessionUser | null> {
  if (!req.session.user) return null;

  const userId = req.session.user.id;
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId));

  if (!user || user.status === "inactive") {
    try {
      await destroySession(req);
    } catch (err) {
      logger.error({ err, userId }, "Failed to destroy invalid session");
    }
    return null;
  }

  const sessionUser = toSessionUser(user);
  req.session.user = sessionUser;
  return sessionUser;
}

/** Deletes connect-pg-simple rows whose sess.user.id matches the given user. */
export async function invalidateUserSessions(
  executor: DbExecutor,
  userId: number,
  options?: { exceptSid?: string },
): Promise<void> {
  const userIdText = String(userId);
  if (options?.exceptSid) {
    await executor.execute(sql`
      DELETE FROM session
      WHERE (sess->'user'->>'id') = ${userIdText}
        AND sid <> ${options.exceptSid}
    `);
    return;
  }

  await executor.execute(sql`
    DELETE FROM session
    WHERE (sess->'user'->>'id') = ${userIdText}
  `);
}

export function shouldInvalidateSessionsForUserUpdate(
  target: User,
  updates: { status?: string; role?: string; pinHash?: string },
): boolean {
  if (updates.pinHash !== undefined) return true;
  if (updates.status !== undefined && updates.status !== target.status) {
    return updates.status === "inactive" || target.status === "inactive";
  }
  return false;
}
