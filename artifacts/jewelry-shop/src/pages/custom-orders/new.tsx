import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { ArrowLeft } from "lucide-react";
import { useListCustomers } from "@workspace/api-client-react";
import { useLang } from "@/contexts/LangContext";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { CustomerSelectSheet } from "@/components/CustomerSelectSheet";
import { MOBILE_NAV_MIN_PADDING_CLASS } from "@/lib/layoutConstants";
import { consumeCustomOrderPrefill } from "@/lib/customOrderPrefill";

export default function NewCustomOrderPage() {
  const [, navigate] = useLocation();
  const { t } = useLang();
  const { toast } = useToast();
  const { user } = useAuth();
  const isOwner = user?.role === "owner";
  const { data: customers = [] } = useListCustomers();
  const [customerId, setCustomerId] = useState("");
  const [customerLabel, setCustomerLabel] = useState("");
  const [showCustomerPicker, setShowCustomerPicker] = useState(false);
  const [description, setDescription] = useState("");
  const [purity, setPurity] = useState("");
  const [netWeight, setNetWeight] = useState("");
  const [grossWeight, setGrossWeight] = useState("");
  const [makingChargeType, setMakingChargeType] = useState<"fixed" | "percentage">("fixed");
  const [makingChargeValue, setMakingChargeValue] = useState("");
  const [agreedPrice, setAgreedPrice] = useState("");
  const [notes, setNotes] = useState("");
  const [metalType, setMetalType] = useState<"gold" | "silver">("gold");
  const [category, setCategory] = useState("");
  const [prefillSourceId, setPrefillSourceId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (user && !isOwner) {
      navigate("/custom-orders");
    }
  }, [user, isOwner, navigate]);

  useEffect(() => {
    if (!isOwner) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("prefill") !== "1") return;
    const draft = consumeCustomOrderPrefill();
    if (!draft) return;
    if (draft.customerId != null) setCustomerId(String(draft.customerId));
    if (draft.description) setDescription(String(draft.description));
    if (draft.category) setCategory(String(draft.category));
    if (draft.metalType === "silver" || draft.metalType === "gold") setMetalType(draft.metalType);
    if (draft.purity) setPurity(String(draft.purity));
    if (draft.netWeight != null && draft.netWeight !== "") setNetWeight(String(draft.netWeight));
    if (draft.grossWeight != null && draft.grossWeight !== "") setGrossWeight(String(draft.grossWeight));
    if (draft.makingChargeType === "percentage" || draft.makingChargeType === "fixed") {
      setMakingChargeType(draft.makingChargeType);
    }
    if (draft.makingChargeValue != null && draft.makingChargeValue !== "") {
      setMakingChargeValue(String(draft.makingChargeValue));
    }
    if (draft.agreedPrice != null && draft.agreedPrice !== "") setAgreedPrice(String(draft.agreedPrice));
    if (draft.notes) setNotes(String(draft.notes));
    if (draft.sourceOrderId != null) setPrefillSourceId(Number(draft.sourceOrderId));
  }, [isOwner]);

  useEffect(() => {
    if (!customerId) {
      setCustomerLabel("");
      return;
    }
    const match = (customers as any[]).find((c) => String(c.id) === String(customerId));
    if (match) setCustomerLabel(`${match.name} (${match.mobile})`);
  }, [customerId, customers]);

  const submit = async () => {
    if (!isOwner) {
      toast({ title: t("failed"), variant: "destructive" });
      return;
    }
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
          category: category.trim() || undefined,
          metalType,
          purity: purity.trim() || undefined,
          netWeight: netWeight.trim() || undefined,
          grossWeight: grossWeight.trim() || undefined,
          makingChargeType,
          makingChargeValue: makingChargeValue.trim() || undefined,
          agreedPrice: agreedPrice.trim() || undefined,
          notes: notes.trim() || undefined,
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
        {prefillSourceId != null && (
          <p className="text-xs text-muted-foreground bg-secondary/60 border border-border rounded-xl px-3 py-2">
            {t("customOrderCancelledImmutableHint")}
          </p>
        )}
        <div>
          <label className="text-xs text-muted-foreground font-medium">{t("customer")} *</label>
          <button
            type="button"
            onClick={() => setShowCustomerPicker(true)}
            className="w-full h-12 mt-1.5 bg-background border border-border rounded-xl px-3 text-sm text-left"
            data-testid="custom-order-pick-customer"
          >
            {customerLabel || t("searchCustomerTitle")}
          </button>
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
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-muted-foreground font-medium">{t("grossWtField")}</label>
            <input value={grossWeight} onChange={(e) => setGrossWeight(e.target.value)} className="w-full h-11 mt-1.5 bg-background border border-border rounded-xl px-3 text-sm" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground font-medium">{t("customOrderAgreedPrice")}</label>
            <input value={agreedPrice} onChange={(e) => setAgreedPrice(e.target.value)} className="w-full h-11 mt-1.5 bg-background border border-border rounded-xl px-3 text-sm" />
          </div>
        </div>
        <div>
          <label className="text-xs text-muted-foreground font-medium">{t("makingChargeField")}</label>
          <div className="mt-1.5 flex gap-2">
            <div className="flex rounded-xl border border-border overflow-hidden shrink-0">
              <button
                type="button"
                onClick={() => setMakingChargeType("fixed")}
                className={`h-11 px-3 text-xs font-semibold ${makingChargeType === "fixed" ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground"}`}
              >
                {t("fixedLabel")}
              </button>
              <button
                type="button"
                onClick={() => setMakingChargeType("percentage")}
                className={`h-11 px-3 text-xs font-semibold ${makingChargeType === "percentage" ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground"}`}
              >
                {t("percentLabel")}
              </button>
            </div>
            <input
              value={makingChargeValue}
              onChange={(e) => setMakingChargeValue(e.target.value)}
              className="flex-1 h-11 bg-background border border-border rounded-xl px-3 text-sm"
              placeholder={makingChargeType === "percentage" ? t("makingChargePctLabel") : t("makingChargeAmtLabel")}
            />
          </div>
        </div>
        <div>
          <label className="text-xs text-muted-foreground font-medium">{t("saleNotes")}</label>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="w-full mt-1.5 bg-background border border-border rounded-xl px-3 py-2 text-sm resize-none" />
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={() => void submit()}
          className="h-14 bg-primary text-primary-foreground rounded-2xl font-semibold disabled:opacity-50"
          data-testid="custom-order-submit"
        >
          {saving ? t("saving") : t("saveChanges")}
        </button>
      </div>

      <CustomerSelectSheet
        open={showCustomerPicker}
        customers={(customers as any[]) ?? []}
        t={t}
        onClose={() => setShowCustomerPicker(false)}
        onSelect={(c) => {
          setCustomerId(String(c.id));
          setCustomerLabel(`${c.name} (${c.mobile})`);
        }}
      />
    </div>
  );
}
