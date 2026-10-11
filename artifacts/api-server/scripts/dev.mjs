import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadWorkspaceEnv } from "./load-workspace-env.mjs";

const packageRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
loadWorkspaceEnv();
process.env.NODE_ENV = "development";
if (!process.env.PORT?.trim()) {
  process.env.PORT = "8080";
}

execFileSync(process.execPath, ["./build.mjs"], {
  cwd: packageRoot,
  stdio: "inherit",
  env: process.env,
});

await import("./run.mjs");
