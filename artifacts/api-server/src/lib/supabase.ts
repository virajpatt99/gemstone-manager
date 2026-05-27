import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const BILLS_BUCKET = "bills";

let _client: SupabaseClient | null = null;

function getClient(): SupabaseClient {
  if (_client) return _client;
  let url = process.env.SUPABASE_URL ?? "";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set");
  if (!url.startsWith("http")) {
    url = `https://${url}.supabase.co`;
  }
  _client = createClient(url, key, { auth: { persistSession: false } });
  return _client;
}

export async function ensureBillsBucket(): Promise<void> {
  const client = getClient();
  const { data: buckets } = await client.storage.listBuckets();
  const exists = buckets?.some((b) => b.name === BILLS_BUCKET);
  if (!exists) {
    const { error } = await client.storage.createBucket(BILLS_BUCKET, {
      public: false,
      fileSizeLimit: 50 * 1024 * 1024,
      allowedMimeTypes: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
    });
    if (error) throw new Error(`Failed to create bills bucket: ${error.message}`);
  }
}

export async function uploadBillFile(
  fileBuffer: Buffer,
  fileName: string,
  contentType: string
): Promise<string> {
  const client = getClient();
  const ext = fileName.split(".").pop() ?? "bin";
  const path = `bills/${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;
  const { error } = await client.storage
    .from(BILLS_BUCKET)
    .upload(path, fileBuffer, { contentType, upsert: false });
  if (error) throw new Error(`Upload failed: ${error.message}`);
  return path;
}

export async function getSignedUrl(storagePath: string, expiresInSeconds = 3600): Promise<string> {
  const client = getClient();
  const { data, error } = await client.storage
    .from(BILLS_BUCKET)
    .createSignedUrl(storagePath, expiresInSeconds);
  if (error || !data?.signedUrl) throw new Error(`Failed to sign URL: ${error?.message}`);
  return data.signedUrl;
}

export async function deleteBillFile(storagePath: string): Promise<void> {
  const client = getClient();
  const { error } = await client.storage.from(BILLS_BUCKET).remove([storagePath]);
  if (error) throw new Error(`Delete failed: ${error.message}`);
}
