import { db, productImagesTable } from "@workspace/db";
import { and, asc, eq, sql } from "drizzle-orm";
import { deleteFromStorage } from "./storageService";
import { validateProductBoundImageUrl } from "./productImageBinding";
import { isUrlReferencedByHandoverSnapshot } from "./handoverImageSnapshot";

/** Primary photo first: lowest sort_order, then oldest id. */
export function productImagesOrder() {
  return [asc(productImagesTable.sortOrder), asc(productImagesTable.id)] as const;
}

export async function listProductImages(productId: number) {
  return db
    .select()
    .from(productImagesTable)
    .where(eq(productImagesTable.productId, productId))
    .orderBy(...productImagesOrder());
}

type ImagesTx = {
  select: typeof db.select;
  insert: typeof db.insert;
};

/**
 * Append product gallery URLs, skipping blanks and URLs already on the product
 * (avoids duplicate image rows on restock / re-upload of the same object).
 */
export async function appendProductImageUrls(
  tx: ImagesTx,
  productId: number,
  urls: string[],
  options?: { max?: number },
): Promise<{ inserted: number; skippedDuplicates: number }> {
  const max = options?.max ?? 8;
  const clean = [...new Set(urls.map((u) => String(u ?? "").trim()).filter(Boolean))].slice(0, max);
  if (clean.length === 0) return { inserted: 0, skippedDuplicates: 0 };

  const existing = await tx
    .select({ url: productImagesTable.url, sortOrder: productImagesTable.sortOrder })
    .from(productImagesTable)
    .where(eq(productImagesTable.productId, productId));
  const have = new Set(existing.map((r) => String(r.url ?? "").trim()));
  let nextSort =
    existing.length === 0 ? 0 : Math.max(...existing.map((img) => Number(img.sortOrder) || 0)) + 1;
  let inserted = 0;
  let skippedDuplicates = 0;
  for (const url of clean) {
    if (have.has(url)) {
      skippedDuplicates += 1;
      continue;
    }
    await tx.insert(productImagesTable).values({
      productId,
      url,
      sortOrder: nextSort,
    });
    have.add(url);
    nextSort += 1;
    inserted += 1;
  }
  return { inserted, skippedDuplicates };
}

/**
 * Colour variants often share the design parent's gallery. Prefer the piece's
 * own photos; when empty, fall back to the parent's primary gallery so New Sale
 * and list cards can show a photograph.
 */
export async function listDisplayImagesForProduct(
  productId: number,
  parentProductId?: number | null,
) {
  const own = await listProductImages(productId);
  if (own.length > 0 || parentProductId == null) return own;
  return listProductImages(parentProductId);
}

export async function primaryProductImageUrl(productId: number): Promise<string | null> {
  const [row] = await db
    .select({ url: productImagesTable.url })
    .from(productImagesTable)
    .where(eq(productImagesTable.productId, productId))
    .orderBy(...productImagesOrder())
    .limit(1);
  return row?.url ?? null;
}

/** Make `imageId` the primary photo for its product (sort_order = 0; others shift up). */
export async function setPrimaryProductImage(productId: number, imageId: number) {
  return db.transaction(async (tx) => {
    const [target] = await tx
      .select()
      .from(productImagesTable)
      .where(and(eq(productImagesTable.id, imageId), eq(productImagesTable.productId, productId)))
      .limit(1);
    if (!target) return null;
    await tx
      .update(productImagesTable)
      .set({ sortOrder: sql`${productImagesTable.sortOrder} + 1` })
      .where(eq(productImagesTable.productId, productId));
    const [updated] = await tx
      .update(productImagesTable)
      .set({ sortOrder: 0 })
      .where(eq(productImagesTable.id, imageId))
      .returning();
    return updated ?? null;
  });
}

/**
 * Delete a product image row. Removes the storage object only when no other
 * product_images row still references the same URL and no custom_orders
 * handover_image_url still points at it (historical snapshot protection).
 */
export async function deleteProductImageRecord(productId: number, imageId: number) {
  const [row] = await db
    .select()
    .from(productImagesTable)
    .where(and(eq(productImagesTable.id, imageId), eq(productImagesTable.productId, productId)))
    .limit(1);
  if (!row) return { ok: false as const, error: "Image not found" };

  await db.delete(productImagesTable).where(eq(productImagesTable.id, imageId));

  const [stillUsed] = await db
    .select({ id: productImagesTable.id })
    .from(productImagesTable)
    .where(eq(productImagesTable.url, row.url))
    .limit(1);

  if (!stillUsed && !(await isUrlReferencedByHandoverSnapshot(row.url))) {
    const bound = validateProductBoundImageUrl(row.url, productId);
    if (bound.ok) {
      try {
        await deleteFromStorage("products", bound.objectPath);
      } catch {
        /* DB row already removed; storage cleanup is best-effort */
      }
    }
  }
  return { ok: true as const };
}
