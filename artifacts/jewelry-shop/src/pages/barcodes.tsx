import { useState, useMemo } from "react";
import { useLocation } from "wouter";
import { motion } from "framer-motion";
import { ArrowLeft, Barcode as BarcodeIcon, Printer, Search, Package } from "lucide-react";
import { useListProducts, getListProductsQueryKey } from "@workspace/api-client-react";
import { useLang } from "@/contexts/LangContext";
import { ProductQrCode } from "@/components/ProductQrCode";
import { STICKER_PRINT_CONFIG } from "@/lib/stickerPrintConfig";
import { productDisplayName } from "@/lib/itemDisplay";
import { categoryLabel } from "@/lib/categoryLabels";
import { productBarcodeValue } from "@/lib/stickerProduct";
import StickerPrintPreview from "@/components/StickerPrintPreview";
import JoshStickerPrintPreview from "@/components/JoshStickerPrintPreview";

function productQuantity(product: { quantity?: number | string | null }): number {
  const n = parseInt(String(product.quantity ?? 0), 10);
  return Number.isFinite(n) ? n : 0;
}

/** In-stock only — one tag per product regardless of quantity. */
function isAvailableForTagging(product: { quantity?: number | string | null }): boolean {
  return productQuantity(product) > 0;
}

export default function BarcodesPage() {
  const [, navigate] = useLocation();
  const { t, lang } = useLang();
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());
  const [previewProducts, setPreviewProducts] = useState<any[] | null>(null);
  const [previewTitle, setPreviewTitle] = useState("");
  const [joshPreviewProducts, setJoshPreviewProducts] = useState<any[] | null>(null);
  const [joshPreviewTitle, setJoshPreviewTitle] = useState("");

  const { data: allProducts = [], isLoading } = useListProducts(
    {},
    { query: { queryKey: getListProductsQueryKey({}) } },
  );

  const inStockProducts = useMemo(
    () => (allProducts as any[]).filter(isAvailableForTagging),
    [allProducts],
  );

  const products = useMemo(
    () =>
      inStockProducts.filter(
        (p) =>
          !search ||
          p.name.toLowerCase().includes(search.toLowerCase()) ||
          (p.barcode ?? "").toLowerCase().includes(search.toLowerCase()) ||
          String(p.id).includes(search),
      ),
    [inStockProducts, search],
  );

  const allIds = useMemo(() => products.map((p) => p.id as number), [products]);
  const selectedCount = selectedIds.size;

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = () => setSelectedIds(new Set(allIds));
  const clearSelection = () => setSelectedIds(new Set());

  const openPreview = (items: any[], title: string) => {
    setPreviewTitle(title);
    setPreviewProducts(items);
  };

  const handlePrintAll = () => {
    openPreview(inStockProducts, t("printAll"));
  };

  const handlePrintSelected = () => {
    const items = inStockProducts.filter((p) => selectedIds.has(p.id));
    openPreview(items, t("printSelected"));
  };

  const handlePrintOne = (product: any) => {
    openPreview([product], t("printTag"));
  };

  const openJoshPreview = (items: any[], title: string) => {
    setJoshPreviewTitle(title);
    setJoshPreviewProducts(items);
  };

  const handlePrintAllJosh = () => {
    openJoshPreview(inStockProducts, t("printAllJosh"));
  };

  const handlePrintSelectedJosh = () => {
    const items = inStockProducts.filter((p) => selectedIds.has(p.id));
    openJoshPreview(items, t("printSelectedJosh"));
  };

  const handlePrintOneJosh = (product: any) => {
    openJoshPreview([product], t("printJoshTag"));
  };

  return (
    <div className="min-h-screen bg-background pb-28">
      <div className="sticky top-0 z-40 bg-card/95 backdrop-blur-sm border-b border-border px-4 pt-4 pb-3">
        <div className="flex items-center gap-3 mb-3">
          <button
            onClick={() => navigate("/")}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-secondary border border-border active:scale-95 transition-all"
          >
            <ArrowLeft size={18} className="text-foreground" />
            <span className="text-sm font-medium">{t("back")}</span>
          </button>
          <div className="flex-1 min-w-0">
            <h1 className="text-xl font-bold text-foreground flex items-center gap-2 truncate">
              <BarcodeIcon size={20} className="text-primary shrink-0" /> {t("barcodes")}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 mb-3">
          <button
            type="button"
            onClick={handlePrintAll}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold active:scale-95 transition-all"
          >
            <Printer size={14} /> {t("printAll")}
          </button>
          <button
            type="button"
            onClick={handlePrintSelected}
            disabled={selectedCount === 0}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-secondary border border-border text-xs font-semibold disabled:opacity-40 active:scale-95 transition-all"
          >
            <Printer size={14} /> {t("printSelected")}
            {selectedCount > 0 ? ` (${selectedCount})` : ""}
          </button>
          <button
            type="button"
            onClick={handlePrintAllJosh}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-secondary border border-primary/40 text-xs font-semibold active:scale-95 transition-all"
          >
            <Printer size={14} /> {t("printAllJosh")}
          </button>
          <button
            type="button"
            onClick={handlePrintSelectedJosh}
            disabled={selectedCount === 0}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-secondary border border-primary/40 text-xs font-semibold disabled:opacity-40 active:scale-95 transition-all"
          >
            <Printer size={14} /> {t("printSelectedJosh")}
            {selectedCount > 0 ? ` (${selectedCount})` : ""}
          </button>
          <button
            type="button"
            onClick={selectAll}
            disabled={products.length === 0}
            className="px-3 py-2 rounded-xl border border-border bg-card text-xs font-semibold disabled:opacity-40"
          >
            {t("selectAll")}
          </button>
          <button
            type="button"
            onClick={clearSelection}
            disabled={selectedCount === 0}
            className="px-3 py-2 rounded-xl border border-border bg-card text-xs font-semibold disabled:opacity-40"
          >
            {t("clearSelection")}
          </button>
        </div>

        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("searchBarcodePh")}
            className="w-full h-10 bg-background border border-border rounded-xl pl-9 pr-4 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
          />
        </div>
      </div>

      <div className="px-4 pt-4">
        {isLoading ? (
          <div className="flex flex-col gap-3">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-24 rounded-2xl bg-card animate-pulse" />
            ))}
          </div>
        ) : products.length === 0 ? (
          <div className="bg-card border border-border rounded-2xl p-10 text-center">
            <Package size={32} className="text-muted-foreground mx-auto mb-3" />
            <p className="text-foreground font-semibold">{t("noProductsFound")}</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {products.map((product: any, i: number) => {
              const barcode = productBarcodeValue(product);
              const checked = selectedIds.has(product.id);
              return (
                <motion.div
                  key={product.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.03 }}
                  className="bg-card border border-border rounded-2xl p-4"
                >
                  <div className="flex items-start gap-3 mb-3">
                    <label className="flex items-center pt-1 shrink-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelect(product.id)}
                        className="h-4 w-4 rounded border-border accent-primary"
                        aria-label={`${t("selectAll")} ${productDisplayName(product, lang)}`}
                      />
                    </label>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-foreground truncate">
                        {productDisplayName(product, lang)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {categoryLabel(product.category, lang)} · {product.purity} · {product.weight}g
                      </p>
                      <p className="text-xs text-primary font-mono mt-0.5">{barcode}</p>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full mt-1 inline-block ${product.status === "sold" ? "bg-rose-500/15 text-rose-400" : "bg-emerald-500/15 text-emerald-400"}`}
                      >
                        {product.status === "sold" ? t("sold") : t("inStock")} · {t("qtyLabel")}{" "}
                        {product.quantity}
                      </span>
                    </div>
                    <div className="flex flex-col gap-1.5 shrink-0">
                      <button
                        onClick={() => handlePrintOne(product)}
                        className="flex items-center gap-1.5 px-3 py-2 bg-secondary border border-border rounded-xl text-xs font-semibold text-foreground active:scale-95 transition-all"
                      >
                        <Printer size={13} /> {t("printTag")}
                      </button>
                      <button
                        onClick={() => handlePrintOneJosh(product)}
                        className="flex items-center gap-1.5 px-3 py-2 bg-secondary border border-primary/40 rounded-xl text-xs font-semibold text-foreground active:scale-95 transition-all"
                      >
                        <Printer size={13} /> {t("printJoshTag")}
                      </button>
                    </div>
                  </div>
                  <div className="flex justify-center rounded-xl bg-white py-3">
                    <ProductQrCode value={barcode} sizeMm={STICKER_PRINT_CONFIG.qrSizeMm} />
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>

      {previewProducts && (
        <StickerPrintPreview
          open={!!previewProducts}
          onClose={() => setPreviewProducts(null)}
          products={previewProducts}
          lang={lang}
          title={previewTitle}
          printLabel={t("printNow")}
          cancelLabel={t("cancel")}
          pageLabel={(c, total) => t("stickerPageOf").replace("{current}", String(c)).replace("{total}", String(total))}
        />
      )}

      {joshPreviewProducts && (
        <JoshStickerPrintPreview
          open={!!joshPreviewProducts}
          onClose={() => setJoshPreviewProducts(null)}
          products={joshPreviewProducts}
          lang={lang}
          title={joshPreviewTitle}
          printLabel={t("printNow")}
          cancelLabel={t("cancel")}
          tagLabel={(c, total) => t("joshTagOf").replace("{current}", String(c)).replace("{total}", String(total))}
        />
      )}
    </div>
  );
}
