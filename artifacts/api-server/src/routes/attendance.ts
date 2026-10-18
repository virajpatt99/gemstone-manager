import { Router } from "express";
import bcrypt from "bcryptjs";
import { db, usersTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { requireStaff, requireManagement } from "../middlewares/auth";
import { logger } from "../lib/logger";
import { addDaysYmd, localYmd } from "../lib/reportStats";

const router = Router();

/** Shop-local calendar day (Asia/Kolkata) — never UTC toISOString date. */
function shopToday(): string {
  return localYmd(new Date());
}

router.post("/attendance/clock-in", requireStaff, async (req, res) => {
  try {
    const { pin, time } = req.body;
    const userId = req.session.user!.id;
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId));
    if (!user) { res.status(401).json({ error: "User not found" }); return; }
    if (user.status === "archived" || user.status === "inactive") {
      res.status(403).json({ error: "Account cannot clock in" });
      return;
    }
    const valid = await bcrypt.compare(String(pin), user.pinHash);
    if (!valid) { res.status(401).json({ error: "Incorrect PIN" }); return; }
    const today = shopToday();
    const clockTime = time || new Date().toTimeString().slice(0, 5);
    await db.execute(sql`
      INSERT INTO attendance (user_id, worker_name, date, clock_in, mark_status)
      VALUES (${userId}, ${user.name}, ${today}, ${clockTime}, 'present')
      ON CONFLICT (user_id, date) DO UPDATE SET
        clock_in = ${clockTime},
        mark_status = COALESCE(attendance.mark_status, 'present'),
        worker_name = ${user.name}
    `);
    res.json({ success: true, clockIn: clockTime, date: today });
  } catch (err) {
    logger.error({ err }, "Clock in error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/attendance/clock-out", requireStaff, async (req, res) => {
  try {
    const { pin, time } = req.body;
    const userId = req.session.user!.id;
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId));
    if (!user) { res.status(401).json({ error: "User not found" }); return; }
    if (user.status === "archived" || user.status === "inactive") {
      res.status(403).json({ error: "Account cannot clock out" });
      return;
    }
    const valid = await bcrypt.compare(String(pin), user.pinHash);
    if (!valid) { res.status(401).json({ error: "Incorrect PIN" }); return; }
    const today = shopToday();
    const clockTime = time || new Date().toTimeString().slice(0, 5);
    await db.execute(sql`
      INSERT INTO attendance (user_id, worker_name, date, clock_out, mark_status)
      VALUES (${userId}, ${user.name}, ${today}, ${clockTime}, 'present')
      ON CONFLICT (user_id, date) DO UPDATE SET
        clock_out = ${clockTime},
        mark_status = COALESCE(attendance.mark_status, 'present'),
        worker_name = ${user.name}
    `);
    res.json({ success: true, clockOut: clockTime, date: today });
  } catch (err) {
    logger.error({ err }, "Clock out error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/attendance/today", requireStaff, async (req, res) => {
  try {
    const userId = req.session.user!.id;
    const today = shopToday();
    const result = await db.execute(sql`
      SELECT * FROM attendance WHERE user_id = ${userId} AND date = ${today} LIMIT 1
    `);
    res.json(result.rows[0] ?? null);
  } catch (err) {
    logger.error({ err }, "Get today attendance error");
    res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * Manager roster for a selected date: all active staff + any attendance row for that date.
 * Does NOT invent historical absent rows for past dates unless the manager explicitly marks them
 * via POST /attendance/mark.
 */
router.get("/attendance", requireManagement, async (req, res) => {
  try {
    const { date } = req.query as { date?: string };
    const day = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : shopToday();

    const staff = await db.execute(sql`
      SELECT id, name, role, status
      FROM users
      WHERE role IN ('owner', 'manager', 'worker')
        AND status IS DISTINCT FROM 'archived'
      ORDER BY name ASC
    `);

    const records = await db.execute(sql`
      SELECT * FROM attendance WHERE date = ${day} ORDER BY worker_name ASC
    `);
    const byUser = new Map<number, Record<string, unknown>>();
    for (const row of records.rows as Array<Record<string, unknown>>) {
      byUser.set(Number(row.user_id), row);
    }

    const roster = (staff.rows as Array<Record<string, unknown>>).map((u) => {
      const rec = byUser.get(Number(u.id));
      const markStatus =
        (rec?.mark_status as string | null | undefined) ??
        (rec?.clock_in ? "present" : null);
      return {
        userId: u.id,
        workerName: u.name,
        role: u.role,
        status: u.status,
        date: day,
        recordId: rec?.id ?? null,
        clockIn: rec?.clock_in ?? null,
        clockOut: rec?.clock_out ?? null,
        markStatus,
        recorded: Boolean(rec),
      };
    });

    res.json({ date: day, shopToday: shopToday(), roster });
  } catch (err) {
    logger.error({ err }, "Get attendance error");
    res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * Manager Present/Absent for a selected date.
 * Creates/updates ONLY the requested (userId, date) row — never backfills other days.
 */
router.post("/attendance/mark", requireManagement, async (req, res) => {
  try {
    const userId = parseInt(String(req.body.userId), 10);
    const date = String(req.body.date ?? "").trim();
    const markStatus = String(req.body.markStatus ?? "").trim().toLowerCase();
    if (!userId || Number.isNaN(userId)) {
      res.status(400).json({ error: "userId required" });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      res.status(400).json({ error: "date must be YYYY-MM-DD" });
      return;
    }
    if (markStatus !== "present" && markStatus !== "absent") {
      res.status(400).json({ error: "markStatus must be present or absent" });
      return;
    }
    // Do not allow marking far-future dates (tomorrow+) — avoid accidental fabrication.
    const today = shopToday();
    if (date > today) {
      res.status(400).json({ error: "Cannot mark attendance for a future date" });
      return;
    }

    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId));
    if (!user) {
      res.status(404).json({ error: "Staff not found" });
      return;
    }
    if (user.status === "archived") {
      res.status(400).json({ error: "Cannot mark attendance for archived staff" });
      return;
    }

    await db.execute(sql`
      INSERT INTO attendance (user_id, worker_name, date, mark_status)
      VALUES (${userId}, ${user.name}, ${date}, ${markStatus})
      ON CONFLICT (user_id, date) DO UPDATE SET
        mark_status = ${markStatus},
        worker_name = ${user.name}
    `);
    res.json({ success: true, userId, date, markStatus });
  } catch (err) {
    logger.error({ err }, "Mark attendance error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;

// Re-export helper for tests (shop-local day arithmetic).
export { shopToday, addDaysYmd };
