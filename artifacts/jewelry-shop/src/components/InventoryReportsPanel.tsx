import { useCallback, useEffect, useState } from "react";
import { Download, Package, Layers, ArrowDownLeft, ArrowUpRight, AlertTriangle } from "lucide-react";
import { useLang } from "@/contexts/LangContext";
import { useToast } from "@/hooks/use-toast";

type ReportKey =
  | "product-stock"
  | "material-stock"
  | "stock-movements"
  | "material-movements"
  | "purchases"
  | "purchase-payables"
  | "refinements"
  | "finished-product-trace"
  | "exchanges";

interface Summary {
  productsInStock: number;
  totalPiecesInStock: number;
  totalProductWeight: number;
  totalMaterialWeightAvailable: number;
  pendingPurchaseBalance: number;
  recentStockMovements: number;
}

const REPORT_KEYS: ReportKey[] = [
  "product-stock",
  "material-stock",
  "stock-movements",
  "material-movements",
  "purchases",
  "purchase-payables",
  "refinements",
  "finished-product-trace",
  "exchanges",
];

function fmtNum(v: unknown, digits = 2) {
  const n = parseFloat(String(v ?? 0));
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: digits });
}

function fmtMoney(v: unknown) {
  return "₹" + fmtNum(v, 0);
}

function deltaClass(v: unknown) {
  const n = parseFloat(String(v ?? 0));
  if (n > 0) return "text-emerald-400";
  if (n < 0) return "text-rose-400";
  return "text-muted-foreground";
}

export default function InventoryReportsPanel() {
  const { t } = useLang();
  const { toast } = useToast();
  const [reportKey, setReportKey] = useState<ReportKey>("product-stock");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [metal, setMetal] = useState("all");
  const [search, setSearch] = useState("");
  const [movementType, setMovementType] = useState("");
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [reconciliation, setReconciliation] = useState<{ products: unknown[]; materialLots: unknown[] } | null>(null);
  const [exporting, setExporting] = useState(false);

  const reportTitle = (key: ReportKey) => {
    const map: Record<ReportKey, keyof import("@/lib/i18n").Translations> = {
      "product-stock": "invReportProductStock",
      "material-stock": "invReportMaterialStock",
      "stock-movements": "invReportStockMovements",
      "material-movements": "invReportMaterialMovements",
      purchases: "invReportPurchases",
      "purchase-payables": "invReportPayables",
      refinements: "invReportRefinements",
      "finished-product-trace": "invReportFinishedTrace",
      exchanges: "invReportExchanges",
    };
    return t(map[key]);
  };

  const apiPath = (key: ReportKey) => {
    const paths: Record<ReportKey, string> = {
      "product-stock": "/api/reports/product-stock",
      "material-stock": "/api/reports/material-stock",
      "stock-movements": "/api/reports/stock-movements",
      "material-movements": "/api/reports/material-movements",
      purchases: "/api/reports/purchases-report",
      "purchase-payables": "/api/reports/purchase-payables",
      refinements: "/api/reports/refinements-report",
      "finished-product-trace": "/api/reports/finished-product-trace",
      exchanges: "/api/reports/exchanges-report",
    };
    return paths[key];
  };

  const exportType = (key: ReportKey) => {
    if (key === "purchases") return "purchases";
    if (key === "refinements") return "refinements";
    if (key === "exchanges") return "exchanges";
    return key;
  };

  const buildParams = () => {
    const p = new URLSearchParams();
    if (from && to) { p.set("from", from); p.set("to", to); }
    if (metal && metal !== "all") p.set("metal", metal);
    if (search.trim()) p.set("search", search.trim());
    if (movementType) p.set("movementType", movementType);
    return p;
  };

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${apiPath(reportKey)}?${buildParams()}`, { credentials: "include" });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setRows(Array.isArray(data.rows) ? data.rows : []);
    } catch {
      setRows([]);
      toast({ title: t("couldNotLoadReport"), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [reportKey, from, to, metal, search, movementType, t, toast]);

  useEffect(() => {
    fetch("/api/reports/inventory-summary", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) setSummary(d); })
      .catch(() => {});
    fetch("/api/reports/reconciliation", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) setReconciliation(d); })
      .catch(() => {});
  }, []);

  useEffect(() => { loadReport(); }, [loadReport]);

  const handleExport = async () => {
    setExporting(true);
    try {
      const p = buildParams();
      p.set("type", exportType(reportKey));
      const res = await fetch(`/api/reports/inventory-export?${p}`, { credentials: "include" });
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${exportType(reportKey)}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      toast({ title: t("excelDownloaded") });
    } catch {
      toast({ title: t("exportFailed"), variant: "destructive" });
    } finally {
      setExporting(false);
    }
  };

  const columnsForReport = (): string[] => {
    if (rows.length === 0) return [];
    return Object.keys(rows[0]);
  };

  const renderCell = (col: string, row: Record<string, unknown>) => {
    const v = row[col];
    if (col === "quantity_delta" || col === "quantity_before" || col === "quantity_after") {
      const n = parseFloat(String(v ?? 0));
      const isDelta = col === "quantity_delta";
      return (
        <span className={`inline-flex items-center gap-1 font-semibold ${isDelta ? deltaClass(n) : ""}`}>
          {isDelta && n > 0 ? <ArrowUpRight size={12} /> : isDelta && n < 0 ? <ArrowDownLeft size={12} /> : null}
          {fmtNum(v, 0)} pcs
        </span>
      );
    }
    if (col === "weight_delta" || col === "weight_per_piece" || col === "movement_weight_grams" || col === "total_weight") {
      const n = parseFloat(String(v ?? 0));
      const isDelta = col === "weight_delta" || col === "movement_weight_grams";
      return (
        <span className={`inline-flex items-center gap-1 font-semibold ${col === "weight_delta" ? deltaClass(n) : ""}`}>
          {col === "weight_delta" && n > 0 ? <ArrowUpRight size={12} /> : col === "weight_delta" && n < 0 ? <ArrowDownLeft size={12} /> : null}
          {fmtNum(v, 3)} g
        </span>
      );
    }
    if (col === "quantity") {
      return `${fmtNum(v, 0)} pcs`;
    }
    if (typeof v === "boolean") return v ? t("yes") : t("no");
    if (v && typeof v === "object") return JSON.stringify(v);
    return String(v ?? "—");
  };

  const colLabel = (col: string) => {
    const key = `invCol_${col}` as keyof import("@/lib/i18n").Translations;
    const translated = t(key);
    return translated !== key ? translated : col.replace(/_/g, " ");
  };

  const showMovementFilter = reportKey === "stock-movements" || reportKey === "material-movements";
  const showDateFilter = reportKey !== "product-stock" && reportKey !== "material-stock";

  return (
    <div className="flex flex-col gap-4 mb-6">
      {summary && (
        <div className="grid grid-cols-2 gap-2">
          <div className="bg-card border border-border rounded-xl p-3">
            <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1"><Package size={14} />{t("invSummaryProducts")}</div>
            <div className="text-lg font-bold">{summary.productsInStock}</div>
            <div className="text-xs text-muted-foreground">{summary.totalPiecesInStock} {t("invSummaryPieces")}</div>
            <div className="text-xs text-muted-foreground mt-1">{t("invSummaryFinishedWeight")}: {fmtNum(summary.totalProductWeight, 3)} g</div>
          </div>
          <div className="bg-card border border-border rounded-xl p-3">
            <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1"><Layers size={14} />{t("invSummaryMaterial")}</div>
            <div className="text-lg font-bold">{fmtNum(summary.totalMaterialWeightAvailable, 3)} g</div>
          </div>
          <div className="bg-card border border-border rounded-xl p-3">
            <div className="text-xs text-muted-foreground mb-1">{t("invSummaryPendingPurchases")}</div>
            <div className="text-lg font-bold">{fmtMoney(summary.pendingPurchaseBalance)}</div>
          </div>
          <div className="bg-card border border-border rounded-xl p-3">
            <div className="text-xs text-muted-foreground mb-1">{t("invSummaryRecentMovements")}</div>
            <div className="text-lg font-bold">{summary.recentStockMovements}</div>
          </div>
        </div>
      )}

      <div className="flex gap-2 overflow-x-auto pb-1">
        {REPORT_KEYS.map((k) => (
          <button key={k} onClick={() => setReportKey(k)}
            className={`whitespace-nowrap px-3 py-2 rounded-lg text-xs font-semibold border transition-all ${reportKey === k ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border text-muted-foreground"}`}>
            {reportTitle(k)}
          </button>
        ))}
      </div>

      <div className="bg-card border border-border rounded-xl p-3 flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-2">
          {showDateFilter && (
            <>
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-10 bg-background border border-border rounded-lg px-2 text-sm" placeholder={t("fromDate")} />
              <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-10 bg-background border border-border rounded-lg px-2 text-sm" placeholder={t("toDate")} />
            </>
          )}
          <select value={metal} onChange={(e) => setMetal(e.target.value)} className="h-10 bg-background border border-border rounded-lg px-2 text-sm col-span-2">
            <option value="all">{t("allMetals")}</option>
            <option value="gold">{t("goldMetal")}</option>
            <option value="silver">{t("silverMetal")}</option>
          </select>
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("search")} className="h-10 bg-background border border-border rounded-lg px-2 text-sm col-span-2" />
          {showMovementFilter && (
            <input value={movementType} onChange={(e) => setMovementType(e.target.value)} placeholder={t("invMovementTypeFilter")} className="h-10 bg-background border border-border rounded-lg px-2 text-sm col-span-2" />
          )}
        </div>
        <div className="flex gap-2">
          <button onClick={loadReport} className="flex-1 h-10 bg-secondary rounded-lg text-sm font-semibold">{t("invApplyFilters")}</button>
          <button onClick={handleExport} disabled={exporting} className="h-10 px-4 bg-emerald-600 text-white rounded-lg text-sm font-semibold flex items-center gap-1 disabled:opacity-50">
            <Download size={16} />{exporting ? t("preparing") : t("exportExcel")}
          </button>
        </div>
      </div>

      {reportKey === "stock-movements" && (
        <p className="text-xs text-muted-foreground px-1">{t("invStockMovementsGramHint")}</p>
      )}

      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <div className="px-3 py-2 border-b border-border flex justify-between items-center">
          <h3 className="font-semibold text-sm">{reportTitle(reportKey)}</h3>
          <span className="text-xs text-muted-foreground">{rows.length} {t("invRows")}</span>
        </div>
        {loading ? (
          <div className="flex justify-center py-10"><div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" /></div>
        ) : rows.length === 0 ? (
          <div className="py-10 text-center text-sm text-muted-foreground">{t("noResults")}</div>
        ) : (
          <div className="overflow-x-auto max-h-[420px]">
            <table className="w-full text-xs">
              <thead className="bg-secondary/50 sticky top-0">
                <tr>
                  {columnsForReport().map((c) => (
                    <th key={c} className="text-left px-2 py-2 font-semibold text-muted-foreground whitespace-nowrap">{colLabel(c)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={i} className="border-t border-border/50 hover:bg-secondary/30">
                    {columnsForReport().map((c) => (
                      <td key={c} className="px-2 py-2 whitespace-nowrap max-w-[200px] truncate">{renderCell(c, row)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {reconciliation && (reconciliation.products.length > 0 || reconciliation.materialLots.length > 0) && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3">
          <div className="flex items-center gap-2 text-amber-400 font-semibold text-sm mb-2">
            <AlertTriangle size={16} />{t("invReconciliationTitle")}
          </div>
          <p className="text-xs text-muted-foreground mb-2">{t("invReconciliationHint")}</p>
          <div className="text-xs text-muted-foreground">
            {t("invReconciliationProducts")}: {reconciliation.products.length} · {t("invReconciliationMaterial")}: {reconciliation.materialLots.length}
          </div>
        </div>
      )}
    </div>
  );
}
