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

/**
 * Build Print Invoice HTML, then render to binary PDF on the API (Chrome print).
 */
export async function exportInvoicePrintPdf(
  snapshot: InvoiceSnapshot,
  lang: Language = "en",
): Promise<InvoicePdfExport> {
  const printDoc = buildInvoicePrintDocument(snapshot, lang);
  const res = await fetch("/api/invoice/print-pdf", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      html: printDoc.html,
      fileBaseName: printDoc.fileBaseName,
    }),
  });

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.error || `PDF render failed (${res.status})`);
  }

  const contentType = res.headers.get("content-type") || "";
  if (!contentType.includes("application/pdf")) {
    throw new Error("Server did not return application/pdf");
  }

  const buffer = await res.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const header = String.fromCharCode(bytes[0]!, bytes[1]!, bytes[2]!, bytes[3]!, bytes[4]!);
  if (header !== "%PDF-") {
    throw new Error("Invalid PDF signature from server");
  }

  const fileName = `${printDoc.fileBaseName}.pdf`;
  const blob = new Blob([bytes], { type: "application/pdf" });
  const file = new File([blob], fileName, { type: "application/pdf" });
  return { blob, file, fileName, fileBaseName: printDoc.fileBaseName };
}
