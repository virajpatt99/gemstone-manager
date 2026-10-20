/**
 * Read-only historical scan audit. The only database statement is the SELECT below.
 * Run: npm exec --prefix scripts tsx -- scripts/reports/audit-historical-scan-links-readonly.mjs
 */
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { matchHistoricalScan, scanBasename, scanFamilyKey } from "../../artifacts/api-server/src/lib/historicalBillScanMatch.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { loadWorkspaceEnv } = await import(
  pathToFileURL(path.join(root, "artifacts/api-server/scripts/load-workspace-env.mjs")).href
);
loadWorkspaceEnv();

const requireDb = createRequire(path.join(root, "lib", "db", "package.json"));
const { Client } = requireDb("pg");
const url = process.env.DATABASE_URL?.trim();
if (!url) {
  console.error("BLOCKED: DATABASE_URL not available");
  process.exit(2);
}

function hostOnly(u) {
  try {
    const parsed = new URL(u.replace(/^postgresql:/i, "http:"));
    return { host: parsed.hostname, database: parsed.pathname.replace(/^\//, "") };
  } catch {
    return { host: "?", database: "?" };
  }
}

const client = new Client({ connectionString: url, connectionTimeoutMillis: 15000 });
try {
  await client.connect();
} catch (err) {
  console.error("BLOCKED: read-only connect failed", err.code || err.message);
  process.exit(2);
}

console.log("databaseTarget:", JSON.stringify(hostOnly(url)));
const rows = (
  await client.query(`
    SELECT id, record_id, bill_number, year, scan_file_name, file_url, import_source, customer_name
    FROM historical_bills
    ORDER BY id
  `)
).rows;

const duplicateUrls = new Map();
for (const row of rows) {
  if (!row.file_url) continue;
  const list = duplicateUrls.get(row.file_url) ?? [];
  list.push(row.id);
  duplicateUrls.set(row.file_url, list);
}
const duplicateFileUrls = [...duplicateUrls.entries()]
  .filter(([, ids]) => ids.length > 1)
  .map(([fileUrl, ids]) => ({ fileUrl: String(fileUrl).slice(0, 80), ids }));

const missingScans = rows
  .filter((row) => row.import_source && String(row.import_source).startsWith("excel:") && !row.file_url)
  .map((row) => ({ id: row.id, recordId: row.record_id, scanFileName: row.scan_file_name, year: row.year }));

const missingScanFileNames = rows
  .filter((row) => row.import_source && String(row.import_source).startsWith("excel:") && !String(row.scan_file_name ?? "").trim())
  .map((row) => ({ id: row.id, recordId: row.record_id, billNumber: row.bill_number, year: row.year }));

const existingScanLinks = rows
  .filter((row) => row.file_url)
  .map((row) => ({ id: row.id, recordId: row.record_id, scanFileName: row.scan_file_name, year: row.year }));

const candidates = rows.map((row) => ({
  id: row.id,
  recordId: row.record_id,
  billNumber: row.bill_number,
  year: row.year,
  scanFileName: row.scan_file_name,
  fileUrl: row.file_url,
}));

const filenameMismatches = [];
const ambiguous = [];
for (const row of rows) {
  if (!row.scan_file_name || !row.file_url) continue;
  const storedName = scanBasename(String(row.file_url));
  const expected = scanBasename(String(row.scan_file_name));
  if (scanFamilyKey(storedName) !== scanFamilyKey(expected) && !String(row.file_url).toLowerCase().includes(expected.toLowerCase())) {
    filenameMismatches.push({
      id: row.id,
      recordId: row.record_id,
      scanFileName: row.scan_file_name,
      fileUrlTail: String(row.file_url).slice(-80),
    });
  }
  const decision = matchHistoricalScan(row.scan_file_name, candidates.filter((c) => c.id !== row.id || !c.fileUrl));
  if (decision.status === "ambiguous") {
    ambiguous.push({ id: row.id, recordId: row.record_id, candidateIds: decision.candidateIds, reason: decision.reason });
  }
}

const report = {
  mode: "read_only",
  rowCount: rows.length,
  duplicateFileUrls,
  missingExcelScans: missingScans.slice(0, 200),
  missingExcelScanCount: missingScans.length,
  missingScanFileNames: missingScanFileNames.slice(0, 200),
  missingScanFileNameCount: missingScanFileNames.length,
  existingScanLinks: existingScanLinks.slice(0, 200),
  existingScanLinkCount: existingScanLinks.length,
  filenameMismatches,
  ambiguous,
  note: "No rows were updated. Review exceptions before any manual relink.",
};
console.log(JSON.stringify(report, null, 2));
await client.end();
