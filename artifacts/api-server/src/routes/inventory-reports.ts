import { Router } from "express";
import * as XLSX from "xlsx";
import { db } from "@workspace/db";
import { requireRole } from "../middlewares/auth";
import { logger } from "../lib/logger";
import { filtersFromQuery, parseReportRange } from "../lib/reportFilters";
import { formatInventoryExportRows } from "../lib/inventoryExportFormat";
import {
  queryExchangesReport,
  queryFinishedProductTrace,
  queryInventorySummary,
  queryMaterialMovements,
  queryMaterialStock,
  queryProductStock,
  queryPurchasePayables,
  queryPurchasesReport,
  queryReconciliation,
  queryRefinementsReport,
  queryStockMovements,
} from "../lib/inventoryReports";

const router = Router();
const mgmt = requireRole("owner", "manager");

function rowsToSheet(rows: Record<string, unknown>[]) {
  if (rows.length === 0) return XLSX.utils.aoa_to_sheet([["No data"]]);
  return XLSX.utils.json_to_sheet(rows);
}

async function handleReport(
  res: import("express").Response,
  fetcher: () => Promise<Record<string, unknown>[]>,
) {
  try {
    const rows = await fetcher();
    res.json({ rows, count: rows.length });
  } catch (err) {
    logger.error({ err }, "Inventory report error");
    res.status(500).json({ error: "Internal server error" });
  }
}

router.get("/reports/inventory-summary", mgmt, async (_req, res) => {
  try {
    res.json(await queryInventorySummary(db));
  } catch (err) {
    logger.error({ err }, "Inventory summary error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/reports/product-stock", mgmt, async (req, res) => {
  const filters = filtersFromQuery(req.query as Record<string, string>);
  await handleReport(res, () => queryProductStock(db, filters));
});

router.get("/reports/material-stock", mgmt, async (req, res) => {
  const filters = filtersFromQuery(req.query as Record<string, string>);
  await handleReport(res, () => queryMaterialStock(db, filters));
});

router.get("/reports/stock-movements", mgmt, async (req, res) => {
  const filters = filtersFromQuery(req.query as Record<string, string>);
  const range = parseReportRange(filters.from, filters.to);
  await handleReport(res, () => queryStockMovements(db, filters, range));
});

router.get("/reports/material-movements", mgmt, async (req, res) => {
  const filters = filtersFromQuery(req.query as Record<string, string>);
  const range = parseReportRange(filters.from, filters.to);
  await handleReport(res, () => queryMaterialMovements(db, filters, range));
});

router.get("/reports/purchases-report", mgmt, async (req, res) => {
  const filters = filtersFromQuery(req.query as Record<string, string>);
  const range = parseReportRange(filters.from, filters.to);
  await handleReport(res, () => queryPurchasesReport(db, filters, range));
});

router.get("/reports/purchase-payables", mgmt, async (req, res) => {
  const filters = filtersFromQuery(req.query as Record<string, string>);
  const range = parseReportRange(filters.from, filters.to);
  await handleReport(res, () => queryPurchasePayables(db, filters, range));
});

router.get("/reports/refinements-report", mgmt, async (req, res) => {
  const filters = filtersFromQuery(req.query as Record<string, string>);
  const range = parseReportRange(filters.from, filters.to);
  await handleReport(res, () => queryRefinementsReport(db, filters, range));
});

router.get("/reports/finished-product-trace", mgmt, async (req, res) => {
  const filters = filtersFromQuery(req.query as Record<string, string>);
  const range = parseReportRange(filters.from, filters.to);
  await handleReport(res, () => queryFinishedProductTrace(db, filters, range));
});

router.get("/reports/exchanges-report", mgmt, async (req, res) => {
  const filters = filtersFromQuery(req.query as Record<string, string>);
  const range = parseReportRange(filters.from, filters.to);
  await handleReport(res, () => queryExchangesReport(db, filters, range));
});

router.get("/reports/reconciliation", mgmt, async (_req, res) => {
  try {
    res.json(await queryReconciliation(db));
  } catch (err) {
    logger.error({ err }, "Reconciliation report error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/reports/inventory-export", mgmt, async (req, res) => {
  try {
    const type = String(req.query.type ?? "").trim();
    const filters = filtersFromQuery(req.query as Record<string, string>);
    const range = parseReportRange(filters.from, filters.to);

    let rows: Record<string, unknown>[] = [];
    let sheetName = "Report";
    switch (type) {
      case "product-stock":
        rows = await queryProductStock(db, filters);
        sheetName = "Product Stock";
        break;
      case "material-stock":
        rows = await queryMaterialStock(db, filters);
        sheetName = "Material Stock";
        break;
      case "stock-movements":
        rows = await queryStockMovements(db, filters, range);
        sheetName = "Stock Movements";
        break;
      case "material-movements":
        rows = await queryMaterialMovements(db, filters, range);
        sheetName = "Material Movements";
        break;
      case "purchases":
        rows = await queryPurchasesReport(db, filters, range);
        sheetName = "Purchases";
        break;
      case "purchase-payables":
        rows = await queryPurchasePayables(db, filters, range);
        sheetName = "Purchase Payables";
        break;
      case "refinements":
        rows = await queryRefinementsReport(db, filters, range);
        sheetName = "Refinements";
        break;
      case "finished-product-trace":
        rows = await queryFinishedProductTrace(db, filters, range);
        sheetName = "Finished Products";
        break;
      case "exchanges":
        rows = await queryExchangesReport(db, filters, range);
        sheetName = "Exchanges";
        break;
      default:
        res.status(400).json({ error: "Invalid export type" });
        return;
    }

    const exportRows = formatInventoryExportRows(type, rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, rowsToSheet(exportRows), sheetName.slice(0, 31));
    const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
    const label = filters.from && filters.to ? `${filters.from}_to_${filters.to}` : "all";
    const filename = `${type}_${label}.xlsx`;
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err) {
    logger.error({ err }, "Inventory export error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
