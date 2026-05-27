import { Router } from "express";
import { db, productsTable, productImagesTable } from "@workspace/db";
import { eq, ilike, and, sql } from "drizzle-orm";
import { requireAuth } from "../middlewares/auth";
import { logger } from "../lib/logger";

const router = Router();

async function withExtras(product: any) {
  try {
    const result = await db.execute(sql`
      SELECT barcode, metal_type, gross_weight, making_charge, making_charge_type, status
      FROM products WHERE id = ${product.id}
    `);
    return { ...product, ...(result.rows[0] ?? {}) };
  } catch {
    return product;
  }
}

router.get("/products", requireAuth, async (req, res) => {
  try {
    const { category, search } = req.query as Record<string, string>;
    let query = db.select().from(productsTable).$dynamic();
    const conditions = [];
    if (category) conditions.push(eq(productsTable.category, category as any));
    if (search) conditions.push(ilike(productsTable.name, `%${search}%`));
    if (conditions.length) query = query.where(and(...conditions));
    const products = await query.orderBy(productsTable.createdAt);
    const withImages = await Promise.all(
      products.map(async (p) => {
        const images = await db.select().from(productImagesTable).where(eq(productImagesTable.productId, p.id));
        return withExtras({ ...p, images });
      })
    );
    res.json(withImages);
  } catch (err) {
    logger.error({ err }, "List products error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/products", requireAuth, async (req, res) => {
  try {
    const { name, category, weight, purity, quantity, notes, metal_type, gross_weight, making_charge, making_charge_type } = req.body;
    const [product] = await db.insert(productsTable).values({
      name, category, weight: String(weight), purity, quantity: quantity ?? 1, notes,
    }).returning();
    const barcode = `MLJ${String(product.id).padStart(8, "0")}`;
    await db.execute(sql`
      UPDATE products SET
        barcode = ${barcode},
        metal_type = ${metal_type || "gold"},
        gross_weight = ${gross_weight ? String(gross_weight) : null},
        making_charge = ${making_charge ? String(making_charge) : "0"},
        making_charge_type = ${making_charge_type || "fixed"},
        status = 'in_stock'
      WHERE id = ${product.id}
    `);
    res.status(201).json(await withExtras({ ...product, images: [] }));
  } catch (err) {
    logger.error({ err }, "Create product error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/products/barcode/:code", requireAuth, async (req, res) => {
  try {
    const result = await db.execute(sql`SELECT * FROM products WHERE barcode = ${req.params.code} LIMIT 1`);
    if (!result.rows[0]) { res.status(404).json({ error: "Product not found" }); return; }
    const product = result.rows[0] as any;
    const images = await db.select().from(productImagesTable).where(eq(productImagesTable.productId, product.id));
    res.json({ ...product, images });
  } catch (err) {
    logger.error({ err }, "Barcode lookup error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/products/:id", requireAuth, async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }
    const [product] = await db.select().from(productsTable).where(eq(productsTable.id, id));
    if (!product) { res.status(404).json({ error: "Not found" }); return; }
    const images = await db.select().from(productImagesTable).where(eq(productImagesTable.productId, id));
    res.json(await withExtras({ ...product, images }));
  } catch (err) {
    logger.error({ err }, "Get product error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.patch("/products/:id", requireAuth, async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    const { name, category, weight, purity, quantity, notes, metal_type, gross_weight, making_charge, making_charge_type, status } = req.body;
    const updateData: Record<string, any> = {};
    if (name !== undefined) updateData.name = name;
    if (category !== undefined) updateData.category = category;
    if (weight !== undefined) updateData.weight = String(weight);
    if (purity !== undefined) updateData.purity = purity;
    if (quantity !== undefined) updateData.quantity = quantity;
    if (notes !== undefined) updateData.notes = notes;
    if (Object.keys(updateData).length > 0) {
      await db.update(productsTable).set(updateData).where(eq(productsTable.id, id));
    }
    if (metal_type !== undefined) await db.execute(sql`UPDATE products SET metal_type = ${metal_type} WHERE id = ${id}`);
    if (gross_weight !== undefined) await db.execute(sql`UPDATE products SET gross_weight = ${String(gross_weight)} WHERE id = ${id}`);
    if (making_charge !== undefined) await db.execute(sql`UPDATE products SET making_charge = ${String(making_charge)} WHERE id = ${id}`);
    if (making_charge_type !== undefined) await db.execute(sql`UPDATE products SET making_charge_type = ${making_charge_type} WHERE id = ${id}`);
    if (status !== undefined) await db.execute(sql`UPDATE products SET status = ${status} WHERE id = ${id}`);
    const [product] = await db.select().from(productsTable).where(eq(productsTable.id, id));
    if (!product) { res.status(404).json({ error: "Not found" }); return; }
    const images = await db.select().from(productImagesTable).where(eq(productImagesTable.productId, id));
    res.json(await withExtras({ ...product, images }));
  } catch (err) {
    logger.error({ err }, "Update product error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.delete("/products/:id", requireAuth, async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    await db.delete(productsTable).where(eq(productsTable.id, id));
    res.json({ success: true });
  } catch (err) {
    logger.error({ err }, "Delete product error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/products/:id/images", requireAuth, async (req, res) => {
  try {
    const id = parseInt(req.params.id as string);
    const { url } = req.body;
    const [image] = await db.insert(productImagesTable).values({ productId: id, url }).returning();
    res.status(201).json(image);
  } catch (err) {
    logger.error({ err }, "Add product image error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.delete("/products/:id/images/:imageId", requireAuth, async (req, res) => {
  try {
    const imageId = parseInt(req.params.imageId as string);
    await db.delete(productImagesTable).where(eq(productImagesTable.id, imageId));
    res.json({ success: true });
  } catch (err) {
    logger.error({ err }, "Delete product image error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
