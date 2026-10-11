import type { Request, Response, NextFunction } from "express";
import { isProductionEnvironment } from "../lib/config";
import { isAllowedDevelopmentOriginHostname } from "../lib/devAllowedOrigins";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function normalizeOriginUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return null;
  }
}

/** Expected same-origin URL from the incoming request (uses trust proxy for protocol). */
export function getExpectedRequestOrigin(req: Request): string | null {
  const host = req.get("host")?.trim();
  if (!host) return null;
  const protocol = req.protocol || "http";
  return `${protocol}://${host}`;
}

function isAllowedDevelopmentOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    return isAllowedDevelopmentOriginHostname(parsed.hostname);
  } catch {
    return false;
  }
}

function resolveSubmittedOrigin(req: Request): string | null {
  const originHeader = req.get("origin")?.trim();
  if (originHeader) return normalizeOriginUrl(originHeader);

  const refererHeader = req.get("referer")?.trim();
  if (refererHeader) return normalizeOriginUrl(refererHeader);

  return null;
}

function validateProductionOrigin(req: Request): boolean {
  const expected = getExpectedRequestOrigin(req);
  if (!expected) return false;

  const submitted = resolveSubmittedOrigin(req);
  if (!submitted) return false;

  return submitted === expected;
}

function validateDevelopmentOrigin(req: Request): boolean {
  const submitted = resolveSubmittedOrigin(req);
  if (!submitted) return true;
  return isAllowedDevelopmentOrigin(submitted);
}

/**
 * Lightweight same-origin CSRF defense for state-changing /api requests.
 * Production requires a matching Origin or Referer; development allows missing headers for e2e/tools.
 */
export function csrfOriginGuard(req: Request, res: Response, next: NextFunction): void {
  const method = req.method.toUpperCase();
  if (!MUTATING_METHODS.has(method)) {
    next();
    return;
  }

  const ok = isProductionEnvironment()
    ? validateProductionOrigin(req)
    : validateDevelopmentOrigin(req);

  if (!ok) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  next();
}
