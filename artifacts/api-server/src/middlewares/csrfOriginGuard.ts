import type { Request, Response, NextFunction } from "express";
import { isProductionEnvironment } from "../lib/config";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Known local dev origins (Vite UI + API). */
const DEV_ORIGIN_HOSTS = new Set(["localhost", "127.0.0.1"]);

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

function parseIpv4Octets(hostname: string): [number, number, number, number] | null {
  const parts = hostname.split(".");
  if (parts.length !== 4) return null;

  const octets: number[] = [];
  for (const part of parts) {
    if (!/^(?:\d|[1-9]\d|1\d\d|2[0-4]\d|25[0-5])$/.test(part)) return null;
    octets.push(Number(part));
  }

  return octets as [number, number, number, number];
}

/** RFC1918 private IPv4 ranges — allowed in development for LAN Vite access only. */
function isPrivateLanHostname(hostname: string): boolean {
  const octets = parseIpv4Octets(hostname);
  if (!octets) return false;
  const [a, b] = octets;
  if (a === 10) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

function isAllowedDevelopmentOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    const { hostname } = parsed;
    return DEV_ORIGIN_HOSTS.has(hostname) || isPrivateLanHostname(hostname);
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
