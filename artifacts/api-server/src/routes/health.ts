import { Router, type IRouter } from "express";
import { sql } from "drizzle-orm";
import { HealthCheckResponse } from "@workspace/api-zod";
import { db } from "@workspace/db";
import { logger } from "../lib/logger";
import { pingDatabase } from "../lib/dbHealth";

const router: IRouter = Router();

router.get("/healthz", async (_req, res) => {
  try {
    await pingDatabase();
    const dbRow = await db.execute(sql`SELECT current_database() AS name`);
    const database = (dbRow.rows[0] as { name?: string } | undefined)?.name;
    const data = HealthCheckResponse.parse({
      status: "ok",
      ...(database ? { database } : {}),
    });
    res.status(200).json(data);
  } catch (err) {
    logger.error({ err }, "Health check database connectivity failed");
    res.status(503).json({ status: "unhealthy" });
  }
});

export default router;
