import { sql, type SQL } from "drizzle-orm";

type Tx = { execute: (q: SQL) => Promise<{ rows: unknown[] }> };

export async function nextOpeningStockReference(tx: Tx): Promise<string> {
  const result = await tx.execute(sql`SELECT nextval('opening_stock_ref_seq') AS next_num`);
  const next = Number((result.rows[0] as { next_num: string | number }).next_num);
  return `OS-${String(next).padStart(4, "0")}`;
}

export async function nextStockAdjustmentReference(tx: Tx): Promise<string> {
  const result = await tx.execute(sql`SELECT nextval('stock_adjustment_ref_seq') AS next_num`);
  const next = Number((result.rows[0] as { next_num: string | number }).next_num);
  return `ADJ-${String(next).padStart(4, "0")}`;
}

export async function nextMaterialOpeningReference(tx: Tx): Promise<string> {
  const result = await tx.execute(sql`SELECT nextval('material_opening_ref_seq') AS next_num`);
  const next = Number((result.rows[0] as { next_num: string | number }).next_num);
  return `MOS-${String(next).padStart(4, "0")}`;
}

export async function nextMaterialAdjustmentReference(tx: Tx): Promise<string> {
  const result = await tx.execute(sql`SELECT nextval('material_adjustment_ref_seq') AS next_num`);
  const next = Number((result.rows[0] as { next_num: string | number }).next_num);
  return `MAD-${String(next).padStart(4, "0")}`;
}
