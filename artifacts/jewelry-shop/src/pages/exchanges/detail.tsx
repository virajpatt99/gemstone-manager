import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { ArrowLeft, Printer } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { invoiceFromExchange, printGSTInvoice } from "@/lib/gst-invoice";
import { formatPurityLabel } from "@/lib/purity";
import { useLang } from "@/contexts/LangContext";
import { lineItemDisplayName, productDisplayName } from "@/lib/itemDisplay";
import { ConsequentialConfirm } from "@/components/ConsequentialConfirm";

const fmt = (v: number | string) => "₹" + Number(v).toLocaleString("en-IN", { minimumFractionDigits: 2 });

export default function ExchangeDetailPage({ id }: { id: number }) {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const { t, lang } = useLang();
  const [ex, setEx] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [askConfirm, setAskConfirm] = useState(false);

  const load = () => {
    setLoading(true);
    fetch(`/api/exchanges/${id}`, { credentials: "include" })
      .then((r) => r.json())
      .then((data) => setEx(data))
      .catch(() => setEx(null))
      .finally(() => setLoading(false));
  };

  useEffect(load, [id]);

  const handleConfirm = async () => {
    setConfirming(true);
    try {
      const res = await fetch(`/api/exchanges/${id}/confirm`, { method: "POST", credentials: "include" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error ?? t("confirmFailed"));
      setEx(data);
      toast({ title: `${data.exchangeNumber} — ${t("confirmed")}` });
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : t("confirmFailed"), variant: "destructive" });
    } finally {
      setConfirming(false);
    }
  };

  const handlePrint = () => {
    if (!ex || ex.status !== "confirmed") return;
    const ok = printGSTInvoice(invoiceFromExchange(ex, lang), lang);
    if (!ok) toast({ title: t("allowPopupsPrint"), variant: "destructive" });
  };

  if (loading || !ex) {
    return <div className="mlj-page-canvas p-5 pt-12"><div className="h-40 rounded-2xl bg-card animate-pulse" /></div>;
  }

  return (
    <div className="mlj-page-canvas pb-28">
      <div className="px-5 pt-12 pb-4 max-w-3xl mx-auto">
        <button onClick={() => navigate("/exchanges")} className="flex items-center gap-2 text-muted-foreground mb-4">
          <ArrowLeft size={18} /> {t("back")}
        </button>

        <div className="flex items-start justify-between gap-3 mb-5">
          <div>
            <h1 className="text-2xl font-bold">{ex.exchangeNumber ?? `${t("draft")} #${ex.id}`}</h1>
            <p className="text-sm text-muted-foreground">
              {t("saleId")} #{ex.originalSaleId}
              {ex.originalSaleDate ? ` (${ex.originalSaleDate})` : ""} · {ex.customerName}
            </p>
          </div>
          <span className={`text-xs px-2 py-1 rounded-full h-fit ${ex.status === "confirmed" ? "bg-emerald-500/20 text-emerald-400" : "bg-amber-500/20 text-amber-400"}`}>
            {ex.status === "confirmed" ? t("confirmed") : t("draft")}
          </span>
        </div>

        <div className="bg-card border border-border rounded-2xl p-4 mb-4 space-y-2 text-sm">
          <div className="flex justify-between"><span>{t("exchangeDateLabel")}</span><span>{ex.exchangeDate}</span></div>
          <div className="flex justify-between"><span>{t("originalValueUsed")}</span><span>{fmt(ex.originalValueUsed)}</span></div>
          <div className="flex justify-between"><span>{t("replacementValue")}</span><span>{fmt(ex.replacementValue)}</span></div>
          <div className="flex justify-between font-semibold">
            <span>{ex.differenceDirection === "customer_due" ? t("customerPays") : ex.differenceDirection === "adjustment" ? t("adjustmentLabel") : t("even")}</span>
            <span>{fmt(ex.differenceAmount)}</span>
          </div>
          {parseFloat(ex.customerDueAmount) > 0 && (
            <div className="flex justify-between text-amber-400"><span>{t("amountToCollect")}</span><span>{fmt(ex.customerDueAmount)}</span></div>
          )}
        </div>

        <section className="bg-card border border-border rounded-2xl p-4 mb-4">
          <h2 className="font-semibold mb-2">{t("returned")}</h2>
          {(ex.returnedItems ?? []).map((it: any) => (
            <div key={it.id} className="text-sm py-2 border-b border-border last:border-0">
              {lineItemDisplayName(it, lang) || it.productName} · {it.metalType === "silver" ? t("silver") : t("gold")} · {t("qtyLabel")} {it.quantity} · {t("amount")} {fmt(it.exchangeValue)}
            </div>
          ))}
        </section>

        <section className="bg-card border border-border rounded-2xl p-4 mb-4">
          <h2 className="font-semibold mb-2">{t("replacement")}</h2>
          {(ex.replacementItems ?? []).map((it: any) => (
            <div key={it.id} className="text-sm py-2 border-b border-border last:border-0">
              {productDisplayName({
                name: lineItemDisplayName(it, lang) || t("item"),
                variantColor: it.variantColor ?? it.variant_color,
                itemTypeKey: it.itemTypeKey ?? it.item_type_key,
              }, lang)} · {formatPurityLabel(it.metalType, it.purity)} · {it.lineTotal ? fmt(it.lineTotal) : "—"}
            </div>
          ))}
        </section>

        <div className="flex gap-2">
          {ex.status === "draft" && (
            <button disabled={confirming} onClick={() => setAskConfirm(true)} className="flex-1 py-3 rounded-xl bg-primary text-primary-foreground font-semibold">
              {confirming ? t("confirming") : t("confirmExchange")}
            </button>
          )}
          {ex.status === "confirmed" && (
            <button onClick={handlePrint} className="flex-1 py-3 rounded-xl border border-border flex items-center justify-center gap-2">
              <Printer size={18} /> {t("printReplacementInvoice")}
            </button>
          )}
        </div>
        <ConsequentialConfirm
          open={askConfirm}
          title={t("confirmExchange")}
          body={t("cannotBeUndone")}
          confirmLabel={confirming ? t("confirming") : t("relinkConfirmAction")}
          cancelLabel={t("cancel")}
          pending={confirming}
          onCancel={() => setAskConfirm(false)}
          onConfirm={() => {
            setAskConfirm(false);
            void handleConfirm();
          }}
        />
      </div>
    </div>
  );
}
