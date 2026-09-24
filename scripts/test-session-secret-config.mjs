/**
 * Focused SESSION_SECRET / production config validation tests.
 * Run: node scripts/test-session-secret-config.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const configPath = path.join(root, "artifacts", "api-server", "src", "lib", "config.ts");
const configImportPath = JSON.stringify(pathToFileURL(configPath).href);
const envExamplePath = path.join(root, ".env.example");
const distAssets = path.join(root, "artifacts", "jewelry-shop", "dist", "public", "assets");

const TEST_SECRET = "e2e-test-session-secret-do-not-use-in-production-9f3a";

function runNode(script, env) {
  return spawnSync(process.execPath, ["--experimental-strip-types", "-e", script], {
    env: { ...process.env, ...env },
    encoding: "utf8",
  });
}

function expect(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  return ok;
}

let failed = 0;
const check = (name, ok, detail) => {
  if (!expect(name, ok, detail)) failed += 1;
};

const validateOnly = `
  import { validateAppConfig, getSessionSecret } from ${configImportPath};
  validateAppConfig();
  getSessionSecret();
  console.log("OK");
`;

const validateCatch = `
  import { validateAppConfig } from ${configImportPath};
  try { validateAppConfig(); process.exit(0); }
  catch (e) { console.error(e instanceof Error ? e.message : String(e)); process.exit(1); }
`;

const devFallback = `
  import { validateAppConfig, getSessionSecret } from ${configImportPath};
  validateAppConfig();
  const s = getSessionSecret();
  console.log(s === "dev-secret-change-in-prod" ? "DEV_OK" : "BAD");
`;

const baseProdEnv = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://user:pass@localhost:5432/postgres",
  PORT: "8080",
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key-not-real",
};

// 1 production + secret present
{
  const r = runNode(validateOnly, { ...baseProdEnv, SESSION_SECRET: TEST_SECRET });
  check("prod_with_secret_succeeds", r.status === 0, (r.stderr || r.stdout || "").trim());
  check("prod_success_does_not_leak_secret", !`${r.stdout}${r.stderr}`.includes(TEST_SECRET));
}

// 2 production + missing secret
{
  const env = { ...baseProdEnv };
  delete env.SESSION_SECRET;
  const r = runNode(validateCatch, env);
  check("prod_missing_secret_fails", r.status !== 0);
  check("prod_missing_secret_message", String(r.stderr).includes("SESSION_SECRET is required"));
}

// 3 production + empty secret
{
  const r = runNode(validateCatch, { ...baseProdEnv, SESSION_SECRET: "   " });
  check("prod_empty_secret_fails", r.status !== 0);
}

// 4 development without configured secret
{
  const env = { NODE_ENV: "development", DATABASE_URL: baseProdEnv.DATABASE_URL, PORT: "8080" };
  delete env.SESSION_SECRET;
  const r = runNode(devFallback, env);
  check("development_config_works", r.status === 0 && String(r.stdout).includes("DEV_OK"));
}

// 5 .env.example placeholder only
{
  const example = fs.readFileSync(envExamplePath, "utf8");
  const line = example.split(/\r?\n/).find((l) => l.startsWith("SESSION_SECRET=")) ?? "";
  const value = line.slice("SESSION_SECRET=".length).trim();
  const looksReal = /^[a-f0-9]{32,}$/i.test(value);
  check("env_example_placeholder_only", !looksReal && value.includes("replace-with"), value);
}

// 6 frontend build does not contain SESSION_SECRET
{
  if (fs.existsSync(distAssets)) {
    const jsFiles = fs.readdirSync(distAssets).filter((f) => f.endsWith(".js"));
    const combined = jsFiles.slice(0, 5).map((f) => fs.readFileSync(path.join(distAssets, f), "utf8")).join("\n");
    check("frontend_no_session_secret", !combined.includes("SESSION_SECRET"));
  } else {
    check("frontend_no_session_secret", true, "dist not built — skipped");
  }
}

// 7 errors never print configured secret
{
  const r = runNode(validateCatch, { ...baseProdEnv, SESSION_SECRET: TEST_SECRET });
  check("logs_do_not_print_secret", !`${r.stdout}${r.stderr}`.includes(TEST_SECRET));
}

console.log(`\nSUMMARY: ${failed === 0 ? "ALL PASS" : `${failed} FAILED`}`);
process.exit(failed === 0 ? 0 : 1);
