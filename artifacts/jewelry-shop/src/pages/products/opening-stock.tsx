import { useState } from "react";
import { useLocation } from "wouter";
import { ArrowLeft } from "lucide-react";
import { useGetProduct } from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import { useLang } from "@/contexts/LangContext";
import { productDisplayName } from "@/lib/itemDisplay";
import { ConsequentialConfirm } from "@/components/ConsequentialConfirm";

export default function ProductOpeningStockPage({ productId }: { productId: number }) {
  const [, navigate] = useLocation();
  const { t, lang } = useLang();
  const { toast } = useToast();
  const { data: product, isLoading } = useGetProduct(productId);
  const [quantity, setQuantity] = useState("");
  const [effectiveDate, setEffectiveDate] = useState(new Date().toISOString().split("T")[0]);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [askConfirm, setAskConfirm] = useState(false);

  const p = product as any;
  const weightPerPiece = parseFloat(String(p?.weight ?? 0));
  const openQty = parseInt(quantity, 10) || 0;
  const currentQty = p?.quantity ?? 0;
  const totalWeight = Math.round(weightPerPiece * openQty * 1000) / 1000;
  const hasMaterialOrigin = !!(p?.source_material_lot_id ?? p?.sourceMaterialLotId);

  const handleSubmit = async () => {
    if (!openQty || openQty <= 0) {
      toast({ title: t("openingQtyRequired"), variant: "destructive" });
      return;
    }
    if (reason.trim().length < 3) {
      toast({ title: t("openingReasonRequired"), variant: "destructive" });
      return;
    }
    setSubmitting(true);
    try {
      const idempotencyKey = crypto.randomUUID();
      const res = await fetch("/api/opening-stock", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId,
          quantity: openQty,
          effectiveDate,
          reason: reason.trim(),
          idempotencyKey,
          expectedQuantity: currentQty,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Failed");
      toast({ title: t("openingStockSuccess") });
      navigate(`/products/${productId}`);
    } catch (e: any) {
      toast({ title: e.message || t("openingStockFailed"), variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  if (isLoading || !p) {
    return <div className="min-h-screen flex items-center justify-center"><div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" /></div>;
  }

  return (
    <div className="mlj-page-canvas pb-28">
      <div className="px-5 pt-12 pb-4">
        <button onClick={() => navigate(`/products/${productId}`)} className="flex items-center gap-1.5 mb-4 text-sm font-medium">
          <ArrowLeft size={18} />{t("back")}
        </button>
        <h1 className="text-xl font-bold">{t("openingStockTitle")}</h1>
        <p className="text-sm text-muted-foreground mt-1">{productDisplayName(p, lang)}</p>
      </div>
      <div className="px-5 flex flex-col gap-4">
        <div className="bg-card border border-border rounded-xl p-4 grid grid-cols-2 gap-3 text-sm">
          <div><p className="text-muted-foreground">{t("currentQuantity")}</p><p className="font-bold text-lg">{currentQty}</p></div>
          <div><p className="text-muted-foreground">{t("weightPerPiece")}</p><p className="font-bold text-lg">{weightPerPiece}g</p></div>
        </div>
        {hasMaterialOrigin && (
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 text-sm text-amber-400">{t("openingStockNotEligibleMaterial")}</div>
        )}
        <div>
          <label className="text-sm text-muted-foreground">{t("openingQuantity")} *</label>
          <input type="number" min="1" value={quantity} onChange={(e) => setQuantity(e.target.value)}
            className="w-full h-12 mt-1 bg-card border border-border rounded-xl px-4" />
        </div>
        <div>
          <label className="text-sm text-muted-foreground">{t("totalWeight")}</label>
          <p className="text-lg font-bold mt-1">{totalWeight}g</p>
        </div>
        <div>
          <label className="text-sm text-muted-foreground">{t("effectiveDate")}</label>
          <input type="date" value={effectiveDate} onChange={(e) => setEffectiveDate(e.target.value)}
            className="w-full h-12 mt-1 bg-card border border-border rounded-xl px-4" />
        </div>
        <div>
          <label className="text-sm text-muted-foreground">{t("reason")} *</label>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3}
            className="w-full mt-1 bg-card border border-border rounded-xl px-4 py-3 resize-none" />
        </div>
        <div className="bg-secondary/50 rounded-xl p-3 text-xs text-muted-foreground">
          {t("openingStockConfirmHint").replace("{qty}", String(openQty)).replace("{total}", String(totalWeight))}
        </div>
        <button onClick={() => setAskConfirm(true)} disabled={submitting || hasMaterialOrigin}
          className="h-12 bg-primary text-primary-foreground rounded-xl font-semibold disabled:opacity-50">
          {submitting ? t("preparing") : t("confirmOpeningStock")}
        </button>
        <ConsequentialConfirm
          open={askConfirm}
          title={t("confirmOpeningStock")}
          body={t("cannotBeUndone")}
          confirmLabel={t("relinkConfirmAction")}
          cancelLabel={t("cancel")}
          pending={submitting}
          onCancel={() => setAskConfirm(false)}
          onConfirm={() => {
            setAskConfirm(false);
            void handleSubmit();
          }}
        />
      </div>
    </div>
  );
}
