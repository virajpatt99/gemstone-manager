import { db, customOrdersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { parseApiStorageUrl, STORAGE_BUCKETS } from "./storageRefs";
import {
  downloadFromStorage,
  uploadToStorage,
  isStorageMockEnabled,
  isSupabaseStorageConfigured,
} from "./storageService";

/** Dedicated storage prefix so handover blobs are not tied to product gallery paths. */
export function handoverImagePathPrefix(customOrderId: number): string {
  const id = Math.trunc(customOrderId);
  if (!Number.isFinite(id) || id <= 0) return "handovers/unknown";
  return `handovers/${id}`;
}

export function isHandoverSnapshotObjectPath(objectPath: string): boolean {
  return objectPath.startsWith("handovers/") && !objectPath.includes("..");
}

/**
 * True when any custom_orders.handover_image_url still points at this exact URL.
 * Protects historical snapshots that share a gallery object path.
 */
export async function isUrlReferencedByHandoverSnapshot(url: string): Promise<boolean> {
  const trimmed = url.trim();
  if (!trimmed) return false;
  const [row] = await db
    .select({ id: customOrdersTable.id })
    .from(customOrdersTable)
    .where(eq(customOrdersTable.handoverImageUrl, trimmed))
    .limit(1);
  return !!row;
}

/**
 * Copy a product gallery image into an immutable handover path for the order.
 * On failure (missing object, storage unavailable), returns the source URL so
 * fulfilment still records a snapshot string; delete guards keep shared blobs.
 */
export async function snapshotHandoverImageFromUrl(
  sourceUrl: string,
  customOrderId: number,
): Promise<string> {
  const trimmed = sourceUrl.trim();
  if (!trimmed) return trimmed;

  // Already an immutable handover object — keep as-is (idempotent rebill/COALESCE paths).
  const already = parseApiStorageUrl(trimmed);
  if (already?.bucket === STORAGE_BUCKETS.products && isHandoverSnapshotObjectPath(already.objectPath)) {
    return trimmed;
  }

  if (!isStorageMockEnabled() && !isSupabaseStorageConfigured()) {
    return trimmed;
  }

  const parsed = parseApiStorageUrl(trimmed);
  if (!parsed || parsed.bucket !== STORAGE_BUCKETS.products) {
    return trimmed;
  }

  try {
    const file = await downloadFromStorage(parsed.bucket, parsed.objectPath);
    const ext = parsed.objectPath.includes(".")
      ? parsed.objectPath.slice(parsed.objectPath.lastIndexOf(".") + 1)
      : "bin";
    const originalName = `handover.${ext || "bin"}`;
    const uploaded = await uploadToStorage(
      "products",
      file.buffer,
      originalName,
      file.contentType || "application/octet-stream",
      handoverImagePathPrefix(customOrderId),
    );
    return uploaded.accessUrl;
  } catch {
    // Source missing or storage error — keep gallery URL; deleteProductImageRecord
    // will refuse to purge objects still referenced by handover_image_url.
    return trimmed;
  }
}
