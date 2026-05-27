import { Router } from "express";
import bcrypt from "bcryptjs";
import { db, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { logger } from "../lib/logger";

const router = Router();

function requireAuth(req: any, res: any, next: any) {
  if (!req.session.user) { res.status(401).json({ error: "Not authenticated" }); return; }
  next();
}

router.post("/attendance/clock-in", requireAuth, async (req, res) => {
  try {
    const { pin, time } = req.body;
    const userId = req.session.user.id;
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId));
    if (!user) { res.status(401).json({ error: "User not found" }); return; }
    const valid = await bcrypt.compare(String(pin), user.pinHash);
    if (!valid) { res.status(401).json({ error: "Incorrect PIN" }); return; }
    const today = new Date().toISOString().split("T")[0];
    const clockTime = time || new Date().toTimeString().slice(0, 5);
    await db.execute(sql`
      INSERT INTO attendance (user_id, worker_name, date, clock_in)
      VALUES (${userId}, ${user.name}, ${today}, ${clockTime})
      ON CONFLICT (user_id, date) DO UPDATE SET clock_in = ${clockTime}
    `);
    res.json({ success: true, clockIn: clockTime });
  } catch (err) {
    logger.error({ err }, "Clock in error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/attendance/clock-out", requireAuth, async (req, res) => {
  try {
    const { pin, time } = req.body;
    const userId = req.session.user.id;
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId));
    if (!user) { res.status(401).json({ error: "User not found" }); return; }
    const valid = await bcrypt.compare(String(pin), user.pinHash);
    if (!valid) { res.status(401).json({ error: "Incorrect PIN" }); return; }
    const today = new Date().toISOString().split("T")[0];
    const clockTime = time || new Date().toTimeString().slice(0, 5);
    await db.execute(sql`
      INSERT INTO attendance (user_id, worker_name, date, clock_out)
      VALUES (${userId}, ${user.name}, ${today}, ${clockTime})
      ON CONFLICT (user_id, date) DO UPDATE SET clock_out = ${clockTime}
    `);
    res.json({ success: true, clockOut: clockTime });
  } catch (err) {
    logger.error({ err }, "Clock out error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/attendance/today", requireAuth, async (req, res) => {
  try {
    const userId = req.session.user.id;
    const today = new Date().toISOString().split("T")[0];
    const result = await db.execute(sql`
      SELECT * FROM attendance WHERE user_id = ${userId} AND date = ${today} LIMIT 1
    `);
    res.json(result.rows[0] ?? null);
  } catch (err) {
    logger.error({ err }, "Get today attendance error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/attendance", requireAuth, async (req, res) => {
  try {
    if (req.session.user.role !== "owner") { res.status(403).json({ error: "Owner only" }); return; }
    const { date } = req.query as { date?: string };
    const result = date
      ? await db.execute(sql`SELECT * FROM attendance WHERE date = ${date} ORDER BY worker_name ASC`)
      : await db.execute(sql`SELECT * FROM attendance ORDER BY date DESC, worker_name ASC LIMIT 200`);
    res.json(result.rows);
  } catch (err) {
    logger.error({ err }, "Get attendance error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
