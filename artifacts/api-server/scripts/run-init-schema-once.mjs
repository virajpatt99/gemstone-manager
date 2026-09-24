import { loadWorkspaceEnv } from "./load-workspace-env.mjs";

loadWorkspaceEnv();
await import("../dist/init-schema.mjs");
