/**
 * file_url values accepted on historical-bill update.
 * A scan for an existing bill is uploaded with that bill id and a one-time token.
 * The token can be redeemed only for that bill, only once, and only before it expires.
 * Arbitrary http(s) URLs and other buckets are rejected. An existing link is not replaced.
 */
import { randomUUID } from "node:crypto";

export const BILL_SCAN_UPLOAD_TTL_MS = 15 * 60 * 1000;

export type BillScanUploadGrant = {
  token: string;
  billId: number;
  fileUrl: string;
  expiresAt: number;
  used: boolean;
};

export function issueBillScanUploadGrant(
  billId: number,
  fileUrl: string,
  now = Date.now(),
  token = randomUUID(),
): BillScanUploadGrant {
  return { token, billId, fileUrl, expiresAt: now + BILL_SCAN_UPLOAD_TTL_MS, used: false };
}

export type HistoricalBillFileUrlDecision =
  | { action: "omit" }
  | { action: "set"; fileUrl: string }
  | { action: "reject"; status: 400 | 409; error: string };

const SAFE_SEGMENT = /^[A-Za-z0-9._-]+$/;

export function isSupportedHistoricalBillFileUrl(raw: string): boolean {
  const url = raw.trim();
  if (!url || url.length > 500) return false;
  if (/[\u0000-\u001f]/.test(url) || url.includes("..") || url.includes("\\") || url.includes("://") || url.startsWith("//")) {
    return false;
  }
  if (url.startsWith("/api/uploads/bills/")) {
    return SAFE_SEGMENT.test(url.slice("/api/uploads/bills/".length));
  }
  if (url.startsWith("/objects/bills/")) {
    const rest = url.slice("/objects/bills/".length);
    return rest.length > 0 && rest.split("/").every((part) => SAFE_SEGMENT.test(part));
  }
  if (url.startsWith("/api/storage/bills/")) {
    const rest = url.slice("/api/storage/bills/".length);
    return rest.length > 0 && rest.split("/").every((part) => part.length > 0 && !part.includes("%2e%2e"));
  }
  if (url.startsWith("bills/")) {
    const rest = url.slice("bills/".length);
    return rest.length > 0 && rest.split("/").every((part) => SAFE_SEGMENT.test(part));
  }
  return false;
}

export function assessHistoricalBillFileUrlPatch(
  existingFileUrl: string | null | undefined,
  requested: unknown,
): HistoricalBillFileUrlDecision {
  if (requested === undefined) return { action: "omit" };
  const existing = typeof existingFileUrl === "string" && existingFileUrl.trim() ? existingFileUrl.trim() : null;
  const clearing = requested === null || (typeof requested === "string" && requested.trim() === "");
  if (clearing) {
    if (existing) {
      return { action: "reject", status: 409, error: "This bill already has a scan; refusing to overwrite" };
    }
    return { action: "omit" };
  }
  if (typeof requested !== "string" || !isSupportedHistoricalBillFileUrl(requested)) {
    return { action: "reject", status: 400, error: "Invalid bill file URL" };
  }
  const fileUrl = requested.trim();
  if (existing && existing !== fileUrl) {
    return { action: "reject", status: 409, error: "This bill already has a scan; refusing to overwrite" };
  }
  return { action: "set", fileUrl };
}

export type BillScanGrantDecision =
  | { ok: true; grants: BillScanUploadGrant[] }
  | { ok: false; status: 400 | 409; error: string; grants: BillScanUploadGrant[] };

/** Redeem a scan token for one bill. Wrong-target and expired tokens stay unused. */
export function consumeBillScanUploadGrant(
  grants: readonly BillScanUploadGrant[],
  input: { token: unknown; billId: number; fileUrl: string; now?: number },
): BillScanGrantDecision {
  const now = input.now ?? Date.now();
  const token = typeof input.token === "string" ? input.token.trim() : "";
  if (!token) {
    return { ok: false, status: 400, error: "Scan upload token is required", grants: [...grants] };
  }
  const index = grants.findIndex((grant) => grant.token === token);
  if (index < 0) {
    return { ok: false, status: 400, error: "Scan upload token is not valid", grants: [...grants] };
  }
  const grant = grants[index];
  if (grant.used) {
    return { ok: false, status: 409, error: "This scan upload was already used", grants: [...grants] };
  }
  if (now >= grant.expiresAt) {
    return { ok: false, status: 400, error: "Scan upload token has expired", grants: [...grants] };
  }
  if (grant.billId !== input.billId) {
    return { ok: false, status: 409, error: "This scan was uploaded for a different bill", grants: [...grants] };
  }
  if (grant.fileUrl !== input.fileUrl) {
    return { ok: false, status: 400, error: "Scan upload token does not match this file", grants: [...grants] };
  }
  const next = grants.map((row, i) => (i === index ? { ...row, used: true } : row));
  return { ok: true, grants: next };
}
