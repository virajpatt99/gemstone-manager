import { useState } from "react";
import { useLocation } from "wouter";
import { motion } from "framer-motion";
import { ArrowLeft, Link, Gem, Star, Circle, CircleDot, Layers, Upload, X } from "lucide-react";
import { useCreateProduct, useAddProductImage, getListProductsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useLang } from "@/contexts/LangContext";

const CATEGORIES = [
  { id: "chains", label: "Chains", Icon: Link },
  { id: "earrings", label: "Earrings", Icon: Gem },
  { id: "pendants", label: "Pendants", Icon: Star },
  { id: "rings", label: "Rings", Icon: Circle },
  { id: "bangles", label: "Bangles", Icon: CircleDot },
  { id: "necklaces", label: "Necklaces", Icon: Layers },
];

const DEFAULT_PURITIES = ["24K", "22K", "20K", "18K", "14K", "10K", "Silver 925"];

export default function NewProductPage() {
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { t } = useLang();
  const createProduct = useCreateProduct();
  const addImage = useAddProductImage();

  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [metalType, setMetalType] = useState<"gold" | "silver">("gold");
  const [grossWeight, setGrossWeight] = useState("");
  const [weight, setWeight] = useState("");
  const [purity, setPurity] = useState("");
  const [purityWarning, setPurityWarning] = useState("");
  const [customPurities, setCustomPurities] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem("customPurities") || "[]"); } catch { return []; }
  });
  const [showPurityEditor, setShowPurityEditor] = useState(false);
  const [newPurityInput, setNewPurityInput] = useState("");
  const allPurities = [...DEFAULT_PURITIES, ...customPurities];

  const addCustomPurity = () => {
    const val = newPurityInput.trim().toUpperCase();
    if (!val || allPurities.includes(val)) { setNewPurityInput(""); return; }
    const updated = [...customPurities, val];
    setCustomPurities(updated);
    localStorage.setItem("customPurities", JSON.stringify(updated));
    setNewPurityInput("");
  };

  const removeCustomPurity = (p: string) => {
    const updated = customPurities.filter((x) => x !== p);
    setCustomPurities(updated);
    localStorage.setItem("customPurities", JSON.stringify(updated));
    if (purity === p) { setPurity(""); setPurityWarning(""); }
  };
  const [makingChargeType, setMakingChargeType] = useState<"fixed" | "percentage">("fixed");
  const [makingCharge, setMakingCharge] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [notes, setNotes] = useState("");
  const [uploadedImages, setUploadedImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/upload/image", {
        method: "POST",
        credentials: "include",
        body: formData,
      });
      if (!res.ok) throw new Error("Upload failed");
      const { url } = await res.json();
      setUploadedImages((prev) => [...prev, url]);
      toast({ title: "Photo uploaded" });
    } catch {
      toast({ title: "Photo upload failed — check file size and format", variant: "destructive" });
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const checkPurityMismatch = (metal: string, p: string) => {
    const isGoldPurity = ["24K", "22K", "20K", "18K", "14K", "10K"].includes(p);
    const isSilverPurity = p === "Silver 925";
    if (metal === "gold" && isSilverPurity) return "⚠️ Purity mismatch: Silver 925 is not a gold purity";
    if (metal === "silver" && isGoldPurity) return `⚠️ Purity mismatch: ${p} is a gold purity, not silver`;
    return "";
  };

  const handleMetalChange = (m: "gold" | "silver") => {
    setMetalType(m);
    if (purity) setPurityWarning(checkPurityMismatch(m, purity));
  };

  const handlePurityChange = (p: string) => {
    setPurity(p);
    setPurityWarning(checkPurityMismatch(metalType, p));
  };

  const handleSubmit = async () => {
    if (!name || !category || !weight || !purity) {
      toast({ title: "Please fill all required fields", variant: "destructive" });
      return;
    }
    if (purityWarning) {
      toast({ title: purityWarning, description: "Please correct the metal type or purity before saving.", variant: "destructive" });
      return;
    }
    createProduct.mutate(
      {
        data: {
          name, category: category as any,
          weight: parseFloat(weight),
          purity, quantity: parseInt(quantity),
          notes: notes || undefined,
          metal_type: metalType,
          gross_weight: grossWeight ? parseFloat(grossWeight) : undefined,
          making_charge: makingCharge ? parseFloat(makingCharge) : undefined,
          making_charge_type: makingChargeType,
        } as any,
      },
      {
        onSuccess: async (product: any) => {
          for (const url of uploadedImages) {
            await new Promise<void>((res) => {
              addImage.mutate({ id: product.id, data: { url } }, { onSuccess: () => res(), onError: () => res() });
            });
          }
          queryClient.invalidateQueries({ queryKey: getListProductsQueryKey() });
          toast({ title: "Product added", description: `Barcode: ${product.barcode ?? "generating..."}` });
          navigate("/products");
        },
        onError: () => toast({ title: "Failed to add product", variant: "destructive" }),
      }
    );
  };

  return (
    <div className="min-h-screen bg-background pb-28">
      <div className="px-5 pt-12 pb-4">
        <div className="flex items-center gap-3 mb-6">
          <button onClick={() => navigate("/products")} className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-card border border-border hover:bg-secondary hover:border-primary/40 transition-all active:scale-95">
            <ArrowLeft size={18} className="text-foreground" />
            <span className="text-foreground text-sm font-medium">{t("back")}</span>
          </button>
          <h1 className="text-xl font-bold text-foreground">{t("addProduct")}</h1>
          
        </div>

        <div className="flex flex-col gap-5">
          <div>
            <label className="block text-sm text-muted-foreground mb-2 font-medium">{t("category")}</label>
            <div className="grid grid-cols-3 gap-2">
              {CATEGORIES.map(({ id, label, Icon }) => (
                <button key={id} onClick={() => setCategory(id)}
                  className={`flex flex-col items-center gap-1.5 py-4 rounded-2xl border transition-all active:scale-90 ${category === id ? "bg-primary/20 border-primary text-primary" : "bg-card border-border text-muted-foreground"}`}>
                  <Icon size={24} />
                  <span className="text-xs font-medium">{label}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm text-muted-foreground mb-2 font-medium">{t("productName")} *</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("productName")}
              className="w-full h-12 bg-card border border-border rounded-xl px-4 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
          </div>

          <div>
            <label className="block text-sm text-muted-foreground mb-2 font-medium">Metal Type *</label>
            <div className="flex gap-2">
              {(["gold", "silver"] as const).map((m) => (
                <button key={m} onClick={() => handleMetalChange(m)}
                  className={`flex-1 h-12 rounded-xl border text-sm font-semibold transition-all active:scale-95 ${metalType === m ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border text-muted-foreground"}`}>
                  {m === "gold" ? "🥇 Gold" : "⚪ Silver"}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm text-muted-foreground mb-2 font-medium">Gross Weight (g) *</label>
              <input type="number" value={grossWeight} onChange={(e) => setGrossWeight(e.target.value)} placeholder="0.000"
                className="w-full h-12 bg-card border border-border rounded-xl px-4 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
            </div>
            <div>
              <label className="block text-sm text-muted-foreground mb-2 font-medium">Net Weight (g) *</label>
              <input type="number" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="0.000"
                className="w-full h-12 bg-card border border-border rounded-xl px-4 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-sm text-muted-foreground font-medium">{t("purity")} *</label>
              <button type="button" onClick={() => setShowPurityEditor((v) => !v)}
                className="text-xs text-primary font-semibold bg-primary/10 border border-primary/25 px-2.5 py-1 rounded-lg active:scale-95 transition-all">
                {showPurityEditor ? "Done" : "✏️ Edit Purities"}
              </button>
            </div>
            {showPurityEditor && (
              <div className="mb-3 p-3 bg-card border border-border rounded-xl flex flex-col gap-2">
                <p className="text-xs text-muted-foreground font-medium">Custom Purities</p>
                <div className="flex flex-wrap gap-1.5">
                  {customPurities.map((p) => (
                    <div key={p} className="flex items-center gap-1 bg-primary/10 border border-primary/30 rounded-lg px-2 py-1">
                      <span className="text-xs text-primary font-semibold">{p}</span>
                      <button onClick={() => removeCustomPurity(p)} className="text-rose-400 hover:text-rose-300 ml-1">
                        <X size={11} />
                      </button>
                    </div>
                  ))}
                  {customPurities.length === 0 && <p className="text-xs text-muted-foreground">No custom purities yet</p>}
                </div>
                <div className="flex gap-2">
                  <input value={newPurityInput} onChange={(e) => setNewPurityInput(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && addCustomPurity()}
                    placeholder="e.g. 916, 750, 999…" maxLength={12}
                    className="flex-1 h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground focus:outline-none focus:border-primary" />
                  <button onClick={addCustomPurity}
                    className="h-9 px-3 bg-primary text-primary-foreground rounded-lg text-sm font-semibold active:scale-95 transition-all">
                    Add
                  </button>
                </div>
              </div>
            )}
            <div className="flex gap-2 flex-wrap">
              {allPurities.map((p) => {
                const isMismatch = purity === p && !!purityWarning;
                const isCustom = customPurities.includes(p);
                return (
                  <button key={p} onClick={() => handlePurityChange(p)}
                    className={`px-4 py-2.5 rounded-xl border text-sm font-medium transition-all active:scale-90 ${purity === p ? isMismatch ? "bg-rose-500/20 text-rose-400 border-rose-500/60" : "bg-primary text-primary-foreground border-primary" : isCustom ? "bg-violet-500/10 border-violet-500/30 text-violet-300" : "bg-card border-border text-muted-foreground"}`}>
                    {p}
                  </button>
                );
              })}
            </div>
            {purityWarning && (
              <div className="flex items-center gap-2 mt-1.5 px-3 py-2 bg-rose-500/10 border border-rose-500/30 rounded-xl">
                <span className="text-rose-400 text-xs font-semibold">{purityWarning}</span>
              </div>
            )}
          </div>

          <div>
            <label className="block text-sm text-muted-foreground mb-2 font-medium">Making Charge</label>
            <div className="flex gap-2 mb-2">
              {(["fixed", "percentage"] as const).map((type) => (
                <button key={type} onClick={() => setMakingChargeType(type)}
                  className={`flex-1 h-10 rounded-xl border text-sm font-semibold transition-all active:scale-95 ${makingChargeType === type ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border text-muted-foreground"}`}>
                  {type === "fixed" ? "₹ Fixed" : "% Percentage"}
                </button>
              ))}
            </div>
            <input type="number" value={makingCharge} onChange={(e) => setMakingCharge(e.target.value)}
              placeholder={makingChargeType === "fixed" ? "e.g. 5000" : "e.g. 10"}
              className="w-full h-12 bg-card border border-border rounded-xl px-4 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm text-muted-foreground mb-2 font-medium">{t("quantity")} *</label>
              <input type="number" value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="1"
                className="w-full h-12 bg-card border border-border rounded-xl px-4 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
            </div>
          </div>

          <div>
            <label className="block text-sm text-muted-foreground mb-2 font-medium">{t("notes")}</label>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("notes")} rows={2}
              className="w-full bg-card border border-border rounded-xl px-4 py-3 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary resize-none" />
          </div>

          <div>
            <label className="block text-sm text-muted-foreground mb-2 font-medium">{t("photos")}</label>
            <label className="flex flex-col items-center gap-2 p-6 bg-card border-2 border-dashed border-border rounded-2xl cursor-pointer hover:border-primary/50 transition-colors">
              <Upload size={24} className="text-muted-foreground" />
              <span className="text-sm text-muted-foreground">{uploading ? t("uploading") : t("tapToAddPhoto")}</span>
              <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} disabled={uploading} />
            </label>
            {uploadedImages.length > 0 && (
              <div className="flex gap-2 mt-3 flex-wrap">
                {uploadedImages.map((url, i) => (
                  <div key={i} className="relative w-16 h-16">
                    <img src={url} alt="" className="w-full h-full object-cover rounded-xl" />
                    <button onClick={() => setUploadedImages((prev) => prev.filter((_, j) => j !== i))}
                      className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-destructive rounded-full flex items-center justify-center">
                      <X size={10} className="text-white" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button onClick={handleSubmit} disabled={createProduct.isPending || !name || !category || !weight || !purity}
            className="w-full h-14 bg-primary text-primary-foreground rounded-2xl text-lg font-semibold disabled:opacity-40 active:scale-95 transition-all">
            {createProduct.isPending ? t("saving") : t("saveProduct")}
          </button>
        </div>
      </div>
    </div>
  );
}
