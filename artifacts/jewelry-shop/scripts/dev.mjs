import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const packageRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const viteBin = path.join(packageRoot, "node_modules", "vite", "bin", "vite.js");

const child = spawn(
  process.execPath,
  [viteBin, "--config", "vite.config.ts", "--host", "0.0.0.0"],
  {
    cwd: packageRoot,
    stdio: "inherit",
    env: {
      ...process.env,
      PORT: "23178",
      BASE_PATH: "/",
    },
  },
);

child.on("exit", (code) => process.exit(code ?? 0));
