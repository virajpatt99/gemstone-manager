import { useState, useMemo } from "react";
import { useLocation } from "wouter";
import { motion } from "framer-motion";
import { ArrowLeft, Barcode as BarcodeIcon, ChevronDown, Loader2, Printer, Search, Package, Download } from "lucide-react";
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
import { isVariantActive, requiresIndividualLabel } from "@workspace/jewellery-items";
import { downloadWePrintLabelsCsv } from "@/lib/wePrintLabelsCsvExport";
import { sortProductsNewestFirst } from "@/lib/productNewestFirst";

function productQuantity(product: { quantity?: number | string | null }): number {
  const n = parseInt(String(product.quantity ?? 0), 10);
  return Number.isFinite(n) ? n : 0;
}

/** In-stock only — one tag per product regardless of quantity. */
function isAvailableForTagging(product: { quantity?: number | string | null }): boolean {
  return productQuantity(product) > 0;
}

function uniqueProducts(items: any[]) {
  const seen = new Set<number>();
  const unique: any[] = [];
  for (const product of items) {
    const id = Number(product.id);
    if (!Number.isFinite(id) || seen.has(id)) continue;
    seen.add(id);
    unique.push(product);
  }
  return unique;
}

export default function BarcodesPage() {
  const [, navigate] = useLocation();
  const { t, lang } = useLang();
  const { printTags, isBusy } = useLabelPrinter();
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());
  const [printingId, setPrintingId] = useState<number | null>(null);
  const [printingAll, setPrintingAll] = useState(false);
  const [printingSelected, setPrintingSelected] = useState(false);
  const [printTagOpen, setPrintTagOpen] = useState(false);
  const [listView, setListView] = useState<"huid" | "plain" | "sold">("huid");
  const [previewProduct, setPreviewProduct] = useState<any | null>(null);

  const { data: allProducts = [], isLoading } = useListProducts(
    {},
    { query: { queryKey: getListProductsQueryKey({}) } },
  );

  // Match Products page / GET /products: newest createdAt first, then highest id.
  const rows = useMemo(() => sortProductsNewestFirst(allProducts as any[]), [allProducts]);
  const huidProducts = useMemo(
    () => rows.filter((product) => requiresIndividualLabel(product) && isVariantActive(product) && isAvailableHuidPiece(product)),
    [rows],
  );
  const nonHuidProducts = useMemo(
    () => rows.filter((product) => requiresIndividualLabel(product) && isVariantActive(product) && isNonHuidProduct(product) && isAvailableForTagging(product)),
    [rows],
  );

  const listedProducts = useMemo(() => {
    if (listView === "sold") return rows.filter(isSoldHuidPiece);
    if (listView === "huid") return huidProducts;
    return nonHuidProducts;
  }, [huidProducts, listView, nonHuidProducts, rows]);

  const products = useMemo(
    () =>
      sortProductsNewestFirst(
        listedProducts.filter(
          (p) =>
            !search ||
            p.name.toLowerCase().includes(search.toLowerCase()) ||
            (p.barcode ?? "").toLowerCase().includes(search.toLowerCase()) ||
            productHuid(p).toLowerCase().includes(search.toLowerCase()) ||
            String(p.id).includes(search),
        ),
      ),
    [listedProducts, search],
  );

  const selectedAcrossCategories = useMemo(
    () => uniqueProducts([...huidProducts, ...nonHuidProducts].filter((product) => selectedIds.has(product.id))),
    [huidProducts, nonHuidProducts, selectedIds],
  );
  const selectedCount = selectedAcrossCategories.length;
  const selectedProducts = useMemo(
    () => uniqueProducts(rows.filter((product) => selectedIds.has(product.id))),
    [rows, selectedIds],
  );
  const activeCategoryTags = useMemo(
    () => uniqueProducts(listedProducts.filter(isAvailableForTagging)),
    [listedProducts],
  );

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const addActiveCategoryToSelection = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const product of listedProducts) next.add(product.id as number);
      return next;
    });
  };
  const clearSelection = () => setSelectedIds(new Set());

  /** Direct physical roll tag — lpapi-ble, no browser print. */
  const handlePrintTags = async (items: any[], scope: "one" | "all" | "selected") => {
    const unique = uniqueProducts(items);
    if (!unique.length) return;
    if (scope === "one") setPrintingId(unique[0].id);
    else if (scope === "all") setPrintingAll(true);
    else setPrintingSelected(true);
    try {
      await printTags(unique, lang);
    } finally {
      setPrintingId(null);
      setPrintingAll(false);
      setPrintingSelected(false);
    }
  };

  const handlePrintOneTag = (product: any) => {
    void handlePrintTags([product], "one");
  };

  const handlePrintAllTags = () => {
    void handlePrintTags(activeCategoryTags, "all");
  };

  const handlePrintSelectedTags = () => {
    void handlePrintTags(selectedAcrossCategories, "selected");
  };

  const handleExportJoshLabel = (product: any) => {
    downloadLabelTagSvg(product, lang);
  };

  const handleExportSelectedWePrintCsv = () => {
    downloadWePrintLabelsCsv(selectedProducts, lang);
  };

  const actionButton =
    "inline-flex min-h-11 w-full min-w-0 items-center justify-center gap-2 rounded-xl px-2.5 py-2 text-center text-sm font-semibold leading-tight transition-transform active:scale-[0.98] disabled:opacity-40";

  return (
    <div className="mlj-page-canvas min-w-0">
      <div className="min-w-0 border-b border-border bg-card/95">
        <div className="mx-auto flex w-full min-w-0 max-w-5xl flex-col gap-4 px-4 py-4 md:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <button
            onClick={() => navigate("/")}
            className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-border bg-secondary px-3 text-sm font-medium active:scale-[0.98] transition-transform"
          >
            <ArrowLeft size={18} className="text-foreground" />
            <span>{t("back")}</span>
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="flex items-center gap-2 truncate text-xl font-bold text-foreground">
              <BarcodeIcon size={20} className="shrink-0 text-primary" /> {t("barcodes")}
            </h1>
          </div>
          <button
            type="button"
            data-testid="barcode-export-csv"
            onClick={handleExportSelectedWePrintCsv}
            disabled={selectedProducts.length === 0}
            title={t("exportWePrintCsv")}
            aria-label={t("exportWePrintCsv")}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-border bg-card px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary disabled:opacity-40"
          >
            <Download size={15} className="shrink-0" />
            <span>CSV</span>
          </button>
        </div>

        <LabelPrinterControls />

        <section className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card/80">
          <button
            type="button"
            data-testid="barcode-print-tag-toggle"
            aria-expanded={printTagOpen}
            aria-controls="barcode-print-tag-actions"
            onClick={() => setPrintTagOpen((open) => !open)}
            className="flex min-h-12 w-full min-w-0 items-center gap-3 px-3 py-3 text-left sm:px-4"
          >
            <Printer size={18} className="shrink-0 text-primary" />
            <span className="min-w-0 flex-1 text-sm font-semibold text-foreground">{t("printTag")}</span>
            <ChevronDown
              size={18}
              className={`shrink-0 text-muted-foreground transition-transform ${printTagOpen ? "rotate-180" : ""}`}
            />
          </button>
          {printTagOpen ? (
            <div id="barcode-print-tag-actions" className="grid grid-cols-2 gap-2 border-t border-border px-3 py-3 sm:px-4">
              <button
                type="button"
                data-testid="barcode-print-all"
                data-print-all-ids={activeCategoryTags.map((product) => product.id).join(",")}
                onClick={handlePrintAllTags}
                disabled={activeCategoryTags.length === 0 || isBusy || printingAll}
                className={`${actionButton} bg-primary text-primary-foreground`}
              >
                {printingAll ? <Loader2 size={16} className="shrink-0 animate-spin" /> : <Printer size={16} className="shrink-0" />}
                <span className="min-w-0">{t("printAll")}</span>
              </button>
              <button
                type="button"
                data-testid="barcode-print-selected"
                data-print-selected-ids={selectedAcrossCategories.map((product) => product.id).join(",")}
                onClick={handlePrintSelectedTags}
                disabled={selectedCount === 0 || isBusy || printingSelected}
                className={`${actionButton} bg-primary text-primary-foreground`}
              >
                {printingSelected ? <Loader2 size={16} className="shrink-0 animate-spin" /> : <Printer size={16} className="shrink-0" />}
                <span className="min-w-0">
                  {t("printSelected")}
                  {selectedCount > 0 ? ` (${selectedCount})` : ""}
                </span>
              </button>
            </div>
          ) : null}
        </section>

        <div className="grid min-w-0 grid-cols-3 gap-2" role="tablist">
          {([
            ["huid", t("barcodeHuidList")],
            ["plain", t("barcodeNonHuidList")],
            ["sold", t("barcodeSoldOutList")],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={listView === id}
              data-testid={`barcode-list-${id}`}
              onClick={() => {
                setListView(id);
                setPreviewProduct(null);
              }}
              className={`flex min-h-11 min-w-0 items-center justify-center rounded-xl border px-2 py-2 text-center text-xs font-semibold leading-tight sm:text-sm ${
                listView === id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="barcode-select-all"
            onClick={addActiveCategoryToSelection}
            disabled={listedProducts.length === 0}
            className="inline-flex h-10 items-center justify-center rounded-xl border border-border bg-card px-3 text-sm font-semibold text-foreground disabled:opacity-40"
          >
            {t("selectAll")}
          </button>
          <button
            type="button"
            data-testid="barcode-clear-selection"
            onClick={clearSelection}
            disabled={selectedIds.size === 0}
            className="inline-flex h-10 items-center justify-center rounded-xl border border-border bg-card px-3 text-sm font-semibold text-foreground disabled:opacity-40"
          >
            {t("clearSelection")}
          </button>
          {selectedCount > 0 ? (
            <span data-testid="barcode-selected-count" className="text-sm font-medium text-muted-foreground">
              {t("barcodeSelectedCount").replace("{count}", String(selectedCount))}
            </span>
          ) : null}
        </div>

        <div className="relative min-w-0">
          <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 z-[1] -translate-y-1/2 text-muted-foreground" />
          <VoiceAwareInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("searchBarcodePh")}
            className="h-11 w-full rounded-xl border border-border bg-background pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
          />
        </div>
        </div>
      </div>

      <div className="mx-auto w-full min-w-0 max-w-5xl px-4 py-4 md:px-8">
        {isLoading ? (
          <div className="flex flex-col gap-3">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-24 rounded-2xl bg-card animate-pulse" />
            ))}
          </div>
        ) : products.length === 0 ? (
          <div className="flex min-h-56 flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card/70 px-6 py-12 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <Package size={26} />
            </div>
            <p className="text-base font-semibold text-foreground">{t("noProductsFound")}</p>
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
                  className="min-w-0 rounded-2xl border border-border bg-card p-3 sm:p-4"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <label className="flex shrink-0 cursor-pointer items-center pt-1">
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
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate font-semibold text-foreground">
                        {productDisplayName(product, lang)}
                      </p>
                      <p className="break-words text-xs leading-5 text-muted-foreground">
                        {categoryLabel(product.category, lang)} · {product.purity} · {product.weight}g
                        {productHuid(product) ? ` · ${productHuid(product)}` : ""}
                      </p>
                      <p className="mt-0.5 break-all font-mono text-xs text-primary">{barcode}</p>
                      <span
                        className={`mt-2 inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${product.status === "sold" ? "bg-rose-500/15 text-rose-400" : "bg-emerald-500/15 text-emerald-400"}`}
                      >
                        {product.status === "sold" ? t("sold") : t("inStock")} · {t("qtyLabel")}{" "}
                        {product.quantity}
                      </span>
                    </button>
                  </div>
                  <div className="mt-3 grid grid-cols-[minmax(0,1fr)_2.75rem] gap-2">
                    <button
                      type="button"
                      onClick={() => handlePrintOneTag(product)}
                      disabled={isPrinting || isBusy}
                      className="inline-flex h-11 min-w-0 items-center justify-center gap-2 rounded-xl border border-primary/30 bg-primary/10 px-3 text-sm font-semibold text-primary transition-transform active:scale-[0.98] disabled:opacity-50"
                    >
                      {isPrinting ? <Loader2 size={15} className="shrink-0 animate-spin" /> : <Printer size={15} className="shrink-0" />}
                      <span className="truncate">{t("printTag")}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportJoshLabel(product)}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-secondary text-foreground transition-transform active:scale-[0.98]"
                      title={t("exportJoshSvg")}
                    >
                      <Download size={15} />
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
    </div>
  );
}
