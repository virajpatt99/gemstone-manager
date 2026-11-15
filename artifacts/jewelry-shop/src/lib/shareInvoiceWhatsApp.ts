/**
 * WhatsApp invoice sharing — PDF from Chromium print of buildInvoicePrintDocument HTML.
 * Message text is empty. Does not share HTML. Does not use html2canvas/jsPDF.
 */
import { normalizeIndianMobile, buildWaMeUrl } from "./whatsappBroadcast";
import { printGSTInvoice, type InvoiceSnapshot } from "./gst-invoice";
import { exportInvoicePrintPdf, InvoicePdfExportError } from "./exportInvoicePrintPdf";
import type { Language } from "./i18n";

export type ShareInvoiceResult =
  | { ok: true; mode: "web-share-file" }
  | {
      ok: true;
      mode: "native-share-ready";
      file: File;
      blob: Blob;
      fileName: string;
      mobile10: string;
    }
  | {
      ok: true;
      mode: "manual-fallback";
      mobile10: string;
      blob: Blob;
      fileName: string;
      waUrl: string;
      note: string;
      snapshot: InvoiceSnapshot;
      lang: Language;
    }
  | {
      ok: false;
      error: "no_mobile" | "invalid_mobile" | "pdf_failed" | "share_cancelled" | "share_failed";
      /** Client-safe diagnostic message / code (no secrets or paths). */
      detail?: string;
      code?: string;
    };

export function logShareDiagnostics(info: Record<string, string | number | boolean | null | undefined>): void {
  try {
    console.info("[mlj-invoice-share]", JSON.stringify(info));
  } catch {
    /* ignore */
  }
}

export function customerMobileForWhatsApp(raw: string | null | undefined): {
  mobile10: string | null;
  error: "no_mobile" | "invalid_mobile" | null;
} {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return { mobile10: null, error: "no_mobile" };
  const mobile10 = normalizeIndianMobile(trimmed);
  if (!mobile10) return { mobile10: null, error: "invalid_mobile" };
  return { mobile10, error: null };
}

export function probeNativeFileShareSupport(file: File): {
  hasShare: boolean;
  hasCanShare: boolean;
  canShareFile: boolean;
  uaHint: string;
} {
  const nav = typeof navigator !== "undefined" ? navigator : null;
  const hasShare = !!nav && typeof nav.share === "function";
  const hasCanShare = !!nav && typeof nav.canShare === "function";
  let canShareFile = false;
  if (hasCanShare) {
    try {
      canShareFile = nav!.canShare!({ files: [file] });
    } catch {
      canShareFile = false;
    }
  }
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const uaHint = /Android/i.test(ua)
    ? "android"
    : /iPhone|iPad|iPod/i.test(ua)
      ? "ios"
      : /Mobile/i.test(ua)
        ? "mobile"
        : "desktop";
  return { hasShare, hasCanShare, canShareFile, uaHint };
}

export function canNativeShareFile(file: File): boolean {
  return probeNativeFileShareSupport(file).canShareFile;
}

export function canNativeSharePdfFile(file: File): boolean {
  return canNativeShareFile(file);
}

export function downloadInvoicePrintBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function downloadPdfBlob(blob: Blob, fileName: string): void {
  downloadInvoicePrintBlob(blob, fileName);
}

/** Share a prepared PDF File (must run in a user gesture). Empty WhatsApp text. */
export async function sharePreparedInvoiceFile(file: File): Promise<"shared" | "cancelled" | "failed"> {
  const nav = typeof navigator !== "undefined" ? navigator : null;
  if (!nav || typeof nav.share !== "function") return "failed";
  const probe = probeNativeFileShareSupport(file);
  logShareDiagnostics({
    phase: "share_prepared",
    mime: file.type,
    nameLen: file.name.length,
    size: file.size,
    canShareFile: probe.canShareFile,
    uaHint: probe.uaHint,
  });
  if (!probe.canShareFile) return "failed";
  if (file.type !== "application/pdf" || !file.name.toLowerCase().endsWith(".pdf")) {
    logShareDiagnostics({ phase: "share_rejected_non_pdf", mime: file.type });
    return "failed";
  }
  try {
    await nav.share({
      files: [file],
      title: file.name.replace(/\.pdf$/i, ""),
      text: "",
    });
    return "shared";
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") return "cancelled";
    logShareDiagnostics({
      phase: "share_prepared_error",
      name: err instanceof Error ? err.name : "unknown",
    });
    return "failed";
  }
}

export async function sharePreparedPdfFile(file: File): Promise<"shared" | "cancelled" | "failed"> {
  return sharePreparedInvoiceFile(file);
}

/**
 * Share invoice as a genuine PDF (Chromium print of Print Invoice HTML).
 * Never shares HTML. WhatsApp message text is empty.
 */
export async function shareInvoiceOnWhatsApp(opts: {
  snapshot: InvoiceSnapshot;
  customerMobile: string | null | undefined;
  lang?: Language;
}): Promise<ShareInvoiceResult> {
  const lang = opts.lang ?? "en";
  const { mobile10, error } = customerMobileForWhatsApp(opts.customerMobile);
  if (error === "no_mobile") return { ok: false, error: "no_mobile" };
  if (error === "invalid_mobile" || !mobile10) return { ok: false, error: "invalid_mobile" };

  let pdfExport;
  try {
    pdfExport = await exportInvoicePrintPdf(opts.snapshot, lang);
  } catch (err) {
    const code = err instanceof InvoicePdfExportError ? err.code : "PDF_FAILED";
    const detail =
      err instanceof InvoicePdfExportError
        ? err.message
        : err instanceof Error && err.message
          ? err.message
          : "Could not prepare the Print Invoice document";
    logShareDiagnostics({
      phase: "pdf_failed",
      name: err instanceof Error ? err.name : "unknown",
      code,
      httpStatus: err instanceof InvoicePdfExportError ? err.httpStatus : 0,
    });
    return { ok: false, error: "pdf_failed", detail, code };
  }

  const { file, blob, fileName } = pdfExport;
  const probe = probeNativeFileShareSupport(file);
  logShareDiagnostics({
    phase: "pdf_ready",
    mime: file.type,
    size: file.size,
    canShareFile: probe.canShareFile,
    uaHint: probe.uaHint,
    fileEndsPdf: file.name.toLowerCase().endsWith(".pdf"),
  });

  if (probe.canShareFile) {
    try {
      await navigator.share({
        files: [file],
        title: pdfExport.fileBaseName,
        text: "",
      });
      logShareDiagnostics({ phase: "share_ok_immediate" });
      return { ok: true, mode: "web-share-file" };
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return { ok: false, error: "share_cancelled" };
      }
      logShareDiagnostics({
        phase: "share_needs_second_gesture",
        name: err instanceof Error ? err.name : "unknown",
      });
      return {
        ok: true,
        mode: "native-share-ready",
        file,
        blob,
        fileName,
        mobile10,
      };
    }
  }

  const waUrl = buildWaMeUrl(mobile10, "");
  return {
    ok: true,
    mode: "manual-fallback",
    mobile10,
    blob,
    fileName,
    waUrl,
    snapshot: opts.snapshot,
    lang,
    note:
      "This browser cannot attach a PDF through the share sheet. Download the PDF (optional), then open the customer chat and attach it. Nothing is sent automatically.",
  };
}

export function openPrintInvoiceForShare(snapshot: InvoiceSnapshot, lang: Language = "en"): boolean {
  return printGSTInvoice(snapshot, lang);
}
