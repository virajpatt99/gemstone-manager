import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { ArrowLeft, Check, Plus, Trash2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { useLang } from "@/contexts/LangContext";
import { lineItemDisplayName, productDisplayName } from "@/lib/itemDisplay";
import { ItemTypePicker } from "@/components/ItemTypePicker";
import type { JewelleryItemType } from "@workspace/jewellery-items";
import { formatPurityLabel, defaultPurityForMetal } from "@/lib/purity";
import {
  computeReplacementPricing,
  DEFAULT_MAKING_CHARGE_PCT,
  isUpstreamField,
  roundMoney,
  type CalculatedField,
  type PricingOverrides,
} from "@/lib/exchange-pricing";
import { FIXED_ABOVE_BOTTOM_NAV_CLASS } from "@/lib/layoutConstants";

const fmt = (v: number) => "₹" + v.toLocaleString("en-IN", { minimumFractionDigits: 2 });
const today = () => new Date().toISOString().split("T")[0];

type ReplacementLine = {
  key: string;
  productId?: number;
  productName?: string;
  variantColor?: string | null;
  metalType: "gold" | "silver";
  quantity: string;
  weight: string;
  purity: string;
  description: string;
  displayNameOverride: string;
  customName: string;
  itemTypeKey?: string | null;
  metalRate: string;
  makingChargeType: "fixed" | "percentage";
  makingChargeValue: string;
  metalValue: string;
  makingChargeAmount: string;
  taxableValue: string;
  gstAmount: string;
  lineTotal: string;
  pricingMode: "metal_plus_making" | "fixed_design_price";
  designPrice: string;
  overrides: PricingOverrides;
  applied: boolean;
};

type ReplacementMoneyField =
  | "weight"
  | "metalRate"
  | "makingChargeValue"
  | "metalValue"
  | "makingChargeAmount"
  | "taxableValue"
  | "gstAmount"
  | "lineTotal";

function replacementMoneyFields(
  line: ReplacementLine,
  labels: {
    weight: string;
    purchaseRate: string;
    makingChargePctLabel: string;
    metalValueLabel: string;
    makingChargeAmtLabel: string;
    taxableValueLabel: string;
    gst: string;
    lineTotal: string;
  },
): Array<[ReplacementMoneyField, string]> {
  if (line.pricingMode === "fixed_design_price") {
    return [
      ["weight", labels.weight],
      ["taxableValue", labels.taxableValueLabel],
      ["gstAmount", labels.gst],
      ["lineTotal", labels.lineTotal],
    ];
  }
  return [
    ["weight", labels.weight],
    ["metalRate", labels.purchaseRate],
    ["makingChargeValue", labels.makingChargePctLabel],
    ["metalValue", labels.metalValueLabel],
    ["makingChargeAmount", labels.makingChargeAmtLabel],
    ["taxableValue", labels.taxableValueLabel],
    ["gstAmount", labels.gst],
    ["lineTotal", labels.lineTotal],
  ];
}

function parseNum(raw: string, fallback = 0) {
  const n = parseFloat(raw);
  return Number.isFinite(n) ? n : fallback;
}

function currentAmounts(line: ReplacementLine): Record<CalculatedField, number> {
  return {
    metalValue: parseNum(line.metalValue),
    makingChargeAmount: parseNum(line.makingChargeAmount),
    taxableValue: parseNum(line.taxableValue),
    gstAmount: parseNum(line.gstAmount),
    lineTotal: parseNum(line.lineTotal),
  };
}

function applyPricing(line: ReplacementLine, overrides: PricingOverrides): ReplacementLine {
  const computed = computeReplacementPricing({
    weight: parseNum(line.weight),
    metalRate: parseNum(line.metalRate),
    quantity: Math.max(1, parseInt(line.quantity, 10) || 1),
    makingChargeType: line.makingChargeType,
    makingChargeValue: parseNum(line.makingChargeValue),
    overrides: line.pricingMode === "fixed_design_price" ? {} : overrides,
    current: currentAmounts(line),
    pricingMode: line.pricingMode,
    designPrice: parseNum(line.designPrice),
  });
  return {
    ...line,
    overrides,
    metalValue: String(computed.metalValue),
    makingChargeAmount: String(computed.makingChargeAmount),
    taxableValue: String(computed.taxableValue),
    gstAmount: String(computed.gstAmount),
    lineTotal: String(computed.lineTotal),
  };
}

function newBlankLine(metalType: "gold" | "silver", purity?: string): ReplacementLine {
  return applyPricing({
    key: "",
    metalType,
    quantity: "1",
    weight: "",
    purity: purity ?? defaultPurityForMetal(metalType),
    description: "",
    displayNameOverride: "",
    customName: "",
    metalRate: "",
    makingChargeType: "percentage",
    makingChargeValue: String(DEFAULT_MAKING_CHARGE_PCT),
    metalValue: "0",
    makingChargeAmount: "0",
    taxableValue: "0",
    gstAmount: "0",
    lineTotal: "0",
    pricingMode: "metal_plus_making",
    designPrice: "",
    overrides: {},
    applied: false,
  }, {});
}

export default function NewExchangePage() {
  const [, navigate] = useLocation();
  const [location] = useLocation();
  const { toast } = useToast();
  const { user } = useAuth();
  const { t, lang } = useLang();
  const keyRef = useRef(0);
  const loadingRef = useRef(false);

  const [saleIdInput, setSaleIdInput] = useState("");
  const [eligibility, setEligibility] = useState<any>(null);
  const [loadingEligibility, setLoadingEligibility] = useState(false);
  const [selectedItemKey, setSelectedItemKey] = useState("");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [eligibilityConfirmed, setEligibilityConfirmed] = useState(false);
  const [ownerException, setOwnerException] = useState(false);
  const [originalValue, setOriginalValue] = useState("");
  const [replacementLines, setReplacementLines] = useState<ReplacementLine[]>([]);
  const [productSearch, setProductSearch] = useState("");
  const [productResults, setProductResults] = useState<any[]>([]);
  const [searchingProducts, setSearchingProducts] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sid = params.get("saleId");
    if (sid) {
      setSaleIdInput(sid);
      void loadEligibility(sid);
    }
  }, [location]);

  const loadEligibility = async (rawSaleId: string) => {
    const trimmed = rawSaleId.trim();
    const id = parseInt(trimmed, 10);
    if (!trimmed || !Number.isFinite(id) || id <= 0) {
      toast({ title: t("validSaleId"), variant: "destructive" });
      setEligibility(null);
      return;
    }
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoadingEligibility(true);
    try {
      const res = await fetch(`/api/sales/${id}/exchange-eligibility`, { credentials: "include" });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast({ title: data?.error ?? t("couldNotLoadSale"), variant: "destructive" });
        setEligibility(null);
        return;
      }
      setEligibility(data);
      setSelectedItemKey("");
      setReplacementLines([]);
    } finally {
      loadingRef.current = false;
      setLoadingEligibility(false);
    }
  };

  const selectedItem = eligibility?.items?.find((it: any) => {
    const key = it.id ? `item:${it.id}` : `product:${it.productId}`;
    return key === selectedItemKey;
  });

  const returnedMetal: "gold" | "silver" =
    selectedItem?.metalType === "silver" ? "silver" : "gold";

  const addReplacementFromProduct = (product: any) => {
    const metalType: "gold" | "silver" = product.metalType === "silver" ? "silver" : "gold";
    const weight = parseFloat(String(product.weight)) || 0;
    const rate = parseFloat(String(eligibility?.metalRate ?? product.metalRate ?? "")) || 0;
    const pricingMode = product.pricingMode === "fixed_design_price" || product.pricing_mode === "fixed_design_price"
      ? "fixed_design_price"
      : "metal_plus_making";
    const designPrice = String(product.designPrice ?? product.design_price ?? "");
    keyRef.current += 1;
    const line = newBlankLine(metalType, product.purity);
    setReplacementLines((prev) => [...prev, applyPricing({
      ...line,
      key: `r-${keyRef.current}`,
      productId: product.id,
      productName: product.name,
      variantColor: product.variantColor ?? product.variant_color ?? null,
      weight: String(product.weight ?? ""),
      purity: defaultPurityForMetal(metalType, product.purity),
      description: "",
      displayNameOverride: "",
      customName: "",
      itemTypeKey: product.item_type_key ?? product.itemTypeKey ?? null,
      metalRate: rate > 0 ? String(rate) : "",
      pricingMode,
      designPrice,
      makingChargeType: pricingMode === "fixed_design_price" ? "fixed" : "percentage",
      makingChargeValue: pricingMode === "fixed_design_price" ? "0" : String(DEFAULT_MAKING_CHARGE_PCT),
      applied: false,
    }, {})]);
    setProductSearch("");
    setProductResults([]);
    setSearchError(null);
  };

  const searchProducts = async () => {
    if (!productSearch.trim()) {
      setSearchError(t("enterProductSearch"));
      return;
    }
    if (!selectedItem) return;
    setSearchingProducts(true);
    setSearchError(null);
    try {
      const params = new URLSearchParams({
        q: productSearch.trim(),
        metalType: returnedMetal,
      });
      const res = await fetch(`/api/exchange-products/search?${params}`, { credentials: "include" });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setSearchError(data?.error ?? t("searchFailed"));
        setProductResults([]);
        return;
      }
      const rows = Array.isArray(data) ? data : [];
      setProductResults(rows);
      if (rows.length === 0) setSearchError(t("noProductsMatch"));
    } finally {
      setSearchingProducts(false);
    }
  };

  const replacementTotal = roundMoney(
    replacementLines.filter((l) => l.applied).reduce((a, l) => a + parseNum(l.lineTotal), 0),
  );
  const originalTotal = roundMoney(parseNum(originalValue) || parseNum(String(selectedItem?.suggestedExchangeValue ?? 0)));
  const difference = roundMoney(Math.abs(replacementTotal - originalTotal));
  const customerDue = replacementTotal > originalTotal ? difference : 0;

  const patchLine = (key: string, patch: Partial<ReplacementLine>) => {
    setReplacementLines((prev) => prev.map((line) => (
      line.key === key ? { ...line, ...patch, applied: false } : line
    )));
  };

  const replacementLineLabel = (line: ReplacementLine) => {
    const name = line.productId
      ? productDisplayName({
        name: line.displayNameOverride || line.productName,
        itemTypeKey: line.itemTypeKey,
        variantColor: line.variantColor,
      }, lang)
      : lineItemDisplayName({
        description: line.displayNameOverride || line.customName,
        productName: line.productName,
        itemTypeKey: line.itemTypeKey,
      }, lang);
    return name || t("replacement");
  };

  const resolveLineDescription = (line: ReplacementLine) => {
    const override = line.displayNameOverride.trim();
    if (override) return override;
    if (!line.productId && line.customName.trim()) return line.customName.trim();
    return undefined;
  };

  const updateLineField = (key: string, field: keyof ReplacementLine | CalculatedField, value: string) => {
    if (field === "displayNameOverride" || field === "customName") {
      patchLine(key, { [field]: value });
      return;
    }
    setReplacementLines((prev) => prev.map((line) => {
      if (line.key !== key) return line;
      let overrides = { ...line.overrides };
      if (isUpstreamField(field)) {
        overrides = {};
      } else if (
        field === "metalValue" ||
        field === "makingChargeAmount" ||
        field === "taxableValue" ||
        field === "gstAmount" ||
        field === "lineTotal"
      ) {
        overrides[field] = true;
      }
      const next = applyPricing({ ...line, [field]: value, applied: false }, overrides);
      return next;
    }));
  };

  const applyLine = (key: string) => {
    setReplacementLines((prev) => prev.map((line) => {
      if (line.key !== key) return line;
      const priced = applyPricing(line, line.overrides);
      return { ...priced, applied: true };
    }));
    toast({ title: t("replacementItemApplied") });
  };

  const handleSubmit = async (confirmAfter = false) => {
    if (!eligibility || !selectedItem) {
      toast({ title: t("selectSaleItem"), variant: "destructive" });
      return;
    }
    if (!eligibility.withinWindow) {
      toast({ title: t("windowExpired"), variant: "destructive" });
      return;
    }
    if (!eligibilityConfirmed) {
      toast({ title: t("confirmEligibility"), variant: "destructive" });
      return;
    }
    const appliedLines = replacementLines.filter((l) => l.applied);
    if (appliedLines.length === 0) {
      toast({ title: t("applyReplacement"), variant: "destructive" });
      return;
    }
    if (replacementLines.some((l) => !l.applied)) {
      toast({ title: t("removeUnapplied"), variant: "destructive" });
      return;
    }

    setSaving(true);
    try {
      const exchangeDate = today();
      const body = {
        originalSaleId: eligibility.saleId,
        exchangeDate,
        reason: reason || undefined,
        notes: notes || undefined,
        ownerExceptionUsed: ownerException,
        originalValueUsed: originalTotal,
        replacementValue: replacementTotal,
        returnedItems: [{
          originalSaleItemId: selectedItem.id || null,
          productId: selectedItem.productId,
          metalType: returnedMetal,
          quantity: parseInt(String(selectedItem.pcs), 10) || 1,
          weight: String(selectedItem.netWeight ?? selectedItem.grossWeight ?? ""),
          exchangeValue: originalTotal,
          eligibilityConfirmed: true,
          notes: notes || undefined,
        }],
        replacementItems: appliedLines.map((l) => ({
          productId: l.productId ?? null,
          metalType: l.metalType,
          quantity: parseInt(l.quantity, 10) || 1,
          weight: l.weight,
          purity: l.purity,
          description: resolveLineDescription(l),
          metalRate: l.metalRate,
          metalValue: l.metalValue,
          makingChargeType: l.makingChargeType,
          makingChargeValue: l.makingChargeValue,
          makingChargeAmount: l.makingChargeAmount,
          taxableValue: l.taxableValue,
          gstAmount: l.gstAmount,
          lineTotal: l.lineTotal,
        })),
      };

      const res = await fetch("/api/exchanges", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const created = await res.json().catch(() => null);
      if (!res.ok) throw new Error(created?.error ?? "Failed to create exchange");

      if (confirmAfter) {
        const confirmRes = await fetch(`/api/exchanges/${created.id}/confirm`, {
          method: "POST",
          credentials: "include",
        });
        const confirmed = await confirmRes.json().catch(() => null);
        if (!confirmRes.ok) throw new Error(confirmed?.error ?? "Failed to confirm exchange");
        toast({ title: `${confirmed.exchangeNumber} — ${t("exchangeConfirmedMsg")}` });
        navigate(`/exchanges/${confirmed.id}`);
        return;
      }

      toast({ title: t("draftSaved") });
      navigate(`/exchanges/${created.id}`);
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : t("failed"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mlj-page-canvas pb-32">
      <div className="px-5 pt-12 pb-4 max-w-3xl mx-auto">
        <button type="button" onClick={() => navigate("/exchanges")} className="flex items-center gap-2 text-muted-foreground mb-4">
          <ArrowLeft size={18} /> {t("back")}
        </button>
        <h1 className="text-2xl font-bold mb-5">{t("newExchange")}</h1>

        <section className="bg-card border border-border rounded-2xl p-4 mb-4 space-y-3">
          <h2 className="font-semibold">{t("originalSaleStep")}</h2>
          <div className="flex gap-2">
            <input
              type="text"
              inputMode="numeric"
              value={saleIdInput}
              onChange={(e) => setSaleIdInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void loadEligibility(saleIdInput);
                }
              }}
              placeholder={t("saleId")}
              className="flex-1 px-3 py-2 rounded-xl bg-background border border-border"
              aria-label="Sale ID"
            />
            <button
              type="button"
              onClick={() => loadEligibility(saleIdInput)}
              disabled={loadingEligibility}
              className="px-4 py-2 rounded-xl bg-primary text-primary-foreground disabled:opacity-60"
            >
              {loadingEligibility ? t("loading") : t("loadBtn")}
            </button>
          </div>
          {eligibility && (
            <div className={`text-sm p-3 rounded-xl ${eligibility.withinWindow ? "bg-emerald-500/10 text-emerald-400" : "bg-red-500/10 text-red-400"}`}>
              {t("originalSaleDate")} {eligibility.saleDate}.{" "}
              {eligibility.withinWindow
                ? `${eligibility.daysRemaining} ${t("daysRemaining")}`
                : t("outsideWindow")}
            </div>
          )}
        </section>

        {eligibility?.items?.length > 0 && (
          <section className="bg-card border border-border rounded-2xl p-4 mb-4 space-y-3">
            <h2 className="font-semibold">{t("itemToExchange")}</h2>
            {eligibility.items.map((it: any) => {
              const key = it.id ? `item:${it.id}` : `product:${it.productId}`;
              return (
                <label key={key} className={`block p-3 rounded-xl border cursor-pointer ${selectedItemKey === key ? "border-primary bg-primary/5" : "border-border"}`}>
                  <input
                    type="radio"
                    name="returnItem"
                    className="mr-2"
                    disabled={it.alreadyExchanged && !ownerException}
                    checked={selectedItemKey === key}
                    onChange={() => {
                      setSelectedItemKey(key);
                      setOriginalValue(String(it.suggestedExchangeValue ?? ""));
                      setReplacementLines([]);
                    }}
                  />
                  {lineItemDisplayName(it, lang) || it.productName} · {formatPurityLabel(it.metalType, it.purity)} · {it.netWeight}g
                  {it.alreadyExchanged && <span className="text-amber-400 text-xs ml-2">{t("alreadyExchanged")}</span>}
                </label>
              );
            })}
            {user?.role === "owner" && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={ownerException} onChange={(e) => setOwnerException(e.target.checked)} />
                {t("ownerException")}
              </label>
            )}
          </section>
        )}

        {selectedItem && (
          <>
            <section className="bg-card border border-border rounded-2xl p-4 mb-4 space-y-3">
              <h2 className="font-semibold">{t("eligibilityStep")}</h2>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" checked={eligibilityConfirmed} onChange={(e) => setEligibilityConfirmed(e.target.checked)} />
                {t("eligibilityCheckbox")}
              </label>
              <div>
                <label className="text-sm text-muted-foreground">{t("originalValueEditable")}</label>
                <input
                  value={originalValue}
                  onChange={(e) => setOriginalValue(e.target.value)}
                  className="w-full mt-1 px-3 py-2 rounded-xl bg-background border border-border"
                />
              </div>
            </section>

            <section className="bg-card border border-border rounded-2xl p-4 mb-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold">{t("replacementItemsStep")}</h2>
                <button
                  type="button"
                  onClick={() => {
                    keyRef.current += 1;
                    const line = newBlankLine(returnedMetal);
                    setReplacementLines((prev) => [...prev, { ...line, key: `r-${keyRef.current}` }]);
                  }}
                  className="text-sm px-3 py-1.5 rounded-lg bg-primary/15 text-primary flex items-center gap-1"
                >
                  <Plus size={14} /> {t("addItem")}
                </button>
              </div>

              <div className="flex gap-2">
                <input
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void searchProducts();
                    }
                  }}
                  placeholder={t("searchProductPh")}
                  className="flex-1 px-3 py-2 rounded-xl bg-background border border-border text-sm"
                />
                <button type="button" onClick={searchProducts} disabled={searchingProducts} className="px-3 py-2 rounded-xl border border-border text-sm disabled:opacity-60">
                  {searchingProducts ? t("loading") : t("search")}
                </button>
              </div>
              {searchError && <p className="text-sm text-amber-400">{searchError}</p>}
              {productResults.map((p) => (
                <button type="button" key={p.id} onClick={() => addReplacementFromProduct(p)} className="w-full text-left p-2 rounded-lg border border-border text-sm">
                  {productDisplayName(p, lang)} · {formatPurityLabel(p.metalType, p.purity)} · {t("qtyLabel")} {p.quantity}
                  {p.barcode ? ` · ${p.barcode}` : ""}
                </button>
              ))}

              {replacementLines.map((line) => (
                <div key={line.key} className={`p-3 rounded-xl border space-y-2 ${line.applied ? "border-emerald-500/40 bg-emerald-500/5" : "border-border"}`}>
                  <div className="flex justify-between items-center gap-2">
                    <div>
                      <div className="font-medium text-sm">{replacementLineLabel(line)}</div>
                      <div className="text-xs text-muted-foreground">
                        {line.applied ? t("appliedToExchange") : t("draftEditApply")}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => applyLine(line.key)} className="text-xs px-2 py-1 rounded-lg bg-primary text-primary-foreground flex items-center gap-1">
                        <Check size={12} /> {t("applyItem")}
                      </button>
                      <button type="button" onClick={() => setReplacementLines((prev) => prev.filter((l) => l.key !== line.key))}>
                        <Trash2 size={16} className="text-red-400" />
                      </button>
                    </div>
                  </div>
                  {!line.productId && (
                    <ItemTypePicker
                      metal={line.metalType}
                      value={line.itemTypeKey ?? null}
                      customName={line.customName}
                      onTypeChange={(key, master?: JewelleryItemType) => {
                        patchLine(line.key, { itemTypeKey: key, customName: master?.en ?? line.customName });
                      }}
                      onCustomNameChange={(v) => patchLine(line.key, { customName: v, itemTypeKey: v.trim() ? null : line.itemTypeKey })}
                    />
                  )}
                  <input
                    value={line.displayNameOverride}
                    onChange={(e) => updateLineField(line.key, "displayNameOverride", e.target.value)}
                    placeholder={t("lineItemNameOverride")}
                    className="w-full px-2 py-1.5 rounded-lg bg-background border border-border text-sm"
                  />
                  {line.pricingMode === "fixed_design_price" && (
                    <p className="text-sm">
                      {t("designPriceLine")}: {fmt(parseNum(line.designPrice))} × {Math.max(1, parseInt(line.quantity, 10) || 1)}
                      {" · "}{t("taxableValueLabel")} {fmt(parseNum(line.taxableValue))}
                      {" · "}{t("gst")} {fmt(parseNum(line.gstAmount))}
                      {" · "}{t("lineTotal")} {fmt(parseNum(line.lineTotal))}
                    </p>
                  )}
                  <div className="grid grid-cols-2 gap-2 text-sm">
                    {replacementMoneyFields(line, {
                      weight: t("weight"),
                      purchaseRate: t("purchaseRate"),
                      makingChargePctLabel: t("makingChargePctLabel"),
                      metalValueLabel: t("metalValueLabel"),
                      makingChargeAmtLabel: t("makingChargeAmtLabel"),
                      taxableValueLabel: t("taxableValueLabel"),
                      gst: t("gst"),
                      lineTotal: t("lineTotal"),
                    }).map(([field, label]) => (
                      <div key={field}>
                        <label className="text-xs text-muted-foreground">{label}</label>
                        <input
                          value={line[field]}
                          readOnly={line.pricingMode === "fixed_design_price" && field !== "weight"}
                          onChange={(e) => updateLineField(line.key, field, e.target.value)}
                          className="w-full px-2 py-1.5 rounded-lg bg-background border border-border"
                        />
                      </div>
                    ))}
                    <div>
                      <label className="text-xs text-muted-foreground">{t("quantity")}</label>
                      <input
                        value={line.quantity}
                        onChange={(e) => updateLineField(line.key, "quantity", e.target.value)}
                        className="w-full px-2 py-1.5 rounded-lg bg-background border border-border"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground">{t("purity")}</label>
                      <input
                        value={line.purity}
                        onChange={(e) => updateLineField(line.key, "purity", e.target.value)}
                        className="w-full px-2 py-1.5 rounded-lg bg-background border border-border"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </section>

            <section className="bg-card border border-border rounded-2xl p-4 mb-4 space-y-2">
              <h2 className="font-semibold">{t("summaryStep")}</h2>
              <div className="flex justify-between text-sm"><span>{t("originalValueUsed")}</span><span>{fmt(originalTotal)}</span></div>
              <div className="flex justify-between text-sm"><span>{t("replacementValue")}</span><span>{fmt(replacementTotal)}</span></div>
              <div className="flex justify-between text-sm font-semibold">
                <span>{customerDue > 0 ? t("customerPays") : replacementTotal < originalTotal ? t("adjustmentLabel") : t("evenExchange")}</span>
                <span>{customerDue > 0 ? fmt(customerDue) : replacementTotal < originalTotal ? fmt(difference) : fmt(0)}</span>
              </div>
              <div className="flex justify-between text-sm text-muted-foreground">
                <span>{t("exchangeDateLabel")}</span><span>{today()}</span>
              </div>
              <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("reasonOptional")} className="w-full px-3 py-2 rounded-xl bg-background border border-border" />
            </section>
          </>
        )}
      </div>

      {selectedItem && (
        <div className={`fixed left-0 right-0 z-[60] ${FIXED_ABOVE_BOTTOM_NAV_CLASS} p-4 bg-background/95 border-t border-border flex gap-2`}>
          <button type="button" disabled={saving} onClick={() => handleSubmit(false)} className="flex-1 py-3 rounded-xl border border-border">{t("saveDraft")}</button>
          <button type="button" disabled={saving} onClick={() => handleSubmit(true)} className="flex-1 py-3 rounded-xl bg-primary text-primary-foreground font-semibold">
            {saving ? t("saving") : t("confirmExchange")}
          </button>
        </div>
      )}
    </div>
  );
}
