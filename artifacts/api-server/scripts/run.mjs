// Local development launcher only. Render production runs dist/index.mjs directly.
import { loadWorkspaceEnv } from "./load-workspace-env.mjs";

loadWorkspaceEnv();
if (!process.env.PORT?.trim()) {
  process.env.PORT = "8080";
}
process.env.NODE_ENV = "development";

await import("../dist/index.mjs");
