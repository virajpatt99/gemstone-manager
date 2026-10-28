import { useState, useEffect, useRef } from "react";
import { useLocation } from "wouter";
import { motion } from "framer-motion";
import { ArrowLeft, Trash2, ChevronLeft, ChevronRight, Printer, Pencil, ScanBarcode, Loader2, Download } from "lucide-react";
import { useGetProduct, useDeleteProduct, useUpdateProduct, useAddProductImage, getListProductsQueryKey, getGetProductQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { useLang } from "@/contexts/LangContext";
import { categoryLabel } from "@/lib/categoryLabels";
import { ProductCategoryPicker } from "@/components/ProductCategoryPicker";
import { productCategoryIcon } from "@/lib/productCategoryOptions";
import { productDisplayName } from "@/lib/itemDisplay";
import { formatPurityValue, validateMetalPurity } from "@/lib/purity";
import { ProductPurityPicker } from "@/components/ProductPurityPicker";
import { combinedVariantQuantity, defaultPurityForMetal, isColourVariant, isDesignParent, isFixedDesignPrice, isProductCategory, isVariantActive, PRICING_FIXED_DESIGN_PRICE, PRICING_METAL_PLUS_MAKING, productDesignPrice, productPricingMode, variantColorOf } from "@workspace/jewellery-items";
import { LabelTagPreview } from "@/components/LabelTagPreview";
import { downloadLabelTagPdf } from "@/lib/labelTagExportPdf";
import { downloadLabelTagSvg } from "@/lib/labelTagExportSvg";
import { useLabelPrinter } from "@/contexts/LabelPrinterContext";
import { LabelPrinterControls } from "@/components/LabelPrinterControls";
import { getApiErrorMessage } from "@/lib/apiErrorMessage";
import { productStockBadgeKey } from "@/lib/productStockDisplay";
import { parseProductQuantityInput } from "@/lib/productQuantityValidation";
import { productStaffReference } from "@/lib/businessRefDisplay";
import { ProductPhotoPicker } from "@/components/ProductPhotoPicker";
import { uploadProductImage, ProductImageUploadError } from "@/lib/productImageUpload";
import { revokePreparedPreview } from "@/lib/prepareProductImageUpload";

function ColourVariantManager({ product, onChanged }: { product: any; onChanged: () => void }) {
  const { t } = useLang();
  const { user } = useAuth();
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const canManage = user?.role === "owner" || user?.role === "manager";
  const variants = Array.isArray(product.variants) ? product.variants : [];
  const signature = variants
    .map((variant: any) => `${variant.id}:${variantColorOf(variant)}:${variant.weight}:${variant.quantity}:${variant.deactivated_at ?? variant.deactivatedAt ?? ""}`)
    .join("|");
  const [drafts, setDrafts] = useState<Record<number, { color: string; weight: string }>>({});
  const [adding, setAdding] = useState({ color: "", quantity: "1", weight: "" });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const next: Record<number, { color: string; weight: string }> = {};
    for (const variant of variants) {
      next[variant.id] = { color: variantColorOf(variant), weight: String(variant.weight ?? "") };
    }
    setDrafts(next);
  }, [signature]);

  const postJson = async (url: string, method: string, body: unknown) => {
    const res = await fetch(url, {
      method,
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(payload.error || t("failed"));
    return payload;
  };

  const addColour = async () => {
    const quantity = Number.parseInt(adding.quantity, 10);
    if (!adding.color.trim() || !Number.isFinite(quantity) || quantity < 0) {
      toast({ title: t("colourAddFailed"), variant: "destructive" });
      return;
    }
    setBusy(true);
    try {
      await postJson(`/api/products/${product.id}/variants`, "POST", {
        variants: [{ color: adding.color.trim(), quantity, weight: adding.weight.trim() || null }],
      });
      setAdding({ color: "", quantity: "1", weight: "" });
      toast({ title: t("colourAdded") });
      onChanged();
    } catch (err) {
      toast({ title: getApiErrorMessage(err, t("colourAddFailed")), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const saveColour = async (variantId: number) => {
    const draft = drafts[variantId];
    if (!draft?.color.trim()) {
      toast({ title: t("colourSaveFailed"), variant: "destructive" });
      return;
    }
    setBusy(true);
    try {
      await postJson(`/api/products/${variantId}`, "PATCH", {
        variant_color: draft.color.trim(),
        weight: draft.weight.trim(),
      });
      toast({ title: t("colourSaved") });
      onChanged();
    } catch (err) {
      toast({ title: getApiErrorMessage(err, t("colourSaveFailed")), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const setActive = async (variant: any, active: boolean) => {
    setBusy(true);
    try {
      await postJson(`/api/products/${variant.id}`, "PATCH", { active });
      toast({ title: active ? t("colourReactivated") : t("colourDeactivated") });
      onChanged();
    } catch (err) {
      toast({ title: getApiErrorMessage(err, t("failed")), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-card border border-border rounded-2xl p-4 mb-5 flex flex-col gap-3" data-testid="design-colours">
      <div>
        <p className="text-sm font-semibold text-foreground">{t("trackingDesign")}</p>
        <p className="text-xs text-muted-foreground mt-1">{t("designNotSoldHint")}</p>
      </div>
      {variants.map((variant: any) => {
        const draft = drafts[variant.id] ?? { color: variantColorOf(variant), weight: String(variant.weight ?? "") };
        const active = isVariantActive(variant);
        return (
          <div key={variant.id} className="border border-border rounded-xl p-3 flex flex-col gap-2" data-testid={`variant-row-${variant.id}`}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-mono text-muted-foreground truncate">{variant.barcode}</p>
              <span className="text-xs text-foreground">{variant.quantity ?? 0} {t("pcs")}</span>
            </div>
            {!active && <p className="text-[11px] text-rose-400">{t("variantInactiveBadge")}</p>}
            {canManage ? (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={draft.color}
                    onChange={(e) => setDrafts({ ...drafts, [variant.id]: { ...draft, color: e.target.value } })}
                    className="h-10 bg-background border border-border rounded-xl px-3 text-sm"
                    placeholder={t("variantColour")}
                    data-testid={`variant-colour-${variant.id}`}
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.001"
                    value={draft.weight}
                    onChange={(e) => setDrafts({ ...drafts, [variant.id]: { ...draft, weight: e.target.value } })}
                    className="h-10 bg-background border border-border rounded-xl px-3 text-sm"
                    placeholder={t("netWtField")}
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy} onClick={() => saveColour(variant.id)} className="h-9 px-3 rounded-xl bg-secondary text-xs font-semibold disabled:opacity-50">
                    {t("saveColour")}
                  </button>
                  <button type="button" disabled={busy} onClick={() => navigate(`/products/${variant.id}/stock-adjustment`)} className="h-9 px-3 rounded-xl bg-secondary text-xs font-semibold">
                    {t("adjustVariantStock")}
                  </button>
                  <button type="button" disabled={busy} onClick={() => setActive(variant, !active)} className="h-9 px-3 rounded-xl border border-border text-xs font-semibold disabled:opacity-50">
                    {active ? t("deactivateColour") : t("reactivateColour")}
                  </button>
                </div>
              </>
            ) : (
              <p className="text-sm text-foreground">{variantColorOf(variant)} · {variant.weight}g</p>
            )}
          </div>
        );
      })}
      {canManage && (
        <div className="border border-primary/30 rounded-xl p-3 flex flex-col gap-2" data-testid="add-colour-form">
          <p className="text-xs font-semibold text-foreground">{t("addColourTitle")}</p>
          <div className="grid grid-cols-3 gap-2">
            <input
              value={adding.color}
              onChange={(e) => setAdding({ ...adding, color: e.target.value })}
              className="h-10 bg-background border border-border rounded-xl px-3 text-sm"
              placeholder={t("variantColour")}
              data-testid="add-colour-name"
            />
            <input
              type="number"
              min="0"
              step="1"
              value={adding.quantity}
              onChange={(e) => setAdding({ ...adding, quantity: e.target.value })}
              className="h-10 bg-background border border-border rounded-xl px-3 text-sm"
              placeholder={t("colourQty")}
              data-testid="add-colour-qty"
            />
            <input
              type="number"
              min="0"
              step="0.001"
              value={adding.weight}
              onChange={(e) => setAdding({ ...adding, weight: e.target.value })}
              className="h-10 bg-background border border-border rounded-xl px-3 text-sm"
              placeholder={t("variantWeightOptional")}
              data-testid="add-colour-weight"
            />
          </div>
          <button type="button" disabled={busy} onClick={addColour} className="h-10 rounded-xl bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-50">
            {t("addColour")}
          </button>
        </div>
      )}
    </div>
  );
}

export default function ProductDetailPage({ id }: { id: number }) {
  const [, navigate] = useLocation();
  const { user } = useAuth();
  const { t, lang } = useLang();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const deleteProduct = useDeleteProduct();
  const updateProduct = useUpdateProduct();
  const addImage = useAddProductImage();
  const [photoBusy, setPhotoBusy] = useState(false);
  const [imgIndex, setImgIndex] = useState(0);
  const [showDelete, setShowDelete] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [salesHistory, setSalesHistory] = useState<any[]>([]);
  const { printTags, isBusy } = useLabelPrinter();
  const [printingTag, setPrintingTag] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [assigningBarcode, setAssigningBarcode] = useState(false);
  const editSectionRef = useRef<HTMLDivElement>(null);
  const editNameRef = useRef<HTMLInputElement>(null);
  const [editForm, setEditForm] = useState({
    name: "", quantity: "", weight: "", grossWeight: "", purity: "",
    metalType: "gold" as "gold" | "silver", makingCharge: "", makingChargeType: "fixed" as "fixed" | "percentage",
    pricingMode: PRICING_METAL_PLUS_MAKING as "metal_plus_making" | "fixed_design_price", designPrice: "",
    notes: "", barcode: "", huid: "", variantColor: "", category: "",
  });

  const {
    data: product,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useGetProduct(id, { query: { enabled: !!id, queryKey: getGetProductQueryKey(id) } });

  useEffect(() => {
    if (!id) return;
    fetch(`/api/products/${id}/sales`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : []))
      .then(setSalesHistory)
      .catch(() => setSalesHistory([]));
  }, [id]);

  useEffect(() => {
    if (!isEditing) return;
    editSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    const timer = window.setTimeout(() => editNameRef.current?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, [isEditing]);

  useEffect(() => {
    const p = product as any;
    if (!p || isEditing) return;
    setEditForm({
      name: p.name ?? "",
      quantity: String(p.quantity ?? 0),
      weight: String(p.weight ?? ""),
      grossWeight: String(p.gross_weight ?? p.grossWeight ?? ""),
      purity: p.purity ?? "",
      metalType: p.metal_type === "silver" ? "silver" : "gold",
      makingCharge: String(p.making_charge ?? p.makingCharge ?? "0"),
      makingChargeType: p.making_charge_type === "percentage" ? "percentage" : "fixed",
      pricingMode: productPricingMode(p),
      designPrice: productDesignPrice(p) != null ? String(productDesignPrice(p)) : "",
      notes: p.notes ?? "",
      barcode: p.barcode ?? "",
      huid: p.huid ?? "",
      variantColor: variantColorOf(p),
      category: String(p.category ?? ""),
    });
  }, [product, isEditing]);

  const Icon = productCategoryIcon(String((product as any)?.category ?? ""));
  const images = (product as any)?.images ?? [];

  const handleDelete = () => {
    deleteProduct.mutate(
      { id },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListProductsQueryKey() });
          toast({ title: t("productDeleted") });
          navigate("/products");
        },
        onError: () => toast({ title: t("failedDeleteProduct"), variant: "destructive" }),
      }
    );
  };

  const handleAssignBarcode = async () => {
    if (assigningBarcode) return;
    setAssigningBarcode(true);
    try {
      const res = await fetch(`/api/products/${id}/assign-barcode`, { method: "POST", credentials: "include" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || t("failedAssignBarcode"));
      }
      await refetch();
      toast({ title: t("barcodeAssigned") });
    } catch (err) {
      toast({
        title: getApiErrorMessage(err, t("failedAssignBarcode")),
        variant: "destructive",
      });
    } finally {
      setAssigningBarcode(false);
    }
  };

  const handleMetalChange = (m: "gold" | "silver") => {
    setEditForm((prev) => {
      const next = { ...prev, metalType: m };
      if (prev.purity) {
        const check = validateMetalPurity(m, prev.purity);
        if (!check.valid) next.purity = defaultPurityForMetal(m);
      }
      return next;
    });
  };

  const handleSaveEdit = () => {
    if (!editForm.name.trim()) {
      toast({ title: t("fillRequiredFields"), variant: "destructive" });
      return;
    }
    const net = parseFloat(editForm.weight);
    if (Number.isNaN(net) || net <= 0) {
      toast({ title: t("netWeightRequired"), variant: "destructive" });
      return;
    }
    const purityCheck = validateMetalPurity(editForm.metalType, editForm.purity.trim());
    if (!purityCheck.valid) {
      toast({ title: purityCheck.error ?? t("correctMetalPurity"), variant: "destructive" });
      return;
    }
    const current = product as any;
    const design = isDesignParent(current);
    const variant = isColourVariant(current);
    const storedHuid = String(current?.huid ?? "").trim();
    const nextHuid = editForm.huid.trim();
    const huidUnchanged = storedHuid !== "" && storedHuid === nextHuid;
    const quantitySource = huidUnchanged ? String(current?.quantity ?? 0) : (nextHuid ? "1" : editForm.quantity);
    const parsedQty = design ? 0 : parseProductQuantityInput(quantitySource);
    if (!design && parsedQty === null) {
      toast({ title: t("productQuantityInvalid"), variant: "destructive" });
      return;
    }
    if (!design && !variant && nextHuid && (parsedQty ?? 0) > 1) {
      toast({ title: t("huidPieceQuantity"), variant: "destructive" });
      return;
    }
    if (!isProductCategory(editForm.category)) {
      toast({ title: t("categoryNotListed"), variant: "destructive" });
      return;
    }
    const storedCategory = String(current?.category ?? "");
    const currentQty = current?.quantity ?? 0;
    const quantityChanged = !design && parsedQty !== currentQty;
    updateProduct.mutate(
      {
        id,
        data: {
          name: editForm.name.trim(),
          ...(quantityChanged ? { quantity: parsedQty, expectedQuantity: currentQty } : {}),
          weight: net,
          gross_weight: editForm.grossWeight ? parseFloat(editForm.grossWeight) : undefined,
          purity: purityCheck.normalized ?? editForm.purity.trim(),
          metal_type: editForm.metalType,
          making_charge: editForm.makingCharge ? parseFloat(editForm.makingCharge) : 0,
          making_charge_type: editForm.makingChargeType,
          // Designs always save as metal + making (restores legacy fixed designs on edit).
          ...(design ? {
            pricing_mode: PRICING_METAL_PLUS_MAKING,
            design_price: null,
          } : {}),
          notes: editForm.notes.trim() || undefined,
          barcode: editForm.barcode.trim(),
          ...(design || variant ? {} : { huid: editForm.huid.trim() }),
          ...(variant ? { variant_color: editForm.variantColor.trim() } : {}),
          ...(editForm.category !== storedCategory ? { category: editForm.category } : {}),
        } as any,
      },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getGetProductQueryKey(id) });
          queryClient.invalidateQueries({ queryKey: getListProductsQueryKey() });
          toast({ title: t("productUpdated") });
          setIsEditing(false);
        },
        onError: (err: unknown) => {
          toast({
            title: getApiErrorMessage(err, t("failedUpdateProduct")),
            variant: "destructive",
          });
        },
        onSettled: () => {
          // Ensures save button spinner always clears even if callbacks miss an edge case.
        },
      },
    );
  };

  const handleAcceptProductPhoto = async (file: File) => {
    if (photoBusy) return;
    setPhotoBusy(true);
    try {
      const { url, prepared } = await uploadProductImage(file, undefined, { productId: id });
      await new Promise<void>((resolve, reject) => {
        addImage.mutate(
          { id, data: { url } },
          { onSuccess: () => resolve(), onError: (err) => reject(err) },
        );
      });
      revokePreparedPreview(prepared);
      queryClient.invalidateQueries({ queryKey: getGetProductQueryKey(id) });
      queryClient.invalidateQueries({ queryKey: getListProductsQueryKey() });
      toast({ title: t("photoUploaded") });
    } catch (err) {
      toast({
        title: err instanceof ProductImageUploadError ? err.message : t("photoUploadFailedFormat"),
        variant: "destructive",
      });
    } finally {
      setPhotoBusy(false);
    }
  };

  const handlePrintTag = async () => {
    if (!product) return;
    setPrintingTag(true);
    try {
      await printTags([product as any], lang);
    } finally {
      setPrintingTag(false);
    }
  };

  const handleExportJoshSvg = () => {
    if (!product) return;
    downloadLabelTagSvg(product as any, lang);
  };

  const handleExportJoshPdf = async () => {
    if (!product) return;
    setExportingPdf(true);
    try {
      await downloadLabelTagPdf(product as any, lang);
    } catch (err) {
      toast({
        title: t("exportFailed"),
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      });
    } finally {
      setExportingPdf(false);
    }
  };

  if (isLoading && !product) {
    return (
      <div className="mlj-page-canvas">
        <div className="aspect-square bg-card animate-pulse" />
        <div className="p-5 flex flex-col gap-3">
          <div className="h-6 w-48 bg-card rounded-xl animate-pulse" />
          <div className="h-4 w-32 bg-card rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (isError || !product) {
    return (
      <div className="mlj-page-canvas flex flex-col items-center justify-center px-5 pb-28">
        <p className="text-lg font-semibold text-foreground mb-2">{t("productLoadFailed")}</p>
        <p className="text-sm text-muted-foreground text-center mb-4">
          {getApiErrorMessage(error, t("failed"))}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => navigate("/products")}
            className="h-11 px-4 rounded-xl border border-border bg-secondary text-sm font-semibold"
          >
            {t("back")}
          </button>
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="h-11 px-4 rounded-xl bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-50"
          >
            {isFetching ? t("preparing") : t("retryLoad")}
          </button>
        </div>
      </div>
    );
  }

  const p = product as any;
  const designVariants = Array.isArray(p.variants) ? p.variants : [];
  const design = isDesignParent(p);
  const displayQty = design ? combinedVariantQuantity(designVariants) : p.quantity;
  const stockBadgeKey = productStockBadgeKey(Number(displayQty) || 0, salesHistory.length);
  const stockBadgeClass =
    stockBadgeKey === "inStock"
      ? "bg-emerald-500/15 text-emerald-400"
      : "bg-rose-500/15 text-rose-400";

  return (
    <div className="mlj-page-canvas pb-28">
      <div className="relative">
        <div className="aspect-square bg-secondary overflow-hidden relative">
          {images.length > 0 ? (
            <>
              <motion.img key={imgIndex} initial={{ opacity: 0 }} animate={{ opacity: 1 }} src={images[imgIndex].url} alt={productDisplayName(p, lang)} className="w-full h-full object-cover" />
              {images.length > 1 && (
                <>
                  <button onClick={() => setImgIndex((prev) => (prev - 1 + images.length) % images.length)}
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 bg-black/40 rounded-full flex items-center justify-center">
                    <ChevronLeft size={18} className="text-white" />
                  </button>
                  <button onClick={() => setImgIndex((prev) => (prev + 1) % images.length)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 bg-black/40 rounded-full flex items-center justify-center">
                    <ChevronRight size={18} className="text-white" />
                  </button>
                  <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-1.5">
                    {images.map((_: any, i: number) => (
                      <div key={i} className={`w-2 h-2 rounded-full transition-all ${i === imgIndex ? "bg-white" : "bg-white/40"}`} />
                    ))}
                  </div>
                </>
              )}
              {user?.role === "owner" || user?.role === "manager" || user?.role === "worker" ? (
                <div className="absolute bottom-3 right-3 flex flex-col gap-1.5">
                  {imgIndex === 0 ? (
                    <span className="text-[10px] font-semibold px-2 py-1 rounded-lg bg-black/50 text-white">{t("primaryPhotoBadge")}</span>
                  ) : (
                    <button
                      type="button"
                      disabled={photoBusy}
                      className="text-[10px] font-semibold px-2 py-1 rounded-lg bg-black/50 text-white"
                      onClick={async () => {
                        const image = images[imgIndex];
                        if (!image?.id) return;
                        setPhotoBusy(true);
                        try {
                          const res = await fetch(`/api/products/${id}/images/${image.id}/primary`, {
                            method: "POST",
                            credentials: "include",
                          });
                          if (!res.ok) throw new Error("primary failed");
                          setImgIndex(0);
                          queryClient.invalidateQueries({ queryKey: getGetProductQueryKey(id) });
                          toast({ title: t("primaryPhotoUpdated") });
                        } catch {
                          toast({ title: t("uploadFailed"), variant: "destructive" });
                        } finally {
                          setPhotoBusy(false);
                        }
                      }}
                    >
                      {t("setAsPrimaryPhoto")}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={photoBusy}
                    className="text-[10px] font-semibold px-2 py-1 rounded-lg bg-destructive/90 text-white"
                    onClick={async () => {
                      const image = images[imgIndex];
                      if (!image?.id) return;
                      setPhotoBusy(true);
                      try {
                        const res = await fetch(`/api/products/${id}/images/${image.id}`, {
                          method: "DELETE",
                          credentials: "include",
                        });
                        if (!res.ok) throw new Error("delete failed");
                        setImgIndex(0);
                        queryClient.invalidateQueries({ queryKey: getGetProductQueryKey(id) });
                        toast({ title: t("photoRemoved") });
                      } catch {
                        toast({ title: t("uploadFailed"), variant: "destructive" });
                      } finally {
                        setPhotoBusy(false);
                      }
                    }}
                  >
                    {t("removePhoto")}
                  </button>
                </div>
              ) : null}
            </>
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <Icon size={64} className="text-muted-foreground/30" />
            </div>
          )}
        </div>

        <div className="absolute top-12 left-5">
          <button onClick={() => navigate("/products")} className="flex items-center gap-1.5 px-3 py-2 bg-black/40 backdrop-blur-sm rounded-xl hover:bg-black/60 transition-all active:scale-95">
            <ArrowLeft size={18} className="text-white" />
            <span className="text-white text-sm font-medium">{t("back")}</span>
          </button>
        </div>
        <div className="absolute top-12 right-5 flex gap-2">
          {user?.role === "owner" && (
            <>
              <button
                type="button"
                onClick={() => {
                  if (!product) return;
                  setIsEditing(true);
                }}
                disabled={updateProduct.isPending || !product}
                aria-label={t("editProduct")}
                className="w-10 h-10 bg-black/40 backdrop-blur-sm rounded-xl flex items-center justify-center disabled:opacity-50"
              >
                <Pencil size={18} className="text-white" />
              </button>
              <button onClick={() => setShowDelete(true)} className="w-10 h-10 bg-black/40 backdrop-blur-sm rounded-xl flex items-center justify-center">
                <Trash2 size={18} className="text-red-400" />
              </button>
            </>
          )}
        </div>
      </div>

      <div className="px-5 pt-5">
        <div className="flex items-start justify-between mb-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground">{productDisplayName(p, lang)}</h1>
            <p className="text-muted-foreground text-sm mt-0.5">{categoryLabel(p.category, lang)}</p>
          </div>
          <div className="flex flex-col items-end gap-1 text-right">
            <div className="text-sm text-muted-foreground">
              <span className="font-medium">{t("metalLabel")}: </span>
              <span className="text-foreground font-semibold">{p.metal_type === "silver" ? t("silver") : t("gold")}</span>
            </div>
            <div className="text-sm text-muted-foreground">
              <span className="font-medium">{t("purity")}: </span>
              <span className="text-primary font-bold text-lg">{formatPurityValue(p.metal_type, p.purity)}</span>
            </div>
            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${stockBadgeClass}`}>
              {t(stockBadgeKey)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 mb-5">
          <div className="bg-card border border-border rounded-2xl p-4 text-center">
            <p className="text-xl font-bold text-foreground">{displayQty}</p>
            <p className="text-xs text-muted-foreground mt-1">{design ? t("designCombinedQty") : t("currentQuantity")}</p>
          </div>
          <div className="bg-card border border-border rounded-2xl p-4 text-center">
            <p className="text-lg font-bold text-foreground">{p.gross_weight ?? p.weight}g</p>
            <p className="text-xs text-muted-foreground mt-1">{t("grossWt")}</p>
          </div>
          <div className="bg-card border border-border rounded-2xl p-4 text-center">
            <p className="text-lg font-bold text-foreground">{p.weight}g</p>
            <p className="text-xs text-muted-foreground mt-1">{t("netWt")}</p>
          </div>
        </div>

        {isFixedDesignPrice(p) && productDesignPrice(p) != null && (
          <div className="bg-card border border-amber-500/40 rounded-2xl p-4 mb-4">
            <p className="text-xs text-muted-foreground font-medium">{t("designPriceLabel")}</p>
            <p className="text-foreground font-semibold text-lg">₹{Number(productDesignPrice(p)).toLocaleString("en-IN")}</p>
            <p className="text-xs text-muted-foreground mt-1">{t("legacyFixedDesignNotice")}</p>
            {user?.role === "owner" ? (
              <button
                type="button"
                className="mt-3 h-10 px-3 rounded-xl bg-primary text-primary-foreground text-xs font-semibold"
                disabled={updateProduct.isPending}
                onClick={() => {
                  updateProduct.mutate(
                    {
                      id,
                      data: {
                        pricing_mode: PRICING_METAL_PLUS_MAKING,
                        design_price: null,
                        making_charge: editForm.makingCharge ? parseFloat(editForm.makingCharge) : (p.making_charge ?? 0),
                        making_charge_type: editForm.makingChargeType || "fixed",
                      } as any,
                    },
                    {
                      onSuccess: () => {
                        queryClient.invalidateQueries({ queryKey: getGetProductQueryKey(id) });
                        toast({ title: t("restoreMetalMaking") });
                      },
                      onError: (err: unknown) => {
                        toast({ title: getApiErrorMessage(err, t("failedUpdateProduct")), variant: "destructive" });
                      },
                    },
                  );
                }}
              >
                {t("restoreMetalMaking")}
              </button>
            ) : null}
          </div>
        )}

        {(p.making_charge && parseFloat(p.making_charge) > 0 && !isFixedDesignPrice(p)) && (
          <div className="bg-card border border-border rounded-2xl p-4 mb-4 flex justify-between items-center">
            <div>
              <p className="text-xs text-muted-foreground font-medium">{t("makingChargeLabel")}</p>
              <p className="text-foreground font-semibold text-lg">
                {p.making_charge_type === "percentage" ? `${p.making_charge}%` : `₹${Number(p.making_charge).toLocaleString("en-IN")}`}
              </p>
            </div>
            <span className="text-xs bg-secondary text-muted-foreground px-2 py-1 rounded-lg capitalize">{p.making_charge_type === "percentage" ? t("percentCharge") : t("fixedCharge")}</span>
          </div>
        )}

        {design && (
          <ColourVariantManager product={p} onChanged={() => {
            void refetch();
            queryClient.invalidateQueries({ queryKey: getListProductsQueryKey() });
          }} />
        )}

        {isEditing ? (
          <div ref={editSectionRef} data-testid="product-edit-form" className="bg-card border border-primary/40 rounded-2xl p-4 mb-5 flex flex-col gap-3 scroll-mt-4">
            <p className="text-sm font-semibold text-foreground">
              {t("editingProduct").replace("{name}", editForm.name || productDisplayName(p, lang))}
            </p>
            <div>
              <label className="block text-sm text-muted-foreground mb-2 font-medium">{t("category")}</label>
              <ProductCategoryPicker
                value={editForm.category}
                onChange={(id) => setEditForm({ ...editForm, category: id })}
                lang={lang}
              />
              {!isProductCategory(String(p.category ?? "")) && String(p.category ?? "").trim() ? (
                <p className="mt-2 text-xs text-muted-foreground" data-testid="product-edit-category-fallback">
                  {String(p.category)}
                </p>
              ) : null}
              {!isProductCategory(editForm.category) ? (
                <p className="mt-2 text-xs text-muted-foreground">{t("categoryNotListed")}</p>
              ) : null}
            </div>
            {design ? (
              <p className="text-xs text-muted-foreground">{t("designNotSoldHint")}</p>
            ) : (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-muted-foreground font-medium">{t("quantity")}</label>
                <input
                  ref={editNameRef}
                  type="number"
                  min={0}
                  step={1}
                  inputMode="numeric"
                  value={editForm.huid.trim() ? "1" : editForm.quantity}
                  onChange={(e) => setEditForm({ ...editForm, quantity: e.target.value })}
                  disabled={Boolean(editForm.huid.trim())}
                  data-testid="product-edit-quantity"
                  className="mt-1 h-11 w-full bg-background border border-border rounded-xl px-3 text-sm disabled:opacity-70"
                  placeholder={t("quantity")}
                />
              </div>
              <div>
                <label className="text-xs text-muted-foreground font-medium">{t("huidField")}</label>
                <input
                  value={editForm.huid}
                  onChange={(e) => setEditForm({ ...editForm, huid: e.target.value, quantity: e.target.value.trim() ? "1" : editForm.quantity })}
                  className="mt-1 w-full h-11 bg-background border border-border rounded-xl px-3 text-sm font-mono"
                  placeholder={t("huidFieldPlaceholder")}
                  autoComplete="off"
                  inputMode="text"
                  data-testid="product-huid-input"
                />
              </div>
            </div>
            )}
            {isColourVariant(p) && (
              <input
                value={editForm.variantColor}
                onChange={(e) => setEditForm({ ...editForm, variantColor: e.target.value })}
                className="w-full h-11 bg-background border border-border rounded-xl px-3 text-sm"
                placeholder={t("variantColour")}
              />
            )}
            <input value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
              className="w-full h-11 bg-background border border-border rounded-xl px-3 text-sm" placeholder={t("productName")} />
            <input value={editForm.barcode} onChange={(e) => setEditForm({ ...editForm, barcode: e.target.value })}
              className="h-11 bg-background border border-border rounded-xl px-3 text-sm font-mono" placeholder={t("barcodes")} />
            <div className="grid grid-cols-2 gap-2">
              <input type="number" min="0" step="0.001" value={editForm.grossWeight} onChange={(e) => setEditForm({ ...editForm, grossWeight: e.target.value })}
                className="h-11 bg-background border border-border rounded-xl px-3 text-sm" placeholder={t("grossWtField")} />
              <input type="number" min="0" step="0.001" value={editForm.weight} onChange={(e) => setEditForm({ ...editForm, weight: e.target.value })}
                className="h-11 bg-background border border-border rounded-xl px-3 text-sm" placeholder={t("netWtField")} />
            </div>
            <div className="flex gap-2">
              {(["gold", "silver"] as const).map((m) => (
                <button key={m} type="button" onClick={() => handleMetalChange(m)}
                  className={`flex-1 h-10 rounded-xl border text-xs font-semibold ${editForm.metalType === m ? "bg-primary text-primary-foreground border-primary" : "bg-background border-border text-muted-foreground"}`}>
                  {m === "gold" ? t("gold") : t("silver")}
                </button>
              ))}
            </div>
            <ProductPurityPicker
              metalType={editForm.metalType}
              purity={editForm.purity}
              onPurityChange={(value) => setEditForm({ ...editForm, purity: value })}
              t={t}
            />
            <div className="flex flex-col gap-2">
              {design ? (
                <>
                  <p className="text-xs text-muted-foreground font-medium">{t("pricingMetalPlusMaking")}</p>
                  <p className="text-xs text-muted-foreground">{t("designMetalMakingHint")}</p>
                </>
              ) : (
                <p className="text-xs text-muted-foreground font-medium">{t("makingChargeField")}</p>
              )}
              <div className="flex gap-2">
                {(["fixed", "percentage"] as const).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setEditForm({ ...editForm, makingChargeType: type })}
                    className={`flex-1 h-10 rounded-xl border text-xs font-semibold ${editForm.makingChargeType === type ? "bg-primary text-primary-foreground border-primary" : "bg-background border-border text-muted-foreground"}`}
                  >
                    {type === "fixed" ? t("fixedLabel") : t("percentLabel")}
                  </button>
                ))}
              </div>
              <input
                type="number"
                value={editForm.makingCharge}
                onChange={(e) => setEditForm({ ...editForm, makingCharge: e.target.value })}
                className="h-11 bg-background border border-border rounded-xl px-3 text-sm"
                placeholder={t("makingChargeField")}
              />
            </div>
            <textarea value={editForm.notes} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
              className="bg-background border border-border rounded-xl px-3 py-2 text-sm resize-none" rows={2} placeholder={t("notes")} />
            <div>
              <p className="text-xs text-muted-foreground font-medium mb-2">{t("photos")}</p>
              <ProductPhotoPicker
                disabled={photoBusy || updateProduct.isPending}
                confirmGallery
                onAccept={(file) => { void handleAcceptProductPhoto(file); }}
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                disabled={updateProduct.isPending}
                className="flex-1 h-12 bg-secondary text-foreground rounded-xl font-semibold disabled:opacity-50"
              >
                {t("cancelEdit")}
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                disabled={updateProduct.isPending}
                className="flex-1 h-12 bg-primary text-primary-foreground rounded-xl font-semibold disabled:opacity-50"
              >
                {updateProduct.isPending ? t("saving") : t("saveChanges")}
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-card border border-border rounded-2xl p-4 mb-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between mb-3">
              <p className="text-sm font-semibold text-foreground shrink-0">{t("barcodes")}</p>
              <div className="flex flex-wrap gap-2 justify-start sm:justify-end w-full sm:max-w-[72%]">
                {!p.barcode && user?.role === "owner" && (
                  <button
                    type="button"
                    onClick={handleAssignBarcode}
                    disabled={assigningBarcode}
                    className="flex items-center justify-center gap-1.5 min-h-10 px-3 py-2 flex-1 min-w-[calc(50%-0.25rem)] sm:flex-none sm:min-w-0 bg-secondary border border-border rounded-xl text-xs font-semibold text-foreground active:scale-95 transition-all disabled:opacity-50"
                  >
                    <ScanBarcode size={13} className="shrink-0" /> <span className="truncate">{assigningBarcode ? t("preparing") : t("assignBarcode")}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handlePrintTag()}
                  disabled={printingTag || isBusy}
                  className="flex items-center justify-center gap-1.5 min-h-10 px-3 py-2 flex-1 min-w-[calc(50%-0.25rem)] sm:flex-none sm:min-w-0 bg-primary/10 border border-primary/30 rounded-xl text-xs font-semibold text-primary active:scale-95 transition-all disabled:opacity-50"
                >
                  {printingTag ? <Loader2 size={13} className="animate-spin shrink-0" /> : <Printer size={13} className="shrink-0" />}
                  <span className="truncate">{t("printTag")}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportJoshSvg}
                  className="flex items-center justify-center gap-1.5 min-h-10 px-3 py-2 flex-1 min-w-[calc(50%-0.25rem)] sm:flex-none sm:min-w-0 bg-secondary border border-border rounded-xl text-xs font-semibold text-foreground active:scale-95 transition-all"
                >
                  <Download size={13} className="shrink-0" />
                  <span className="truncate">{t("exportJoshSvg")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportJoshPdf()}
                  disabled={exportingPdf}
                  className="flex items-center justify-center gap-1.5 min-h-10 px-3 py-2 flex-1 min-w-[calc(50%-0.25rem)] sm:flex-none sm:min-w-0 bg-secondary border border-border rounded-xl text-xs font-semibold text-foreground active:scale-95 transition-all disabled:opacity-50"
                >
                  {exportingPdf ? <Loader2 size={13} className="animate-spin shrink-0" /> : <Download size={13} className="shrink-0" />}
                  <span className="truncate">{t("exportJoshPdf")}</span>
                </button>
              </div>
            </div>
            <div className="mb-3">
              <LabelPrinterControls embedded />
            </div>
            <div className="flex flex-col items-start gap-1 mb-2">
              <LabelTagPreview product={p} lang={lang} showSizeCaption={false} />
              <p className="text-[10px] text-muted-foreground">{t("tagPreviewHint")}</p>
            </div>
            <p className="text-center text-[10px] text-muted-foreground mt-0.5">
              {(() => {
                const ref = productStaffReference(p);
                const displayLine =
                  ref.kind === "display_code" ? ref.primary : ref.kind === "category_code" ? ref.primary : null;
                return displayLine ? (
                  <span className="block font-mono font-semibold text-foreground">{displayLine}</span>
                ) : null;
              })()}
              {t("productBarcodeLabel")}: <span className="font-mono font-medium text-foreground">{p.barcode || "—"}</span>
              <span className="block opacity-70">{t("systemIdFootnote")} · {p.id}</span>
            </p>
          </div>
        )}

        {salesHistory.length > 0 && (
          <div className="bg-card border border-border rounded-2xl p-4 mb-5">
            <p className="text-sm font-semibold text-foreground mb-3">{t("salesHistory")}</p>
            <div className="flex flex-col gap-2">
              {salesHistory.map((row: any) => (
                <button key={`${row.saleId}-${row.pcs}`} onClick={() => navigate(`/sales/${row.saleId}`)}
                  className="flex items-center justify-between p-3 bg-background rounded-xl border border-border text-left active:scale-98">
                  <div>
                    <p className="text-sm font-medium text-foreground">{t("saleRef").replace("{id}", String(row.saleId))}</p>
                    <p className="text-xs text-muted-foreground">{row.saleDate} · {row.pcs} {t("pcs")}</p>
                  </div>
                  <span className="text-sm font-semibold text-primary">₹{Number(row.lineTotal ?? row.totalAmount).toLocaleString("en-IN")}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {p.notes && (
          <div className="bg-card border border-border rounded-2xl p-4 mb-5">
            <p className="text-xs text-muted-foreground mb-1 font-medium">{t("notes")}</p>
            <p className="text-foreground text-sm">{p.notes}</p>
          </div>
        )}
      </div>

      {showDelete && (
        <div className="fixed inset-0 bg-black/60 flex items-end z-50 p-4">
          <motion.div initial={{ y: 100, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="w-full bg-card rounded-3xl p-6 flex flex-col gap-4">
            <h3 className="text-xl font-bold text-foreground text-center">{t("deleteProduct")}</h3>
            <p className="text-muted-foreground text-sm text-center">{t("cannotBeUndone")}</p>
            <button onClick={handleDelete} disabled={deleteProduct.isPending}
              className="w-full h-14 bg-destructive text-white rounded-2xl font-semibold">
              {deleteProduct.isPending ? t("deleting") : t("delete")}
            </button>
            <button onClick={() => setShowDelete(false)} className="w-full h-14 bg-secondary rounded-2xl font-semibold text-foreground">
              {t("cancel")}
            </button>
          </motion.div>
        </div>
      )}
    </div>
  );
}
