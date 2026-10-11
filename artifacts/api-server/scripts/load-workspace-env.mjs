import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Load repo-root .env for local API runs when the shell has not already exported vars. */
export function loadWorkspaceEnv() {
  const packageRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
  const envPath = path.join(packageRoot, "..", "..", ".env");
  if (!fs.existsSync(envPath)) return;

  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    if (!line || line.trim().startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i === -1) continue;
    const key = line.slice(0, i).trim();
    if (key === "DATABASE_URL" && process.env.GEMSTONE_LOCAL_API === "1") continue;
    if (process.env[key]) continue;
    let val = line.slice(i + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}
