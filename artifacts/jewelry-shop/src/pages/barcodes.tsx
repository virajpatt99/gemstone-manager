import { useState, useMemo } from "react";
import { useLocation } from "wouter";
import { motion } from "framer-motion";
import { ArrowLeft, Barcode as BarcodeIcon, Loader2, Printer, Search, Package, Download } from "lucide-react";
import { useListProducts, getListProductsQueryKey } from "@workspace/api-client-react";
import { useLang } from "@/contexts/LangContext";
import { VoiceAwareInput } from "@/components/VoiceAwareField";
import { useLabelPrinter } from "@/contexts/LabelPrinterContext";
import { LabelPrinterControls } from "@/components/LabelPrinterControls";
import { LabelTagPreview } from "@/components/LabelTagPreview";
import { productDisplayName } from "@/lib/itemDisplay";
import { categoryLabel } from "@/lib/categoryLabels";
import { downloadLabelTagSvg } from "@/lib/labelTagExportSvg";
import { productBarcodeValue } from "@/lib/stickerProduct";
import { isAvailableHuidPiece, isNonHuidProduct, isSoldHuidPiece, productHuid } from "@/lib/huidInventory";
import { downloadWePrintLabelsCsv } from "@/lib/wePrintLabelsCsvExport";
import StickerPrintPreview from "@/components/StickerPrintPreview";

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
  const { printTags, isBusy } = useLabelPrinter();
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());
  const [sheetPreviewProducts, setSheetPreviewProducts] = useState<any[] | null>(null);
  const [sheetPreviewTitle, setSheetPreviewTitle] = useState("");
  const [printingId, setPrintingId] = useState<number | null>(null);
  const [printingSelected, setPrintingSelected] = useState(false);
  const [listView, setListView] = useState<"huid" | "plain" | "sold">("huid");
  const [previewProduct, setPreviewProduct] = useState<any | null>(null);

  const { data: allProducts = [], isLoading } = useListProducts(
    {},
    { query: { queryKey: getListProductsQueryKey({}) } },
  );

  const inStockProducts = useMemo(
    () => (allProducts as any[]).filter(isAvailableForTagging),
    [allProducts],
  );

  const listedProducts = useMemo(() => {
    const rows = allProducts as any[];
    if (listView === "sold") return rows.filter(isSoldHuidPiece);
    if (listView === "huid") return rows.filter(isAvailableHuidPiece);
    return rows.filter((p) => isNonHuidProduct(p) && isAvailableForTagging(p));
  }, [allProducts, listView]);

  const products = useMemo(
    () =>
      listedProducts.filter(
        (p) =>
          !search ||
          p.name.toLowerCase().includes(search.toLowerCase()) ||
          (p.barcode ?? "").toLowerCase().includes(search.toLowerCase()) ||
          productHuid(p).toLowerCase().includes(search.toLowerCase()) ||
          String(p.id).includes(search),
      ),
    [listedProducts, search],
  );

  const allIds = useMemo(() => products.map((p) => p.id as number), [products]);
  const selectedCount = selectedIds.size;
  const selectedInStock = useMemo(
    () => products.filter((p) => selectedIds.has(p.id)),
    [products, selectedIds],
  );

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

  /** A4 sheet printing — opens browser print preview (Print All / Print Selected). */
  const openSheetPreview = (items: any[], title: string) => {
    setSheetPreviewTitle(title);
    setSheetPreviewProducts(items);
  };

  const handlePrintAllSheets = () => {
    openSheetPreview(inStockProducts, t("printAll"));
  };

  const handlePrintSelectedSheets = () => {
    openSheetPreview(selectedInStock, t("printSelected"));
  };

  /** Direct physical roll tag — lpapi-ble, no browser print. */
  const handlePrintTags = async (items: any[]) => {
    if (!items.length) return;
    const singleId = items.length === 1 ? items[0].id : null;
    if (singleId != null) setPrintingId(singleId);
    else setPrintingSelected(true);
    try {
      await printTags(items, lang);
    } finally {
      setPrintingId(null);
      setPrintingSelected(false);
    }
  };

  const handlePrintOneTag = (product: any) => {
    void handlePrintTags([product]);
  };

  const handlePrintSelectedTags = () => {
    void handlePrintTags(selectedInStock);
  };

  const handleExportJoshLabel = (product: any) => {
    downloadLabelTagSvg(product, lang);
  };

  const handleExportSelectedWePrintCsv = () => {
    downloadWePrintLabelsCsv(selectedInStock, lang);
  };

  return (
    <div className="mlj-page-canvas">
      <div className="sticky top-0 z-40 bg-card/95 backdrop-blur-sm border-b border-border px-4 pt-4 pb-3 md:px-8">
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

        <div className="mb-3 rounded-xl border border-border bg-card/80 p-3 space-y-3">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            {t("tagPrintSection")}
          </p>
          <LabelPrinterControls embedded />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handlePrintSelectedTags}
              disabled={selectedCount === 0 || isBusy || printingSelected}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold disabled:opacity-40 active:scale-95 transition-all"
            >
              {printingSelected ? <Loader2 size={14} className="animate-spin" /> : <Printer size={14} />}
              {t("printTag")}
              {selectedCount > 0 ? ` (${selectedCount})` : ""}
            </button>
            <button
              type="button"
              onClick={handleExportSelectedWePrintCsv}
              disabled={selectedCount === 0}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-secondary border border-border text-xs font-semibold disabled:opacity-40 active:scale-95 transition-all"
            >
              <Download size={14} />
              {t("exportWePrintCsv")}
              {selectedCount > 0 ? ` (${selectedCount})` : ""}
            </button>
          </div>
        </div>

        <div className="mb-3 rounded-xl border border-border bg-card/50 p-2.5 space-y-2">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            {t("sheetPrintSection")}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handlePrintAllSheets}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-secondary border border-border text-xs font-semibold active:scale-95 transition-all"
            >
              <Printer size={14} /> {t("printAll")}
            </button>
            <button
              type="button"
              onClick={handlePrintSelectedSheets}
              disabled={selectedCount === 0}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-secondary border border-border text-xs font-semibold disabled:opacity-40 active:scale-95 transition-all"
            >
              <Printer size={14} /> {t("printSelected")}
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
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1">
          {([
            ["huid", t("barcodeHuidList")],
            ["plain", t("barcodeNonHuidList")],
            ["sold", t("barcodeSoldOutList")],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              data-testid={`barcode-list-${id}`}
              onClick={() => {
                setListView(id);
                setSelectedIds(new Set());
                setPreviewProduct(null);
              }}
              className={`px-3 py-2 rounded-full border text-xs font-semibold whitespace-nowrap ${
                listView === id ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border text-muted-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground z-[1] pointer-events-none" />
          <VoiceAwareInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("searchBarcodePh")}
            className="w-full h-10 bg-background border border-border rounded-xl pl-9 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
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
              const isPrinting = printingId === product.id;
              return (
                <motion.div
                  key={product.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.03 }}
                  data-testid={`barcode-row-${product.id}`}
                  className="bg-card border border-border rounded-2xl p-3"
                >
                  <div className="flex items-start gap-3">
                    <label className="flex items-center pt-1 shrink-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelect(product.id)}
                        className="h-4 w-4 rounded border-border accent-primary"
                        aria-label={`${t("selectAll")} ${productDisplayName(product, lang)}`}
                      />
                    </label>
                    <button
                      type="button"
                      data-testid={`barcode-open-${product.id}`}
                      onClick={() => setPreviewProduct(product)}
                      className="flex-1 min-w-0 text-left"
                    >
                      <p className="font-semibold text-foreground truncate">
                        {productDisplayName(product, lang)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {categoryLabel(product.category, lang)} · {product.purity} · {product.weight}g
                        {productHuid(product) ? ` · ${productHuid(product)}` : ""}
                      </p>
                      <p className="text-xs text-primary font-mono mt-0.5">{barcode}</p>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full mt-1 inline-block ${product.status === "sold" ? "bg-rose-500/15 text-rose-400" : "bg-emerald-500/15 text-emerald-400"}`}
                      >
                        {product.status === "sold" ? t("sold") : t("inStock")} · {t("qtyLabel")}{" "}
                        {product.quantity}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePrintOneTag(product)}
                      disabled={isPrinting || isBusy}
                      className="flex items-center gap-1.5 px-3 py-2 bg-primary/10 border border-primary/30 rounded-xl text-xs font-semibold text-primary active:scale-95 transition-all disabled:opacity-50 shrink-0"
                    >
                      {isPrinting ? <Loader2 size={13} className="animate-spin" /> : <Printer size={13} />}
                      {t("printTag")}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportJoshLabel(product)}
                      className="flex items-center gap-1.5 px-3 py-2 bg-secondary border border-border rounded-xl text-xs font-semibold text-foreground active:scale-95 transition-all shrink-0"
                      title={t("exportJoshSvg")}
                    >
                      <Download size={13} />
                      <span className="sr-only">{t("exportJoshSvg")}</span>
                    </button>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>

      {previewProduct && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-4" data-testid="barcode-preview-dialog">
          <div className="bg-card border border-border rounded-2xl p-4 w-full max-w-md max-h-[90vh] overflow-auto">
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="min-w-0">
                <p className="font-semibold text-foreground truncate">{productDisplayName(previewProduct, lang)}</p>
                <p className="text-xs font-mono text-primary">{productBarcodeValue(previewProduct)}</p>
                {productHuid(previewProduct) ? (
                  <p className="text-xs text-muted-foreground">{productHuid(previewProduct)}</p>
                ) : null}
              </div>
              <button type="button" onClick={() => setPreviewProduct(null)} className="text-sm font-semibold text-muted-foreground">{t("cancel")}</button>
            </div>
            <LabelTagPreview product={previewProduct} lang={lang} showSizeCaption={false} />
            <div className="flex gap-2 mt-4">
              <button
                type="button"
                onClick={() => handlePrintOneTag(previewProduct)}
                className="flex-1 h-11 rounded-xl bg-primary text-primary-foreground text-sm font-semibold"
              >
                {t("printTag")}
              </button>
              <button
                type="button"
                onClick={() => handleExportJoshLabel(previewProduct)}
                className="flex-1 h-11 rounded-xl border border-border text-sm font-semibold"
              >
                {t("exportJoshSvg")}
              </button>
            </div>
          </div>
        </div>
      )}

      {sheetPreviewProducts && (
        <StickerPrintPreview
          open={!!sheetPreviewProducts}
          onClose={() => setSheetPreviewProducts(null)}
          products={sheetPreviewProducts}
          lang={lang}
          title={sheetPreviewTitle}
          printLabel={t("printNow")}
          cancelLabel={t("cancel")}
          pageLabel={(c, total) => t("stickerPageOf").replace("{current}", String(c)).replace("{total}", String(total))}
        />
      )}
    </div>
  );
}
