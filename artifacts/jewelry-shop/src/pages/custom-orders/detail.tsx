import { useEffect, useState, useMemo } from "react";
import { useLocation } from "wouter";
import { ArrowLeft } from "lucide-react";
import { useLang } from "@/contexts/LangContext";
import { useAuth } from "@/contexts/AuthContext";
import { MOBILE_NAV_MIN_PADDING_CLASS } from "@/lib/layoutConstants";
import type { Translations } from "@/lib/i18n";

const STATUS_KEYS: Record<string, keyof Translations> = {
  requested: "customOrderStatusRequested",
  in_progress: "customOrderStatusInProgress",
  ready: "customOrderStatusReady",
  fulfilled: "customOrderStatusFulfilled",
  fulfilment_review: "customOrderStatusFulfilmentReview",
  ready_for_rebill: "customOrderStatusReadyForRebill",
  cancelled: "customOrderStatusCancelled",
};

function allowedNextStatuses(current: string): string[] {
  if (
    current === "fulfilled"
    || current === "cancelled"
    || current === "fulfilment_review"
    || current === "ready_for_rebill"
  ) {
    return [];
  }
  const map: Record<string, string[]> = {
    requested: ["in_progress", "cancelled"],
    in_progress: ["ready", "cancelled", "requested"],
    ready: ["in_progress", "cancelled"],
  };
  return map[current] ?? [];
}

function canFulfilOrder(order: {
  status: string;
  saleId?: number | null;
  replacementSaleId?: number | null;
}): boolean {
  if (order.replacementSaleId != null) return false;
  if (order.status === "cancelled" || order.status === "fulfilment_review") return false;
  if (order.status === "ready_for_rebill") return order.saleId != null;
  if (order.saleId != null) return false;
  if (order.status === "fulfilled") return false;
  return order.status === "ready" || order.status === "in_progress";
}

export default function CustomOrderDetailPage({ id }: { id: number }) {
  const [, navigate] = useLocation();
  const { t } = useLang();
  const { user } = useAuth();
  const [order, setOrder] = useState<any>(null);
  const [linkSaleId, setLinkSaleId] = useState("");
  const [linking, setLinking] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const isManager = user?.role === "owner" || user?.role === "manager";

  const reload = () =>
    fetch(`/api/custom-orders/${id}`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then(setOrder);

  useEffect(() => {
    void reload();
  }, [id]);

  const statusChoices = useMemo(() => {
    if (!order) return [];
    const next = allowedNextStatuses(order.status);
    return [order.status, ...next.filter((s) => s !== order.status)];
  }, [order]);

  const setStatus = async (status: string) => {
    const res = await fetch(`/api/custom-orders/${id}`, {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) await reload();
  };

  const approveRebill = async () => {
    const res = await fetch(`/api/custom-orders/${id}/approve-rebill`, {
      method: "POST",
      credentials: "include",
    });
    if (res.ok) await reload();
  };

  const canLinkExistingSale =
    isManager
    && order
    && order.saleId == null
    && order.replacementSaleId == null
    && ["requested", "in_progress", "ready"].includes(order.status);

  const linkExistingSale = async () => {
    const saleId = parseInt(linkSaleId.trim(), 10);
    if (!Number.isFinite(saleId) || saleId <= 0) {
      setLinkError(t("customOrderSaleIdPlaceholder"));
      return;
    }
    setLinking(true);
    setLinkError(null);
    try {
      const res = await fetch(`/api/custom-orders/${id}/link-sale`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ saleId }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setLinkError(body?.error ?? t("customOrderLinkSaleFailed"));
        return;
      }
      setLinkSaleId("");
      await reload();
    } finally {
      setLinking(false);
    }
  };

  if (!order) {
    return <div className="p-8 text-muted-foreground text-sm">{t("loading")}</div>;
  }

  const fulfilEligible = canFulfilOrder(order);

  return (
    <div className={`mlj-page-canvas ${MOBILE_NAV_MIN_PADDING_CLASS}`}>
      <div className="px-5 pt-12 pb-4 flex items-center gap-3">
        <button type="button" onClick={() => navigate("/custom-orders")} className="p-2 rounded-xl bg-card border border-border">
          <ArrowLeft size={18} />
        </button>
        <h1 className="text-lg font-bold truncate">{order.description}</h1>
      </div>
      <div className="px-5 flex flex-col gap-4 pb-8">
        {(order.status === "fulfilment_review" || order.fulfilmentSaleVoided) && (
          <p className="text-xs font-medium text-amber-900 dark:text-amber-200 bg-amber-500/15 border border-amber-500/30 rounded-xl px-3 py-2">
            {t("customOrderVoidedFulfilmentHint")}
          </p>
        )}

        <div className="bg-card border border-border rounded-2xl p-4 text-sm space-y-2">
          <p>
            <span className="text-muted-foreground">{t("statusLabel")}: </span>
            {t(STATUS_KEYS[order.status] ?? "customOrderStatusRequested")}
          </p>
          <p><span className="text-muted-foreground">{t("customer")}: </span>{order.customerName}</p>
          <p><span className="text-muted-foreground">{t("purity")}: </span>{order.purity ?? "—"}</p>
          <p><span className="text-muted-foreground">{t("netWtField")}: </span>{order.netWeight ?? "—"}</p>
          <p><span className="text-muted-foreground">{t("customOrderAgreedPrice")}: </span>{order.agreedPrice ?? "—"}</p>
          {order.notes && (
            <p><span className="text-muted-foreground">{t("saleNotes")}: </span>{order.notes}</p>
          )}
          {order.saleId && (
            <button type="button" className="block text-primary font-semibold text-left" onClick={() => navigate(`/sales/${order.saleId}`)}>
              {order.fulfilmentSaleVoided ? t("customOrderOriginalVoidedSale") : t("viewSaleDetails")} #{order.saleId}
            </button>
          )}
          {order.replacementSaleId && (
            <button type="button" className="block text-primary font-semibold text-left" onClick={() => navigate(`/sales/${order.replacementSaleId}`)}>
              {order.replacementSaleVoided ? t("customOrderReplacementVoidedSale") : t("customOrderReplacementSale")} #{order.replacementSaleId}
            </button>
          )}
        </div>

        {order.status === "fulfilment_review" && isManager && (
          <button
            type="button"
            className="h-12 rounded-2xl bg-secondary border border-border font-bold text-sm"
            onClick={() => void approveRebill()}
          >
            {t("customOrderApproveRebill")}
          </button>
        )}

        {fulfilEligible && (
          <button
            type="button"
            className="h-12 rounded-2xl bg-primary text-primary-foreground font-bold text-sm"
            onClick={() => navigate(`/sales/new?customOrderId=${id}`)}
          >
            {order.status === "ready_for_rebill" ? t("customOrderCreateReplacementSale") : t("customOrderFulfilSale")}
          </button>
        )}

        {canLinkExistingSale && (
          <div className="bg-card border border-border rounded-2xl p-4 flex flex-col gap-3">
            <p className="text-sm font-semibold">{t("customOrderLinkExistingSale")}</p>
            <p className="text-xs text-muted-foreground">{t("customOrderLinkSaleHint")}</p>
            <input
              type="number"
              min="1"
              value={linkSaleId}
              onChange={(e) => setLinkSaleId(e.target.value)}
              placeholder={t("customOrderSaleIdPlaceholder")}
              className="w-full h-11 bg-background border border-border rounded-xl px-3 text-sm"
            />
            {linkError && <p className="text-xs text-destructive">{linkError}</p>}
            <button
              type="button"
              disabled={linking || !linkSaleId.trim()}
              className="h-11 rounded-xl bg-secondary border border-border font-bold text-sm disabled:opacity-40"
              onClick={() => void linkExistingSale()}
            >
              {t("customOrderLinkSaleButton")}
            </button>
          </div>
        )}

        {statusChoices.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {statusChoices.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => void setStatus(s)}
                className={`h-10 px-3 rounded-xl border text-xs font-semibold ${order.status === s ? "bg-primary text-primary-foreground border-primary" : "bg-secondary border-border"}`}
              >
                {t(STATUS_KEYS[s])}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
