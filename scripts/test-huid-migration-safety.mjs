/**
 * Startup step_179 / products_active_huid_unique safety contracts (no DB writes).
 * Ensures duplicate conflicts diagnose clearly and never auto-clean records.
 *
 * Run: node scripts/test-huid-migration-safety.mjs
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const schema = readFileSync(path.join(root, "artifacts/api-server/src/lib/startupSchema.ts"), "utf8");
const ownership = readFileSync(path.join(root, "artifacts/api-server/src/lib/huidOwnership.ts"), "utf8");
const preflight = readFileSync(path.join(root, "scripts/preflight-local-active-huid-duplicates.mjs"), "utf8");

let failed = 0;
function check(name, ok, detail = "") {
  console.log(`${name}: ${ok ? "PASS" : "FAIL"}${detail ? ` ${detail}` : ""}`);
  if (!ok) failed++;
}

const dupStart = schema.indexOf("duplicateActiveHuids");
const step179Create = schema.indexOf('runSchemaStep("step_179"');
const step180 = schema.indexOf('runSchemaStep("step_180"');
const step179Block = schema.slice(
  dupStart >= 0 ? dupStart : 0,
  step180 > step179Create ? step180 : schema.indexOf("Schema initialization complete"),
);

check("step179_exists", schema.includes('runSchemaStep("step_179"'));
check("unique_index_name", schema.includes("products_active_huid_unique"));
check("unique_index_partial_in_stock", /quantity > 0/.test(step179Block) && /<> 'sold'/.test(step179Block));
check("preflight_before_create_index", step179Block.indexOf("duplicateActiveHuids") < step179Block.indexOf("CREATE UNIQUE INDEX"));
check("actionable_error_message", step179Block.includes("Cannot add products_active_huid_unique") && step179Block.includes("Resolve manually"));
check("explicit_no_auto_cleanup", step179Block.includes("no automatic cleanup"));
check("reports_huid_ids_qty_status", /huid_key/.test(step179Block) && /product_ids/.test(step179Block) && /quantities/.test(step179Block) && /statuses/.test(step179Block));
check("no_update_or_delete_in_preflight", !/\bUPDATE\b/i.test(step179Block) && !/\bDELETE\b/i.test(step179Block));
check("mirrors_barcode_preflight_pattern", schema.includes("Cannot add unique barcode index") && schema.includes("Cannot add products_active_huid_unique"));

check("local_preflight_script_readonly", preflight.includes("READ-ONLY") && preflight.includes("Never mutates"));
check("local_preflight_refuses_remote", preflight.includes("assertLocalBizrefDatabaseUrl") && preflight.includes("gemstone_bizref_verify"));
check("local_preflight_requires_password", preflight.includes("PREFLIGHT_BLOCKED") && preflight.includes("PGPASSWORD"));
check("advisory_lock_present", ownership.includes("pg_advisory_xact_lock"));
check("voided_sales_not_owners", ownership.includes("voided_at IS NULL") && ownership.includes("s.status <> 'voided'"));
check("voided_status_enum_safe", !ownership.includes("COALESCE(s.status, '')"));

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll HUID migration safety checks passed");
