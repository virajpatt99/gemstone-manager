import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { Download, Plus } from "lucide-react";
import { useLang } from "@/contexts/LangContext";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { MljPageShell, MljPrimaryIconButton, MljEmptyState } from "@/components/MljPageLayout";
import type { Translations } from "@/lib/i18n";
import { formatCustomOrderSaleLinkLabel } from "@/lib/gst-invoice";
import { customOrderStatusKey, customOrderVoidAnnotation } from "@/lib/customOrderStatusDisplay";

const STATUS_KEYS: Record<string, keyof Translations> = {
  requested: "customOrderStatusRequested",
  in_progress: "customOrderStatusInProgress",
  ready: "customOrderStatusReady",
  bill_draft: "customOrderStatusBillDraft",
  fulfilled: "customOrderStatusFulfilled",
  fulfilment_review: "customOrderStatusFulfilmentReview",
  ready_for_rebill: "customOrderStatusReadyForRebill",
  cancelled: "customOrderStatusCancelled",
};

type ExportPeriod = "all" | "day" | "range" | "month" | "year";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export default function CustomOrdersPage() {
  const [, navigate] = useLocation();
  const { t } = useLang();
  const { toast } = useToast();
  const { user } = useAuth();
  const isOwner = user?.role === "owner";
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [exportPeriod, setExportPeriod] = useState<ExportPeriod>("all");
  const [exportDay, setExportDay] = useState("");
  const [exportFrom, setExportFrom] = useState("");
  const [exportTo, setExportTo] = useState("");
  const [exportMonth, setExportMonth] = useState(new Date().getMonth() + 1);
  const [exportYear, setExportYear] = useState(new Date().getFullYear());

  const years = useMemo(() => {
    const y = new Date().getFullYear();
    return [y, y - 1, y - 2, y - 3, y - 4];
  }, []);

  useEffect(() => {
    fetch("/api/custom-orders", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : []))
      .then(setOrders)
      .finally(() => setLoading(false));
  }, []);

  const buildExportQuery = (): URLSearchParams | null => {
    const params = new URLSearchParams();
    params.set("period", exportPeriod);
    if (exportPeriod === "all") return params;
    if (exportPeriod === "day") {
      if (!exportDay) {
        toast({ title: t("exportFailed"), description: t("exportSpecificDay"), variant: "destructive" });
        return null;
      }
      params.set("date", exportDay);
      return params;
    }
    if (exportPeriod === "range") {
      if (!exportFrom || !exportTo) {
        toast({ title: t("exportFailed"), description: t("customRange"), variant: "destructive" });
        return null;
      }
      if (exportFrom > exportTo) {
        toast({ title: t("endDateAfterStart"), variant: "destructive" });
        return null;
      }
      params.set("from", exportFrom);
      params.set("to", exportTo);
      return params;
    }
    if (exportPeriod === "month") {
      params.set("year", String(exportYear));
      params.set("month", String(exportMonth));
      return params;
    }
    params.set("year", String(exportYear));
    return params;
  };

  const exportExcel = async () => {
    const params = buildExportQuery();
    if (!params) return;
    setExporting(true);
    try {
      const res = await fetch(`/api/custom-orders/export?${params.toString()}`, { credentials: "include" });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || "export_failed");
      }
      const blob = await res.blob();
      const cd = res.headers.get("Content-Disposition") ?? "";
      const match = /filename="([^"]+)"/.exec(cd);
      const filename = match?.[1] ?? "Custom_Orders.xlsx";
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      toast({ title: t("excelDownloaded") });
    } catch (err) {
      toast({
        title: t("exportFailed"),
        description: err instanceof Error && err.message !== "export_failed" ? err.message : undefined,
        variant: "destructive",
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <MljPageShell
      title={t("customOrders")}
      actions={
        isOwner ? (
          <MljPrimaryIconButton aria-label={t("customOrderNew")} onClick={() => navigate("/custom-orders/new")}>
            <Plus size={20} />
          </MljPrimaryIconButton>
        ) : undefined
      }
    >
      <div className="px-5 mb-1.5" data-testid="custom-orders-export-panel">
        <div className="flex flex-row items-center gap-2">
          <label htmlFor="custom-orders-export-period" className="sr-only">
            {t("stepPeriod")}
          </label>
          <select
            id="custom-orders-export-period"
            data-testid="custom-orders-export-period"
            value={exportPeriod}
            onChange={(e) => setExportPeriod(e.target.value as ExportPeriod)}
            className="h-11 sm:h-9 min-w-0 flex-1 sm:max-w-[16rem] bg-card border border-border rounded-lg px-3 sm:px-2.5 text-base sm:text-xs text-foreground"
          >
            <option value="all">{t("exportAllCustomOrders")}</option>
            <option value="day">{t("exportSpecificDay")}</option>
            <option value="range">{t("customRange")}</option>
            <option value="month">{t("exportMonthlyReport")}</option>
            <option value="year">{t("exportYearlyReport")}</option>
          </select>
          <button
            type="button"
            disabled={exporting}
            onClick={() => void exportExcel()}
            data-testid="custom-orders-export-excel"
            aria-label={t("exportExcel")}
            className="h-11 sm:h-9 shrink-0 px-2.5 rounded-lg bg-primary text-primary-foreground text-sm sm:text-xs font-semibold inline-flex items-center justify-center gap-1 disabled:opacity-50"
          >
            <Download className="h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0" aria-hidden />
            {exporting ? (
              <span className="text-sm sm:text-xs">{t("preparing")}</span>
            ) : (
              <>
                <span className="sm:hidden">Export</span>
                <span className="hidden sm:inline">{t("exportExcel")}</span>
              </>
            )}
          </button>
        </div>

        {exportPeriod === "day" && (
          <div className="mt-1.5" data-testid="custom-orders-export-day">
            <input
              type="date"
              aria-label={t("exportSpecificDay")}
              value={exportDay}
              onChange={(e) => setExportDay(e.target.value)}
              className="h-11 sm:h-9 w-full sm:w-auto bg-card border border-border rounded-lg px-3 sm:px-2.5 text-base sm:text-xs"
            />
          </div>
        )}

        {exportPeriod === "range" && (
          <div className="mt-1.5 flex flex-row items-center gap-2" data-testid="custom-orders-export-range">
            <input
              type="date"
              aria-label={t("fromDate")}
              value={exportFrom}
              onChange={(e) => setExportFrom(e.target.value)}
              className="h-11 sm:h-9 min-w-0 flex-1 sm:flex-none sm:w-auto bg-card border border-border rounded-lg px-3 sm:px-2.5 text-base sm:text-xs"
            />
            <input
              type="date"
              aria-label={t("toDate")}
              value={exportTo}
              onChange={(e) => setExportTo(e.target.value)}
              className="h-11 sm:h-9 min-w-0 flex-1 sm:flex-none sm:w-auto bg-card border border-border rounded-lg px-3 sm:px-2.5 text-base sm:text-xs"
            />
          </div>
        )}

        {exportPeriod === "month" && (
          <div className="mt-1.5 flex flex-row items-center gap-2" data-testid="custom-orders-export-month">
            <select
              aria-label={t("month")}
              value={exportMonth}
              onChange={(e) => setExportMonth(parseInt(e.target.value, 10))}
              className="h-11 sm:h-9 min-w-0 flex-1 sm:flex-none sm:w-auto bg-card border border-border rounded-lg px-3 sm:px-2.5 text-base sm:text-xs"
            >
              {MONTHS.map((label, i) => (
                <option key={label} value={i + 1}>
                  {label}
                </option>
              ))}
            </select>
            <select
              aria-label={t("year")}
              value={exportYear}
              onChange={(e) => setExportYear(parseInt(e.target.value, 10))}
              className="h-11 sm:h-9 min-w-0 flex-1 sm:flex-none sm:w-auto bg-card border border-border rounded-lg px-3 sm:px-2.5 text-base sm:text-xs"
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        )}

        {exportPeriod === "year" && (
          <div className="mt-1.5" data-testid="custom-orders-export-year">
            <select
              aria-label={t("year")}
              value={exportYear}
              onChange={(e) => setExportYear(parseInt(e.target.value, 10))}
              className="h-11 sm:h-9 w-full sm:w-auto bg-card border border-border rounded-lg px-3 sm:px-2.5 text-base sm:text-xs"
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground px-5">{t("loading")}</p>
      ) : orders.length === 0 ? (
        <MljEmptyState title={t("customOrders")} description={t("customOrderNew")} />
      ) : (
        <div className="px-5 flex flex-col gap-2 pb-28">
          {orders.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => navigate(`/custom-orders/${o.id}`)}
              className="text-left bg-card border border-border rounded-2xl p-4 active:scale-[0.99] transition-transform"
            >
              <p className="font-semibold text-foreground text-sm truncate">{o.description}</p>
              <p className="text-xs text-muted-foreground mt-1">{o.customerName} · {o.customerMobile}</p>
              <p className="text-xs text-primary mt-2 font-medium">
                {(() => {
                  const statusKey = customOrderStatusKey(o.status);
                  const statusLabel =
                    statusKey === "ready_for_rebill" && !o.fulfilmentSaleVoided
                      ? "Approved for replacement sale"
                      : t(STATUS_KEYS[statusKey] ?? "customOrderStatusRequested");
                  const saleBit = o.saleId ? ` · ${formatCustomOrderSaleLinkLabel(o.saleId)}` : "";
                  const voidBit = customOrderVoidAnnotation(o);
                  return `${statusLabel}${saleBit}${voidBit ? ` · ${voidBit}` : ""}`;
                })()}
              </p>
            </button>
          ))}
        </div>
      )}
    </MljPageShell>
  );
}
