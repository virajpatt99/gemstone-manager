import { Router, type IRouter } from "express";
import { HealthCheckResponse } from "@workspace/api-zod";
import { logger } from "../lib/logger";
import { pingDatabase } from "../lib/dbHealth";

const router: IRouter = Router();

router.get("/healthz", async (_req, res) => {
  try {
    await pingDatabase();
    const data = HealthCheckResponse.parse({ status: "ok" });
    res.status(200).json(data);
  } catch (err) {
    logger.error({ err }, "Health check database connectivity failed");
    res.status(503).json({ status: "unhealthy" });
  }
});

export default router;
