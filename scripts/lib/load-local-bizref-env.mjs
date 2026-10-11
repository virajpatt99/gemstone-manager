/**
 * Load gitignored `.env.local` for local PostgreSQL E2E only.
 * Never reads repo `.env` or Supabase DATABASE_URL.
 */
import fs from "node:fs";
import path from "node:path";

const ALLOWED_KEYS = new Set([
  "GEMSTONE_LOCAL_DATABASE_URL",
  "GEMSTONE_LOCAL_PGPASSWORD",
  "LOCAL_PGPASSWORD",
]);

function parseEnvLine(line) {
  if (!line || line.trim().startsWith("#")) return null;
  const i = line.indexOf("=");
  if (i === -1) return null;
  const key = line.slice(0, i).trim();
  if (!ALLOWED_KEYS.has(key)) return null;
  let val = line.slice(i + 1).trim();
  if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
    val = val.slice(1, -1);
  }
  return { key, val };
}

/**
 * @param {string} repoRoot
 * @returns {{ loadedKeys: string[] }}
 */
export function loadLocalBizrefEnv(repoRoot) {
  const envPath = path.join(repoRoot, ".env.local");
  const loadedKeys = [];
  if (!fs.existsSync(envPath)) {
    return { loadedKeys };
  }

  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const parsed = parseEnvLine(line);
    if (!parsed) continue;
    if (process.env[parsed.key]) continue;
    process.env[parsed.key] = parsed.val;
    loadedKeys.push(parsed.key);
  }

  if (!process.env.PGPASSWORD?.trim()) {
    const fromLocal =
      process.env.GEMSTONE_LOCAL_PGPASSWORD?.trim() || process.env.LOCAL_PGPASSWORD?.trim();
    if (fromLocal) {
      process.env.PGPASSWORD = fromLocal;
      loadedKeys.push("(PGPASSWORD from local pg secret key)");
    }
  }

  if (process.env.GEMSTONE_LOCAL_DATABASE_URL?.trim()) {
    assertLocalOnlyDatabaseUrl(process.env.GEMSTONE_LOCAL_DATABASE_URL);
  }

  return { loadedKeys };
}

function assertLocalOnlyDatabaseUrl(rawUrl) {
  const u = new URL(rawUrl.replace(/^postgres:/, "postgresql:"));
  const host = u.hostname.toLowerCase();
  if (!["127.0.0.1", "localhost", "::1"].includes(host)) {
    throw new Error("GEMSTONE_LOCAL_DATABASE_URL must use localhost (refusing remote host in .env.local)");
  }
  if (/supabase|pooler\.supabase|aws-[0-9]+-/.test(rawUrl)) {
    throw new Error("GEMSTONE_LOCAL_DATABASE_URL must not point at Supabase");
  }
}
