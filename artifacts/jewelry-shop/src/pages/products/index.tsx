import { useState } from "react";
import { useLocation } from "wouter";
import { motion } from "framer-motion";
import { Plus, Search, Link, Gem, Star, Circle, CircleDot, Layers, Package } from "lucide-react";
import { useListProducts, getListProductsQueryKey } from "@workspace/api-client-react";
import { useLang } from "@/contexts/LangContext";
import { categoryLabel } from "@/lib/categoryLabels";
import { productDisplayName } from "@/lib/itemDisplay";
import { formatPurityValue } from "@/lib/purity";
import { formatProductListWeight } from "@/lib/productWeightDisplay";

const CATEGORY_IDS = [
  { id: "", Icon: Package },
  { id: "chains", Icon: Link },
  { id: "earrings", Icon: Gem },
  { id: "pendants", Icon: Star },
  { id: "rings", Icon: Circle },
  { id: "bangles", Icon: CircleDot },
  { id: "necklaces", Icon: Layers },
];

function getCategoryIcon(cat: string) {
  const found = CATEGORY_IDS.find((c) => c.id === cat);
  return found ? found.Icon : Package;
}

export default function ProductsPage() {
  const [, navigate] = useLocation();
  const { t, lang } = useLang();
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");

  const getFilterLabel = (id: string) => (id ? categoryLabel(id, lang) : t("viewAll"));

  const { data: products, isLoading } = useListProducts(
    { category: category || undefined, search: search || undefined },
    { query: { queryKey: getListProductsQueryKey({ category: category || undefined, search: search || undefined }) } }
  );

  return (
    <div className="min-h-screen bg-background pb-28">
      <div className="px-5 pt-12 pb-4">
        <div className="flex items-center justify-between mb-5">
          <h1 className="text-2xl font-bold text-foreground">{t("products")}</h1>
          <div className="flex items-center gap-2">
            <button
              onClick={() => navigate("/products/new")}
              data-testid="button-add-product"
              className="w-11 h-11 bg-primary rounded-xl flex items-center justify-center active:scale-90 transition-all shadow"
            >
              <Plus size={22} className="text-primary-foreground" />
            </button>
            
          </div>
        </div>

        <div className="relative mb-4">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            data-testid="input-search-products"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("searchByNameBarcode")}
            className="w-full h-11 bg-card border border-border rounded-xl pl-9 pr-4 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
          />
        </div>

        <div className="flex gap-2 overflow-x-auto pb-2 mb-5 scrollbar-hide">
          {CATEGORY_IDS.map(({ id, Icon }) => (
            <button
              key={id || "all"}
              data-testid={`category-filter-${id || "all"}`}
              onClick={() => setCategory(id)}
              className={`flex items-center gap-1.5 px-4 py-2.5 rounded-full border text-sm font-medium whitespace-nowrap transition-all active:scale-95 ${
                category === id
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-card border-border text-muted-foreground hover:bg-primary/10 hover:border-primary/40 hover:text-foreground"
              }`}
            >
              <Icon size={14} />
              {getFilterLabel(id)}
            </button>
          ))}
        </div>

        {isLoading ? (
          <div className="grid grid-cols-2 gap-3">
            {[0,1,2,3,4,5].map(i => <div key={i} className="aspect-square rounded-2xl bg-card animate-pulse" />)}
          </div>
        ) : (products?.length ?? 0) === 0 ? (
          <div className="flex flex-col items-center gap-4 py-20">
            <div className="w-20 h-20 rounded-full bg-card border border-border flex items-center justify-center">
              <Package size={36} className="text-muted-foreground" />
            </div>
            <div className="text-center">
              <p className="text-foreground font-semibold mb-1">{t("noProductsYet")}</p>
              <p className="text-muted-foreground text-sm">{t("addFirstProduct")}</p>
            </div>
            <button
              onClick={() => navigate("/products/new")}
              className="px-6 py-3 bg-primary text-primary-foreground rounded-xl font-semibold active:scale-95 transition-all"
            >
              {t("addProduct")}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {products?.map((product: any, i: number) => {
              const Icon = getCategoryIcon(product.category);
              const primaryImage = product.images?.[0]?.url;
              return (
                <motion.button
                  key={product.id}
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: i * 0.04 }}
                  onClick={() => navigate(`/products/${product.id}`)}
                  data-testid={`product-card-${product.id}`}
                  className="bg-card border border-border rounded-2xl overflow-hidden text-left active:scale-95 transition-all hover:border-primary/40 hover:shadow-md hover:shadow-primary/10"
                >
                  <div className="aspect-square bg-secondary relative overflow-hidden">
                    {primaryImage ? (
                      <img src={primaryImage} alt={productDisplayName(product, lang)} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <Icon size={40} className="text-muted-foreground/40" />
                      </div>
                    )}
                    {product.quantity <= 2 && (
                      <div className="absolute top-2 right-2 bg-amber-500 text-white text-xs font-bold px-2 py-0.5 rounded-full">
                        {product.quantity === 0 ? t("outShort") : `${product.quantity} ${t("left")}`}
                      </div>
                    )}
                  </div>
                  <div className="p-3">
                    <p className="font-semibold text-foreground text-sm truncate">{productDisplayName(product, lang)}</p>
                    <div className="flex items-center justify-between mt-1">
                      <span className="text-xs text-primary font-medium">
                        {(product as any).metal_type === "silver" ? t("silver") : t("gold")} · {formatPurityValue((product as any).metal_type, (product as any).purity)}
                      </span>
                      <span className="text-xs text-muted-foreground text-right leading-tight">
                        {formatProductListWeight(product.weight, product.quantity ?? 0, t)}
                      </span>
                    </div>
                    {product.barcode && (
                      <p className="text-[10px] text-muted-foreground font-mono mt-1 truncate">{product.barcode}</p>
                    )}
                  </div>
                </motion.button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
