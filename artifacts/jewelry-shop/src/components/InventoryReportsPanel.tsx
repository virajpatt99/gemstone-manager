import { useCallback, useEffect, useState } from "react";
import { Download, Package, Layers, ArrowDownLeft, ArrowUpRight, AlertTriangle } from "lucide-react";
import { useLang } from "@/contexts/LangContext";
import { VoiceAwareInput } from "@/components/VoiceAwareField";
import { inventoryColumnLabel } from "@/lib/i18n";
import {
  formatMaterialLotBusinessRef,
  formatMovementBusinessRef,
  formatProductBusinessRef,
  formatPurchaseBusinessRef,
  getJewelleryItemType,
} from "@workspace/jewellery-items";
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
  const { t, lang } = useLang();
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
    const keys = Object.keys(rows[0]);
    const priority: Record<ReportKey, string[]> = {
      "product-stock": [
        "product_code",
        "display_code",
        "barcode",
        "name",
        "id",
        "quantity",
        "weight_per_piece",
        "total_weight",
        "purity",
        "metal_type",
        "status",
        "category",
        "item_type_key",
      ],
      "material-stock": ["material_lot_code", "lot_code", "material_name", "purchase_reference", "purchase_number", "remaining_weight", "metal_type", "purity", "status", "id"],
      "stock-movements": [
        "reference",
        "created_at",
        "movement_type",
        "product_name",
        "barcode",
        "id",
        "quantity_delta",
        "quantity_before",
        "quantity_after",
        "movement_weight_grams",
        "reference",
        "user_name",
      ],
      "material-movements": ["id", "created_at", "movement_type", "material_name"],
      purchases: keys,
      "purchase-payables": keys,
      refinements: keys,
      "finished-product-trace": keys,
      exchanges: keys,
    };
    const preferred = priority[reportKey] ?? [];
    const ordered = [...preferred.filter((k) => keys.includes(k)), ...keys.filter((k) => !preferred.includes(k))];
    return ordered.length ? ordered : keys;
  };

  const cellClass = (col: string) => {
    if (col === "sr_no") return "font-mono tabular-nums text-[11px] w-8 min-w-[2rem]";
    if (col === "id") return "font-mono tabular-nums text-[11px] min-w-[3rem]";
    if (col === "barcode" || col === "reference" || col === "display_code" || col === "lot_code" || col === "purchase_number" || col === "product_code" || col === "material_lot_code") {
      return "font-mono min-w-[5rem] max-w-[9rem] text-[11px]";
    }
    if (col === "created_at") return "min-w-[8.5rem] max-w-[9.5rem] text-[11px] leading-snug whitespace-normal";
    if (col === "movement_type") return "min-w-[5.5rem] max-w-[7.5rem] text-[11px] leading-snug whitespace-normal break-words";
    if (col === "product_name" || col === "name" || col === "material_name") {
      return "min-w-[6rem] max-w-[10rem] text-[11px] leading-snug whitespace-normal break-words";
    }
    if (col === "reference" || col === "reason") {
      return "min-w-[4rem] max-w-[8rem] text-[11px] leading-snug whitespace-normal break-words";
    }
    return "min-w-[3rem] max-w-[8rem] truncate sm:whitespace-nowrap";
  };

  const formatTimestamp = (v: unknown) => {
    const d = new Date(String(v));
    if (Number.isNaN(d.getTime())) return String(v ?? "—");
    return d.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  };

  const displayColumns = (): string[] => {
    const cols = columnsForReport().filter((c) => c !== "id");
    const base = columnsForReport().includes("id") ? [...cols, "id"] : cols;
    return ["sr_no", ...base];
  };

  const renderCell = (col: string, row: Record<string, unknown>, rowIndex: number) => {
    const v = row[col];
    if (col === "sr_no") return rowIndex + 1;
    if (col === "id") return <span className="text-muted-foreground font-mono text-[10px]">{String(v ?? "—")}</span>;
    if ((col === "barcode" || col === "display_code" || col === "product_code") && (v || row.barcode || row.display_code)) {
      const master = row.item_type_key ? getJewelleryItemType(String(row.item_type_key)) : undefined;
      const ref = formatProductBusinessRef({
        id: Number(row.id ?? 0),
        barcode: (row.barcode ?? v) as string | null,
        displayCode: row.display_code as string | null,
        itemTypeKey: row.item_type_key as string | null,
        category: row.category as string | null,
        jewelleryCategory: master?.category ?? null,
        metalType: row.metal_type as string | null,
      });
      return <span className="font-mono font-semibold">{ref.primary}</span>;
    }
    if ((col === "material_lot_code" || col === "lot_code") && (v || row.material_name)) {
      return (
        <span className="font-mono text-[11px]">
          {formatMaterialLotBusinessRef({
            id: Number(row.id ?? 0),
            lotCode: (row.lot_code ?? v) as string | null,
            materialName: row.material_name as string | null,
            purchaseReference: (row.purchase_number ?? row.purchase_reference) as string | null,
          }).primary}
        </span>
      );
    }
    if (col === "purchase_reference" || col === "purchase_number") {
      return (
        <span className="font-mono text-[11px]">
          {formatPurchaseBusinessRef({
            id: Number(row.purchase_id ?? row.id ?? 0),
            purchaseNumber: (row.purchase_number ?? v) as string | null,
            billNumber: (row.purchase_reference ?? row.bill_number) as string | null,
          })}
        </span>
      );
    }
    if (col === "reference" && (v || row.movement_type)) {
      return (
        <span className="font-mono text-[11px]">
          {formatMovementBusinessRef({
            id: Number(row.id ?? 0),
            reference: v as string | null,
            movementType: row.movement_type as string | null,
          })}
        </span>
      );
    }
    if (col === "material_name" && row.id != null) {
      const lotRef = formatMaterialLotBusinessRef({
        id: Number(row.id),
        materialName: v as string | null,
        purchaseReference: row.purchase_reference as string | null,
      });
      return (
        <span className="leading-snug">
          <span className="font-medium">{lotRef.primary}</span>
          {lotRef.secondary ? <span className="block text-[10px] text-muted-foreground">{lotRef.secondary}</span> : null}
        </span>
      );
    }
    if (col === "created_at") return formatTimestamp(v);
    if (col === "movement_type" && v) return String(v).replace(/_/g, " ");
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

  const colLabel = (col: string) => inventoryColumnLabel(lang, col);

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
          <div className="col-span-2 min-w-0 w-full">
            <VoiceAwareInput
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("search")}
              className="h-10 w-full min-w-0 bg-background border border-border rounded-lg px-2 text-sm"
            />
          </div>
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
          <div className="overflow-x-auto max-h-[420px] -mx-1 px-1 overscroll-x-contain">
            <table className="w-full min-w-[640px] text-[11px] sm:text-xs border-separate border-spacing-0">
              <thead className="bg-secondary/80 sticky top-0 z-10 backdrop-blur-sm">
                <tr>
                  {displayColumns().map((c) => (
                    <th
                      key={c}
                      className={`text-left px-2 py-2.5 font-semibold text-muted-foreground align-bottom ${cellClass(c)}`}
                    >
                      {colLabel(c)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={i} className="border-t border-border/50 hover:bg-secondary/30">
                    {displayColumns().map((c) => (
                      <td key={c} className={`px-2 py-2.5 align-top ${cellClass(c)}`}>{renderCell(c, row, i)}</td>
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
