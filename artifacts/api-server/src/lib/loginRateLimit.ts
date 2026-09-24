/** Process-local in-memory rate limiters for auth endpoints. */

const WINDOW_MS = 15 * 60 * 1000;

/** Failed login attempts per mobile (existing baseline). */
const MAX_LOGIN_MOBILE = 10;

/** Failed login attempts per client IP (secondary signal). */
const MAX_LOGIN_IP = 30;

/** Failed self-service PIN change attempts per user. */
const MAX_PIN_CHANGE_FAILURES = 5;

/** Owner/admin PIN reset operations per acting owner. */
const MAX_OWNER_PIN_RESETS = 15;

type Entry = { count: number; resetAt: number };
export type RateLimitResult = { allowed: boolean; retryAfterSec?: number };

function checkEntry(store: Map<string, Entry>, key: string, max: number): RateLimitResult {
  const now = Date.now();
  const entry = store.get(key);
  if (!entry || now > entry.resetAt) return { allowed: true };
  if (entry.count >= max) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  return { allowed: true };
}

function recordEntry(store: Map<string, Entry>, key: string): void {
  const now = Date.now();
  const entry = store.get(key);
  if (!entry || now > entry.resetAt) {
    store.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return;
  }
  entry.count += 1;
}

function clearEntry(store: Map<string, Entry>, key: string): void {
  store.delete(key);
}

const loginMobileAttempts = new Map<string, Entry>();
const loginIpAttempts = new Map<string, Entry>();
const pinChangeFailures = new Map<string, Entry>();
const ownerPinResetAttempts = new Map<string, Entry>();

export function checkLoginAllowed(mobile: string): RateLimitResult {
  return checkEntry(loginMobileAttempts, mobile.trim(), MAX_LOGIN_MOBILE);
}

export function recordLoginFailure(mobile: string): void {
  recordEntry(loginMobileAttempts, mobile.trim());
}

export function clearLoginAttempts(mobile: string): void {
  clearEntry(loginMobileAttempts, mobile.trim());
}

export function checkLoginIpAllowed(ip: string): RateLimitResult {
  const key = ip.trim() || "unknown";
  return checkEntry(loginIpAttempts, key, MAX_LOGIN_IP);
}

export function recordLoginIpFailure(ip: string): void {
  recordEntry(loginIpAttempts, ip.trim() || "unknown");
}

export function checkPinChangeAllowed(userId: number): RateLimitResult {
  return checkEntry(pinChangeFailures, String(userId), MAX_PIN_CHANGE_FAILURES);
}

export function recordPinChangeFailure(userId: number): void {
  recordEntry(pinChangeFailures, String(userId));
}

export function clearPinChangeAttempts(userId: number): void {
  clearEntry(pinChangeFailures, String(userId));
}

export function checkOwnerPinResetAllowed(ownerId: number): RateLimitResult {
  return checkEntry(ownerPinResetAttempts, String(ownerId), MAX_OWNER_PIN_RESETS);
}

export function recordOwnerPinResetAttempt(ownerId: number): void {
  recordEntry(ownerPinResetAttempts, String(ownerId));
}

/** Test-only: clears all in-memory rate limit state. */
export function __resetAllRateLimitsForTests(): void {
  loginMobileAttempts.clear();
  loginIpAttempts.clear();
  pinChangeFailures.clear();
  ownerPinResetAttempts.clear();
}
