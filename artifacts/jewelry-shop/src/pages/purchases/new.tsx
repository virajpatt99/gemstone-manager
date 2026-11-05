import { useState, useRef } from "react";
import { useLocation } from "wouter";
import { ArrowLeft, Plus, Search, X, Camera } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useLang } from "@/contexts/LangContext";
import { ItemTypePicker } from "@/components/ItemTypePicker";
import { ProductPurityPicker } from "@/components/ProductPurityPicker";
import { productDisplayName, lineItemDisplayName } from "@/lib/itemDisplay";
import { validateMetalPurity } from "@/lib/purity";
import {
  defaultPurityForMetal,
  itemTypeToProductCategory,
  isItemTypeApplicableToMetal,
  PRODUCT_CATEGORY_KEYS,
} from "@workspace/jewellery-items";
import { categoryLabel } from "@/lib/categoryLabels";
import { getPaymentMethodLabel } from "@/lib/invoice-i18n";
import { VoiceAwareInput, VoiceAwareTextarea } from "@/components/VoiceAwareField";
import { formatRupees } from "@/lib/moneyFormat";
import {
  ProductImageUploadError,
  uploadProductImage,
} from "@/lib/productImageUpload";
import { PRODUCT_IMAGE_ACCEPT_ATTR, productImageRejectReason } from "@/lib/productImageAccept";
import { revokePreparedPreview } from "@/lib/prepareProductImageUpload";
import { LiveCameraCapture } from "@/components/LiveCameraCapture";

const fmt = (v: number) => formatRupees(v);

type IntakeType = "material" | "melt" | "finished" | "restock";

type LineItem = {
  key: string;
  intakeType: IntakeType;
  product?: any;
  customName: string;
  newCategory: string;
  metalType: "gold" | "silver";
  gstPercent: string;
  pcs: string;
  netWeight: string;
  grossWeight: string;
  purity: string;
  metalRate: string;
  makingChargeType: "fixed" | "percentage";
  makingChargeValue: string;
  itemTypeKey: string | null;
  /** Uploaded product photo URLs for finished intake (attached after product create). */
  imageUrls: string[];
  imagePreviewUrl: string | null;
};

function parseWeight(raw: string, fallback = 0) {
  const n = parseFloat(raw);
  return Number.isNaN(n) || n < 0 ? fallback : n;
}

function intakeHint(intake: IntakeType, t: (k: string) => string) {
  if (intake === "finished" || intake === "restock") return t("sellableStockHint");
  return t("notSellableStockHint");
}

function purchaseGstRate(intake: IntakeType, gstPercent: string): number {
  if (intake === "material" || intake === "melt") return 0;
  return Math.max(0, parseFloat(gstPercent) || 0) / 100;
}

export default function NewPurchasePage() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const { t, lang } = useLang();
  const itemKeyRef = useRef(0);

  const [billNumber, setBillNumber] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(new Date().toISOString().split("T")[0]);
  const [supplierName, setSupplierName] = useState("");
  const [supplierMobile, setSupplierMobile] = useState("");
  const [supplierAddress, setSupplierAddress] = useState("");
  const [supplierCity, setSupplierCity] = useState("");
  const [notes, setNotes] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [amountPaid, setAmountPaid] = useState("");
  const [documentUrl, setDocumentUrl] = useState<string | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [saving, setSaving] = useState(false);

  const [lineItems, setLineItems] = useState<LineItem[]>([]);
  const [restockSearchOpen, setRestockSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [inlineRestockKey, setInlineRestockKey] = useState<string | null>(null);
  const [showExceptionalIntake, setShowExceptionalIntake] = useState(false);
  const [cameraItemKey, setCameraItemKey] = useState<string | null>(null);

  const productMetalBook = (product?: any): "gold" | "silver" | null => {
    const m = String(product?.metal_type ?? product?.metalType ?? "").trim().toLowerCase();
    return m === "gold" || m === "silver" ? m : null;
  };

  const newLine = (intakeType: IntakeType, product?: any): LineItem => {
    // Form select needs a value for blank material/finished lines; restock must use product metal.
    const fromProduct = productMetalBook(product);
    const metalType: "gold" | "silver" = fromProduct ?? "gold";
    return {
      key: String(++itemKeyRef.current),
      intakeType,
      product,
      customName: product ? product.name ?? "" : "",
      newCategory: product?.category ?? "rings",
      metalType,
      gstPercent: "0",
      pcs: "1",
      netWeight: product?.weight ? String(product.weight) : "",
      grossWeight: product?.gross_weight ? String(product.gross_weight) : "",
      purity: product?.purity ?? defaultPurityForMetal(metalType),
      metalRate: "",
      makingChargeType: "fixed",
      makingChargeValue: "0",
      itemTypeKey: product?.item_type_key ?? product?.itemTypeKey ?? null,
      imageUrls: [],
      imagePreviewUrl: null,
    };
  };

  const addMaterialLine = () => setLineItems((prev) => [...prev, newLine("material")]);
  const addFinishedLine = () => setLineItems((prev) => [...prev, newLine("finished")]);

  const addRestock = (product: any) => {
    if (!productMetalBook(product)) {
      toast({ title: "Product must be Gold or Silver before restock", variant: "destructive" });
      return;
    }
    setLineItems((prev) => [...prev, newLine("restock", product)]);
    setSearchQuery("");
    setSearchResults([]);
    setRestockSearchOpen(false);
    setInlineRestockKey(null);
  };

  const attachRestockProduct = (lineKey: string, product: any) => {
    const metal = productMetalBook(product);
    if (!metal) {
      toast({ title: "Product must be Gold or Silver before restock", variant: "destructive" });
      return;
    }
    updateItem(lineKey, {
      product,
      customName: product.name ?? "",
      itemTypeKey: product.item_type_key ?? product.itemTypeKey ?? null,
      metalType: metal,
      newCategory: product.category ?? "rings",
      netWeight: product.weight ? String(product.weight) : "",
      grossWeight: product.gross_weight ? String(product.gross_weight) : "",
      purity: product.purity ?? defaultPurityForMetal(metal),
    });
    setInlineRestockKey(null);
    setSearchQuery("");
    setSearchResults([]);
  };

  const lineLabel = (it: LineItem) => {
    if (it.intakeType === "restock" && it.product) {
      return lineItemDisplayName({
        productName: it.product.name,
        itemTypeKey: it.itemTypeKey ?? it.product.item_type_key,
      }, lang);
    }
    if (it.intakeType === "finished") {
      const label = lineItemDisplayName({
        itemTypeKey: it.itemTypeKey,
        productName: it.customName.trim() || undefined,
      }, lang);
      if (label !== "Item") return label;
      return it.customName.trim() || t("newProduct");
    }
    const label = lineItemDisplayName({
      itemTypeKey: it.itemTypeKey,
      transactionName: it.customName.trim() || undefined,
    }, lang);
    if (label !== "Item") return label;
    return it.customName.trim() || t("intakeMaterial");
  };

  const updateItem = (key: string, patch: Partial<LineItem>) =>
    setLineItems((prev) => prev.map((it) => (it.key === key ? { ...it, ...patch } : it)));

  const handleIntakeChange = (key: string, intake: IntakeType) => {
    setLineItems((prev) => prev.map((it) => {
      if (it.key !== key) return it;
      const next = { ...it, intakeType: intake };
      if ((intake === "material" || intake === "melt") && it.product) {
        next.product = undefined;
      }
      if (intake === "restock" || intake === "finished") {
        // keep product if restock
      }
      if ((intake === "material" || intake === "melt") && it.purity) {
        const check = validateMetalPurity(next.metalType, it.purity);
        if (!check.valid) next.purity = defaultPurityForMetal(next.metalType);
      }
      return next;
    }));
  };

  const handleMetalChange = (key: string, metal: "gold" | "silver") => {
    setLineItems((prev) => prev.map((it) => {
      if (it.key !== key) return it;
      const next = { ...it, metalType: metal };
      if (it.purity) {
        const check = validateMetalPurity(metal, it.purity);
        if (!check.valid) next.purity = defaultPurityForMetal(metal);
      }
      if (it.itemTypeKey && !isItemTypeApplicableToMetal(it.itemTypeKey, metal)) {
        next.itemTypeKey = null;
      }
      return next;
    }));
  };

  const removeItem = (key: string) =>
    setLineItems((prev) => prev.filter((it) => it.key !== key));

  const computeItem = (it: LineItem) => {
    const pcs = Math.max(1, parseInt(it.pcs) || 1);
    const net = parseWeight(it.netWeight);
    const gross = parseWeight(it.grossWeight, net);
    const rate = parseFloat(it.metalRate) || 0;
    if (net <= 0 || rate <= 0) {
      return { pcs, net, gross, metalValue: 0, making: 0, taxable: 0, gst: 0, lineTotal: 0, valid: false };
    }
    const metalValue = rate * net * pcs;
    const adjVal = Math.max(0, parseFloat(it.makingChargeValue) || 0);
    const isMaterialLike = it.intakeType === "material" || it.intakeType === "melt";
    const making = isMaterialLike
      ? adjVal
      : it.makingChargeType === "fixed"
        ? adjVal * pcs
        : (metalValue * adjVal) / 100;
    const taxable = metalValue + making;
    const gst = taxable * purchaseGstRate(it.intakeType, it.gstPercent);
    return { pcs, net, gross, metalValue, making, taxable, gst, lineTotal: taxable + gst, valid: true };
  };

  const computed = lineItems.map(computeItem);
  const subtotal = computed.reduce((a, c) => a + c.taxable, 0);
  const gstTotal = computed.reduce((a, c) => a + c.gst, 0);
  const total = computed.reduce((a, c) => a + c.lineTotal, 0);
  const paid = parseFloat(amountPaid) || 0;
  const remaining = Math.max(0, total - paid);

  const handleSearch = async () => {
    const q = searchQuery.trim();
    if (!q) return;
    try {
      const res = await fetch(`/api/products?search=${encodeURIComponent(q)}`, { credentials: "include" });
      const list = await res.json();
      setSearchResults(Array.isArray(list) ? list.slice(0, 8) : []);
    } catch {
      toast({ title: t("searchFailed"), variant: "destructive" });
    }
  };

  const handleDocUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingDoc(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload/purchase-document", { method: "POST", credentials: "include", body: fd });
      if (!res.ok) throw new Error();
      const { url } = await res.json();
      setDocumentUrl(url);
      toast({ title: t("documentUploaded") });
    } catch {
      toast({ title: t("uploadFailed"), variant: "destructive" });
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleSubmit = async () => {
    if (!supplierName.trim()) {
      toast({ title: t("supplierRequired"), variant: "destructive" });
      return;
    }
    if (lineItems.length === 0) {
      toast({ title: t("addOneItem"), variant: "destructive" });
      return;
    }
    if (computed.some((c) => !c.valid)) {
      toast({ title: t("weightRateRequired"), variant: "destructive" });
      return;
    }

    for (const it of lineItems) {
      const check = validateMetalPurity(it.metalType, it.purity);
      if (!check.valid) {
        toast({ title: check.error ?? t("correctMetalPurity"), variant: "destructive" });
        return;
      }
      if (it.intakeType === "restock" && !it.product?.id) {
        toast({ title: t("searchProductRestock"), variant: "destructive" });
        return;
      }
      if (it.intakeType === "finished" && !it.customName.trim() && !it.itemTypeKey) {
        toast({ title: t("fillRequiredFields"), variant: "destructive" });
        return;
      }
      if ((it.intakeType === "material" || it.intakeType === "melt") && !it.itemTypeKey && !it.customName.trim()) {
        toast({ title: t("fillRequiredFields"), variant: "destructive" });
        return;
      }
    }

    const purchaseBooks = new Set(lineItems.map((it) => it.metalType));
    if (purchaseBooks.size > 1) {
      toast({
        title: "Gold and Silver items cannot share one purchase invoice",
        variant: "destructive",
      });
      return;
    }
    const purchaseBook = purchaseBooks.size === 1 ? [...purchaseBooks][0]! : null;
    if (!purchaseBook) {
      toast({ title: "Purchase book (Gold or Silver) is required", variant: "destructive" });
      return;
    }

    setSaving(true);
    try {
      const items = lineItems.map((it, i) => {
        const c = computed[i];
        const purityCheck = validateMetalPurity(it.metalType, it.purity);
        const purity = purityCheck.normalized ?? it.purity;
        const description =
          it.intakeType === "finished"
            ? undefined
            : it.customName.trim() || undefined;

        const base = {
          intakeType: it.intakeType,
          item_type_key: it.itemTypeKey || undefined,
          pcs: c.pcs,
          metalType: it.metalType,
          purity,
          netWeight: String(c.net),
          grossWeight: String(c.gross),
          metalRate: it.metalRate,
          metalValue: c.metalValue,
          makingChargeType: it.makingChargeType,
          makingChargeValue: it.makingChargeValue,
          makingChargeAmount: c.making,
          gstAmount: c.gst,
          gstPercent: it.gstPercent,
          lineTotal: c.lineTotal,
          description,
        };

        if (it.intakeType === "restock") {
          return {
            ...base,
            productId: it.product.id,
            imageUrls: it.imageUrls.length ? it.imageUrls : undefined,
          };
        }
        if (it.intakeType === "finished") {
          return {
            ...base,
            imageUrls: it.imageUrls.length ? it.imageUrls : undefined,
            newProduct: {
              name: it.customName.trim() || undefined,
              item_type_key: it.itemTypeKey || undefined,
              category: it.newCategory,
              purity,
              weight: c.net,
              gross_weight: c.gross,
              metal_type: it.metalType,
              making_charge: it.makingChargeValue,
              making_charge_type: it.makingChargeType,
            },
          };
        }
        return base;
      });

      const res = await fetch("/api/purchases", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          billNumber: billNumber.trim() || undefined,
          purchaseDate,
          supplierName,
          supplierMobile,
          supplierAddress,
          supplierCity,
          totalAmount: total,
          gstAmount: gstTotal,
          amountPaid: paid,
          paymentMethod,
          notes,
          documentUrl,
          purchaseBook,
          items,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      toast({ title: t("purchaseRecorded") });
      navigate(`/purchases/${data.id}`);
    } catch (err: any) {
      toast({ title: err.message || t("savePurchaseFailed"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const intakeOptions: { id: IntakeType; label: string }[] = [
    { id: "material", label: t("intakeMaterial") },
    { id: "melt", label: t("intakeMelt") },
    { id: "finished", label: t("intakeFinished") },
    { id: "restock", label: t("intakeRestock") },
  ];

  return (
    <div className="mlj-page-canvas pb-32">
      <div className="px-5 pt-12 pb-4 max-w-lg mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <button onClick={() => navigate("/purchases")} className="p-2.5 rounded-xl bg-card border border-border">
            <ArrowLeft size={18} />
          </button>
          <h1 className="text-xl font-bold">{t("newPurchase")}</h1>
        </div>

        <section className="mb-5 p-4 rounded-2xl bg-card border border-border space-y-3">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">{t("supplier")}</h2>
          <VoiceAwareInput value={supplierName} onChange={(e) => setSupplierName(e.target.value)} placeholder={t("supplierNamePh")}
            className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-sm" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input type="tel" value={supplierMobile} onChange={(e) => setSupplierMobile(e.target.value)} placeholder={t("mobile")}
              className="min-w-0 w-full px-3 py-2.5 rounded-xl bg-background border border-border text-sm" />
            <div className="min-w-0">
              <VoiceAwareInput value={supplierCity} onChange={(e) => setSupplierCity(e.target.value)} placeholder={t("city")}
                className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-sm" />
            </div>
          </div>
          <VoiceAwareInput value={supplierAddress} onChange={(e) => setSupplierAddress(e.target.value)} placeholder={t("address")}
            className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-sm" />
        </section>

        <section className="mb-5 p-4 rounded-2xl bg-card border border-border space-y-3">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">{t("billDetails")}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="min-w-0">
              <label className="block text-xs text-muted-foreground mb-1">{t("supplierBillNumber")}</label>
              <VoiceAwareInput
                value={billNumber}
                onChange={(e) => setBillNumber(e.target.value)}
                placeholder={t("supplierBillOptionalPh")}
                className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-sm"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-xs text-muted-foreground mb-1">{t("date")}</label>
              <input type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)}
                className="min-w-0 w-full px-3 py-2.5 rounded-xl bg-background border border-border text-sm" />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            {t("purchaseNumberInternal")}: {t("purchaseNumberAssignedOnSave")}
          </p>
          <label className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-background border border-border cursor-pointer text-sm">
            <Camera size={16} />
            {uploadingDoc ? t("uploading") : documentUrl ? t("documentAttached") : t("attachPurchaseBill")}
            <input type="file" accept="image/*,application/pdf" className="hidden" onChange={handleDocUpload} />
          </label>
          <p className="text-xs text-muted-foreground">{t("attachBillOptional")}</p>
        </section>

        <section className="mb-5">
          <div className="flex items-center justify-between mb-3 gap-2">
            <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">{t("itemsSection")}</h2>
            <div className="flex flex-wrap gap-1 justify-end">
              <button type="button" onClick={addMaterialLine} className="text-xs font-semibold text-primary px-2 py-1 rounded-lg bg-primary/10">
                + {t("addMaterialLine")}
              </button>
              <button
                type="button"
                onClick={() => setRestockSearchOpen((open) => !open)}
                className="text-xs font-semibold text-muted-foreground px-2 py-1 rounded-lg border border-border"
              >
                + {t("addRestockLine")}
              </button>
              {!showExceptionalIntake && (
                <button
                  type="button"
                  onClick={() => setShowExceptionalIntake(true)}
                  className="text-xs font-semibold text-muted-foreground px-2 py-1 rounded-lg border border-dashed border-border"
                >
                  {t("exceptionalIntakeHint").split(".")[0]}…
                </button>
              )}
            </div>
            {showExceptionalIntake && (
              <div className="mb-3 p-3 rounded-xl border border-dashed border-border bg-muted/30 space-y-2">
                <p className="text-xs text-muted-foreground">{t("exceptionalIntakeHint")}</p>
                <button
                  type="button"
                  onClick={addFinishedLine}
                  className="text-xs font-semibold text-muted-foreground px-2 py-1 rounded-lg border border-border"
                >
                  + {t("intakeFinishedExceptional")}
                </button>
              </div>
            )}
          </div>

          {restockSearchOpen && (
            <div className="mb-3 p-3 rounded-xl border border-border bg-card space-y-2">
              <p className="text-xs text-muted-foreground">{t("searchProductRestock")}</p>
              <div className="flex gap-2">
                <VoiceAwareInput
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleSearch())}
                  placeholder={t("searchProductRestock")}
                  className="flex-1 px-3 py-2.5 rounded-xl bg-background border border-border text-sm"
                />
                <button type="button" onClick={handleSearch} className="px-3 py-2.5 rounded-xl bg-primary text-primary-foreground">
                  <Search size={16} />
                </button>
              </div>
              {searchResults.length > 0 && (
                <div className="rounded-xl border border-border bg-background overflow-hidden">
                  {searchResults.map((p) => (
                    <button
                      type="button"
                      key={p.id}
                      onClick={() => addRestock(p)}
                      className="w-full text-left px-3 py-2.5 border-b border-border last:border-0 hover:bg-primary/5 text-sm"
                    >
                      {productDisplayName(p, lang)} · {p.purity} · {t("qtyLabel")} {p.quantity}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="space-y-3">
            {lineItems.map((it, idx) => {
              const c = computed[idx];
              const showProductFields = it.intakeType === "finished";
              const showMaterialFields = it.intakeType === "material" || it.intakeType === "melt";
              const showRestockProduct = it.intakeType === "restock" && it.product;
              const showRestockSearch = it.intakeType === "restock" && !it.product;
              const showWeightFields = it.intakeType !== "restock" || Boolean(it.product);

              return (
                <div key={it.key} className="p-4 rounded-2xl bg-card border border-border space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-primary">{lineLabel(it)}</span>
                    <button onClick={() => removeItem(it.key)} className="p-1 text-muted-foreground"><X size={16} /></button>
                  </div>

                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">{t("intakeTypeLabel")}</label>
                    <select value={it.intakeType} onChange={(e) => handleIntakeChange(it.key, e.target.value as IntakeType)}
                      className="w-full px-3 py-2 rounded-lg bg-background border border-border text-sm">
                      {intakeOptions.map((o) => (
                        <option key={o.id} value={o.id}>{o.label}</option>
                      ))}
                    </select>
                    <p className={`text-xs mt-1.5 px-2 py-1.5 rounded-lg ${it.intakeType === "finished" || it.intakeType === "restock" ? "bg-emerald-500/10 text-emerald-400" : "bg-amber-500/10 text-amber-400"}`}>
                      {intakeHint(it.intakeType, t)}
                    </p>
                  </div>

                  {showRestockProduct && (
                    <div className="space-y-2">
                      <p className="text-xs text-muted-foreground">{productDisplayName(it.product, lang)} · {it.product.barcode}</p>
                      <div>
                        <label className="text-sm font-medium text-muted-foreground">{t("takePhoto")}</label>
                        <div className="mt-1 flex items-center gap-3">
                          {it.imagePreviewUrl ? (
                            <img src={it.imagePreviewUrl} alt="" className="w-14 h-14 rounded-xl object-cover border border-border" />
                          ) : (
                            <div className="w-14 h-14 rounded-xl bg-secondary border border-border flex items-center justify-center text-muted-foreground">
                              <Camera size={18} />
                            </div>
                          )}
                          <label className="h-10 px-3 rounded-xl border border-border bg-background text-sm font-medium inline-flex items-center gap-2 cursor-pointer active:scale-95">
                            <Camera size={14} /> {t("chooseFromGallery")}
                            <input
                              type="file"
                              accept={PRODUCT_IMAGE_ACCEPT_ATTR}
                              className="hidden"
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                e.target.value = "";
                                if (!file || !it.product?.id) return;
                                const reject = productImageRejectReason(file);
                                if (reject) {
                                  toast({ title: reject, variant: "destructive" });
                                  return;
                                }
                                try {
                                  const uploaded = await uploadProductImage(file, undefined, {
                                    productId: Number(it.product.id),
                                  });
                                  updateItem(it.key, {
                                    imageUrls: [uploaded.url],
                                    imagePreviewUrl: uploaded.previewUrl,
                                  });
                                  revokePreparedPreview(uploaded.prepared);
                                } catch (err) {
                                  toast({
                                    title: err instanceof ProductImageUploadError ? err.message : t("photoUploadFailedFormat"),
                                    variant: "destructive",
                                  });
                                }
                              }}
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => setCameraItemKey(it.key)}
                            className="h-10 px-3 rounded-xl border border-border bg-background text-sm font-medium inline-flex items-center gap-2 active:scale-95"
                            data-testid={`purchase-restock-camera-${it.key}`}
                          >
                            <Camera size={14} /> {t("takePhoto")}
                          </button>
                        </div>
                        <p className="text-[10px] text-muted-foreground mt-1">
                          Adds a photo to the existing product — does not create a duplicate product.
                        </p>
                      </div>
                    </div>
                  )}

                  {showRestockSearch && (
                    <div className="space-y-2">
                      <p className="text-xs text-muted-foreground">{t("searchProductRestock")}</p>
                      <div className="flex gap-2">
                        <VoiceAwareInput
                          value={inlineRestockKey === it.key ? searchQuery : ""}
                          onChange={(e) => {
                            setInlineRestockKey(it.key);
                            setSearchQuery(e.target.value);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              setInlineRestockKey(it.key);
                              handleSearch();
                            }
                          }}
                          placeholder={t("searchProductRestock")}
                          className="flex-1 px-3 py-2 rounded-lg bg-background border border-border text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setInlineRestockKey(it.key);
                            handleSearch();
                          }}
                          className="px-3 py-2 rounded-lg bg-primary text-primary-foreground"
                        >
                          <Search size={16} />
                        </button>
                      </div>
                      {inlineRestockKey === it.key && searchResults.length > 0 && (
                        <div className="rounded-xl border border-border bg-background overflow-hidden">
                          {searchResults.map((p) => (
                            <button
                              type="button"
                              key={p.id}
                              onClick={() => attachRestockProduct(it.key, p)}
                              className="w-full text-left px-3 py-2.5 border-b border-border last:border-0 hover:bg-primary/5 text-sm"
                            >
                              {productDisplayName(p, lang)} · {p.purity} · {t("qtyLabel")} {p.quantity}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {showWeightFields && (
                    <>
                      <div className="grid grid-cols-2 gap-2">
                        <select value={it.metalType} onChange={(e) => handleMetalChange(it.key, e.target.value as "gold" | "silver")}
                          className="px-3 py-2 rounded-lg bg-background border border-border text-sm">
                          <option value="gold">{t("gold")}</option>
                          <option value="silver">{t("silver")}</option>
                        </select>
                      </div>

                      <ProductPurityPicker
                        metalType={it.metalType}
                        purity={it.purity}
                        onPurityChange={(p) => updateItem(it.key, { purity: p })}
                        t={t}
                      />

                      {showMaterialFields && (
                        <ItemTypePicker
                          metal={it.metalType}
                          value={it.itemTypeKey}
                          customName={it.customName}
                          variant="purchase-material"
                          onTypeChange={(key) => {
                            updateItem(it.key, {
                              itemTypeKey: key,
                              ...(key ? { newCategory: itemTypeToProductCategory(key) } : {}),
                            });
                          }}
                          onCustomNameChange={(v) => {
                            updateItem(it.key, { customName: v });
                          }}
                        />
                      )}

                      {showProductFields && (
                        <>
                          <ItemTypePicker
                            metal={it.metalType}
                            value={it.itemTypeKey}
                            customName=""
                            variant="purchase-finished"
                            onTypeChange={(key) => {
                              updateItem(it.key, {
                                itemTypeKey: key,
                                ...(key ? { newCategory: itemTypeToProductCategory(key) } : {}),
                              });
                            }}
                            onCustomNameChange={() => {}}
                          />
                          <div>
                            <label className="text-sm font-medium text-muted-foreground">{t("productName")}</label>
                            <input
                              type="text"
                              value={it.customName}
                              onChange={(e) => updateItem(it.key, { customName: e.target.value })}
                              placeholder={t("productName")}
                              className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
                            />
                          </div>
                          <div>
                            <label className="text-sm font-medium text-muted-foreground">{t("category")}</label>
                            <select value={it.newCategory} onChange={(e) => updateItem(it.key, { newCategory: e.target.value })}
                              className="mt-1 w-full px-3 py-2 rounded-lg bg-background border border-border text-sm">
                              {PRODUCT_CATEGORY_KEYS.map((cat) => <option key={cat} value={cat}>{categoryLabel(cat, lang)}</option>)}
                            </select>
                          </div>
                          <p className="text-xs text-muted-foreground">{t("barcodeAutoHint")}</p>
                          <div>
                            <label className="text-sm font-medium text-muted-foreground">{t("takePhoto")}</label>
                            <div className="mt-1 flex items-center gap-3">
                              {it.imagePreviewUrl ? (
                                <img src={it.imagePreviewUrl} alt="" className="w-14 h-14 rounded-xl object-cover border border-border" />
                              ) : (
                                <div className="w-14 h-14 rounded-xl bg-secondary border border-border flex items-center justify-center text-muted-foreground">
                                  <Camera size={18} />
                                </div>
                              )}
                              <label className="h-10 px-3 rounded-xl border border-border bg-background text-sm font-medium inline-flex items-center gap-2 cursor-pointer active:scale-95">
                                <Camera size={14} /> {t("chooseFromGallery")}
                                <input
                                  type="file"
                                  accept={PRODUCT_IMAGE_ACCEPT_ATTR}
                                  className="hidden"
                                  onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    e.target.value = "";
                                    if (!file) return;
                                    const reject = productImageRejectReason(file);
                                    if (reject) {
                                      toast({ title: reject, variant: "destructive" });
                                      return;
                                    }
                                    try {
                                      const uploaded = await uploadProductImage(file);
                                      updateItem(it.key, {
                                        imageUrls: [uploaded.url],
                                        imagePreviewUrl: uploaded.previewUrl,
                                      });
                                      revokePreparedPreview(uploaded.prepared);
                                    } catch (err) {
                                      toast({
                                        title: err instanceof ProductImageUploadError ? err.message : t("photoUploadFailedFormat"),
                                        variant: "destructive",
                                      });
                                    }
                                  }}
                                />
                              </label>
                            </div>
                          </div>
                        </>
                      )}

                      <div className="grid grid-cols-2 gap-2">
                        <input value={it.pcs} onChange={(e) => updateItem(it.key, { pcs: e.target.value })}
                          placeholder={t("pcs")} type="number" min={1} className="px-3 py-2 rounded-lg bg-background border border-border text-sm" />
                        <input value={it.netWeight} onChange={(e) => updateItem(it.key, { netWeight: e.target.value })}
                          placeholder={t("netWtPerPiece")} className="px-3 py-2 rounded-lg bg-background border border-border text-sm" />
                        <input value={it.grossWeight} onChange={(e) => updateItem(it.key, { grossWeight: e.target.value })}
                          placeholder={t("grossWtPerPiece")} className="px-3 py-2 rounded-lg bg-background border border-border text-sm" />
                        <input value={it.metalRate} onChange={(e) => updateItem(it.key, { metalRate: e.target.value })}
                          placeholder={t("purchaseRate")} className="px-3 py-2 rounded-lg bg-background border border-border text-sm" />
                      </div>

                      {(showMaterialFields || showProductFields) && (
                        <div>
                          <label className="text-xs text-muted-foreground">{t("purchaseAdjustment")}</label>
                          <p className="text-xs text-muted-foreground mb-1">{t("purchaseAdjustmentHint")}</p>
                          {showProductFields ? (
                            <div className="grid grid-cols-2 gap-2">
                              <select value={it.makingChargeType} onChange={(e) => updateItem(it.key, { makingChargeType: e.target.value as "fixed" | "percentage" })}
                                className="px-3 py-2 rounded-lg bg-background border border-border text-sm">
                                <option value="fixed">{t("fixedCharge")}</option>
                                <option value="percentage">{t("percentCharge")}</option>
                              </select>
                              <input value={it.makingChargeValue} onChange={(e) => updateItem(it.key, { makingChargeValue: e.target.value })}
                                placeholder={t("amount")} className="px-3 py-2 rounded-lg bg-background border border-border text-sm" />
                            </div>
                          ) : (
                            <input value={it.makingChargeValue} onChange={(e) => updateItem(it.key, { makingChargeValue: e.target.value })}
                              placeholder={t("amount")} className="w-full px-3 py-2 rounded-lg bg-background border border-border text-sm" />
                          )}
                        </div>
                      )}

                      {(it.intakeType === "finished" || it.intakeType === "restock") && (
                        <div>
                          <label className="text-xs text-muted-foreground">{t("purchaseGstOptional")}</label>
                          <input
                            value={it.gstPercent}
                            onChange={(e) => updateItem(it.key, { gstPercent: e.target.value })}
                            placeholder="0"
                            type="number"
                            min={0}
                            max={100}
                            step="0.01"
                            className="mt-1 w-full px-3 py-2 rounded-lg bg-background border border-border text-sm"
                          />
                        </div>
                      )}

                      {(it.intakeType === "material" || it.intakeType === "melt") && (
                        <p className="text-xs text-muted-foreground px-2 py-1.5 rounded-lg bg-muted/40">{t("purchaseGstZero")}</p>
                      )}
                    </>
                  )}
                  {c.valid && (
                    <p className="text-xs text-right font-semibold text-foreground">
                      {t("lineTotal")}: {fmt(c.lineTotal)}
                      {(it.intakeType === "material" || it.intakeType === "melt") && c.gst === 0 && (
                        <span className="text-muted-foreground font-normal"> · {t("purchaseGstZero")}</span>
                      )}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <section className="mb-5 p-4 rounded-2xl bg-card border border-border space-y-2">
          <div className="flex justify-between text-sm"><span className="text-muted-foreground">{t("subtotalLabel")}</span><span>{fmt(subtotal)}</span></div>
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">{t("gstPercent")}</span>
            <span>{gstTotal > 0 ? fmt(gstTotal) : t("purchaseGstZero")}</span>
          </div>
          <div className="flex justify-between font-bold text-lg border-t border-border pt-2"><span>{t("totalLabel")}</span><span>{fmt(total)}</span></div>
        </section>

        <section className="mb-6 p-4 rounded-2xl bg-card border border-border space-y-3">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">{t("paymentSection")}</h2>
          <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-sm">
            <option value="cash">{getPaymentMethodLabel(lang, "cash")}</option>
            <option value="upi">{getPaymentMethodLabel(lang, "upi")}</option>
            <option value="bank_transfer">{getPaymentMethodLabel(lang, "bank_transfer")}</option>
            <option value="cheque">{t("cheque")}</option>
          </select>
          <input value={amountPaid} onChange={(e) => setAmountPaid(e.target.value)} placeholder={t("amountPaidLabel")}
            type="number" className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-sm" />
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">{t("balanceDue")}</span>
            <span className={remaining > 0 ? "text-amber-400 font-semibold" : "text-emerald-400"}>{fmt(remaining)}</span>
          </div>
          <VoiceAwareTextarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("notes")}
            className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-sm min-h-[60px]" />
        </section>

        <button onClick={handleSubmit} disabled={saving || lineItems.length === 0}
          className="w-full py-3.5 rounded-xl bg-primary text-primary-foreground font-bold disabled:opacity-50">
          {saving ? t("saving") : t("savePurchase")}
        </button>
      </div>
      <LiveCameraCapture
        open={cameraItemKey != null}
        onClose={() => setCameraItemKey(null)}
        onCaptured={(file) => {
          const key = cameraItemKey;
          setCameraItemKey(null);
          if (!key) return;
          const item = lineItems.find((li) => li.key === key);
          if (!item?.product?.id) return;
          void (async () => {
            const reject = productImageRejectReason(file);
            if (reject) {
              toast({ title: reject, variant: "destructive" });
              return;
            }
            try {
              const uploaded = await uploadProductImage(file, undefined, {
                productId: Number(item.product.id),
              });
              updateItem(key, {
                imageUrls: [uploaded.url],
                imagePreviewUrl: uploaded.previewUrl,
              });
              revokePreparedPreview(uploaded.prepared);
            } catch (err) {
              toast({
                title: err instanceof ProductImageUploadError ? err.message : t("photoUploadFailedFormat"),
                variant: "destructive",
              });
            }
          })();
        }}
      />
    </div>
  );
}
