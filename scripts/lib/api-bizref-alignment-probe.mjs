/**
 * Confirms HTTP API on 8080 persists creates into gemstone_bizref_verify (same as pg client).
 */
import { api, e2eName, loginOwner } from "../e2e-helpers.mjs";
import { fetchApiHealthz } from "./ensure-bizref-verify-api.mjs";
import { EXPECTED_BIZREF_DB } from "./win32-port-listener.mjs";

export async function assertApiWritesToLocalDb(pool, cookie, probeName) {
  const before = await pool.query(
    "SELECT id FROM products WHERE name = $1 LIMIT 1",
    [probeName],
  );
  if (before.rows.length > 0) {
    throw new Error(`Probe product name already exists: ${probeName}`);
  }

  const res = await api("/products", cookie, {
    method: "POST",
    body: JSON.stringify({
      name: probeName,
      category: "rings",
      item_type_key: "vinti",
      metal_type: "gold",
      purity: "22K",
      weight: "1.000",
      quantity: 0,
    }),
  });
  if (res.status !== 201 || !res.body?.id) {
    throw new Error(
      `API probe create failed (${res.status}). Start API with .\\scripts\\run-local-api-gemstone-bizref-verify.ps1 after freeing port 8080.`,
    );
  }

  const after = await pool.query(
    "SELECT id FROM products WHERE id = $1",
    [res.body.id],
  );
  if (after.rows.length === 0) {
    await api(`/products/${res.body.id}`, cookie, { method: "DELETE" }).catch(() => {});
    throw new Error(
      "API created product id not visible in local gemstone_bizref_verify — another process on :8080 is using a different DATABASE_URL (e.g. repo .env Supabase).",
    );
  }

  await pool.query("DELETE FROM stock_movements WHERE product_id = $1", [res.body.id]);
  await pool.query("DELETE FROM products WHERE id = $1", [res.body.id]);
}

export async function runApiBizrefAlignmentProbe(pool) {
  const healthz = await fetchApiHealthz();
  if (healthz.body?.database && healthz.body.database !== EXPECTED_BIZREF_DB) {
    throw new Error(
      `Refusing alignment probe: API healthz database=${healthz.body.database}, expected ${EXPECTED_BIZREF_DB}.`,
    );
  }

  const owner = await loginOwner();
  if (owner.status !== 200 || !owner.cookie) {
    throw new Error(`Owner login failed: ${owner.status}`);
  }
  await assertApiWritesToLocalDb(pool, owner.cookie, e2eName("__api_db_probe__"));
}
