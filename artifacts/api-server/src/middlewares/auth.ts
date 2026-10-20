import { type Request, type Response, type NextFunction } from "express";
import { logger } from "../lib/logger";
import { refreshCurrentUser } from "../lib/sessionAuth";
import type { BillScanUploadGrant } from "../lib/historicalBillFileUrl";

export type UserRole = "owner" | "manager" | "worker" | "customer";

export interface SessionUser {
  id: number;
  name: string;
  mobile: string;
  role: UserRole;
  avatarUrl?: string | null;
}

declare module "express-session" {
  interface SessionData {
    user?: SessionUser;
    /** One-time scan uploads bound to a historical bill id. */
    billScanUploadGrants?: BillScanUploadGrant[];
  }
}

function handleAuthRefreshError(err: unknown, res: Response): void {
  logger.error({ err }, "Auth refresh error");
  res.status(500).json({ error: "Internal server error" });
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  refreshCurrentUser(req)
    .then((user) => {
      if (!user) {
        res.status(401).json({ error: "Not authenticated" });
        return;
      }
      next();
    })
    .catch((err) => handleAuthRefreshError(err, res));
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    refreshCurrentUser(req)
      .then((user) => {
        if (!user) {
          res.status(401).json({ error: "Not authenticated" });
          return;
        }
        if (!roles.includes(user.role)) {
          res.status(403).json({ error: "Forbidden" });
          return;
        }
        next();
      })
      .catch((err) => handleAuthRefreshError(err, res));
  };
}

/** owner, manager, worker — shop staff only */
export const requireStaff = requireRole("owner", "manager", "worker");

/** owner and manager — operational management */
export const requireManagement = requireRole("owner", "manager");

/** owner only */
export const requireOwner = requireRole("owner");
