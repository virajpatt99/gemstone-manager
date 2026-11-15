export const INTERNAL_SERVER_ERROR = "Internal server error";
export const UPLOAD_FAILED = "Upload failed";
export const STORAGE_UNAVAILABLE = "Storage unavailable";

const INFRASTRUCTURE_ERROR_PATTERNS = [
  /postgres/i,
  /postgresql/i,
  /connection refused/i,
  /ECONNREFUSED/i,
  /DrizzleQuery/i,
  /Failed query/i,
  /supabase/i,
  /service.?role/i,
  /SESSION_SECRET/i,
  /DATABASE_URL/i,
  /\bat\s+\S+\.(?:ts|js|mjs):\d+/,
  /\/node_modules\//,
  /record not found while querying/i,
];

const UPLOAD_VALIDATION_MESSAGES = new Set([
  "Empty file",
  "File type is not allowed",
  "Could not verify file content type",
  "File content type is not allowed",
  "File content does not match declared type",
  "Invalid object path",
  "Object not found",
]);

/** Known application error codes — never matched by substring alone. */
export class DomainError extends Error {
  readonly code: string;

  constructor(code: string, message?: string) {
    super(message ?? code);
    this.name = "DomainError";
    this.code = code;
  }
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function getDomainError(err: unknown): DomainError | null {
  return err instanceof DomainError ? err : null;
}

export function looksLikeInfrastructureError(message: string): boolean {
  return INFRASTRUCTURE_ERROR_PATTERNS.some((pattern) => pattern.test(message));
}

function safeBusinessMessage(err: unknown): string | null {
  const message = errorMessage(err);
  if (looksLikeInfrastructureError(message)) return null;
  return message;
}

function exactLegacyCode(err: unknown, code: string): boolean {
  if (getDomainError(err)?.code === code) return true;
  const message = safeBusinessMessage(err);
  return message === code;
}

export function isUploadValidationError(message: string): boolean {
  if (UPLOAD_VALIDATION_MESSAGES.has(message)) return true;
  if (message.startsWith("File exceeds maximum size of ")) return true;
  if (message === "Supabase Storage is not configured. Uploads are unavailable in production.") {
    return true;
  }
  return false;
}

/** Map upload/storage failures to client-safe responses. */
export function resolveUploadClientError(
  err: unknown,
  opts: { storageUnconfiguredStatus?: number } = {},
): { status: number; error: string } {
  const message = errorMessage(err);
  const unconfiguredStatus = opts.storageUnconfiguredStatus ?? 503;

  if (message.includes("Supabase Storage is not configured")) {
    return { status: unconfiguredStatus, error: STORAGE_UNAVAILABLE };
  }
  if (isUploadValidationError(message)) {
    return { status: 400, error: message };
  }
  if (looksLikeInfrastructureError(message)) {
    return { status: 500, error: UPLOAD_FAILED };
  }
  if (message === UPLOAD_FAILED || message === "Download failed" || message.startsWith("Failed to ")) {
    return { status: 500, error: UPLOAD_FAILED };
  }
  return { status: 500, error: UPLOAD_FAILED };
}

export function matchPurchaseCreateBusinessError(err: unknown): string | null {
  const domain = getDomainError(err);
  if (domain?.code === "PRODUCT_NOT_FOUND") return domain.message;

  const message = safeBusinessMessage(err);
  if (!message) return null;
  if (/^Product \d+ not found$/.test(message)) return message;
  if (/^Barcode ".+" is already assigned$/.test(message)) return message;
  if (message === "Unknown item type key") return message;
  if (message === "Net weight must be greater than zero for finished items") return message;
  if (message === "Finished item requires name and category") return message;
  return null;
}

export function resolvePurchaseCreateError(err: unknown): { status: number; error: string } | null {
  const domain = getDomainError(err);
  if (
    domain?.code === "MIXED_METAL_INVOICE_BOOK" ||
    domain?.code === "INVOICE_BOOK_METAL_MISMATCH" ||
    domain?.code === "INVOICE_BOOK_REQUIRED" ||
    domain?.code === "INVOICE_BOOK_INVALID" ||
    domain?.code === "INVOICE_BOOK_UNKNOWN_METAL" ||
    domain?.code === "PURCHASE_NUMBER_EXHAUSTED"
  ) {
    return { status: 400, error: domain.message };
  }
  const businessError = matchPurchaseCreateBusinessError(err);
  if (businessError) return { status: 400, error: businessError };
  return null;
}

export function matchSaleCreateBusinessError(err: unknown): string | null {
  const domain = getDomainError(err);
  if (domain?.code === "PRODUCT_NOT_FOUND") return domain.message;
  if (domain?.code === "INSUFFICIENT_STOCK") return domain.message;
  if (domain?.code === "HUID_PIECE") return domain.message;
  if (domain?.code === "HUID_TAKEN") return domain.message;
  if (domain?.code === "DESIGN_NOT_SELLABLE") return domain.message;
  if (domain?.code === "VARIANT_INACTIVE") return domain.message;
  if (domain?.code === "PRICING_CHANGED") return domain.message;
  if (domain?.code === "CUSTOM_ORDER_NOT_FOUND") return domain.message;
  if (domain?.code === "CUSTOM_ORDER_INVALID") return domain.message;

  const message = safeBusinessMessage(err);
  if (!message) return null;
  if (/^Product \d+ not found$/.test(message)) return message;
  if (/^Insufficient stock for .+ \(need \d+, have \d+\)$/.test(message)) return message;
  return null;
}

export function resolveSaleCreateError(err: unknown): { status: number; error: string } | null {
  const domain = getDomainError(err);
  if (domain?.code === "CUSTOM_ORDER_NOT_FOUND") {
    return { status: 404, error: domain.message };
  }
  if (domain?.code === "NOT_FOUND") {
    return { status: 404, error: domain.message || "Not found" };
  }
  if (domain?.code === "HUID_TAKEN") {
    return { status: 409, error: domain.message || "This HUID is already assigned to another piece" };
  }
  if (domain?.code === "PRICING_CHANGED") {
    return { status: 409, error: domain.message || "This product's price changed. Add it to the bill again." };
  }
  if (
    domain?.code === "MIXED_METAL_INVOICE_BOOK" ||
    domain?.code === "INVOICE_BOOK_METAL_MISMATCH" ||
    domain?.code === "INVOICE_BOOK_REQUIRED" ||
    domain?.code === "INVOICE_BOOK_INVALID" ||
    domain?.code === "INVOICE_BOOK_UNKNOWN_METAL" ||
    domain?.code === "INVOICE_NUMBER_EXHAUSTED"
  ) {
    return { status: 400, error: domain.message };
  }
  const businessError = matchSaleCreateBusinessError(err);
  if (businessError) return { status: 400, error: businessError };
  return null;
}

export function matchSaleVoidBusinessError(err: unknown): string | null {
  const domain = getDomainError(err);
  if (domain?.code === "PRODUCT_NOT_FOUND") return domain.message;

  const message = safeBusinessMessage(err);
  if (!message) return null;
  if (/^Product \d+ not found$/.test(message)) return message;
  return null;
}

export function resolveSaleVoidError(err: unknown): { status: number; error: string } | null {
  if (exactLegacyCode(err, "NOT_FOUND")) {
    return { status: 404, error: "Not found" };
  }
  if (exactLegacyCode(err, "ALREADY_VOIDED")) {
    return { status: 409, error: "Sale is already voided" };
  }
  if (exactLegacyCode(err, "EXCHANGE_EXISTS")) {
    return { status: 409, error: "Cannot void a sale with an associated exchange" };
  }
  const businessError = matchSaleVoidBusinessError(err);
  if (businessError) return { status: 400, error: businessError };
  return null;
}

export function resolveSalePaymentError(err: unknown): { status: number; error: string } | null {
  if (exactLegacyCode(err, "NOT_FOUND")) {
    return { status: 404, error: "Not found" };
  }
  if (exactLegacyCode(err, "OVERPAYMENT")) {
    return { status: 400, error: "Payment amount exceeds remaining balance" };
  }
  if (exactLegacyCode(err, "VOIDED")) {
    return { status: 400, error: "Cannot add payment to a voided sale" };
  }
  return null;
}

export function resolvePurchasePaymentError(err: unknown): { status: number; error: string } | null {
  if (exactLegacyCode(err, "NOT_FOUND")) {
    return { status: 404, error: "Not found" };
  }
  if (exactLegacyCode(err, "OVERPAYMENT")) {
    return { status: 400, error: "Payment amount exceeds remaining balance" };
  }
  return null;
}

export function matchExchangeConfirmBusinessError(err: unknown): string | null {
  const domain = getDomainError(err);
  if (domain?.code === "PRODUCT_NOT_FOUND") return domain.message;
  if (domain?.code === "INSUFFICIENT_STOCK") return domain.message;
  if (domain?.code === "DESIGN_NOT_SELLABLE") return domain.message;
  if (domain?.code === "VARIANT_INACTIVE") return domain.message;
  if (domain?.code === "MISSING_ITEMS") return domain.message;

  const message = safeBusinessMessage(err);
  if (!message) return null;
  if (message === "MISSING_ITEMS") return message;
  if (/^Replacement product \d+ not found$/.test(message)) return message;
  if (/^Returned product \d+ not found$/.test(message)) return message;
  if (/^Insufficient stock for .+ \(need \d+, have \d+\)$/.test(message)) return message;
  return null;
}

export function resolveExchangeConfirmError(err: unknown): { status: number; error: string } | null {
  if (exactLegacyCode(err, "NOT_FOUND")) {
    return { status: 404, error: "Not found" };
  }
  if (exactLegacyCode(err, "SALE_VOIDED")) {
    return { status: 409, error: "Cannot confirm exchange for a voided sale" };
  }
  if (exactLegacyCode(err, "ALREADY_CONFIRMED")) {
    return { status: 400, error: "Exchange is already confirmed" };
  }
  if (exactLegacyCode(err, "OUTSIDE_WINDOW")) {
    return { status: 400, error: "Exchange is only allowed within 7 calendar days of the original sale date" };
  }
  if (exactLegacyCode(err, "ELIGIBILITY_REQUIRED")) {
    return { status: 400, error: "Returned item eligibility must be confirmed" };
  }
  if (exactLegacyCode(err, "RETURNED_METAL_MISMATCH") || exactLegacyCode(err, "REPLACEMENT_METAL_MISMATCH")) {
    return { status: 400, error: "Gold and silver cannot be exchanged between each other" };
  }
  if (exactLegacyCode(err, "ALREADY_EXCHANGED")) {
    return { status: 400, error: "This sale item has already been exchanged" };
  }
  if (exactLegacyCode(err, "OWNER_EXCEPTION_REQUIRED")) {
    return { status: 403, error: "Owner approval is required for repeat exchange exception" };
  }

  const domain = getDomainError(err);
  if (domain?.code === "INVALID_RETURNED") {
    return { status: 409, error: domain.message };
  }
  if (domain?.code === "INVALID_PRICING") {
    return { status: 400, error: domain.message };
  }
  if (domain?.code === "PRICING_CHANGED") {
    return { status: 409, error: domain.message };
  }

  const message = safeBusinessMessage(err);
  if (message?.startsWith("INVALID_RETURNED:")) {
    return { status: 409, error: message.slice("INVALID_RETURNED:".length) };
  }
  if (message?.startsWith("INVALID_PRICING:")) {
    return { status: 400, error: message.slice("INVALID_PRICING:".length) };
  }

  const businessError = matchExchangeConfirmBusinessError(err);
  if (businessError) return { status: 400, error: businessError };
  return null;
}
