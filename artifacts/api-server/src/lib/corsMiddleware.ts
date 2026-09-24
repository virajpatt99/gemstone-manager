import cors from "cors";
import type { Express } from "express";
import { isProductionEnvironment } from "./config";

/**
 * Production serves API + SPA on the same origin — CORS is not required.
 * Development keeps permissive CORS for split localhost ports (Vite + API).
 */
export function configureCors(app: Express): void {
  if (isProductionEnvironment()) {
    return;
  }

  app.use(cors({ origin: true, credentials: true }));
}
