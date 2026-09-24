export const STORAGE_BUCKETS = {
  bills: "bills",
  products: "products",
  purchases: "purchases",
  staffDocuments: "staff-documents",
  avatars: "avatars",
} as const;

export type StorageBucketKey = keyof typeof STORAGE_BUCKETS;

const API_STORAGE_PREFIX = "/api/storage/";

export function isLegacyLocalUploadUrl(url: string | null | undefined): boolean {
  return !!url && url.startsWith("/api/uploads/");
}

export function isLegacyReplitObjectUrl(url: string | null | undefined): boolean {
  return !!url && url.startsWith("/objects/");
}

/** Supabase object path stored directly in historical_bills.file_url (legacy bills integration). */
export function isRawSupabaseBillPath(url: string | null | undefined): boolean {
  if (!url || url.startsWith("/")) return false;
  return !url.includes("://");
}

export function buildApiStorageUrl(bucket: StorageBucketKey, objectPath: string): string {
  const encoded = objectPath.split("/").map(encodeURIComponent).join("/");
  return `${API_STORAGE_PREFIX}${STORAGE_BUCKETS[bucket]}/${encoded}`;
}

export function parseApiStorageUrl(url: string): { bucket: string; objectPath: string } | null {
  if (!url.startsWith(API_STORAGE_PREFIX)) return null;
  const rest = url.slice(API_STORAGE_PREFIX.length);
  const slash = rest.indexOf("/");
  if (slash <= 0) return null;
  const bucket = rest.slice(0, slash);
  const objectPath = rest
    .slice(slash + 1)
    .split("/")
    .map((part) => decodeURIComponent(part))
    .join("/");
  if (!objectPath || objectPath.includes("..") || objectPath.includes("\\")) return null;
  return { bucket, objectPath };
}

const SUPABASE_REF_PREFIX = "supabase://";

export function formatSupabaseStorageRef(bucket: string, objectPath: string): string {
  return `${SUPABASE_REF_PREFIX}${bucket}/${objectPath}`;
}

export function parseSupabaseStorageRef(ref: string): { bucket: string; objectPath: string } | null {
  if (!ref.startsWith(SUPABASE_REF_PREFIX)) return null;
  const rest = ref.slice(SUPABASE_REF_PREFIX.length);
  const slash = rest.indexOf("/");
  if (slash <= 0) return null;
  const objectPath = rest.slice(slash + 1);
  if (!objectPath || objectPath.includes("..") || objectPath.includes("\\")) return null;
  return { bucket: rest.slice(0, slash), objectPath };
}

export function resolveBillStorageLocation(fileUrl: string): { bucket: string; objectPath: string } | null {
  if (isLegacyLocalUploadUrl(fileUrl) || isLegacyReplitObjectUrl(fileUrl)) return null;
  const parsed = parseApiStorageUrl(fileUrl);
  if (parsed) return parsed;
  if (isRawSupabaseBillPath(fileUrl)) {
    return { bucket: STORAGE_BUCKETS.bills, objectPath: fileUrl };
  }
  return null;
}
