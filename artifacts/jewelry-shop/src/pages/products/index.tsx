import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { motion } from "framer-motion";
import { Plus, Search, Package } from "lucide-react";
import { useListProducts, getListProductsQueryKey } from "@workspace/api-client-react";
import { useLang } from "@/contexts/LangContext";
import { VoiceAwareInput } from "@/components/VoiceAwareField";
import { categoryLabel } from "@/lib/categoryLabels";
import { PRODUCT_CATEGORY_OPTIONS, productCategoryIcon } from "@/lib/productCategoryOptions";
import { productDisplayName } from "@/lib/itemDisplay";
import { catalogCountFor, catalogGroups, catalogInventorySummary, combinedVariantQuantity, isColourVariant, isQuantityTracked, isVariantActive, parentProductIdOf, variantColorOf } from "@workspace/jewellery-items";
import { formatPurityValue } from "@/lib/purity";
import { formatProductListWeight } from "@/lib/productWeightDisplay";
import { productStaffReference } from "@/lib/businessRefDisplay";
import { isSoldHuidPiece, productHuid } from "@/lib/huidInventory";
import { getApiErrorMessage } from "@/lib/apiErrorMessage";
import { MljPageShell, MljPrimaryIconButton, MljErrorState, MljEmptyState } from "@/components/MljPageLayout";
import {
  buildProductsListPath,
  parseProductsListSearch,
  rememberProductsListReturn,
  saveProductsListScroll,
  takeProductsListScroll,
  writeProductsListScrollY,
  type ProductsStockView,
} from "@/lib/productsListState";

const CATEGORY_IDS = [{ id: "", Icon: Package }, ...PRODUCT_CATEGORY_OPTIONS];

function formatCatalogCount(count: { products: number; pieces: number }): string {
  return `${count.products} · ${count.pieces}`;
}

function catalogCountPhrase(
  count: { products: number; pieces: number },
  t: (key: string) => string,
): string {
  const products = count.products === 1 ? t("catalogProductCountOne") : t("catalogProductCount");
  const pieces = count.pieces === 1 ? t("catalogPieceCountOne") : t("catalogPieceCount");
  return `${count.products} ${products}, ${count.pieces} ${pieces}`;
}

export default function ProductsPage() {
  const [location, navigate] = useLocation();
  const searchString = useSearch();
  const { t, lang } = useLang();

  const urlFilters = useMemo(() => parseProductsListSearch(searchString), [searchString]);
  const [category, setCategory] = useState(urlFilters.category);
  const [search, setSearch] = useState(urlFilters.search);
  const [stockView, setStockView] = useState<ProductsStockView>(urlFilters.stockView);
  const [highlightId, setHighlightId] = useState<number | null>(null);
  const appliedAddedId = useRef<number | null>(null);
  const addedRetry = useRef(false);
  const scrolledFor = useRef<number | null>(null);
  const skipUrlSync = useRef(false);

  const listPath = useMemo(
    () => buildProductsListPath({
      category,
      search,
      stockView,
      addedId: urlFilters.addedId,
    }),
    [category, search, stockView, urlFilters.addedId],
  );

  const getFilterLabel = (id: string) => (id ? categoryLabel(id, lang) : t("viewAll"));

  const {
    data: products,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useListProducts(
    { search: search || undefined },
    {
      query: {
        queryKey: getListProductsQueryKey({ search: search || undefined }),
        staleTime: 0,
        refetchOnMount: "always",
      },
    },
  );

  const productRows = (products ?? []) as any[];
  const summary = catalogInventorySummary(productRows);
  const visibleProducts = productRows.filter((product) => {
    if (category && String(product.category ?? "") !== category) return false;
    return stockView === "sold" ? isSoldHuidPiece(product) : !isSoldHuidPiece(product);
  });
  const catalog = catalogGroups(visibleProducts as unknown as Array<{ id: number }>);
  const activeCount = catalogCountFor(summary, stockView, category);
  const availableCount = catalogCountFor(summary, "available", category);
  const soldCount = catalogCountFor(summary, "sold", category);

  // Browser Back / deep links: adopt filters from the URL.
  useEffect(() => {
    skipUrlSync.current = true;
    setCategory(urlFilters.category);
    setSearch(urlFilters.search);
    setStockView(urlFilters.stockView);
  }, [urlFilters.category, urlFilters.search, urlFilters.stockView]);

  // Keep the address bar in sync so history + detail back restore the same list.
  useEffect(() => {
    if (skipUrlSync.current) {
      skipUrlSync.current = false;
      rememberProductsListReturn(listPath);
      return;
    }
    const current = `${location.split("?")[0]}${searchString ? (searchString.startsWith("?") ? searchString : `?${searchString}`) : ""}`;
    if (listPath !== current && listPath !== location) {
      navigate(listPath, { replace: true });
    }
    rememberProductsListReturn(listPath);
  }, [listPath, location, navigate, searchString]);

  useEffect(() => {
    const addedId = urlFilters.addedId;
    if (!addedId || isLoading || !products || appliedAddedId.current === addedId) return;
    const match = productRows.find((product) => Number(product.id) === addedId);
    if (!match) {
      if (!addedRetry.current) {
        addedRetry.current = true;
        void refetch();
      }
      return;
    }
    appliedAddedId.current = addedId;
    const cardId = isColourVariant(match) ? (parentProductIdOf(match) ?? addedId) : addedId;
    setSearch("");
    setCategory(String(match.category ?? ""));
    setStockView(isSoldHuidPiece(match) ? "sold" : "available");
    setHighlightId(cardId);
  }, [isLoading, location, productRows, products, refetch, urlFilters.addedId]);

  useEffect(() => {
    if (!highlightId) return;
    let cancelled = false;
    let timer = 0;
    const started = Date.now();
    const finish = () => {
      setHighlightId((current) => (current === highlightId ? null : current));
      const cleaned = buildProductsListPath({ category, search, stockView, addedId: null });
      rememberProductsListReturn(cleaned);
      navigate(cleaned, { replace: true });
    };
    const reveal = () => {
      if (cancelled) return;
      const card = document.querySelector(`[data-testid="product-card-${highlightId}"]`);
      if (!card) {
        if (Date.now() - started < 5000) timer = window.setTimeout(reveal, 50);
        else finish();
        return;
      }
      if (scrolledFor.current !== highlightId) {
        scrolledFor.current = highlightId;
        card.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      timer = window.setTimeout(() => {
        if (!cancelled) finish();
      }, 3200);
    };
    reveal();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (scrolledFor.current === highlightId) scrolledFor.current = null;
    };
  }, [highlightId, category, search, stockView, navigate]);

  // Restore scroll after returning from product detail (once per matching list URL).
  useEffect(() => {
    if (isLoading || highlightId != null) return;
    const pathForScroll = buildProductsListPath({ category, search, stockView });
    const y = takeProductsListScroll(pathForScroll);
    if (y == null) return;
    const frame = window.requestAnimationFrame(() => {
      writeProductsListScrollY(y);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isLoading, catalog.length, category, search, stockView, highlightId]);

  const openProduct = (productId: number) => {
    const path = buildProductsListPath({ category, search, stockView });
    saveProductsListScroll(path);
    rememberProductsListReturn(path);
    navigate(`/products/${productId}`);
  };

  return (
    <MljPageShell
      title={t("products")}
      actions={
        <MljPrimaryIconButton data-testid="button-add-product" onClick={() => navigate("/products/new")}>
          <Plus size={22} className="text-primary-foreground" />
        </MljPrimaryIconButton>
      }
    >
        <div className="relative mb-4">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground z-[1] pointer-events-none" />
          <VoiceAwareInput
            data-testid="input-search-products"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("searchByNameBarcode")}
            className="mlj-search-input pl-9"
          />
        </div>

        <div className="mb-3 grid grid-cols-2 gap-2">
          {(["available", "sold"] as const).map((view) => {
            const count = view === "available" ? availableCount : soldCount;
            const label = view === "available" ? t("productAvailableView") : t("productSoldOutView");
            return (
              <button
                key={view}
                type="button"
                data-testid={`product-stock-view-${view}`}
                onClick={() => setStockView(view)}
                aria-label={`${label}: ${catalogCountPhrase(count, t)}`}
                className={`rounded-xl border px-3 py-2 text-left ${
                  stockView === view
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-card border-border text-muted-foreground"
                }`}
              >
                <span className="block text-sm font-semibold">{label}</span>
                <span className="mt-0.5 block font-mono text-xs tabular-nums">{formatCatalogCount(count)}</span>
              </button>
            );
          })}
        </div>

        <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground" data-testid="catalog-count-legend">
          {t("catalogCountLegend")}
        </p>
        <div className="-mx-1 mb-4 flex gap-2 overflow-x-auto px-1 pb-1 md:mx-0 md:grid md:grid-cols-4 md:overflow-visible lg:grid-cols-5">
          {CATEGORY_IDS.map(({ id, Icon }) => {
            const count = catalogCountFor(summary, stockView, id);
            const label = getFilterLabel(id);
            return (
              <button
                key={id || "all"}
                type="button"
                data-testid={`category-filter-${id || "all"}`}
                onClick={() => setCategory(id)}
                aria-pressed={category === id}
                aria-label={`${label}: ${catalogCountPhrase(count, t)}`}
                className={`flex w-[7.75rem] shrink-0 flex-col gap-1 overflow-hidden rounded-xl border px-2 py-2 text-left transition-all md:w-auto md:min-w-0 ${
                  category === id
                    ? "bg-primary/15 border-primary text-primary"
                    : "bg-card border-border text-muted-foreground hover:border-primary/40 hover:text-foreground"
                }`}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <Icon size={14} className="shrink-0" aria-hidden="true" />
                  <span className="min-w-0 truncate text-xs font-semibold" title={label}>{label}</span>
                </span>
                <span className="font-mono text-[11px] tabular-nums">{formatCatalogCount(count)}</span>
              </button>
            );
          })}
        </div>
        <p className="mb-4 text-sm text-foreground" data-testid="catalog-stock-summary">
          <span className="font-semibold tabular-nums">{activeCount.products}</span>{" "}
          {activeCount.products === 1 ? t("catalogProductCountOne") : t("catalogProductCount")}
          <span className="mx-1.5 text-muted-foreground">·</span>
          <span className="font-semibold tabular-nums">{activeCount.pieces}</span>{" "}
          {activeCount.pieces === 1 ? t("catalogPieceCountOne") : t("catalogPieceCount")}
        </p>

        {isLoading ? (
          <div className="grid grid-cols-2 gap-3">
            {[0,1,2,3,4,5].map(i => <div key={i} className="aspect-square rounded-2xl bg-card animate-pulse" />)}
          </div>
        ) : isError ? (
          <MljErrorState
            message={`${t("loadFailed")} — ${getApiErrorMessage(error, t("failed"))}`}
            onRetry={() => refetch()}
            retryLabel={isFetching ? t("preparing") : t("retryLoad")}
          />
        ) : visibleProducts.length === 0 ? (
          <div className="flex flex-col items-center gap-4">
            <MljEmptyState title={t("noProductsYet")} description={t("addFirstProduct")} />
            <button
              onClick={() => navigate("/products/new")}
              className="px-6 py-3 mlj-gold-cta rounded-xl font-semibold"
            >
              {t("addProduct")}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {catalog.map(({ product, variants }: { product: any; variants: any[] }, i: number) => {
              const Icon = productCategoryIcon(product.category);
              const primaryImage = product.images?.[0]?.url;
              const activeVariants = variants.filter((variant) => isVariantActive(variant));
              const stockQty = variants.length > 0 ? combinedVariantQuantity(activeVariants) : (product.quantity ?? 0);
              const variantWeights = new Set(variants.map((variant) => String(variant.weight ?? "")));
              const weightLabel = variants.length > 0 && variantWeights.size > 1
                ? variants.map((variant) => `${variantColorOf(variant)} ${variant.weight}g`).join(" · ")
                : formatProductListWeight(variants[0]?.weight ?? product.weight, stockQty, t);
              return (
                <motion.button
                  key={product.id}
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: i * 0.04 }}
                  onClick={() => openProduct(product.id)}
                  data-testid={`product-card-${product.id}`}
                  className={`mlj-card scroll-mt-24 rounded-2xl overflow-hidden text-left active:scale-95 transition-all hover:border-primary/40 hover:shadow-md hover:shadow-primary/10 ${highlightId === Number(product.id) ? "catalog-just-added" : ""}`}
                >
                  <div className="aspect-square bg-secondary relative overflow-hidden">
                    {primaryImage ? (
                      <img src={primaryImage} alt={productDisplayName(product, lang)} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <Icon size={40} className="text-muted-foreground/40" />
                      </div>
                    )}
                    {stockView === "sold" ? (
                      <div className="absolute top-2 right-2 bg-rose-600 text-white text-xs font-bold px-2 py-0.5 rounded-full">
                        {productHuid(product)}
                      </div>
                    ) : stockQty <= 2 && (
                      <div className="absolute top-2 right-2 bg-amber-500 text-white text-xs font-bold px-2 py-0.5 rounded-full">
                        {stockQty === 0 ? t("outShort") : `${stockQty} ${t("left")}`}
                      </div>
                    )}
                  </div>
                  <div className="p-3 min-w-0">
                    <p className="font-semibold text-foreground text-sm truncate" title={productDisplayName(product, lang)}>{productDisplayName(product, lang)}</p>
                    {variants.length > 0 ? (
                      <p className="text-[11px] text-muted-foreground break-words leading-snug">
                        {stockQty} {stockQty === 1 ? t("pcSingular") : t("pcs")}
                        {" · "}
                        {variants.map((variant) => `${variantColorOf(variant)} ${variant.quantity ?? 0}${isVariantActive(variant) ? "" : ` ${t("variantInactiveBadge")}`}`).join(" · ")}
                      </p>
                    ) : isQuantityTracked(product) ? (
                      <p className="text-[11px] text-muted-foreground truncate">{t("trackingQuantity")}</p>
                    ) : null}
                    <div className="mt-1 flex min-w-0 items-start justify-between gap-2">
                      <span className="min-w-0 truncate text-xs font-medium text-primary">
                        {(product as any).metal_type === "silver" ? t("silver") : t("gold")} · {formatPurityValue((product as any).metal_type, (product as any).purity)}
                      </span>
                      <span className="max-w-[55%] break-words text-right text-xs leading-tight text-muted-foreground">
                        {weightLabel}
                      </span>
                    </div>
                    {(() => {
                      const ref = productStaffReference(product);
                      return (
                        <div className="mt-1 min-w-0">
                          <p className="text-[10px] text-foreground font-mono font-semibold truncate" title={ref.primary}>
                            {ref.primary}
                          </p>
                          {ref.secondary ? (
                            <p className="text-[9px] text-muted-foreground font-mono truncate" title={ref.secondary}>
                              {ref.secondary}
                            </p>
                          ) : null}
                        </div>
                      );
                    })()}
                  </div>
                </motion.button>
              );
            })}
          </div>
        )}
    </MljPageShell>
  );
}
