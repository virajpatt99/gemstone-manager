import { PRODUCT_CATEGORY_KEYS } from "@workspace/jewellery-items";

const RETURN_KEY = "mlj.productsList.returnPath";
const SCROLL_KEY = "mlj.productsList.scroll";

export type ProductsStockView = "available" | "sold";

export type ProductsListFilters = {
  category: string;
  search: string;
  stockView: ProductsStockView;
  addedId: number | null;
};

const CATEGORY_SET = new Set<string>(PRODUCT_CATEGORY_KEYS as readonly string[]);

function normalizeSearchInput(raw: string | null | undefined): string {
  if (raw == null) return "";
  return raw.startsWith("?") ? raw.slice(1) : raw;
}

export function parseProductsListSearch(rawSearch: string | null | undefined): ProductsListFilters {
  const params = new URLSearchParams(normalizeSearchInput(rawSearch));
  const categoryRaw = (params.get("category") ?? "").trim();
  const category = CATEGORY_SET.has(categoryRaw) ? categoryRaw : "";
  const search = (params.get("q") ?? "").trim();
  const stockRaw = (params.get("stock") ?? "available").trim().toLowerCase();
  const stockView: ProductsStockView = stockRaw === "sold" ? "sold" : "available";
  const addedRaw = Number(params.get("added"));
  const addedId = Number.isInteger(addedRaw) && addedRaw > 0 ? addedRaw : null;
  return { category, search, stockView, addedId };
}

/** Build `/products` path with only non-default filter params (keeps URLs tidy). */
export function buildProductsListPath(filters: {
  category?: string;
  search?: string;
  stockView?: ProductsStockView;
  addedId?: number | null;
}): string {
  const params = new URLSearchParams();
  const category = (filters.category ?? "").trim();
  if (category && CATEGORY_SET.has(category)) params.set("category", category);
  const search = (filters.search ?? "").trim();
  if (search) params.set("q", search);
  const stockView = filters.stockView === "sold" ? "sold" : "available";
  if (stockView === "sold") params.set("stock", "sold");
  if (filters.addedId != null && Number.isInteger(filters.addedId) && filters.addedId > 0) {
    params.set("added", String(filters.addedId));
  }
  const qs = params.toString();
  return qs ? `/products?${qs}` : "/products";
}

/** Remember the list URL so Product Detail back returns to the same filters. */
export function rememberProductsListReturn(pathWithSearch: string): void {
  try {
    const path = pathWithSearch.startsWith("/products") ? pathWithSearch : "/products";
    sessionStorage.setItem(RETURN_KEY, path);
  } catch {
    /* private mode / quota */
  }
}

export function peekProductsListReturn(): string {
  try {
    const raw = sessionStorage.getItem(RETURN_KEY);
    if (raw && raw.startsWith("/products")) return raw;
  } catch {
    /* ignore */
  }
  return "/products";
}

/** App shell scrolls inside SidebarInset <main>, not window. */
export function getProductsListScrollRoot(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  return (
    document.querySelector<HTMLElement>("[data-mlj-scroll-root='app']")
    ?? document.querySelector<HTMLElement>("main")
    ?? null
  );
}

export function readProductsListScrollY(): number {
  const root = getProductsListScrollRoot();
  if (root) return root.scrollTop;
  return window.scrollY || window.pageYOffset || 0;
}

export function writeProductsListScrollY(y: number): void {
  const top = Math.max(0, Math.round(y));
  const root = getProductsListScrollRoot();
  if (root) root.scrollTop = top;
  else window.scrollTo(0, top);
}

export function saveProductsListScroll(listPath: string, scrollY?: number): void {
  try {
    const y = scrollY ?? readProductsListScrollY();
    sessionStorage.setItem(
      SCROLL_KEY,
      JSON.stringify({ path: listPath.split("#")[0], y: Math.max(0, Math.round(y)) }),
    );
  } catch {
    /* ignore */
  }
}

export function takeProductsListScroll(listPath: string): number | null {
  try {
    const raw = sessionStorage.getItem(SCROLL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { path?: string; y?: number };
    const path = listPath.split("#")[0];
    if (parsed.path !== path) return null;
    sessionStorage.removeItem(SCROLL_KEY);
    return typeof parsed.y === "number" && Number.isFinite(parsed.y) ? parsed.y : null;
  } catch {
    return null;
  }
}
