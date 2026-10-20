import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { ArrowLeft, ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useLang } from "@/contexts/LangContext";
import { ConsequentialConfirm } from "@/components/ConsequentialConfirm";

export default function MaterialAdjustPage({ lotId }: { lotId: number }) {
  const [, navigate] = useLocation();
  const { t } = useLang();
  const { toast } = useToast();
  const [lot, setLot] = useState<any>(null);
  const [physicalWeight, setPhysicalWeight] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [askConfirm, setAskConfirm] = useState(false);

  useEffect(() => {
    fetch(`/api/material-stock/${lotId}`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then(setLot)
      .catch(() => setLot(null));
  }, [lotId]);

  const systemWeight = parseFloat(String(lot?.remaining_net_weight ?? lot?.remainingNetWeight ?? 0));
  const physical = physicalWeight === "" ? null : parseFloat(physicalWeight);
  const delta = physical != null && Number.isFinite(physical) ? Math.round((physical - systemWeight) * 1000) / 1000 : null;

  const handleSubmit = async () => {
    if (physical == null || !Number.isFinite(physical) || physical < 0) {
      toast({ title: t("physicalWeightRequired"), variant: "destructive" });
      return;
    }
    if (reason.trim().length < 3) {
      toast({ title: t("adjustReasonRequired"), variant: "destructive" });
      return;
    }
    if (delta === 0) {
      toast({ title: t("adjustNoChange"), variant: "destructive" });
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/material-adjustments", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          materialLotId: lotId,
          physicalWeight: physical,
          reason: reason.trim(),
          idempotencyKey: crypto.randomUUID(),
          expectedRemainingWeight: systemWeight,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Failed");
      toast({ title: t("materialAdjustSuccess") });
      navigate(`/material-stock/${lotId}`);
    } catch (e: any) {
      toast({ title: e.message || t("materialAdjustFailed"), variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  if (!lot) {
    return <div className="min-h-screen flex items-center justify-center"><div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" /></div>;
  }

  return (
    <div className="mlj-page-canvas pb-28">
      <div className="px-5 pt-12 pb-4">
        <button onClick={() => navigate(`/material-stock/${lotId}`)} className="flex items-center gap-1.5 mb-4 text-sm font-medium">
          <ArrowLeft size={18} />{t("back")}
        </button>
        <h1 className="text-xl font-bold">{t("materialAdjustmentTitle")}</h1>
        <p className="text-sm text-muted-foreground mt-1">{lot.material_name ?? lot.materialName}</p>
      </div>
      <div className="px-5 flex flex-col gap-4">
        <div className="bg-card border border-border rounded-xl p-4">
          <p className="text-sm text-muted-foreground">{t("systemWeight")}</p>
          <p className="text-2xl font-bold">{systemWeight}g</p>
        </div>
        <div>
          <label className="text-sm text-muted-foreground">{t("physicalWeightGrams")} *</label>
          <input type="number" step="0.001" min="0" value={physicalWeight} onChange={(e) => setPhysicalWeight(e.target.value)}
            className="w-full h-12 mt-1 bg-card border border-border rounded-xl px-4" />
        </div>
        {delta != null && delta !== 0 && (
          <div className={`flex items-center gap-2 font-semibold ${delta > 0 ? "text-emerald-400" : "text-rose-400"}`}>
            {delta > 0 ? <ArrowUpRight size={18} /> : <ArrowDownLeft size={18} />}
            {t("difference")}: {delta > 0 ? "+" : ""}{delta}g
          </div>
        )}
        <div>
          <label className="text-sm text-muted-foreground">{t("reason")} *</label>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3}
            className="w-full mt-1 bg-card border border-border rounded-xl px-4 py-3 resize-none" />
        </div>
        <button onClick={() => setAskConfirm(true)} disabled={submitting}
          className="h-12 bg-primary text-primary-foreground rounded-xl font-semibold disabled:opacity-50">
          {submitting ? t("preparing") : t("confirmMaterialAdjustment")}
        </button>
        <ConsequentialConfirm
          open={askConfirm}
          title={t("confirmMaterialAdjustment")}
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
