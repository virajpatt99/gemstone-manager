/**
 * Task 5F-2: production Supabase environment validation tests.
 * Run: node scripts/test-supabase-config.mjs
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const configPath = path.join(root, "artifacts", "api-server", "src", "lib", "config.ts");
const configImportPath = JSON.stringify(pathToFileURL(configPath).href);

const TEST_SECRET = "e2e-test-session-secret-do-not-use-in-production-9f3a";
const TEST_SERVICE_ROLE_KEY = "eyJ-test-service-role-key-do-not-log-or-print-abc123";

function runNode(script, env) {
  return spawnSync(process.execPath, ["--experimental-strip-types", "-e", script], {
    env: { ...process.env, ...env },
    encoding: "utf8",
  });
}

function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) process.exitCode = 1;
}

const validateOnly = `
  import { validateAppConfig } from ${configImportPath};
  validateAppConfig();
  console.log("OK");
`;

const validateCatch = `
  import { validateAppConfig } from ${configImportPath};
  try { validateAppConfig(); process.exit(0); }
  catch (e) { console.error(e instanceof Error ? e.message : String(e)); process.exit(1); }
`;

const devWithoutSupabase = `
  import { validateAppConfig } from ${configImportPath};
  validateAppConfig();
  console.log("DEV_OK");
`;

const urlShapeCases = `
  import { isPlausibleSupabaseUrl } from ${configImportPath};
  const cases = [
    ["https://example.supabase.co", true],
    ["http://localhost:54321", true],
    ["my-project-ref", true],
    ["my-project-ref.supabase.co", true],
    ["", false],
    ["   ", false],
    ["not a url!", false],
    ["https://", false],
    ["ftp://example.supabase.co", false],
    ["https://user:pass@example.supabase.co", false],
  ];
  for (const [value, expected] of cases) {
    const got = isPlausibleSupabaseUrl(value);
    if (got !== expected) {
      console.error("SHAPE_FAIL:" + JSON.stringify({ value, expected, got }));
      process.exit(1);
    }
  }
  console.log("SHAPE_OK");
`;

const baseProdEnv = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://user:pass@localhost:5432/postgres",
  PORT: "8080",
  SESSION_SECRET: TEST_SECRET,
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: TEST_SERVICE_ROLE_KEY,
};

// 1. Valid production config succeeds
{
  const r = runNode(validateOnly, baseProdEnv);
  check("prod_valid_supabase_succeeds", r.status === 0, (r.stderr || r.stdout || "").trim());
}

// 2. Missing SUPABASE_URL
{
  const env = { ...baseProdEnv };
  delete env.SUPABASE_URL;
  const r = runNode(validateCatch, env);
  const out = `${r.stdout}${r.stderr}`;
  check("prod_missing_supabase_url_fails", r.status !== 0);
  check("prod_missing_supabase_url_message", out.includes("SUPABASE_URL is required in production"));
  check("no_credential_leak_missing_url", !out.includes(TEST_SERVICE_ROLE_KEY) && !out.includes(TEST_SECRET));
}

// 3. Missing SUPABASE_SERVICE_ROLE_KEY
{
  const env = { ...baseProdEnv };
  delete env.SUPABASE_SERVICE_ROLE_KEY;
  const r = runNode(validateCatch, env);
  const out = `${r.stdout}${r.stderr}`;
  check("prod_missing_service_role_key_fails", r.status !== 0);
  check("prod_missing_service_role_key_message", out.includes("SUPABASE_SERVICE_ROLE_KEY is required in production"));
  check("no_credential_leak_missing_key", !out.includes(TEST_SERVICE_ROLE_KEY) && !out.includes("example.supabase.co"));
}

// 4. Invalid SUPABASE_URL
{
  const r = runNode(validateCatch, { ...baseProdEnv, SUPABASE_URL: "not a valid supabase url!!!" });
  const out = `${r.stdout}${r.stderr}`;
  check("prod_invalid_supabase_url_fails", r.status !== 0);
  check("prod_invalid_supabase_url_message", out.includes("SUPABASE_URL is invalid in production"));
  check("no_invalid_url_value_in_error", !out.includes("not a valid supabase url"));
}

// 5. Development without Supabase vars
{
  const r = runNode(devWithoutSupabase, {
    NODE_ENV: "development",
    DATABASE_URL: baseProdEnv.DATABASE_URL,
    PORT: "8080",
  });
  check("development_without_supabase_ok", r.status === 0 && String(r.stdout).includes("DEV_OK"));
}

// 6. URL shape helper
{
  const r = runNode(urlShapeCases, {});
  check("supabase_url_shape_cases", r.status === 0 && String(r.stdout).includes("SHAPE_OK"));
}

// 7. Success path does not print credentials
{
  const r = runNode(validateOnly, baseProdEnv);
  const out = `${r.stdout}${r.stderr}`;
  check("no_secret_in_success_output", !out.includes(TEST_SECRET));
  check("no_service_role_in_success_output", !out.includes(TEST_SERVICE_ROLE_KEY));
  check("no_supabase_host_in_success_output", !out.includes("example.supabase.co"));
}

if (process.exitCode) {
  console.error("\nFAILED: one or more checks failed");
} else {
  console.log("\nALL_SUPABASE_CONFIG_CHECKS_PASS");
}
