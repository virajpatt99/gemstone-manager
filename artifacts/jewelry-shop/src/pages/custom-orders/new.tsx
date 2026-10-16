import { useState } from "react";
import { useLocation } from "wouter";
import { ArrowLeft } from "lucide-react";
import { useListCustomers } from "@workspace/api-client-react";
import { useLang } from "@/contexts/LangContext";
import { useToast } from "@/hooks/use-toast";
import { MOBILE_NAV_MIN_PADDING_CLASS } from "@/lib/layoutConstants";

export default function NewCustomOrderPage() {
  const [, navigate] = useLocation();
  const { t } = useLang();
  const { toast } = useToast();
  const { data: customers = [] } = useListCustomers();
  const [customerId, setCustomerId] = useState("");
  const [description, setDescription] = useState("");
  const [purity, setPurity] = useState("");
  const [netWeight, setNetWeight] = useState("");
  const [agreedPrice, setAgreedPrice] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!customerId || !description.trim()) {
      toast({ title: t("fillRequiredFields"), variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/custom-orders", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: parseInt(customerId, 10),
          description: description.trim(),
          purity: purity.trim() || undefined,
          netWeight: netWeight.trim() || undefined,
          agreedPrice: agreedPrice.trim() || undefined,
        }),
      });
      if (!res.ok) throw new Error();
      const created = await res.json();
      navigate(`/custom-orders/${created.id}`);
    } catch {
      toast({ title: t("failed"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`mlj-page-canvas ${MOBILE_NAV_MIN_PADDING_CLASS}`}>
      <div className="px-5 pt-12 pb-4 flex items-center gap-3">
        <button type="button" onClick={() => navigate("/custom-orders")} className="p-2 rounded-xl bg-card border border-border">
          <ArrowLeft size={18} />
        </button>
        <h1 className="text-xl font-bold">{t("customOrderNew")}</h1>
      </div>
      <div className="px-5 flex flex-col gap-4 pb-8">
        <div>
          <label className="text-xs text-muted-foreground font-medium">{t("customer")} *</label>
          <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} className="w-full h-12 mt-1.5 bg-background border border-border rounded-xl px-3 text-sm">
            <option value="">{t("selectWorkerTitle")}</option>
            {(customers as any[]).map((c) => (
              <option key={c.id} value={c.id}>{c.name} ({c.mobile})</option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-xs text-muted-foreground font-medium">{t("itemNameOverride")} *</label>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className="w-full mt-1.5 bg-background border border-border rounded-xl px-3 py-2 text-sm resize-none" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-muted-foreground font-medium">{t("purity")}</label>
            <input value={purity} onChange={(e) => setPurity(e.target.value)} className="w-full h-11 mt-1.5 bg-background border border-border rounded-xl px-3 text-sm" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground font-medium">{t("netWtField")}</label>
            <input value={netWeight} onChange={(e) => setNetWeight(e.target.value)} className="w-full h-11 mt-1.5 bg-background border border-border rounded-xl px-3 text-sm" />
          </div>
        </div>
        <div>
          <label className="text-xs text-muted-foreground font-medium">{t("customOrderAgreedPrice")}</label>
          <input value={agreedPrice} onChange={(e) => setAgreedPrice(e.target.value)} className="w-full h-11 mt-1.5 bg-background border border-border rounded-xl px-3 text-sm" />
        </div>
        <button type="button" disabled={saving} onClick={() => void submit()} className="h-14 bg-primary text-primary-foreground rounded-2xl font-semibold disabled:opacity-50">
          {saving ? t("saving") : t("saveChanges")}
        </button>
      </div>
    </div>
  );
}
