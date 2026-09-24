import { useState } from "react";
import { useLocation } from "wouter";
import { motion } from "framer-motion";
import { Plus, ShoppingBag } from "lucide-react";
import { useListSales, getListSalesQueryKey } from "@workspace/api-client-react";
import { useLang } from "@/contexts/LangContext";

const STATUS_STYLES: Record<string, { bg: string; text: string }> = {
  pending: { bg: "bg-amber-500/20", text: "text-amber-400" },
  partial: { bg: "bg-blue-500/20", text: "text-blue-400" },
  completed: { bg: "bg-emerald-500/20", text: "text-emerald-400" },
};

function formatAmount(v: number | string) {
  return "₹" + Number(v).toLocaleString("en-IN");
}

function formatDate(d: string) {
  return new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export default function SalesPage() {
  const [, navigate] = useLocation();
  const { t } = useLang();
  const [status, setStatus] = useState("");

  const { data: sales, isLoading } = useListSales(
    { status: status || undefined },
    { query: { queryKey: getListSalesQueryKey({ status: status || undefined }) } }
  );

  const filters = [
    { id: "", label: t("allSales") },
    { id: "pending", label: t("pending") },
    { id: "partial", label: t("partial") },
    { id: "completed", label: t("paid") },
  ];

  return (
    <div className="min-h-screen bg-background pb-28">
      <div className="px-5 pt-12 pb-4">
        <div className="flex items-center justify-between mb-5">
          <h1 className="text-2xl font-bold text-foreground">{t("sales")}</h1>
          <div className="flex items-center gap-2">
            <button
              onClick={() => navigate("/sales/new")}
              data-testid="button-add-sale"
              className="w-11 h-11 bg-primary rounded-xl flex items-center justify-center active:scale-90 transition-all shadow"
            >
              <Plus size={22} className="text-primary-foreground" />
            </button>
            
          </div>
        </div>

        <div className="flex gap-2 mb-5">
          {filters.map(({ id, label }) => (
            <button
              key={id}
              data-testid={`filter-${id || "all"}`}
              onClick={() => setStatus(id)}
              className={`px-4 py-2.5 rounded-full border text-sm font-medium transition-all active:scale-95 ${
                status === id ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border text-muted-foreground hover:bg-primary/10 hover:border-primary/40 hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {isLoading ? (
          <div className="flex flex-col gap-3">
            {[0,1,2,3].map(i => <div key={i} className="h-20 rounded-2xl bg-card animate-pulse" />)}
          </div>
        ) : (sales?.length ?? 0) === 0 ? (
          <div className="flex flex-col items-center gap-4 py-20">
            <div className="w-20 h-20 rounded-full bg-card border border-border flex items-center justify-center">
              <ShoppingBag size={36} className="text-muted-foreground" />
            </div>
            <div className="text-center">
              <p className="text-foreground font-semibold mb-1">{t("noSalesYet")}</p>
              <p className="text-muted-foreground text-sm">{t("tapToAddSale")}</p>
            </div>
            <button
              onClick={() => navigate("/sales/new")}
              className="px-6 py-3 bg-primary text-primary-foreground rounded-xl font-semibold active:scale-95 transition-all"
            >
              {t("newSale")}
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {sales?.map((sale: any, i: number) => {
              const s = STATUS_STYLES[sale.status] ?? STATUS_STYLES.pending;
              const statusLabel = sale.status === "completed" ? t("paid") : sale.status === "partial" ? t("partial") : t("pending");
              return (
                <motion.button
                  key={sale.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.04 }}
                  onClick={() => navigate(`/sales/${sale.id}`)}
                  data-testid={`sale-card-${sale.id}`}
                  className="flex items-center gap-4 bg-card border border-border rounded-2xl p-4 text-left active:scale-95 transition-all hover:border-primary/40 hover:bg-primary/5"
                >
                  <div className="w-12 h-12 rounded-xl bg-primary/15 flex items-center justify-center flex-shrink-0">
                    <ShoppingBag size={22} className="text-primary" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-foreground truncate">{sale.customerName}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {sale.items?.length ? sale.items.map((it: any) => it.productName).join(", ") : sale.productName}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {formatDate(sale.saleDate)}{sale.items?.length > 1 ? ` · ${sale.items.length} items` : ""}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                    <p className="font-bold text-foreground">{formatAmount(sale.totalAmount)}</p>
                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${s.bg} ${s.text}`}>{statusLabel}</span>
                    {sale.remainingAmount > 0 && (
                      <p className="text-xs text-amber-400">{formatAmount(sale.remainingAmount)} {t("due")}</p>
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
