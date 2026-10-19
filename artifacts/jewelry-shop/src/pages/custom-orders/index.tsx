import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { Download, Plus } from "lucide-react";
import { useLang } from "@/contexts/LangContext";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { MljPageShell, MljPrimaryIconButton, MljEmptyState } from "@/components/MljPageLayout";
import type { Translations } from "@/lib/i18n";

const STATUS_KEYS: Record<string, keyof Translations> = {
  requested: "customOrderStatusRequested",
  in_progress: "customOrderStatusInProgress",
  ready: "customOrderStatusReady",
  fulfilled: "customOrderStatusFulfilled",
  cancelled: "customOrderStatusCancelled",
};

export default function CustomOrdersPage() {
  const [, navigate] = useLocation();
  const { t } = useLang();
  const { toast } = useToast();
  const { user } = useAuth();
  const isOwner = user?.role === "owner";
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    fetch("/api/custom-orders", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : []))
      .then(setOrders)
      .finally(() => setLoading(false));
  }, []);

  const exportExcel = async () => {
    setExporting(true);
    try {
      const res = await fetch("/api/custom-orders/export", { credentials: "include" });
      if (!res.ok) throw new Error("export_failed");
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
    } catch {
      toast({ title: t("exportFailed"), variant: "destructive" });
    } finally {
      setExporting(false);
    }
  };

  return (
    <MljPageShell
      title={t("customOrders")}
      actions={
        <div className="flex items-center gap-2">
          <MljPrimaryIconButton
            aria-label={t("exportExcel")}
            title={t("exportExcel")}
            disabled={exporting}
            onClick={() => void exportExcel()}
            data-testid="custom-orders-export-excel"
            className="bg-secondary text-foreground border-border shadow-none"
          >
            <Download size={18} />
          </MljPrimaryIconButton>
          {isOwner ? (
            <MljPrimaryIconButton aria-label={t("customOrderNew")} onClick={() => navigate("/custom-orders/new")}>
              <Plus size={20} />
            </MljPrimaryIconButton>
          ) : null}
        </div>
      }
    >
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
                {t(STATUS_KEYS[o.status] ?? "customOrderStatusRequested")}
                {o.saleId ? ` · ${t("viewSaleDetails")} #${o.saleId}` : ""}
              </p>
            </button>
          ))}
        </div>
      )}
    </MljPageShell>
  );
}
