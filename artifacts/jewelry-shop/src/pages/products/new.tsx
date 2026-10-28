import { useState, useRef } from "react";
import { useLocation } from "wouter";
import { ArrowLeft, X } from "lucide-react";
import { useCreateProduct, useUpdateProduct, useAddProductImage } from "@workspace/api-client-react";
import { peekProductsListReturn } from "@/lib/productsListState";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useLang } from "@/contexts/LangContext";
import { ItemTypePicker } from "@/components/ItemTypePicker";
import { ProductCategoryPicker } from "@/components/ProductCategoryPicker";
import { ProductPurityPicker } from "@/components/ProductPurityPicker";
import { validateMetalPurity } from "@/lib/purity";
import { defaultPurityForMetal, parseVariantDrafts, PRICING_METAL_PLUS_MAKING } from "@workspace/jewellery-items";
import type { JewelleryItemType } from "@workspace/jewellery-items";
import { VoiceAwareTextarea } from "@/components/VoiceAwareField";
import {
  uploadProductImage,
  type ProductImageUploadPhase,
} from "@/lib/productImageUpload";
import { revokePreparedPreview } from "@/lib/prepareProductImageUpload";
import { ProductPhotoPicker } from "@/components/ProductPhotoPicker";
import { productImageRejectReason } from "@/lib/productImageAccept";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xs font-bold uppercase tracking-wide text-primary/80">{title}</h2>
      {children}
    </section>
  );
}

type PieceDraft = { weight: string; grossWeight: string; huid: string; barcode: string };

export default function NewProductPage() {
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { t, lang } = useLang();
  const createProduct = useCreateProduct();
  const updateProduct = useUpdateProduct();
  const addImage = useAddProductImage();

  const [name, setName] = useState("");
  const [itemTypeKey, setItemTypeKey] = useState<string | null>(null);
  const [category, setCategory] = useState("");
  const [metalType, setMetalType] = useState<"gold" | "silver">("gold");
  const [grossWeight, setGrossWeight] = useState("");
  const [weight, setWeight] = useState("");
  const [purity, setPurity] = useState("");
  const [makingChargeType, setMakingChargeType] = useState<"fixed" | "percentage">("fixed");
  const [makingCharge, setMakingCharge] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [trackingMode, setTrackingMode] = useState<"labeled" | "quantity" | "design">("labeled");
  /** Multiple individually tagged pieces that share name/category/metal but differ by weight/HUID/barcode. */
  const [multiPieceMode, setMultiPieceMode] = useState(false);
  const [pieces, setPieces] = useState<PieceDraft[]>([
    { weight: "", grossWeight: "", huid: "", barcode: "" },
  ]);
  const [variants, setVariants] = useState<Array<{ color: string; quantity: string; weight: string }>>([
    { color: "", quantity: "1", weight: "" },
  ]);
  const [huid, setHuid] = useState("");
  const [barcode, setBarcode] = useState("");
  const [notes, setNotes] = useState("");
  /** Local files held until the product exists so uploads can be path-bound to that product id. */
  const [pendingPhotos, setPendingPhotos] = useState<Array<{ key: string; file: File; previewUrl: string }>>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadPhase, setUploadPhase] = useState<ProductImageUploadPhase | null>(null);
  const uploadBusyRef = useRef(false);

  const acceptPendingPhoto = (file: File) => {
    if (uploadBusyRef.current) return;
    const reject = productImageRejectReason(file);
    if (reject) {
      toast({ title: reject, variant: "destructive" });
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    setPendingPhotos((prev) => [
      ...prev,
      { key: `${Date.now()}-${file.name}`, file, previewUrl },
    ]);
    toast({ title: t("photoUploaded") });
  };

  const removePendingPhoto = (key: string) => {
    setPendingPhotos((prev) => {
      const target = prev.find((p) => p.key === key);
      if (target) {
        try {
          URL.revokeObjectURL(target.previewUrl);
        } catch {
          /* ignore */
        }
      }
      return prev.filter((p) => p.key !== key);
    });
  };

  const handleMetalChange = (m: "gold" | "silver") => {
    setMetalType(m);
    if (purity) {
      const check = validateMetalPurity(m, purity);
      if (!check.valid) setPurity(defaultPurityForMetal(m));
    }
  };

  const createOneProduct = (payload: Record<string, unknown>) =>
    new Promise<any>((resolve, reject) => {
      createProduct.mutate(
        { data: payload as any },
        { onSuccess: (product) => resolve(product), onError: (err) => reject(err) },
      );
    });

  const attachPendingPhotos = async (productId: number) => {
    for (const pending of pendingPhotos) {
      setUploadPhase("preparing");
      try {
        const { url, prepared } = await uploadProductImage(pending.file, setUploadPhase, {
          productId,
        });
        await new Promise<void>((resolve) => {
          addImage.mutate(
            { id: productId, data: { url } },
            { onSuccess: () => resolve(), onError: () => resolve() },
          );
        });
        revokePreparedPreview(prepared);
      } catch {
        /* continue remaining photos; product already created */
      }
      try {
        URL.revokeObjectURL(pending.previewUrl);
      } catch {
        /* ignore */
      }
    }
    setPendingPhotos([]);
  };

  const handleSubmit = async () => {
    if ((!name.trim() && !itemTypeKey) || !category || !purity) {
      toast({ title: t("fillRequiredFields"), variant: "destructive" });
      return;
    }
    const purityCheck = validateMetalPurity(metalType, purity);
    if (!purityCheck.valid) {
      toast({ title: purityCheck.error ?? t("correctMetalPurity"), variant: "destructive" });
      return;
    }
    const sharedBase = {
      name: name.trim() || undefined,
      item_type_key: itemTypeKey || undefined,
      category: category as any,
      purity: purityCheck.normalized ?? purity,
      notes: notes || undefined,
      metal_type: metalType,
      making_charge: makingCharge ? parseFloat(makingCharge) : undefined,
      making_charge_type: makingChargeType,
    };

    if (trackingMode === "labeled" && multiPieceMode) {
      const prepared = pieces.map((row) => {
        const net = parseFloat(row.weight);
        const gross = row.grossWeight.trim() ? parseFloat(row.grossWeight) : net;
        return { net, gross, huid: row.huid.trim(), barcode: row.barcode.trim() };
      });
      if (prepared.some((row) => !Number.isFinite(row.net) || row.net <= 0)) {
        toast({ title: t("netWeightRequired"), variant: "destructive" });
        return;
      }
      const huidSeen = new Set<string>();
      for (const row of prepared) {
        if (!row.huid) continue;
        const key = row.huid.toLowerCase();
        if (huidSeen.has(key)) {
          toast({ title: t("duplicateHuidInForm"), variant: "destructive" });
          return;
        }
        huidSeen.add(key);
      }
      uploadBusyRef.current = true;
      setUploading(true);
      const createdIds: number[] = [];
      try {
        for (const row of prepared) {
          const product = await createOneProduct({
            ...sharedBase,
            weight: row.net,
            gross_weight: Number.isFinite(row.gross) ? row.gross : row.net,
            quantity: 1,
            huid: row.huid || undefined,
            barcode: row.barcode || undefined,
            tracking_mode: "labeled",
          });
          createdIds.push(product.id);
        }
        // Each piece needs product-bound storage paths, so upload the same pending files per id.
        const sharedPhotos = [...pendingPhotos];
        for (const productId of createdIds) {
          for (const pending of sharedPhotos) {
            setUploadPhase("preparing");
            try {
              const { url, prepared } = await uploadProductImage(pending.file, setUploadPhase, {
                productId,
              });
              await new Promise<void>((resolve) => {
                addImage.mutate(
                  { id: productId, data: { url } },
                  { onSuccess: () => resolve(), onError: () => resolve() },
                );
              });
              revokePreparedPreview(prepared);
            } catch {
              /* continue; pieces already exist */
            }
          }
        }
        for (const pending of sharedPhotos) {
          try {
            URL.revokeObjectURL(pending.previewUrl);
          } catch {
            /* ignore */
          }
        }
        setPendingPhotos([]);
        await queryClient.invalidateQueries({ queryKey: ["/api/products"] });
        await queryClient.refetchQueries({ queryKey: ["/api/products"] });
        toast({ title: t("multiPieceCreated").replace("{count}", String(createdIds.length)) });
        navigate(createdIds[0] != null ? `/products?added=${createdIds[0]}` : "/products");
      } catch (err: any) {
        toast({
          title: err?.response?.data?.error ?? t("failedAddProduct"),
          variant: "destructive",
        });
      } finally {
        uploadBusyRef.current = false;
        setUploading(false);
        setUploadPhase(null);
      }
      return;
    }

    if (!weight) {
      toast({ title: t("fillRequiredFields"), variant: "destructive" });
      return;
    }
    const net = parseFloat(weight);
    if (Number.isNaN(net) || net <= 0) {
      toast({ title: t("netWeightRequired"), variant: "destructive" });
      return;
    }
    const parsedQty = parseInt(quantity, 10);
    if (!Number.isFinite(parsedQty) || parsedQty < 0) {
      toast({ title: t("productQuantityInvalid"), variant: "destructive" });
      return;
    }
    if (huid.trim() && (parsedQty > 1 || trackingMode !== "labeled")) {
      toast({ title: t("huidPieceQuantity"), variant: "destructive" });
      return;
    }
    if (trackingMode === "design") {
      const parsed = parseVariantDrafts(variants.map((row) => ({
        color: row.color,
        quantity: row.quantity,
        weight: row.weight,
      })));
      if (!parsed.ok) {
        toast({ title: parsed.error, variant: "destructive" });
        return;
      }
    }
    const createQuantity = trackingMode === "quantity" ? parsedQty : (huid.trim() ? 1 : 0);
    createProduct.mutate(
      {
        data: {
          ...sharedBase,
          weight: net,
          quantity: createQuantity,
          gross_weight: grossWeight ? parseFloat(grossWeight) : undefined,
          // Designs always use metal + making (same rules as ordinary jewellery).
          ...(trackingMode === "design" ? { pricing_mode: PRICING_METAL_PLUS_MAKING } : {}),
          barcode: barcode.trim() || undefined,
          huid: trackingMode === "labeled" ? (huid.trim() || undefined) : undefined,
          tracking_mode: trackingMode,
          variants: trackingMode === "design"
            ? variants.map((row) => ({
              color: row.color.trim(),
              quantity: parseInt(row.quantity, 10) || 0,
              weight: row.weight.trim() || null,
            }))
            : undefined,
        } as any,
      },
      {
        onSuccess: async (product: any) => {
          uploadBusyRef.current = true;
          setUploading(true);
          try {
            await attachPendingPhotos(product.id);
          } finally {
            uploadBusyRef.current = false;
            setUploading(false);
            setUploadPhase(null);
          }
          if (trackingMode === "labeled" && !huid.trim() && parsedQty > 0) {
            try {
              await new Promise<void>((resolve, reject) => {
                updateProduct.mutate(
                  { id: product.id, data: { quantity: parsedQty, expectedQuantity: 0 } as any },
                  { onSuccess: () => resolve(), onError: (err) => reject(err) },
                );
              });
            } catch (err: any) {
              toast({
                title: err?.response?.data?.error ?? t("failedUpdateProduct"),
                variant: "destructive",
              });
            }
          }
          await queryClient.invalidateQueries({ queryKey: ["/api/products"] });
          await queryClient.refetchQueries({ queryKey: ["/api/products"] });
          toast({
            title: t("productAdded"),
            description: t("productAddedBarcode").replace("{barcode}", product.barcode ?? "…"),
          });
          const createdId = Number(product?.id);
          navigate(Number.isInteger(createdId) && createdId > 0 ? `/products?added=${createdId}` : "/products");
        },
        onError: (err: any) => {
          const msg = err?.response?.data?.error ?? err?.message;
          toast({ title: msg || t("failedAddProduct"), variant: "destructive" });
        },
      },
    );
  };

  const weightRequired = !(trackingMode === "labeled" && multiPieceMode);

  return (
    <div className="mlj-page-canvas pb-28">
      <div className="px-5 pt-12 pb-4">
        <div className="flex items-center gap-3 mb-6">
          <button type="button" onClick={() => navigate(peekProductsListReturn())} className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-card border border-border hover:bg-secondary hover:border-primary/40 transition-all active:scale-95">
            <ArrowLeft size={18} className="text-foreground" />
            <span className="text-foreground text-sm font-medium">{t("back")}</span>
          </button>
          <h1 className="text-xl font-bold text-foreground">{t("addProduct")}</h1>
        </div>

        <div className="flex flex-col gap-6">
          <Section title={t("trackingMode")}>
            <div className="grid grid-cols-1 gap-2">
              {([
                ["labeled", t("trackingLabeled")],
                ["quantity", t("trackingQuantity")],
                ["design", t("trackingDesign")],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setTrackingMode(id);
                    if (id !== "labeled") setMultiPieceMode(false);
                  }}
                  className={`h-11 rounded-xl border text-sm font-medium text-left px-4 ${trackingMode === id ? "bg-primary/20 border-primary text-primary" : "bg-card border-border text-muted-foreground"}`}
                >
                  {label}
                </button>
              ))}
            </div>
            {trackingMode === "labeled" ? (
              <button
                type="button"
                onClick={() => setMultiPieceMode((v) => !v)}
                className={`h-11 rounded-xl border text-sm font-medium text-left px-4 ${multiPieceMode ? "bg-primary/20 border-primary text-primary" : "bg-card border-border text-muted-foreground"}`}
                data-testid="product-multi-piece-toggle"
              >
                {t("multiPieceToggle")}
              </button>
            ) : null}
            {trackingMode === "labeled" && multiPieceMode ? (
              <p className="text-xs text-muted-foreground">{t("multiPieceHint")}</p>
            ) : null}
            {trackingMode === "design" ? (
              <div className="flex flex-col gap-3">
                {variants.map((row, index) => (
                  <div key={index} className="grid grid-cols-2 gap-2">
                    <input
                      value={row.color}
                      onChange={(e) => setVariants((prev) => prev.map((item, i) => i === index ? { ...item, color: e.target.value } : item))}
                      placeholder={t("variantColour")}
                      className="h-12 bg-card border border-border rounded-xl px-3 text-foreground"
                    />
                    <input
                      type="number"
                      min={0}
                      value={row.quantity}
                      onChange={(e) => setVariants((prev) => prev.map((item, i) => i === index ? { ...item, quantity: e.target.value } : item))}
                      placeholder={t("quantity")}
                      className="h-12 bg-card border border-border rounded-xl px-3 text-foreground"
                    />
                    <input
                      value={row.weight}
                      onChange={(e) => setVariants((prev) => prev.map((item, i) => i === index ? { ...item, weight: e.target.value } : item))}
                      placeholder={t("variantWeightOptional")}
                      className="col-span-2 h-12 bg-card border border-border rounded-xl px-3 text-foreground"
                    />
                    {variants.length > 1 ? (
                      <button type="button" className="col-span-2 text-xs text-muted-foreground text-left" onClick={() => setVariants((prev) => prev.filter((_, i) => i !== index))}>
                        {t("removeColour")}
                      </button>
                    ) : null}
                  </div>
                ))}
                <button
                  type="button"
                  className="h-11 rounded-xl border border-border text-sm"
                  onClick={() => setVariants((prev) => [...prev, { color: "", quantity: "1", weight: "" }])}
                >
                  {t("addColour")}
                </button>
              </div>
            ) : null}
          </Section>

          <Section title={t("sectionInventory")}>
            {trackingMode === "labeled" && multiPieceMode ? (
              <div className="flex flex-col gap-3">
                {pieces.map((row, index) => (
                  <div key={index} className="rounded-xl border border-border p-3 flex flex-col gap-2" data-testid={`product-piece-row-${index}`}>
                    <p className="text-xs font-semibold text-muted-foreground">{t("pieceLabel").replace("{n}", String(index + 1))}</p>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        value={row.grossWeight}
                        onChange={(e) => setPieces((prev) => prev.map((item, i) => i === index ? { ...item, grossWeight: e.target.value } : item))}
                        placeholder={t("grossWtField")}
                        className="h-11 bg-card border border-border rounded-xl px-3 text-foreground"
                      />
                      <input
                        type="number"
                        value={row.weight}
                        onChange={(e) => setPieces((prev) => prev.map((item, i) => i === index ? { ...item, weight: e.target.value } : item))}
                        placeholder={`${t("netWtField")} *`}
                        className="h-11 bg-card border border-border rounded-xl px-3 text-foreground"
                      />
                      <input
                        value={row.huid}
                        onChange={(e) => setPieces((prev) => prev.map((item, i) => i === index ? { ...item, huid: e.target.value } : item))}
                        placeholder={t("huidFieldPlaceholder")}
                        className="h-11 bg-card border border-border rounded-xl px-3 text-foreground font-mono text-sm"
                      />
                      <input
                        value={row.barcode}
                        onChange={(e) => setPieces((prev) => prev.map((item, i) => i === index ? { ...item, barcode: e.target.value } : item))}
                        placeholder={t("autoBarcodePh")}
                        className="h-11 bg-card border border-border rounded-xl px-3 text-foreground font-mono text-sm"
                      />
                    </div>
                    {pieces.length > 1 ? (
                      <button type="button" className="text-xs text-muted-foreground text-left" onClick={() => setPieces((prev) => prev.filter((_, i) => i !== index))}>
                        {t("removePiece")}
                      </button>
                    ) : null}
                  </div>
                ))}
                <button
                  type="button"
                  className="h-11 rounded-xl border border-border text-sm"
                  onClick={() => setPieces((prev) => [...prev, { weight: "", grossWeight: "", huid: "", barcode: "" }])}
                >
                  {t("addPiece")}
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3">
                  {trackingMode !== "design" ? (
                  <div>
                    <label className="block text-sm text-muted-foreground mb-2 font-medium">{t("quantity")}</label>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      value={huid.trim() ? "1" : quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      disabled={Boolean(huid.trim())}
                      data-testid="product-create-quantity"
                      className="w-full h-12 bg-card border border-border rounded-xl px-4 text-foreground focus:outline-none focus:border-primary disabled:opacity-70"
                    />
                  </div>
                  ) : null}
                  {trackingMode === "labeled" ? (
                  <div>
                    <label className="block text-sm text-muted-foreground mb-2 font-medium">{t("huidField")}</label>
                    <input
                      value={huid}
                      onChange={(e) => setHuid(e.target.value)}
                      placeholder={t("huidFieldPlaceholder")}
                      autoComplete="off"
                      data-testid="product-create-huid"
                      className="w-full h-12 bg-card border border-border rounded-xl px-4 text-foreground font-mono text-sm focus:outline-none focus:border-primary"
                    />
                  </div>
                  ) : null}
                </div>
                <p className="text-xs text-muted-foreground">
                  {trackingMode === "design"
                    ? t("trackingDesignHint")
                    : trackingMode === "quantity"
                      ? t("trackingQuantityHint")
                      : huid.trim()
                        ? t("huidPieceQuantity")
                        : t("productMasterQtyZeroHint")}
                </p>
              </>
            )}
          </Section>

          <Section title={t("sectionItem")}>
            <div>
              <label className="block text-sm text-muted-foreground mb-2 font-medium">{t("category")}</label>
              <ProductCategoryPicker value={category} onChange={setCategory} lang={lang} />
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
          </Section>

          <Section title={t("sectionMetal")}>
            <div className="flex gap-2">
              {(["gold", "silver"] as const).map((m) => (
                <button key={m} onClick={() => handleMetalChange(m)}
                  className={`flex-1 h-12 rounded-xl border text-sm font-semibold transition-all active:scale-95 ${metalType === m ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border text-muted-foreground"}`}>
                  {m === "gold" ? t("gold") : t("silver")}
                </button>
              ))}
            </div>
          </Section>

          <Section title={t("sectionPurity")}>
            <ProductPurityPicker
              metalType={metalType}
              purity={purity}
              onPurityChange={setPurity}
              t={t}
            />
          </Section>

          {weightRequired ? (
            <Section title={t("sectionWeight")}>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm text-muted-foreground mb-2 font-medium">{t("grossWtField")} *</label>
                  <input type="number" value={grossWeight} onChange={(e) => setGrossWeight(e.target.value)} placeholder="0.000"
                    className="w-full h-12 bg-card border border-border rounded-xl px-4 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
                </div>
                <div>
                  <label className="block text-sm text-muted-foreground mb-2 font-medium">{t("netWtField")} *</label>
                  <input type="number" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="0.000"
                    className="w-full h-12 bg-card border border-border rounded-xl px-4 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
                </div>
              </div>
            </Section>
          ) : null}

          <Section title={t("sectionPricing")}>
            {trackingMode === "design" ? (
              <p className="text-xs text-muted-foreground">{t("designMetalMakingHint")}</p>
            ) : null}
            <div className="flex gap-2 mb-2">
              {(["fixed", "percentage"] as const).map((type) => (
                <button key={type} onClick={() => setMakingChargeType(type)}
                  className={`flex-1 h-10 rounded-xl border text-sm font-semibold transition-all active:scale-95 ${makingChargeType === type ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border text-muted-foreground"}`}>
                  {type === "fixed" ? t("fixedLabel") : t("percentLabel")}
                </button>
              ))}
            </div>
            <input type="number" value={makingCharge} onChange={(e) => setMakingCharge(e.target.value)}
              placeholder={makingChargeType === "fixed" ? "e.g. 5000" : "e.g. 10"}
              className="w-full h-12 bg-card border border-border rounded-xl px-4 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
          </Section>

          {!(trackingMode === "labeled" && multiPieceMode) ? (
            <Section title={t("barcodes")}>
              <div>
                <label className="block text-sm text-muted-foreground mb-2 font-medium">{t("barcodes")}</label>
                <input value={barcode} onChange={(e) => setBarcode(e.target.value)} placeholder={t("autoBarcodePh")} data-voice="off"
                  className="w-full h-12 bg-card border border-border rounded-xl px-4 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary font-mono text-sm" />
              </div>
              <p className="text-xs text-muted-foreground mt-2">{t("autoBarcodePh")}</p>
            </Section>
          ) : null}

          <div>
            <label className="block text-sm text-muted-foreground mb-2 font-medium">{t("notes")}</label>
            <VoiceAwareTextarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("notes")} rows={2}
              className="w-full bg-card border border-border rounded-xl px-4 py-3 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary resize-none" />
          </div>

          <div>
            <label className="block text-sm text-muted-foreground mb-2 font-medium">{t("photos")}</label>
            <ProductPhotoPicker disabled={uploading} onAccept={acceptPendingPhoto} />
            {uploading && (
              <p className="text-xs text-muted-foreground mt-2">
                {uploadPhase === "preparing" ? `${t("uploading")} (${t("photoOptimizing")})` : t("uploading")}
              </p>
            )}
            {pendingPhotos.length > 0 && (
              <div className="flex gap-2 mt-3 flex-wrap">
                {pendingPhotos.map((photo) => (
                  <div key={photo.key} className="relative w-16 h-16">
                    <img src={photo.previewUrl} alt="" className="w-full h-full object-cover rounded-xl" />
                    <button
                      type="button"
                      onClick={() => removePendingPhoto(photo.key)}
                      className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-destructive rounded-full flex items-center justify-center"
                    >
                      <X size={10} className="text-white" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            onClick={handleSubmit}
            disabled={createProduct.isPending || uploading || (!name && !itemTypeKey) || !category || !purity || (weightRequired && !weight)}
            className="w-full h-14 bg-primary text-primary-foreground rounded-2xl text-lg font-semibold disabled:opacity-40 active:scale-95 transition-all"
          >
            {createProduct.isPending || uploading ? t("saving") : t("saveProduct")}
          </button>
        </div>
      </div>
    </div>
  );
}
