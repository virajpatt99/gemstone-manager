/**
 * READ-ONLY fresh-start manifest — row counts, FK graph, deletion order, counters.
 * Never DELETE/UPDATE/TRUNCATE. Never prints connection strings or PII.
 *
 * Usage:
 *   node scripts/fresh-start-readonly-manifest.mjs --target=local-verify
 *   node scripts/fresh-start-readonly-manifest.mjs --target=configured --allow-configured-target
 *
 * Output: scripts/output/fresh-start-manifest.json (and summary on stdout)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { loadLocalBizrefEnv } from "./lib/load-local-bizref-env.mjs";
import { loadWorkspaceEnv, safeDatabaseTargetSummary } from "./lib/dry-run-db-target.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "lib", "db", "package.json"));
const { Client } = require("pg");

const LOCAL_VERIFY =
  process.env.GEMSTONE_LOCAL_DATABASE_URL?.trim() ||
  "postgresql://postgres@127.0.0.1:5432/gemstone_bizref_verify";

function parseArgs(argv) {
  const targetFlag = argv.find((a) => a.startsWith("--target="));
  const target = targetFlag?.split("=")[1] || "local-verify";
  return {
    target,
    allowConfigured: argv.includes("--allow-configured-target"),
    writeJson: !argv.includes("--stdout-only"),
  };
}

function classifyTarget(url) {
  const summary = safeDatabaseTargetSummary(url);
  const host = (summary.host || "").toLowerCase();
  const db = summary.database || "";
  const isLocal =
    host === "127.0.0.1" || host === "localhost" || host === "::1";
  const isVerifyClone = db === "gemstone_bizref_verify";
  const isSupabase =
    /supabase|pooler\.supabase|aws-[0-9]+-/.test(host) ||
    /supabase/.test(db);
  let tier = "unknown";
  if (isLocal && isVerifyClone) tier = "isolated-local-verify";
  else if (isLocal) tier = "local-other";
  else if (isSupabase) tier = "supabase-hosted";
  else tier = "remote-hosted";
  return { ...summary, tier, isLocal, isVerifyClone, isSupabase };
}

function resolveConnectionUrl(opts) {
  loadLocalBizrefEnv(root);
  if (opts.target === "configured") {
    loadWorkspaceEnv(root);
  }

  if (opts.target === "local-verify") {
    return { url: LOCAL_VERIFY, source: "GEMSTONE_LOCAL_DATABASE_URL|default-local-verify" };
  }

  if (opts.target === "configured") {
    if (!opts.allowConfigured) {
      throw new Error(
        "Refusing configured DATABASE_URL without --allow-configured-target (review risk first).",
      );
    }
    const url = process.env.DATABASE_URL?.trim();
    if (!url) throw new Error("DATABASE_URL is not set.");
    return { url, source: "DATABASE_URL" };
  }

  throw new Error(`Unknown --target=${opts.target} (use local-verify or configured).`);
}

/** Topological order: FK child rows deleted before parent rows. */
function deletionOrderFromFks(publicTables, fkRows) {
  const tables = new Set(publicTables);
  const inDegree = new Map();
  const afterChild = new Map();
  for (const t of tables) {
    inDegree.set(t, 0);
    afterChild.set(t, []);
  }
  for (const fk of fkRows) {
    const child = fk.child_table;
    const parent = fk.parent_table;
    if (!tables.has(child) || !tables.has(parent) || child === parent) continue;
    afterChild.get(child).push(parent);
    inDegree.set(parent, (inDegree.get(parent) || 0) + 1);
  }
  const queue = [...tables].filter((t) => inDegree.get(t) === 0);
  const ordered = [];
  while (queue.length) {
    const t = queue.shift();
    ordered.push(t);
    for (const parent of afterChild.get(t) || []) {
      inDegree.set(parent, inDegree.get(parent) - 1);
      if (inDegree.get(parent) === 0) queue.push(parent);
    }
  }
  const remaining = [...tables].filter((t) => !ordered.includes(t));
  return { suggestedDeleteOrder: [...ordered, ...remaining], cyclicOrUnresolved: remaining };
}

async function tableExists(client, table) {
  const { rows } = await client.query(
    `SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name=$1`,
    [table],
  );
  return rows.length > 0;
}

async function safeCount(client, table) {
  if (!(await tableExists(client, table))) return null;
  const r = await client.query(`SELECT COUNT(*)::int AS c FROM "${table}"`);
  return r.rows[0].c;
}

async function main() {
  const opts = parseArgs(process.argv);
  const { url, source } = resolveConnectionUrl(opts);
  const targetMeta = classifyTarget(url);

  if (targetMeta.tier === "supabase-hosted" && !opts.allowConfigured) {
    throw new Error(
      "Target looks like Supabase production. Re-run with --target=configured --allow-configured-target after explicit review.",
    );
  }

  if (targetMeta.isLocal && !process.env.PGPASSWORD?.trim()) {
    throw new Error(
      "Local target requires PGPASSWORD or GEMSTONE_LOCAL_PGPASSWORD in .env.local (never commit).",
    );
  }

  const client = new Client({ connectionString: url });
  await client.connect();

  const publicTables = (
    await client.query(`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema='public' AND table_type='BASE TABLE'
      ORDER BY table_name
    `)
  ).rows.map((r) => r.table_name);

  const rowCounts = {};
  for (const t of publicTables) {
    rowCounts[t] = await safeCount(client, t);
  }

  const fks = (
    await client.query(`
      SELECT
        tc.table_name AS child_table,
        kcu.column_name AS child_column,
        ccu.table_name AS parent_table,
        ccu.column_name AS parent_column,
        rc.delete_rule
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu
        ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
      JOIN information_schema.constraint_column_usage ccu
        ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
      JOIN information_schema.referential_constraints rc
        ON rc.constraint_name = tc.constraint_name AND rc.constraint_schema = tc.table_schema
      WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public'
      ORDER BY child_table, child_column
    `)
  ).rows;

  const order = deletionOrderFromFks(publicTables, fks);

  const userRoles = (
    await client.query(`SELECT role::text AS role, COUNT(*)::int AS count FROM users GROUP BY role ORDER BY role`)
  ).rows;

  const usersMinimal = (
    await client.query(`SELECT id, role::text AS role, status FROM users ORDER BY id`)
  ).rows.map((r) => ({ id: r.id, role: r.role, status: r.status }));

  let businessRefCounters = [];
  if (await tableExists(client, "business_ref_counters")) {
    businessRefCounters = (
      await client.query(`SELECT namespace, last_value FROM business_ref_counters ORDER BY namespace`)
    ).rows;
  }

  const sequences = (
    await client.query(`
      SELECT c.relname AS seq_name,
             pg_sequence_last_value(c.oid::regclass) AS last_value
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relkind = 'S' AND n.nspname = 'public'
      ORDER BY 1
    `)
  ).rows;

  await client.end();

  const manifest = {
    generatedAt: new Date().toISOString(),
    readOnly: true,
    connectionSource: source,
    target: targetMeta,
    publicTableCount: publicTables.length,
    publicTables,
    rowCounts,
    foreignKeys: fks,
    suggestedDeleteOrder: order.suggestedDeleteOrder,
    deletionOrderNotes: {
      cyclicOrUnresolvedTables: order.cyclicOrUnresolved,
      preserveByDefault: ["users (owner id 1 only)", "schema", "business_ref_counters (review)"],
      requiresOperatorDecision: [
        "manager account retention",
        "audit_logs retention",
        "session invalidation",
        "business_ref_counters reset scope",
        "storage object cleanup scope",
      ],
    },
    userRoleCounts: userRoles,
    usersMinimal,
    businessRefCounters,
    sequences,
    resetExecutionStatus: "NOT_RUN — manifest only",
  };

  const outDir = path.join(root, "scripts", "output");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "fresh-start-manifest.json");
  if (opts.writeJson) {
    fs.writeFileSync(outPath, JSON.stringify(manifest, null, 2), "utf8");
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        manifestPath: opts.writeJson ? outPath : null,
        target: targetMeta,
        publicTableCount: publicTables.length,
        userRoleCounts: userRoles,
        businessRefCounterNamespaces: businessRefCounters.map((c) => c.namespace),
        topRowCounts: Object.fromEntries(
          Object.entries(rowCounts)
            .filter(([, c]) => typeof c === "number" && c > 0)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 12),
        ),
      },
      null,
      2,
    ),
  );
}

main().catch((e) => {
  console.error(JSON.stringify({ ok: false, error: e.message || String(e) }));
  process.exit(1);
});
