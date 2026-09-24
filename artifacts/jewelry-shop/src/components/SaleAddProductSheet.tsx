import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, PackagePlus } from "lucide-react";
import { useCreateProduct } from "@workspace/api-client-react";
import { ItemTypePicker } from "@/components/ItemTypePicker";
import { ProductPurityPicker } from "@/components/ProductPurityPicker";
import { categoryLabel } from "@/lib/categoryLabels";
import { productDisplayName } from "@/lib/itemDisplay";
import { validateMetalPurity } from "@/lib/purity";
import { defaultPurityForMetal } from "@workspace/jewellery-items";
import type { JewelleryItemType } from "@workspace/jewellery-items";
import type { AppLanguage } from "@workspace/jewellery-items";
import {
  BILLING_STOCK_REASON,
  computeAdjustmentPhysicalCount,
  isMaterialOriginProduct,
  shouldUseStockAdjustmentAfterOpeningFailure,
  type StockIntakeMechanism,
} from "@/lib/saleStockIntake";

const CATEGORIES = [
  { id: "chains", emoji: "⛓️" },
  { id: "earrings", emoji: "💎" },
  { id: "pendants", emoji: "🔮" },
  { id: "rings", emoji: "💍" },
  { id: "bangles", emoji: "🪬" },
  { id: "necklaces", emoji: "📿" },
];

type SheetMode = "create" | "addStock";

type Props = {
  open: boolean;
  mode: SheetMode;
  existingProduct?: any;
  canManageStock: boolean;
  lang: AppLanguage;
  t: (key: string) => string;
  onClose: () => void;
  onProductReady: (product: any, mechanism: StockIntakeMechanism) => void;
  onError: (message: string) => void;
};

async function fetchProduct(productId: number): Promise<any> {
  const res = await fetch(`/api/products/${productId}`, { credentials: "include" });
  if (!res.ok) throw new Error("Product not found");
  return res.json();
}

async function postOpeningStock(
  productId: number,
  quantity: number,
  expectedQuantity: number,
): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const res = await fetch("/api/opening-stock", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      productId,
      quantity,
      effectiveDate: new Date().toISOString().split("T")[0],
      reason: BILLING_STOCK_REASON,
      idempotencyKey: crypto.randomUUID(),
      expectedQuantity,
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (res.ok) return { ok: true };
  return { ok: false, error: String(body.error ?? "Opening stock failed"), status: res.status };
}

async function postStockAdjustment(
  productId: number,
  physicalCount: number,
  expectedQuantity: number,
): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const res = await fetch("/api/stock-adjustments", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      productId,
      physicalCount,
      reason: BILLING_STOCK_REASON,
      idempotencyKey: crypto.randomUUID(),
      expectedQuantity,
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (res.ok) return { ok: true };
  return { ok: false, error: String(body.error ?? "Stock adjustment failed"), status: res.status };
}

export async function intakeStockForBilling(
  productId: number,
  addQuantity: number,
  expectedQuantity: number,
  canManageStock: boolean,
): Promise<{ mechanism: StockIntakeMechanism }> {
  if (!canManageStock) {
    throw new Error("MANAGER_REQUIRED");
  }
  if (addQuantity <= 0) {
    throw new Error("INVALID_QUANTITY");
  }

  const opening = await postOpeningStock(productId, addQuantity, expectedQuantity);
  if (opening.ok) {
    return { mechanism: "opening_stock" };
  }

  if (opening.status === 403 || opening.error.toLowerCase().includes("forbidden")) {
    throw new Error("MANAGER_REQUIRED");
  }

  if (shouldUseStockAdjustmentAfterOpeningFailure(opening.error)) {
    const physicalCount = computeAdjustmentPhysicalCount(expectedQuantity, addQuantity);
    const adjustment = await postStockAdjustment(productId, physicalCount, expectedQuantity);
    if (adjustment.ok) {
      return { mechanism: "stock_adjustment" };
    }
    if (adjustment.status === 403 || adjustment.error.toLowerCase().includes("forbidden")) {
      throw new Error("MANAGER_REQUIRED");
    }
    throw new Error(adjustment.error);
  }

  throw new Error(opening.error);
}

export function SaleAddProductSheet({
  open,
  mode,
  existingProduct,
  canManageStock,
  lang,
  t,
  onClose,
  onProductReady,
  onError,
}: Props) {
  const createProduct = useCreateProduct();
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState("");
  const [itemTypeKey, setItemTypeKey] = useState<string | null>(null);
  const [category, setCategory] = useState("");
  const [metalType, setMetalType] = useState<"gold" | "silver">("gold");
  const [grossWeight, setGrossWeight] = useState("");
  const [weight, setWeight] = useState("");
  const [purity, setPurity] = useState("");
  const [makingChargeType, setMakingChargeType] = useState<"fixed" | "percentage">("fixed");
  const [makingCharge, setMakingCharge] = useState("");
  const [barcode, setBarcode] = useState("");
  const [stockQty, setStockQty] = useState("1");

  useEffect(() => {
    if (!open) return;
    if (mode === "addStock" && existingProduct) {
      setStockQty("1");
      return;
    }
    setName("");
    setItemTypeKey(null);
    setCategory("");
    setMetalType("gold");
    setGrossWeight("");
    setWeight("");
    setPurity("");
    setMakingChargeType("fixed");
    setMakingCharge("");
    setBarcode("");
    setStockQty("1");
  }, [open, mode, existingProduct]);

  const handleMetalChange = (m: "gold" | "silver") => {
    setMetalType(m);
    if (purity) {
      const check = validateMetalPurity(m, purity);
      if (!check.valid) setPurity(defaultPurityForMetal(m));
    }
  };

  const handleSubmit = async () => {
    const qty = parseInt(stockQty, 10);
    if (!Number.isFinite(qty) || qty <= 0) {
      onError(t("saleAddProductQtyRequired"));
      return;
    }
    if (!canManageStock) {
      onError(t("saleStockManagerRequired"));
      return;
    }

    setSaving(true);
    try {
      let product = existingProduct;
      let expectedQty = parseInt(String(existingProduct?.quantity ?? 0), 10) || 0;

      if (mode === "create") {
        if ((!name.trim() && !itemTypeKey) || !category || !weight || !purity) {
          onError(t("fillRequiredFields"));
          setSaving(false);
          return;
        }
        const purityCheck = validateMetalPurity(metalType, purity);
        if (!purityCheck.valid) {
          onError(purityCheck.error ?? t("correctMetalPurity"));
          setSaving(false);
          return;
        }
        const net = parseFloat(weight);
        if (Number.isNaN(net) || net <= 0) {
          onError(t("netWeightRequired"));
          setSaving(false);
          return;
        }

        product = await createProduct.mutateAsync({
          data: {
            name: name.trim() || undefined,
            item_type_key: itemTypeKey || undefined,
            category: category as any,
            weight: net,
            purity: purityCheck.normalized ?? purity,
            quantity: 0,
            metal_type: metalType,
            gross_weight: grossWeight ? parseFloat(grossWeight) : undefined,
            making_charge: makingCharge ? parseFloat(makingCharge) : undefined,
            making_charge_type: makingChargeType,
            barcode: barcode.trim() || undefined,
          } as any,
        });
        expectedQty = 0;
      } else if (!product) {
        onError(t("noProductsFound"));
        setSaving(false);
        return;
      }

      if (isMaterialOriginProduct(product)) {
        onError(t("openingStockNotEligibleMaterial"));
        setSaving(false);
        return;
      }

      const { mechanism } = await intakeStockForBilling(product.id, qty, expectedQty, canManageStock);
      const fresh = await fetchProduct(product.id);
      onProductReady(fresh, mechanism);
      onClose();
    } catch (err: any) {
      if (err?.message === "MANAGER_REQUIRED") {
        onError(t("saleStockManagerRequired"));
      } else {
        onError(err?.message || t("failedAddProduct"));
      }
    } finally {
      setSaving(false);
    }
  };

  const title = mode === "create" ? t("saleAddProductTitle") : t("saleAddStockTitle");
  const submitLabel = mode === "create" ? t("saleAddProductCreateAndAdd") : t("saleAddStockForBill");

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-black/60 flex items-end z-[60]"
          onClick={onClose}
        >
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 28, stiffness: 300 }}
            className="w-full bg-card rounded-t-3xl max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-5 border-b border-border shrink-0">
              <div className="flex items-center gap-2">
                <PackagePlus size={20} className="text-primary" />
                <h3 className="text-lg font-bold text-foreground">{title}</h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 bg-secondary rounded-full flex items-center justify-center"
              >
                <X size={16} className="text-muted-foreground" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 flex flex-col gap-4 pb-6">
              {!canManageStock && (
                <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 text-sm text-amber-700 dark:text-amber-300">
                  {t("saleStockManagerRequired")}
                </div>
              )}

              {mode === "addStock" && existingProduct && (
                <div className="bg-secondary/40 border border-border rounded-xl p-4">
                  <p className="font-semibold text-foreground">{productDisplayName(existingProduct, lang)}</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {categoryLabel(existingProduct.category, lang)} · {existingProduct.purity} · {existingProduct.weight}g
                  </p>
                  <p className="text-xs text-muted-foreground mt-2">
                    {t("currentQuantity")}: {existingProduct.quantity ?? 0}
                  </p>
                </div>
              )}

              {mode === "create" && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-muted-foreground mb-2 uppercase">{t("category")}</label>
                    <div className="grid grid-cols-3 gap-2">
                      {CATEGORIES.map(({ id, emoji }) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setCategory(id)}
                          className={`flex flex-col items-center gap-1 py-3 rounded-xl border transition-all active:scale-95 ${category === id ? "bg-primary/20 border-primary text-primary" : "bg-background border-border text-muted-foreground"}`}
                        >
                          <span className="text-xl leading-none">{emoji}</span>
                          <span className="text-[10px] font-medium">{categoryLabel(id, lang)}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <ItemTypePicker
                    metal={metalType}
                    value={itemTypeKey}
                    customName={name}
                    onTypeChange={(key, master?: JewelleryItemType) => {
                      setItemTypeKey(key);
                      if (master) setName(master.en);
                    }}
                    onCustomNameChange={(v) => {
                      setName(v);
                      if (v.trim()) setItemTypeKey(null);
                    }}
                  />

                  <div className="flex gap-2">
                    {(["gold", "silver"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => handleMetalChange(m)}
                        className={`flex-1 h-11 rounded-xl border text-sm font-semibold transition-all active:scale-95 ${metalType === m ? "bg-primary text-primary-foreground border-primary" : "bg-background border-border text-muted-foreground"}`}
                      >
                        {m === "gold" ? `🥇 ${t("gold")}` : `⚪ ${t("silver")}`}
                      </button>
                    ))}
                  </div>

                  <ProductPurityPicker metalType={metalType} purity={purity} onPurityChange={setPurity} t={t} />

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-muted-foreground mb-1.5 font-medium">{t("grossWtField")}</label>
                      <input
                        type="number"
                        value={grossWeight}
                        onChange={(e) => setGrossWeight(e.target.value)}
                        placeholder="0.000"
                        className="w-full h-11 bg-background border border-border rounded-xl px-3 text-foreground focus:outline-none focus:border-primary text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-muted-foreground mb-1.5 font-medium">{t("netWtField")} *</label>
                      <input
                        type="number"
                        value={weight}
                        onChange={(e) => setWeight(e.target.value)}
                        placeholder="0.000"
                        className="w-full h-11 bg-background border border-border rounded-xl px-3 text-foreground focus:outline-none focus:border-primary text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-muted-foreground mb-1.5 font-medium">{t("makingChargeField")}</label>
                    <div className="flex gap-2 mb-2">
                      {(["fixed", "percentage"] as const).map((type) => (
                        <button
                          key={type}
                          type="button"
                          onClick={() => setMakingChargeType(type)}
                          className={`flex-1 h-9 rounded-xl border text-xs font-semibold ${makingChargeType === type ? "bg-primary text-primary-foreground border-primary" : "bg-background border-border text-muted-foreground"}`}
                        >
                          {type === "fixed" ? t("fixedLabel") : t("percentLabel")}
                        </button>
                      ))}
                    </div>
                    <input
                      type="number"
                      value={makingCharge}
                      onChange={(e) => setMakingCharge(e.target.value)}
                      placeholder={makingChargeType === "fixed" ? "e.g. 5000" : "e.g. 10"}
                      className="w-full h-11 bg-background border border-border rounded-xl px-3 text-foreground focus:outline-none focus:border-primary text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-muted-foreground mb-1.5 font-medium">{t("barcodes")}</label>
                    <input
                      value={barcode}
                      onChange={(e) => setBarcode(e.target.value)}
                      placeholder={t("autoBarcodePh")}
                      className="w-full h-11 bg-background border border-border rounded-xl px-3 font-mono text-sm focus:outline-none focus:border-primary"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs text-muted-foreground mb-1.5 font-medium">{t("saleAddProductStockQty")} *</label>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={stockQty}
                  onChange={(e) => setStockQty(e.target.value)}
                  className="w-full h-12 bg-background border border-primary/40 rounded-xl px-3 text-foreground focus:outline-none focus:border-primary text-sm font-semibold"
                />
                <p className="text-[11px] text-muted-foreground mt-1.5">{t("saleAddProductStockHint")}</p>
              </div>

              <button
                type="button"
                disabled={saving || !canManageStock || (mode === "create" && ((!name && !itemTypeKey) || !category || !weight || !purity))}
                onClick={handleSubmit}
                className="w-full h-14 bg-primary text-primary-foreground rounded-2xl text-base font-semibold disabled:opacity-40 active:scale-95 transition-all"
              >
                {saving ? t("saving") : submitLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
