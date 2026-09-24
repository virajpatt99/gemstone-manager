import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "crypto";
import { validateUploadBuffer } from "./fileValidation";
import { buildApiStorageUrl, STORAGE_BUCKETS, type StorageBucketKey } from "./storageRefs";

export { STORAGE_BUCKETS, type StorageBucketKey } from "./storageRefs";

export const BILLS_BUCKET = STORAGE_BUCKETS.bills;

interface BucketSpec {
  maxBytes: number;
  allowedMimeTypes: readonly string[];
}

const BUCKET_SPECS: Record<StorageBucketKey, BucketSpec> = {
  bills: {
    maxBytes: 50 * 1024 * 1024,
    allowedMimeTypes: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
  },
  products: {
    maxBytes: 15 * 1024 * 1024,
    allowedMimeTypes: ["image/jpeg", "image/png", "image/webp", "image/gif"],
  },
  purchases: {
    maxBytes: 25 * 1024 * 1024,
    allowedMimeTypes: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
  },
  staffDocuments: {
    maxBytes: 20 * 1024 * 1024,
    allowedMimeTypes: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
  },
  avatars: {
    maxBytes: 5 * 1024 * 1024,
    allowedMimeTypes: ["image/jpeg", "image/png", "image/webp", "image/gif"],
  },
};

type MockObject = { buffer: Buffer; contentType: string };

const mockStore = new Map<string, MockObject>();

let _client: SupabaseClient | null = null;

export function isProductionEnvironment(): boolean {
  return process.env.NODE_ENV === "production";
}

export function isStorageMockEnabled(): boolean {
  return process.env.STORAGE_MOCK === "1";
}

export function isSupabaseStorageConfigured(): boolean {
  return !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function assertStorageAvailableForUpload(): void {
  if (isStorageMockEnabled()) return;
  if (isSupabaseStorageConfigured()) return;
  if (isProductionEnvironment()) {
    throw new Error("Supabase Storage is not configured. Uploads are unavailable in production.");
  }
}

function getClient(): SupabaseClient {
  if (_client) return _client;
  let url = process.env.SUPABASE_URL ?? "";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set");
  if (!url.startsWith("http")) url = `https://${url}.supabase.co`;
  _client = createClient(url, key, { auth: { persistSession: false } });
  return _client;
}

function mockKey(bucket: string, objectPath: string): string {
  return `${bucket}:${objectPath}`;
}

function sanitizePathSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, "");
}

export function buildObjectPath(prefix: string, extension: string): string {
  const safePrefix = prefix
    .split("/")
    .map((part) => sanitizePathSegment(part))
    .filter(Boolean)
    .join("/");
  const base = safePrefix || "general";
  return `${base}/${Date.now()}_${randomUUID()}.${extension}`;
}

export interface UploadResult {
  bucket: string;
  objectPath: string;
  contentType: string;
  /** Client-facing authorized API path (not a permanent signed URL). */
  accessUrl: string;
}

export async function ensureStorageBuckets(): Promise<void> {
  if (isStorageMockEnabled() || !isSupabaseStorageConfigured()) return;

  const client = getClient();
  const { data: buckets } = await client.storage.listBuckets();
  const existing = new Set((buckets ?? []).map((b) => b.name));

  for (const [key, name] of Object.entries(STORAGE_BUCKETS)) {
    if (existing.has(name)) continue;
    const spec = BUCKET_SPECS[key as StorageBucketKey];
    const { error } = await client.storage.createBucket(name, {
      public: false,
      fileSizeLimit: spec.maxBytes,
      allowedMimeTypes: [...spec.allowedMimeTypes],
    });
    if (error) throw new Error("Failed to create storage bucket");
  }
}

export async function uploadToStorage(
  bucketKey: StorageBucketKey,
  buffer: Buffer,
  originalName: string,
  declaredMime: string,
  pathPrefix: string,
): Promise<UploadResult> {
  assertStorageAvailableForUpload();

  const spec = BUCKET_SPECS[bucketKey];
  const validated = validateUploadBuffer(buffer, declaredMime, spec.allowedMimeTypes, spec.maxBytes);
  if (typeof validated === "string") throw new Error(validated);

  const bucket = STORAGE_BUCKETS[bucketKey];
  const objectPath = buildObjectPath(pathPrefix, validated.extension);

  if (isStorageMockEnabled()) {
    mockStore.set(mockKey(bucket, objectPath), { buffer, contentType: validated.contentType });
    return {
      bucket,
      objectPath,
      contentType: validated.contentType,
      accessUrl: buildApiStorageUrl(bucketKey, objectPath),
    };
  }

  const client = getClient();
  const { error } = await client.storage.from(bucket).upload(objectPath, buffer, {
    contentType: validated.contentType,
    upsert: false,
  });
  if (error) throw new Error("Upload failed");

  return {
    bucket,
    objectPath,
    contentType: validated.contentType,
    accessUrl: buildApiStorageUrl(bucketKey, objectPath),
  };
}

export async function downloadFromStorage(bucket: string, objectPath: string): Promise<MockObject> {
  if (objectPath.includes("..") || objectPath.startsWith("/") || objectPath.includes("\\")) {
    throw new Error("Invalid object path");
  }

  if (isStorageMockEnabled()) {
    const obj = mockStore.get(mockKey(bucket, objectPath));
    if (!obj) throw new Error("Object not found");
    return obj;
  }

  const client = getClient();
  const { data, error } = await client.storage.from(bucket).download(objectPath);
  if (error || !data) throw new Error("Download failed");
  const arrayBuffer = await data.arrayBuffer();
  return {
    buffer: Buffer.from(arrayBuffer),
    contentType: data.type || "application/octet-stream",
  };
}

export async function createSignedStorageUrl(
  bucket: string,
  objectPath: string,
  expiresInSeconds = 3600,
): Promise<string> {
  if (objectPath.includes("..") || objectPath.startsWith("/")) {
    throw new Error("Invalid object path");
  }

  if (isStorageMockEnabled()) {
    return `mock://signed/${bucket}/${encodeURIComponent(objectPath)}?exp=${expiresInSeconds}`;
  }

  const client = getClient();
  const { data, error } = await client.storage.from(bucket).createSignedUrl(objectPath, expiresInSeconds);
  if (error || !data?.signedUrl) throw new Error("Failed to sign URL");
  return data.signedUrl;
}

export async function deleteFromStorage(bucket: string, objectPath: string): Promise<void> {
  if (objectPath.includes("..") || objectPath.startsWith("/")) return;

  if (isStorageMockEnabled()) {
    mockStore.delete(mockKey(bucket, objectPath));
    return;
  }

  if (!isSupabaseStorageConfigured()) return;
  const client = getClient();
  const { error } = await client.storage.from(bucket).remove([objectPath]);
  if (error) throw new Error("Delete failed");
}

/** Bills bucket upload — stores raw object path in DB (legacy-compatible). */
export async function uploadBillFile(
  fileBuffer: Buffer,
  fileName: string,
  contentType: string,
): Promise<string> {
  const year = new Date().getFullYear();
  const result = await uploadToStorage("bills", fileBuffer, fileName, contentType, `bills/${year}`);
  return result.objectPath;
}

export async function getSignedUrl(storagePath: string, expiresInSeconds = 3600): Promise<string> {
  return createSignedStorageUrl(BILLS_BUCKET, storagePath, expiresInSeconds);
}

export async function deleteBillFile(storagePath: string): Promise<void> {
  return deleteFromStorage(BILLS_BUCKET, storagePath);
}

export async function ensureBillsBucket(): Promise<void> {
  return ensureStorageBuckets();
}

export function getBucketSpec(bucketKey: StorageBucketKey): BucketSpec {
  return BUCKET_SPECS[bucketKey];
}

export function bucketKeyFromName(name: string): StorageBucketKey | null {
  for (const [key, bucketName] of Object.entries(STORAGE_BUCKETS)) {
    if (bucketName === name) return key as StorageBucketKey;
  }
  return null;
}

/** Test helper — clears in-memory mock objects. */
export function clearStorageMock(): void {
  mockStore.clear();
}
