import { useState } from "react";
import { useLocation } from "wouter";
import { motion } from "framer-motion";
import { ArrowLeft, Trash2, Link, Gem, Star, Circle, CircleDot, Layers, Package, ChevronLeft, ChevronRight, Printer } from "lucide-react";
import { useGetProduct, useDeleteProduct, getListProductsQueryKey, getGetProductQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { useLang } from "@/contexts/LangContext";
import Barcode from "react-barcode";

const CATEGORY_ICONS: Record<string, any> = {
  chains: Link, earrings: Gem, pendants: Star, rings: Circle, bangles: CircleDot, necklaces: Layers,
};

export default function ProductDetailPage({ id }: { id: number }) {
  const [, navigate] = useLocation();
  const { user } = useAuth();
  const { t } = useLang();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const deleteProduct = useDeleteProduct();
  const [imgIndex, setImgIndex] = useState(0);
  const [showDelete, setShowDelete] = useState(false);

  const { data: product, isLoading } = useGetProduct(id, { query: { enabled: !!id, queryKey: getGetProductQueryKey(id) } });

  const Icon = CATEGORY_ICONS[(product as any)?.category] || Package;
  const images = (product as any)?.images ?? [];

  const handleDelete = () => {
    deleteProduct.mutate(
      { id },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListProductsQueryKey() });
          toast({ title: "Product deleted" });
          navigate("/products");
        },
        onError: () => toast({ title: "Failed to delete", variant: "destructive" }),
      }
    );
  };

  const handlePrintTag = () => {
    const p = product as any;
    const barcode = p.barcode || `MLJ${String(p.id).padStart(8, "0")}`;
    const win = window.open("", "_blank");
    if (!win) return;
    win.document.write(`
      <html><head><title>Tag - ${p.name}</title>
      <style>
        body { font-family: sans-serif; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; background: #fff; }
        .tag { border: 2px solid #000; border-radius: 8px; padding: 14px 18px; text-align: center; width: 180px; }
        .shop { font-size: 9px; font-weight: bold; letter-spacing: 0.5px; text-transform: uppercase; margin-bottom: 6px; }
        .name { font-size: 13px; font-weight: bold; margin-bottom: 2px; }
        .info { font-size: 10px; color: #555; margin-bottom: 6px; }
        svg { display: block; margin: 0 auto; }
        .code { font-size: 9px; color: #888; margin-top: 4px; letter-spacing: 1px; font-family: monospace; }
        @media print { body { min-height: unset; } }
      </style>
      </head><body>
      <div class="tag">
        <div class="shop">Mavji Laxman Jewellers</div>
        <div class="name">${p.name}</div>
        <div class="info">${p.category} · ${p.purity} · ${p.weight}g${p.metal_type ? " · " + p.metal_type : ""}</div>
        <svg xmlns="http://www.w3.org/2000/svg" width="160" height="60" id="bc"></svg>
        <div class="code">${barcode}</div>
      </div>
      <script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js"></script>
      <script>
        JsBarcode("#bc", "${barcode}", { format: "CODE128", width: 1.5, height: 45, displayValue: false });
        window.onload = function() { window.print(); };
      </script>
      </body></html>
    `);
    win.document.close();
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background">
        <div className="aspect-square bg-card animate-pulse" />
        <div className="p-5 flex flex-col gap-3">
          <div className="h-6 w-48 bg-card rounded-xl animate-pulse" />
          <div className="h-4 w-32 bg-card rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (!product) return null;
  const p = product as any;
  const barcode = p.barcode || `MLJ${String(p.id).padStart(8, "0")}`;

  return (
    <div className="min-h-screen bg-background pb-28">
      <div className="relative">
        <div className="aspect-square bg-secondary overflow-hidden relative">
          {images.length > 0 ? (
            <>
              <motion.img key={imgIndex} initial={{ opacity: 0 }} animate={{ opacity: 1 }} src={images[imgIndex].url} alt={p.name} className="w-full h-full object-cover" />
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
            <button onClick={() => setShowDelete(true)} className="w-10 h-10 bg-black/40 backdrop-blur-sm rounded-xl flex items-center justify-center">
              <Trash2 size={18} className="text-red-400" />
            </button>
          )}
          
        </div>
      </div>

      <div className="px-5 pt-5">
        <div className="flex items-start justify-between mb-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground">{p.name}</h1>
            <p className="text-muted-foreground text-sm capitalize mt-0.5">{p.category}</p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <span className="text-primary font-bold text-lg">{p.purity}</span>
            {p.metal_type && <span className="text-xs text-muted-foreground capitalize">{p.metal_type === "gold" ? "🥇 Gold" : "⚪ Silver"}</span>}
            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${p.status === "sold" ? "bg-rose-500/15 text-rose-400" : "bg-emerald-500/15 text-emerald-400"}`}>
              {p.status === "sold" ? "Sold" : "In Stock"}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 mb-5">
          <div className="bg-card border border-border rounded-2xl p-4 text-center">
            <p className="text-xl font-bold text-foreground">{p.quantity}</p>
            <p className="text-xs text-muted-foreground mt-1">{t("inStock")}</p>
          </div>
          <div className="bg-card border border-border rounded-2xl p-4 text-center">
            <p className="text-lg font-bold text-foreground">{p.gross_weight ?? p.weight}g</p>
            <p className="text-xs text-muted-foreground mt-1">Gross Wt</p>
          </div>
          <div className="bg-card border border-border rounded-2xl p-4 text-center">
            <p className="text-lg font-bold text-foreground">{p.weight}g</p>
            <p className="text-xs text-muted-foreground mt-1">Net Wt</p>
          </div>
        </div>

        {(p.making_charge && parseFloat(p.making_charge) > 0) && (
          <div className="bg-card border border-border rounded-2xl p-4 mb-4 flex justify-between items-center">
            <div>
              <p className="text-xs text-muted-foreground font-medium">Making Charge</p>
              <p className="text-foreground font-semibold text-lg">
                {p.making_charge_type === "percentage" ? `${p.making_charge}%` : `₹${Number(p.making_charge).toLocaleString("en-IN")}`}
              </p>
            </div>
            <span className="text-xs bg-secondary text-muted-foreground px-2 py-1 rounded-lg capitalize">{p.making_charge_type || "fixed"}</span>
          </div>
        )}

        <div className="bg-card border border-border rounded-2xl p-4 mb-5">
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm font-semibold text-foreground">Barcode Tag</p>
            <button onClick={handlePrintTag}
              className="flex items-center gap-1.5 px-3 py-2 bg-primary/10 border border-primary/30 rounded-xl text-xs font-semibold text-primary active:scale-95 transition-all">
              <Printer size={13} /> Print Tag
            </button>
          </div>
          <div className="flex justify-center bg-white rounded-xl py-2 overflow-hidden mb-2">
            <Barcode value={barcode} width={1.3} height={50} fontSize={11} displayValue={true} />
          </div>
          <p className="text-center text-xs text-muted-foreground font-mono">{barcode}</p>
          <p className="text-center text-[10px] text-muted-foreground mt-0.5">Product ID: #{p.id}</p>
        </div>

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
