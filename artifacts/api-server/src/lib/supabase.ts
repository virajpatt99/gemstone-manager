/** Backward-compatible re-exports — use storageService for new code. */
export {
  BILLS_BUCKET,
  ensureBillsBucket,
  uploadBillFile,
  getSignedUrl,
  deleteBillFile,
  ensureStorageBuckets,
  isSupabaseStorageConfigured,
} from "./storageService";
