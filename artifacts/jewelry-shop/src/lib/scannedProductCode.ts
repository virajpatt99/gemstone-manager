/** Approved product barcode pattern (e.g. MLJ00001432). */
const MLJ_BARCODE_RE = /\b(MLJ\d{4,})\b/i;

/** Legacy shop barcodes — alphanumeric with at least one digit (excludes plain words). */
const LEGACY_BARCODE_RE = /^(?=.*\d)[A-Z0-9-]{3,32}$/i;

/**
 * Normalize a raw camera/USB scan into a lookup-safe product identifier.
 * Returns null for arbitrary or untrusted QR payloads.
 */
export function normalizeScannedProductCode(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;

  const mlj = text.match(MLJ_BARCODE_RE);
  if (mlj) return mlj[1].toUpperCase();

  const compact = text.replace(/\s+/g, "");
  if (LEGACY_BARCODE_RE.test(compact)) return compact.toUpperCase();

  return null;
}

export function isCameraApiAvailable(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function";
}

/** Camera access requires HTTPS or localhost — not plain LAN HTTP. */
export function isSecureCameraContext(): boolean {
  return typeof window !== "undefined" && window.isSecureContext === true;
}

export function hasNativeBarcodeDetector(): boolean {
  return typeof window !== "undefined" && "BarcodeDetector" in window;
}

/** Pure engine selection for tests and runtime after format probe. */
export function selectCameraScanEngineFromCapabilities(
  hasDetector: boolean,
  nativeSupportsQr: boolean,
): "barcode_detector" | "zxing" {
  if (!hasDetector || !nativeSupportsQr) return "zxing";
  return "barcode_detector";
}

export async function nativeBarcodeDetectorSupportsQr(): Promise<boolean> {
  if (!hasNativeBarcodeDetector()) return false;
  try {
    const formats = await (window as any).BarcodeDetector.getSupportedFormats?.();
    return Array.isArray(formats) && formats.includes("qr_code");
  } catch {
    return false;
  }
}

/** Prefer native when QR is supported; otherwise ZXing (Safari/iPad, limited native). */
export async function resolveCameraScanEngine(): Promise<"barcode_detector" | "zxing"> {
  if (!hasNativeBarcodeDetector()) return "zxing";
  const supportsQr = await nativeBarcodeDetectorSupportsQr();
  return selectCameraScanEngineFromCapabilities(true, supportsQr);
}

/** @deprecated Use resolveCameraScanEngine() — sync check is insufficient for QR support. */
export function selectCameraScanEngine(): "barcode_detector" | "zxing" {
  return hasNativeBarcodeDetector() ? "barcode_detector" : "zxing";
}
