const DEV_SESSION_SECRET = "dev-secret-change-in-prod";

export function isProductionEnvironment(): boolean {
  return process.env.NODE_ENV === "production";
}

function missing(value: string | undefined): boolean {
  return !value || value.trim().length === 0;
}

/** Validates SUPABASE_URL shape without network I/O or logging the value. */
export function isPlausibleSupabaseUrl(raw: string): boolean {
  const value = raw.trim();
  if (!value) return false;

  if (/^https?:\/\//i.test(value)) {
    try {
      const parsed = new URL(value);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
      if (!parsed.hostname || /\s/.test(parsed.hostname)) return false;
      if (parsed.username || parsed.password) return false;
      return true;
    } catch {
      return false;
    }
  }

  // Bare project ref or host — normalized at runtime by storageService.
  return /^[a-z0-9-]+(\.supabase\.co)?$/i.test(value);
}

/**
 * Production DATABASE_URL shape checks (no network). Never returns or embeds the URL,
 * password, or full username — only safe configuration guidance.
 *
 * Supabase Session/Transaction pooler rejects bare role `postgres`; the URI user must
 * be `postgres.<project-ref>` (e.g. postgres.zeocbumwgwhlagbeqgsq).
 */
export function getProductionDatabaseUrlErrors(
  rawUrl: string | undefined,
): string[] {
  const errors: string[] = [];
  const trimmed = rawUrl?.trim();
  if (!trimmed) return errors;

  let parsed: URL;
  try {
    parsed = new URL(trimmed.replace(/^postgres:/i, "postgresql:"));
  } catch {
    errors.push("DATABASE_URL is not a valid PostgreSQL connection URL");
    return errors;
  }

  const host = (parsed.hostname || "").toLowerCase();
  let user = "";
  try {
    user = decodeURIComponent(parsed.username || "");
  } catch {
    errors.push("DATABASE_URL username is not valid percent-encoding");
    return errors;
  }

  if (host.includes("pooler.supabase.com")) {
    // Pooler auth identity is postgres.<project_ref>, never bare postgres.
    if (!/^postgres\.[a-z0-9]+$/i.test(user)) {
      errors.push(
        "DATABASE_URL on Supabase pooler must use username postgres.<project-ref> (Session pooler), not bare postgres",
      );
    }
  }

  return errors;
}

/**
 * Validates required environment configuration. Never logs secret values.
 * @throws Error with a safe message listing missing/invalid settings
 */
export function validateAppConfig(): void {
  const errors: string[] = [];

  if (missing(process.env.DATABASE_URL)) {
    errors.push("DATABASE_URL is required");
  }

  if (isProductionEnvironment()) {
    if (missing(process.env.PORT)) {
      errors.push("PORT is required in production");
    } else {
      const port = Number(process.env.PORT);
      if (!Number.isFinite(port) || port <= 0) {
        errors.push("PORT must be a positive number in production");
      }
    }

    if (missing(process.env.SESSION_SECRET)) {
      errors.push("SESSION_SECRET is required in production");
    }

    const supabaseUrl = process.env.SUPABASE_URL?.trim();
    if (!supabaseUrl) {
      errors.push("SUPABASE_URL is required in production");
    } else if (!isPlausibleSupabaseUrl(supabaseUrl)) {
      errors.push("SUPABASE_URL is invalid in production");
    }

    if (missing(process.env.SUPABASE_SERVICE_ROLE_KEY)) {
      errors.push("SUPABASE_SERVICE_ROLE_KEY is required in production");
    }

    errors.push(...getProductionDatabaseUrlErrors(process.env.DATABASE_URL));
  }

  if (errors.length > 0) {
    throw new Error(
      `Application configuration invalid:\n${errors.map((e) => `- ${e}`).join("\n")}`,
    );
  }
}

/**
 * Session signing secret for express-session.
 * Production must be configured explicitly via validateAppConfig / env.
 */
export function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured) return configured;

  if (isProductionEnvironment()) {
    throw new Error("SESSION_SECRET is required in production");
  }

  return DEV_SESSION_SECRET;
}
