/**
 * Convert the approved Print Invoice HTML (buildInvoicePrintDocument) into a
 * genuine Chromium print-to-PDF File via the API. Does not alter invoice layout.
 */
import {
  buildInvoicePrintDocument,
  type InvoiceSnapshot,
} from "./gst-invoice";
import type { Language } from "./i18n";

export type InvoicePdfExport = {
  blob: Blob;
  file: File;
  fileName: string;
  fileBaseName: string;
};

/** Client-safe PDF failure (no filesystem paths or secrets). */
export class InvoicePdfExportError extends Error {
  readonly code: string;
  readonly httpStatus: number;

  constructor(message: string, code = "PDF_FAILED", httpStatus = 0) {
    super(message);
    this.name = "InvoicePdfExportError";
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

/**
 * Build Print Invoice HTML, then render to binary PDF on the API (Chrome print).
 */
export async function exportInvoicePrintPdf(
  snapshot: InvoiceSnapshot,
  lang: Language = "en",
): Promise<InvoicePdfExport> {
  let printDoc;
  try {
    printDoc = buildInvoicePrintDocument(snapshot, lang);
  } catch (err) {
    throw new InvoicePdfExportError(
      "Could not build the Print Invoice document",
      "BUILD_FAILED",
      0,
    );
  }

  let res: Response;
  try {
    res = await fetch("/api/invoice/print-pdf", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        html: printDoc.html,
        fileBaseName: printDoc.fileBaseName,
      }),
    });
  } catch {
    throw new InvoicePdfExportError(
      "Could not reach the invoice PDF service. Check the connection and try again.",
      "NETWORK",
      0,
    );
  }

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const code = typeof body?.code === "string" && body.code.trim() ? body.code.trim() : "PDF_FAILED";
    const message =
      typeof body?.error === "string" && body.error.trim()
        ? body.error.trim()
        : res.status === 401 || res.status === 403
          ? "Sign in again to share the invoice PDF"
          : res.status === 503
            ? "Invoice PDF is temporarily unavailable. Please try again or use Print Invoice."
            : `PDF render failed (${res.status})`;
    throw new InvoicePdfExportError(message, code, res.status);
  }

  const contentType = res.headers.get("content-type") || "";
  if (!contentType.includes("application/pdf")) {
    throw new InvoicePdfExportError("Server did not return application/pdf", "BAD_CONTENT_TYPE", res.status);
  }

  const buffer = await res.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const header = String.fromCharCode(bytes[0]!, bytes[1]!, bytes[2]!, bytes[3]!, bytes[4]!);
  if (header !== "%PDF-") {
    throw new InvoicePdfExportError("Invalid PDF signature from server", "BAD_PDF_SIGNATURE", res.status);
  }

  const fileName = `${printDoc.fileBaseName}.pdf`;
  const blob = new Blob([bytes], { type: "application/pdf" });
  const file = new File([blob], fileName, { type: "application/pdf" });
  return { blob, file, fileName, fileBaseName: printDoc.fileBaseName };
}
