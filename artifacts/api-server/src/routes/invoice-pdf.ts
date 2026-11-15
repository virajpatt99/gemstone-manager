import { Router } from "express";
import { requireAuth, requireStaff } from "../middlewares/auth";
import { logger } from "../lib/logger";
import { InvoicePdfError, renderInvoiceHtmlToPdf } from "../lib/invoicePrintPdf";

const router = Router();

/**
 * Convert the approved Print Invoice HTML into a binary PDF via Chromium.
 * Body: { html: string, fileBaseName?: string }
 * Returns application/pdf (does not store or publicly expose the file).
 */
router.post("/invoice/print-pdf", requireAuth, requireStaff, async (req, res) => {
  try {
    const html = typeof req.body?.html === "string" ? req.body.html : "";
    if (!html || html.length < 200) {
      res.status(400).json({ error: "Invoice HTML is required" });
      return;
    }
    if (html.length > 2_500_000) {
      res.status(413).json({ error: "Invoice HTML too large" });
      return;
    }

    const fileBaseName = String(req.body?.fileBaseName ?? "invoice")
      .replace(/[^\w.-]+/g, "_")
      .replace(/^_+|_+$/g, "") || "invoice";

    const result = await renderInvoiceHtmlToPdf(html);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${fileBaseName}.pdf"`,
    );
    res.setHeader("Cache-Control", "no-store");
    res.send(result.pdf);
  } catch (err) {
    if (err instanceof InvoicePdfError) {
      logger.error({ code: err.code }, "Invoice print-to-PDF failed");
      res.status(err.httpStatus).json({ error: err.clientMessage, code: err.code });
      return;
    }
    logger.error({ err: err instanceof Error ? err.name : "unknown" }, "Invoice print-to-PDF failed");
    res.status(500).json({ error: "Invoice PDF could not be generated. Please try again." });
  }
});

export default router;
