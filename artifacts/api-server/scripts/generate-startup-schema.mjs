import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const appPath = path.join(root, "src", "app.ts");
const outPath = path.join(root, "src", "lib", "startupSchema.ts");
const app = fs.readFileSync(appPath, "utf8");
const start = app.indexOf("// Ensure session table");
const end = app.indexOf("export default app");
const block = app.slice(start, end);

const steps = [];
const re = /db\.execute\(sql`([\s\S]*?)`\)/g;
let m;
while ((m = re.exec(block)) !== null) {
  steps.push(m[1]);
}

if (steps.length < 100) {
  console.error(`Expected at least 100 schema steps, found ${steps.length}`);
  process.exit(1);
}

const header = `import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { logger } from "./logger";

async function runSchemaStep(step: string, query: ReturnType<typeof sql>): Promise<void> {
  try {
    await db.execute(query);
  } catch (err) {
    logger.error({ err, step }, "Startup schema initialization failed");
    throw err;
  }
}

/** Ordered idempotent startup DDL — must complete before HTTP listener starts. */
export async function initializeSchema(): Promise<void> {
  logger.info("Starting schema initialization");
`;

const body = steps
  .map((s, n) => `  await runSchemaStep(${JSON.stringify(`step_${n + 1}`)}, sql\`${s}\`);`)
  .join("\n");

const footer = `
  logger.info({ steps: ${steps.length} }, "Schema initialization complete");
}
`;

fs.writeFileSync(outPath, header + body + footer);
console.log(`Generated ${steps.length} schema steps -> ${outPath}`);
