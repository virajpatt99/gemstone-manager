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
