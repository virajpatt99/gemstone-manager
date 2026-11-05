import { useState } from "react";
import { useLocation } from "wouter";
import { motion } from "framer-motion";
import { Plus, Search, ShoppingBag } from "lucide-react";
import { useListSales, getListSalesQueryKey } from "@workspace/api-client-react";
import { useLang } from "@/contexts/LangContext";
import { VoiceAwareInput } from "@/components/VoiceAwareField";
import { MljPageShell, MljPrimaryIconButton, MljLoadingState, MljEmptyState, MljListCard } from "@/components/MljPageLayout";
import { saleStatusLabelKey, saleStatusStyleKey, shouldShowSaleDueAmount } from "@/lib/saleStatusDisplay";
import { formatRupees } from "@/lib/moneyFormat";
import { resolveSaleInvoiceNo } from "@/lib/gst-invoice";

const STATUS_STYLES: Record<string, { bg: string; text: string }> = {
  pending: { bg: "bg-amber-500/20", text: "text-amber-400" },
  partial: { bg: "bg-blue-500/20", text: "text-blue-400" },
  completed: { bg: "bg-emerald-500/20", text: "text-emerald-400" },
  voided: { bg: "bg-red-500/20", text: "text-red-400" },
};

function formatAmount(v: number | string) {
  return formatRupees(v);
}

function formatDate(d: string) {
  return new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export default function SalesPage() {
  const [, navigate] = useLocation();
  const { t } = useLang();
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");

  const listParams = {
    status: status || undefined,
    q: search.trim() || undefined,
  };
  const { data: sales, isLoading } = useListSales(
    listParams,
    { query: { queryKey: getListSalesQueryKey(listParams) } }
  );

  const filters = [
    { id: "", label: t("allSales") },
    { id: "pending", label: t("pending") },
    { id: "partial", label: t("partial") },
    { id: "completed", label: t("paid") },
  ];

  return (
    <MljPageShell
      title={t("sales")}
      actions={
        <MljPrimaryIconButton data-testid="button-add-sale" onClick={() => navigate("/sales/new")}>
          <Plus size={22} className="text-primary-foreground" />
        </MljPrimaryIconButton>
      }
    >

        <div className="relative mb-4">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground z-[1] pointer-events-none" />
          <VoiceAwareInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`${t("invoiceNoLabel")} / ${t("customer")}`}
            data-testid="sales-search"
            className="w-full pl-9 py-3 rounded-xl bg-card border border-border text-sm"
          />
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
          <MljLoadingState />
        ) : (sales?.length ?? 0) === 0 ? (
          <div className="flex flex-col items-center gap-4">
            <MljEmptyState title={t("noSalesYet")} description={t("tapToAddSale")} />
            <button onClick={() => navigate("/sales/new")} className="px-6 py-3 mlj-gold-cta rounded-xl font-semibold">
              {t("createBill")}
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {sales?.map((sale: any, i: number) => {
              const styleKey = saleStatusStyleKey(sale);
              const s = STATUS_STYLES[styleKey] ?? STATUS_STYLES.pending;
              const statusLabel = t(saleStatusLabelKey(sale));
              const showDue = shouldShowSaleDueAmount(sale);
              return (
                <motion.button
                  key={sale.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.04 }}
                  onClick={() => navigate(`/sales/${sale.id}`)}
                  data-testid={`sale-card-${sale.id}`}
                  className="flex items-center gap-4 mlj-card rounded-2xl p-4 text-left active:scale-95 transition-all hover:border-primary/40 hover:bg-primary/5"
                >
                  <div className="w-12 h-12 rounded-xl bg-primary/15 flex items-center justify-center flex-shrink-0">
                    <ShoppingBag size={22} className="text-primary" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-foreground truncate">{sale.customerName}</p>
                    <p
                      className="text-xs font-mono text-primary mt-0.5"
                      data-testid={`sale-invoice-${sale.id}`}
                    >
                      {resolveSaleInvoiceNo(sale) || "—"}
                    </p>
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
                    {showDue && (
                      <p className="text-xs text-amber-400" data-testid={`sale-due-${sale.id}`}>
                        {formatAmount(sale.remainingAmount)} {t("due")}
                      </p>
                    )}
                  </div>
                </motion.button>
              );
            })}
          </div>
        )}
    </MljPageShell>
  );
}
