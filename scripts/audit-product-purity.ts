/**
 * Read-only audit of product metal/purity and related fields.
 * Does NOT modify any records.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import {
  getJewelleryItemType,
  JEWELLERY_ITEM_TYPES,
  validateMetalPurity,
  type ProductMetal,
} from "../lib/jewellery-items/src/index.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "lib", "db", "package.json"));
const { Client } = require("pg");

function loadEnv() {
  const envPath = path.join(root, ".env");
  if (!process.env.DATABASE_URL && fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
      if (!line || line.trim().startsWith("#")) continue;
      const i = line.indexOf("=");
      if (i === -1) continue;
      const key = line.slice(0, i).trim();
      let val = line.slice(i + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      process.env[key] = val;
    }
  }
}

const MASTER_TO_PRODUCT: Record<string, string> = {
  necklace: "necklaces",
  earring: "earrings",
  ring: "rings",
  bangle: "bangles",
  chain: "chains",
  pendant: "pendants",
  anklet: "bangles",
};

function inferItemTypeKey(name: string): string | null {
  const n = name.trim().toLowerCase();
  if (!n) return null;
  for (const item of JEWELLERY_ITEM_TYPES) {
    const terms = [item.en, item.gu, item.hi ?? "", ...(item.aliases ?? [])]
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    if (terms.some((t) => t === n || n.includes(t) || t.includes(n))) return item.key;
  }
  return null;
}

interface AuditRow {
  id: number;
  name: string;
  metal: string;
  purity: string;
  problem: string;
  suggestedCorrection: string;
}

function auditRow(
  base: Pick<AuditRow, "id" | "name" | "metal" | "purity">,
  problem: string,
  suggestedCorrection: string,
): AuditRow {
  return { ...base, problem, suggestedCorrection };
}

async function main() {
  loadEnv();
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL not set");
    process.exit(1);
  }

  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();

  const colCheck = await client.query(`
    SELECT column_name FROM information_schema.columns
    WHERE table_name = 'products' AND column_name = 'item_type_key'
  `);
  const hasItemTypeKey = colCheck.rows.length > 0;

  const { rows } = await client.query(`
    SELECT id, name, metal_type, purity, category,
      ${hasItemTypeKey ? "item_type_key" : "NULL AS item_type_key"},
      weight, gross_weight
    FROM products
    ORDER BY id
  `);

  const findings: AuditRow[] = [];

  for (const p of rows) {
    const metal: ProductMetal = p.metal_type === "silver" ? "silver" : "gold";
    const base = {
      id: p.id,
      name: p.name,
      metal: metal === "silver" ? "Silver" : "Gold",
      purity: p.purity,
    };

    const validation = validateMetalPurity(metal, p.purity);
    if (!validation.valid) {
      findings.push(
        auditRow(
          base,
          validation.error ?? "Invalid metal/purity combination",
          metal === "silver"
            ? "Review and change to correct fineness (e.g. 925)"
            : "Review and set gold karat/fineness (e.g. 22K or 916)",
        ),
      );
    }

    if (metal === "silver" && /silver/i.test(p.purity) && /\d/.test(p.purity)) {
      const digits = p.purity.replace(/[^0-9]/g, "").slice(0, 3);
      if (digits && p.purity.toLowerCase().includes("silver")) {
        findings.push(
          auditRow(
            base,
            "Legacy combined purity label (e.g. Silver 925)",
            `Review and store fineness only (e.g. ${digits})`,
          ),
        );
      }
    }

    if (p.item_type_key) {
      const master = getJewelleryItemType(p.item_type_key);
      if (!master) {
        findings.push(
          auditRow(base, `Unknown item_type_key "${p.item_type_key}"`, "Review and set a valid item type key"),
        );
      } else {
        const expected = MASTER_TO_PRODUCT[master.category];
        if (expected && p.category !== expected) {
          findings.push(
            auditRow(
              base,
              `Category "${p.category}" does not match item type "${p.item_type_key}" (${master.en})`,
              `Review category — expected "${expected}" for ${master.en}`,
            ),
          );
        }
      }
    } else {
      const inferred = inferItemTypeKey(p.name);
      if (inferred) {
        findings.push(
          auditRow(
            base,
            "Missing item_type_key",
            `Could link to "${inferred}" — review and set if correct`,
          ),
        );
      }
    }

    const net = parseFloat(p.weight);
    if (Number.isNaN(net) || net <= 0) {
      findings.push(auditRow(base, "Invalid or zero net weight", "Review net weight value"));
    }

    if (p.gross_weight) {
      const gross = parseFloat(p.gross_weight);
      if (Number.isNaN(gross) || gross <= 0) {
        findings.push(auditRow(base, "Malformed gross weight", "Review gross weight value"));
      } else if (!Number.isNaN(net) && gross < net) {
        findings.push(auditRow(base, "Gross weight is less than net weight", "Review gross and net weight values"));
      }
    }
  }

  await client.end();

  console.log("PRODUCT PURITY AUDIT (read-only)\n");
  console.log(`Total products scanned: ${rows.length}`);
  console.log(`Issues found: ${findings.length}\n`);

  if (findings.length === 0) {
    console.log("No issues found.");
    return;
  }

  console.log("Product ID | Product Name | Metal | Purity | Problem | Suggested Correction");
  console.log("-".repeat(120));
  for (const f of findings) {
    console.log(
      `${f.id} | ${f.name} | ${f.metal} | ${f.purity} | ${f.problem} | ${f.suggestedCorrection}`,
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
