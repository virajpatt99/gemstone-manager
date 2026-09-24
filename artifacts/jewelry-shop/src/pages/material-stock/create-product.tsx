import { useState, useEffect, useMemo } from "react";
import { useLocation, useSearch } from "wouter";
import { ArrowLeft, PackagePlus, Search } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useLang } from "@/contexts/LangContext";
import { ItemTypePicker } from "@/components/ItemTypePicker";
import { ProductPurityPicker } from "@/components/ProductPurityPicker";
import { getItemDisplayName } from "@/lib/itemDisplay";
import { formatPurityValue, validateMetalPurity } from "@/lib/purity";
import {
  defaultPurityForMetal,
  isItemTypeApplicableToMetal,
} from "@workspace/jewellery-items";

export default function MaterialStockCreateProductPage() {
  const [, navigate] = useLocation();
  const searchString = useSearch();
  const { toast } = useToast();
  const { t, lang } = useLang();

  const preselectedLot = useMemo(() => {
    const params = new URLSearchParams(searchString);
    const raw = params.get("lot");
    const id = raw ? parseInt(raw, 10) : NaN;
    return Number.isNaN(id) ? null : id;
  }, [searchString]);

  const preselectedRefinement = useMemo(() => {
    const params = new URLSearchParams(searchString);
    const raw = params.get("refinement");
    const id = raw ? parseInt(raw, 10) : NaN;
    return Number.isNaN(id) ? null : id;
  }, [searchString]);

  const [query, setQuery] = useState("");
  const [sources, setSources] = useState<any[]>([]);
  const [selected, setSelected] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [customName, setCustomName] = useState("");
  const [itemTypeKey, setItemTypeKey] = useState<string | null>(null);
  const [metalType, setMetalType] = useState<"gold" | "silver">("gold");
  const [purity, setPurity] = useState("");
  const [pcs, setPcs] = useState("1");
  const [grossWeight, setGrossWeight] = useState("");
  const [netWeight, setNetWeight] = useState("");
  const [makingChargeType, setMakingChargeType] = useState<"fixed" | "percentage">("fixed");
  const [makingCharge, setMakingCharge] = useState("0");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    setLoading(true);
    fetch(`/api/material-finished-products/sources?${params}`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        const rows = Array.isArray(data) ? data : [];
        setSources(rows);
        if (preselectedRefinement) {
          const match = rows.find((s) => s.refinementId === preselectedRefinement);
          if (match) setSelected(match);
        } else if (preselectedLot) {
          const match = rows.find((s) => s.materialLotId === preselectedLot);
          if (match) setSelected(match);
        }
      })
      .catch(() => setSources([]))
      .finally(() => setLoading(false));
  }, [query, preselectedLot, preselectedRefinement]);

  const availableWeight = useMemo(() => {
    if (!selected) return 0;
    const r = selected.remainingWeight ?? selected.remaining_weight ?? selected.availableMaterial;
    if (r != null) return parseFloat(String(r));
    return parseFloat(String(selected.netWeight ?? 0));
  }, [selected]);

  const totalConsumption = useMemo(() => {
    const w = parseFloat(netWeight);
    const q = parseInt(pcs, 10);
    if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(q) || q < 1) return null;
    return Math.round(w * q * 1000) / 1000;
  }, [netWeight, pcs]);

  useEffect(() => {
    if (!selected) return;
    const metal = selected.metalType === "silver" ? "silver" : "gold";
    setMetalType(metal);
    setPurity(selected.purity ?? defaultPurityForMetal(metal));
    setNetWeight("");
    setGrossWeight("");
    setPcs(String(selected.pcs ?? 1));
    if (selected.itemTypeKey) {
      setItemTypeKey(selected.itemTypeKey);
    }
  }, [selected]);

  const displayName = (src: any) =>
    getItemDisplayName(
      { itemTypeKey: src.itemTypeKey, name: src.materialName },
      lang,
    );

  const handleItemType = (key: string | null) => {
    setItemTypeKey(key);
  };

  const handleMetalChange = (m: "gold" | "silver") => {
    setMetalType(m);
    if (itemTypeKey && !isItemTypeApplicableToMetal(itemTypeKey, m)) {
      setItemTypeKey(null);
    }
    const check = validateMetalPurity(m, purity);
    if (!check.valid) setPurity(defaultPurityForMetal(m));
  };

  const handleSubmit = async () => {
    if (!selected) return;
    if ((!customName.trim() && !itemTypeKey) || !netWeight || !purity) {
      toast({ title: t("fillRequiredFields"), variant: "destructive" });
      return;
    }
    const purityCheck = validateMetalPurity(metalType, purity);
    if (!purityCheck.valid) {
      toast({ title: purityCheck.error ?? t("correctMetalPurity"), variant: "destructive" });
      return;
    }
    const qty = parseInt(pcs, 10);
    if (Number.isNaN(qty) || qty < 1) {
      toast({ title: t("qtyZeroOrGreater"), variant: "destructive" });
      return;
    }
    const net = parseFloat(netWeight);
    if (Number.isNaN(net) || net <= 0) {
      toast({ title: t("netWeightRequired"), variant: "destructive" });
      return;
    }
    const totalUse = Math.round(net * qty * 1000) / 1000;
    if (totalUse > availableWeight) {
      toast({ title: t("exceedsAvailableMaterial"), variant: "destructive" });
      return;
    }

    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        name: customName.trim() || undefined,
        item_type_key: itemTypeKey || undefined,
        metal_type: metalType,
        purity: purityCheck.normalized ?? purity,
        weight: net,
        gross_weight: grossWeight ? parseFloat(grossWeight) : undefined,
        quantity: qty,
        making_charge: makingCharge ? parseFloat(makingCharge) : 0,
        making_charge_type: makingChargeType,
        notes: notes.trim() || undefined,
      };
      if (selected.refinementId && selected.sourceType === "refinement") {
        body.refinementId = selected.refinementId;
      } else {
        body.materialLotId = selected.materialLotId;
      }

      const res = await fetch("/api/material-finished-products", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t("createFinishedProductFailed"));

      toast({
        title: t("createFinishedProductSuccess"),
        description: t("productAddedBarcode").replace("{barcode}", data.barcode ?? "…"),
      });
      navigate(`/products/${data.id}`);
    } catch (err: any) {
      toast({ title: err.message || t("createFinishedProductFailed"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const hasPreselect = preselectedLot != null || preselectedRefinement != null;

  return (
    <div className="min-h-screen bg-background pb-32">
      <div className="px-5 pt-12 pb-4 max-w-lg mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <button
            onClick={() =>
              navigate(
                selected?.materialLotId
                  ? `/material-stock/${selected.materialLotId}`
                  : "/material-stock",
              )
            }
            className="p-2.5 rounded-xl bg-card border border-border"
          >
            <ArrowLeft size={18} />
          </button>
          <h1 className="text-xl font-bold flex-1">{t("createFinishedProductTitle")}</h1>
        </div>

        {!selected && (
          <>
            <p className="text-sm text-muted-foreground mb-3">{t("selectSourceForProduct")}</p>
            <div className="flex gap-2 mb-4">
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("searchMaterialLots")}
                className="flex-1 px-3 py-2.5 rounded-xl bg-card border border-border text-sm"
              />
              <span className="flex items-center px-3 rounded-xl bg-card border border-border text-muted-foreground">
                <Search size={16} />
              </span>
            </div>
            {loading ? (
              <div className="h-24 rounded-2xl bg-card animate-pulse mb-6" />
            ) : sources.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">{t("noEligibleMaterialSources")}</p>
            ) : (
              <div className="space-y-2 mb-6">
                {sources.map((src) => (
                  <button
                    key={`${src.sourceType}-${src.refinementId ?? src.materialLotId}`}
                    type="button"
                    onClick={() => setSelected(src)}
                    className="w-full text-left p-4 rounded-2xl bg-card border border-border hover:border-primary/30"
                  >
                    {src.refinementNumber && (
                      <p className="font-mono text-xs font-semibold text-primary mb-1">{src.refinementNumber}</p>
                    )}
                    <p className="font-semibold">{displayName(src)}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {src.billNumber ?? `#${src.purchaseId}`}
                      {" · "}
                      {src.metalType === "silver" ? t("silver") : t("gold")}{" "}
                      {formatPurityValue(src.metalType, src.purity)}
                      {" · "}
                      {t("remainingNetWeight")}: {src.remainingWeight ?? src.netWeight}g
                    </p>
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {selected && (
          <>
            <section className="mb-5 p-4 rounded-2xl bg-card border border-border space-y-2">
              <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{t("sourceMaterial")}</h2>
              {selected.refinementNumber && (
                <p className="font-mono text-sm font-semibold text-primary">{selected.refinementNumber}</p>
              )}
              <p className="font-semibold">{displayName(selected)}</p>
              <p className="text-sm text-muted-foreground">
                {t("purchaseReference")}:{" "}
                <span className="font-mono">{selected.billNumber ?? `#${selected.purchaseId}`}</span>
              </p>
              <p className="text-sm">
                {selected.metalType === "silver" ? t("silver") : t("gold")}{" "}
                {formatPurityValue(selected.metalType, selected.purity)}
                {" · "}
                {t("availableMaterial")}: {availableWeight.toFixed(3)}g
              </p>
              {!hasPreselect && (
                <button type="button" onClick={() => setSelected(null)} className="text-xs text-primary font-semibold">
                  {t("selectSourceForProduct")}
                </button>
              )}
            </section>

            <section className="mb-6 p-4 rounded-2xl bg-card border border-border space-y-3">
              <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{t("finishedProductSection")}</h2>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleMetalChange("gold")}
                  className={`py-2.5 rounded-xl text-sm font-semibold border ${metalType === "gold" ? "bg-primary text-primary-foreground border-primary" : "border-border"}`}
                >
                  {t("gold")}
                </button>
                <button
                  type="button"
                  onClick={() => handleMetalChange("silver")}
                  className={`py-2.5 rounded-xl text-sm font-semibold border ${metalType === "silver" ? "bg-primary text-primary-foreground border-primary" : "border-border"}`}
                >
                  {t("silver")}
                </button>
              </div>

              <ProductPurityPicker
                metalType={metalType}
                purity={purity}
                onPurityChange={setPurity}
                t={t}
              />

              <ItemTypePicker
                metal={metalType}
                value={itemTypeKey}
                customName={customName}
                onTypeChange={(key, master) => {
                  handleItemType(key);
                  if (master?.en) setCustomName(master.en);
                }}
                onCustomNameChange={(v) => {
                  setCustomName(v);
                  if (v.trim()) setItemTypeKey(null);
                }}
              />

              <div className="grid grid-cols-3 gap-2">
                <input value={pcs} onChange={(e) => setPcs(e.target.value)} placeholder={t("pcs")}
                  className="px-3 py-2.5 rounded-xl bg-background border border-border text-sm" />
                <input value={grossWeight} onChange={(e) => setGrossWeight(e.target.value)} placeholder={t("grossWt")}
                  className="px-3 py-2.5 rounded-xl bg-background border border-border text-sm" />
                <input value={netWeight} onChange={(e) => setNetWeight(e.target.value)} placeholder={`${t("weightPerPiece")} *`}
                  className="px-3 py-2.5 rounded-xl bg-background border border-border text-sm" />
              </div>

              {totalConsumption != null && (
                <p className={`text-sm ${totalConsumption > availableWeight ? "text-destructive font-semibold" : "text-muted-foreground"}`}>
                  {t("totalMaterialConsumption")}: {totalConsumption.toFixed(3)}g
                  {" "}({t("weightPerPiece")}: {netWeight || "—"}g × {pcs} {t("pcs")})
                </p>
              )}

              <div className="grid grid-cols-2 gap-2">
                <select value={makingChargeType} onChange={(e) => setMakingChargeType(e.target.value as "fixed" | "percentage")}
                  className="px-3 py-2.5 rounded-xl bg-background border border-border text-sm">
                  <option value="fixed">{t("makingChargeAmtLabel")}</option>
                  <option value="percentage">{t("makingChargePctLabel")}</option>
                </select>
                <input value={makingCharge} onChange={(e) => setMakingCharge(e.target.value)}
                  placeholder={t("makingChargeLabel")}
                  className="px-3 py-2.5 rounded-xl bg-background border border-border text-sm" />
              </div>

              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t("notes")}
                className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-sm min-h-[60px]"
              />

              <button
                type="button"
                onClick={handleSubmit}
                disabled={saving}
                className="w-full py-3.5 rounded-xl bg-primary text-primary-foreground font-bold flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <PackagePlus size={18} />
                {saving ? t("saving") : t("createFinishedProductConfirm")}
              </button>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
