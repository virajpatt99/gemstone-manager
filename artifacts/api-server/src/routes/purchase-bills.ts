import { Router } from "express";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { requireStaff, requireRole } from "../middlewares/auth";

const router = Router();

router.get("/purchase-bills", requireStaff, async (req, res) => {
  try {
    const { q, year, dateFrom, dateTo } = req.query as Record<string, string>;
    const conditions: ReturnType<typeof sql>[] = [];

    if (q) conditions.push(sql`(seller_name ILIKE ${"%" + q + "%"} OR seller_mobile ILIKE ${"%" + q + "%"} OR bill_number ILIKE ${"%" + q + "%"} OR COALESCE(item_description, '') ILIKE ${"%" + q + "%"})`);
    if (year) conditions.push(sql`EXTRACT(YEAR FROM purchase_date) = ${parseInt(year)}`);
    if (dateFrom) conditions.push(sql`purchase_date >= ${dateFrom}`);
    if (dateTo) conditions.push(sql`purchase_date <= ${dateTo}`);

    const whereSql = conditions.length > 0
      ? sql` WHERE ${sql.join(conditions, sql` AND `)}`
      : sql``;

    const rows = await db.execute(sql`SELECT * FROM purchase_bills${whereSql} ORDER BY purchase_date DESC, id DESC`);
    res.json(rows.rows);
  } catch (err) {
    req.log.error({ err }, "Failed to list purchase bills");
    res.status(500).json({ error: "Failed to list purchase bills" });
  }
});

router.get("/purchase-bills/:id", requireStaff, async (req, res) => {
  try {
    const rows = await db.execute(sql`SELECT * FROM purchase_bills WHERE id = ${parseInt(req.params.id as string)}`);
    if (rows.rows.length === 0) return void res.status(404).json({ error: "Not found" });
    res.json(rows.rows[0]);
  } catch (err) {
    req.log.error({ err }, "Failed to get purchase bill");
    res.status(500).json({ error: "Failed to get purchase bill" });
  }
});

router.post("/purchase-bills", requireRole("owner", "manager", "worker"), async (req, res) => {
  try {
    const {
      bill_number, purchase_date, seller_name, seller_mobile, seller_address, seller_city,
      id_proof_url, metal_type, item_description, gross_weight, net_weight, purity,
      metal_rate, metal_value, making_charge_deduction, net_payable, payment_method, notes,
    } = req.body;

    if (!seller_name || !seller_mobile || !net_payable || !purchase_date) {
      return void res.status(400).json({ error: "seller_name, seller_mobile, purchase_date and net_payable are required" });
    }

    const userId = req.session.user?.id ?? null;
    const prefix = metal_type === "silver" ? "SLV" : "GLD";
    const autoNum = bill_number || `${prefix}${Date.now().toString().slice(-8)}`;

    const rows = await db.execute(sql`
      INSERT INTO purchase_bills (
        bill_number, purchase_date, seller_name, seller_mobile, seller_address, seller_city,
        id_proof_url, metal_type, item_description, gross_weight, net_weight, purity,
        metal_rate, metal_value, making_charge_deduction, net_payable, payment_method, notes, recorded_by
      ) VALUES (
        ${autoNum}, ${purchase_date}, ${seller_name}, ${seller_mobile},
        ${seller_address ?? null}, ${seller_city ?? null},
        ${id_proof_url ?? null},
        ${metal_type ?? "gold"}, ${item_description ?? null},
        ${gross_weight ?? null}, ${net_weight ?? null}, ${purity ?? null},
        ${metal_rate ?? null}, ${metal_value ?? null},
        ${making_charge_deduction ?? 0},
        ${net_payable}, ${payment_method ?? "cash"}, ${notes ?? null}, ${userId}
      ) RETURNING *
    `);

    res.status(201).json(rows.rows[0]);
  } catch (err) {
    req.log.error({ err }, "Failed to create purchase bill");
    res.status(500).json({ error: "Failed to create purchase bill" });
  }
});

router.delete("/purchase-bills/:id", requireRole("owner", "manager"), async (req, res) => {
  try {
    await db.execute(sql`DELETE FROM purchase_bills WHERE id = ${parseInt(req.params.id as string)}`);
    res.json({ ok: true });
  } catch (err) {
    req.log.error({ err }, "Failed to delete purchase bill");
    res.status(500).json({ error: "Failed to delete purchase bill" });
  }
});

export default router;
