import { useState } from "react";
import { useLocation } from "wouter";
import { ArrowLeft } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useLang } from "@/contexts/LangContext";
import { ProductPurityPicker } from "@/components/ProductPurityPicker";
import { ConsequentialConfirm } from "@/components/ConsequentialConfirm";
import { defaultPurityForMetal } from "@workspace/jewellery-items";

export default function MaterialOpeningPage() {
  const [, navigate] = useLocation();
  const { t } = useLang();
  const { toast } = useToast();
  const [materialName, setMaterialName] = useState("");
  const [metalType, setMetalType] = useState<"gold" | "silver">("gold");
  const [purity, setPurity] = useState(defaultPurityForMetal("gold"));
  const [openingWeight, setOpeningWeight] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [askConfirm, setAskConfirm] = useState(false);

  const handleSubmit = async () => {
    const weight = parseFloat(openingWeight);
    if (!materialName.trim()) {
      toast({ title: t("materialNameRequired"), variant: "destructive" });
      return;
    }
    if (!Number.isFinite(weight) || weight <= 0) {
      toast({ title: t("openingWeightRequired"), variant: "destructive" });
      return;
    }
    if (reason.trim().length < 3) {
      toast({ title: t("openingReasonRequired"), variant: "destructive" });
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/material-opening", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          materialName: materialName.trim(),
          metalType,
          purity,
          openingWeight: weight,
          reason: reason.trim(),
          idempotencyKey: crypto.randomUUID(),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Failed");
      toast({ title: t("materialOpeningSuccess") });
      const lotId = body.lot?.id ?? body.material_lot_id;
      navigate(lotId ? `/material-stock/${lotId}` : "/material-stock");
    } catch (e: any) {
      toast({ title: e.message || t("materialOpeningFailed"), variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mlj-page-canvas pb-28">
      <div className="px-5 pt-12 pb-4">
        <button onClick={() => navigate("/material-stock")} className="flex items-center gap-1.5 mb-4 text-sm font-medium">
          <ArrowLeft size={18} />{t("back")}
        </button>
        <h1 className="text-xl font-bold">{t("materialOpeningTitle")}</h1>
        <p className="text-sm text-muted-foreground mt-1">{t("materialOpeningHint")}</p>
      </div>
      <div className="px-5 flex flex-col gap-4">
        <input value={materialName} onChange={(e) => setMaterialName(e.target.value)} placeholder={t("materialName")}
          className="h-12 bg-card border border-border rounded-xl px-4" />
        <div className="flex gap-2">
          {(["gold", "silver"] as const).map((m) => (
            <button key={m} onClick={() => { setMetalType(m); setPurity(defaultPurityForMetal(m)); }}
              className={`flex-1 h-10 rounded-xl border text-sm font-semibold ${metalType === m ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border"}`}>
              {m === "gold" ? t("gold") : t("silver")}
            </button>
          ))}
        </div>
        <ProductPurityPicker metalType={metalType} purity={purity} onPurityChange={setPurity} t={t} />
        <div>
          <label className="text-sm text-muted-foreground">{t("openingWeightGrams")} *</label>
          <input type="number" step="0.001" min="0" value={openingWeight} onChange={(e) => setOpeningWeight(e.target.value)}
            className="w-full h-12 mt-1 bg-card border border-border rounded-xl px-4" />
        </div>
        <div>
          <label className="text-sm text-muted-foreground">{t("reason")} *</label>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3}
            className="w-full mt-1 bg-card border border-border rounded-xl px-4 py-3 resize-none" />
        </div>
        <button onClick={() => setAskConfirm(true)} disabled={submitting}
          className="h-12 bg-primary text-primary-foreground rounded-xl font-semibold disabled:opacity-50">
          {submitting ? t("preparing") : t("confirmMaterialOpening")}
        </button>
        <ConsequentialConfirm
          open={askConfirm}
          title={t("confirmMaterialOpening")}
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
