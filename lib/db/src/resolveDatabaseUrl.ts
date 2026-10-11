/**
 * When DATABASE_URL has no embedded password, optionally merge PGPASSWORD.
 * Preserves the original string when a password is already present (avoids
 * re-encoding Supabase URLs). Does not throw — connect fails at query time
 * if auth is still incomplete.
 */
export function resolveDatabaseConnectionString(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error(
      "DATABASE_URL must be set. Did you forget to provision a database?",
    );
  }

  let u: URL;
  try {
    u = new URL(trimmed.replace(/^postgres:/, "postgresql:"));
  } catch {
    return trimmed;
  }

  if (u.password) {
    return trimmed;
  }

  const pg = process.env.PGPASSWORD;
  if (typeof pg === "string" && pg.length > 0) {
    u.password = pg;
    return u.toString();
  }

  return trimmed;
}
