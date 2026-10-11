/** Feature detection for label printing (Web Bluetooth and/or local dtpweb assistant). */

import { isDtpwebCandidateEnvironment } from "@/lib/labelPrinterDtpwebTransport";

export type LabelPrinterUnsupportedReason = "secure_context" | "no_transport";

export { SUPPORTED_PRINTER_MODELS } from "@/lib/labelPrinterConstants";

export function isSecurePrintingContext(): boolean {
  return typeof window !== "undefined" && window.isSecureContext;
}

export function hasWebBluetoothApi(): boolean {
  return typeof navigator !== "undefined" && "bluetooth" in navigator;
}

export function isLabelPrinterSupported(): boolean {
  if (!isSecurePrintingContext()) return false;
  return hasWebBluetoothApi() || isDtpwebCandidateEnvironment();
}

export function getLabelPrinterUnsupportedReason(): LabelPrinterUnsupportedReason | null {
  if (!isSecurePrintingContext()) return "secure_context";
  if (!hasWebBluetoothApi() && !isDtpwebCandidateEnvironment()) return "no_transport";
  return null;
}
