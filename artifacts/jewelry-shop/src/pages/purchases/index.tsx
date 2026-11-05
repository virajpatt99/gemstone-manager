import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { motion } from "framer-motion";
import { Plus, Truck, Search, Layers } from "lucide-react";
import { useLang } from "@/contexts/LangContext";
import { VoiceAwareInput } from "@/components/VoiceAwareField";
import { purchaseListLabels, purchaseNumberListLabel } from "@/lib/businessRefDisplay";
import { formatRupees } from "@/lib/moneyFormat";

const STATUS_STYLES: Record<string, { bg: string; text: string }> = {
  pending: { bg: "bg-amber-500/20", text: "text-amber-400" },
  partial: { bg: "bg-blue-500/20", text: "text-blue-400" },
  completed: { bg: "bg-emerald-500/20", text: "text-emerald-400" },
};

function formatAmount(v: number | string) {
  return formatRupees(v);
}

function formatDate(d: string) {
  return new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export default function PurchasesPage() {
  const [, navigate] = useLocation();
  const { t } = useLang();
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [purchases, setPurchases] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams();
    if (status) params.set("status", status);
    if (search.trim()) params.set("q", search.trim());
    setLoading(true);
    fetch(`/api/purchases?${params}`, { credentials: "include" })
      .then((r) => r.json())
      .then((data) => setPurchases(Array.isArray(data) ? data : []))
      .catch(() => setPurchases([]))
      .finally(() => setLoading(false));
  }, [status, search]);

  const filters = [
    { id: "", label: t("allSales") },
    { id: "pending", label: t("pending") },
    { id: "partial", label: t("partial") },
    { id: "completed", label: t("paid") },
  ];

  return (
    <div className="mlj-page-canvas">
      <div className="mlj-page-inner">
        <div className="flex items-center justify-between mb-5 gap-2 border-b border-border/80 pb-4 mlj-subtle-divider">
          <h1 className="mlj-page-title">{t("purchases")}</h1>
          <div className="flex gap-2">
            <button
              onClick={() => navigate("/material-stock")}
              className="h-11 px-3 rounded-xl bg-card border border-border flex items-center gap-1.5 text-xs font-semibold text-muted-foreground active:scale-95"
            >
              <Layers size={16} /> {t("viewMaterialStock")}
            </button>
            <button
              onClick={() => navigate("/purchases/new")}
              className="w-11 h-11 bg-primary rounded-xl flex items-center justify-center active:scale-90 transition-all shadow"
            >
              <Plus size={22} className="text-primary-foreground" />
            </button>
          </div>
        </div>

        <div className="relative mb-4">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground z-[1] pointer-events-none" />
          <VoiceAwareInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("searchSupplierPh")}
            className="w-full pl-9 py-3 rounded-xl bg-card border border-border text-sm"
          />
        </div>

        <div className="flex gap-2 mb-5 overflow-x-auto">
          {filters.map(({ id, label }) => (
            <button
              key={id}
              onClick={() => setStatus(id)}
              className={`px-4 py-2.5 rounded-full border text-sm font-medium whitespace-nowrap transition-all active:scale-95 ${
                status === id ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border text-muted-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="flex flex-col gap-3">
            {[0, 1, 2].map((i) => <div key={i} className="h-20 rounded-2xl bg-card animate-pulse" />)}
          </div>
        ) : purchases.length === 0 ? (
          <div className="flex flex-col items-center gap-4 py-20">
            <div className="w-20 h-20 rounded-full bg-card border border-border flex items-center justify-center">
              <Truck size={36} className="text-muted-foreground" />
            </div>
            <p className="text-muted-foreground text-sm">{t("noPurchasesYet")}</p>
            <button
              onClick={() => navigate("/purchases/new")}
              className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold"
            >
              {t("recordPurchase")}
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {purchases.map((p, i) => {
              const st = STATUS_STYLES[p.status] ?? STATUS_STYLES.pending;
              const labels = purchaseListLabels(p);
              return (
                <motion.button
                  key={p.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.03 }}
                  onClick={() => navigate(`/purchases/${p.id}`)}
                  className="w-full text-left p-4 rounded-2xl bg-card border border-border hover:border-primary/30 transition-all active:scale-[0.98]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground truncate">{p.supplier_name ?? p.supplierName}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        <span className="text-muted-foreground/80">{t("purchaseNumberInternal")}: </span>
                        <span className="font-mono">{purchaseNumberListLabel(p)}</span>
                      </p>
                      <p className="text-[10px] text-muted-foreground/80 mt-0.5 truncate">
                        <span>{t("supplierBillNumber")}: </span>
                        <span className="font-mono">{labels.supplierBill ?? t("notProvided")}</span>
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">{formatDate(p.purchase_date ?? p.purchaseDate)}</p>
                      {(p.intake_types ?? []).length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {(p.intake_types as string[]).map((it) => (
                            <span key={it} className="text-[10px] px-1.5 py-0.5 rounded-md bg-secondary text-muted-foreground capitalize">
                              {it === "material" ? t("intakeMaterial").split("/")[0].trim()
                                : it === "melt" ? t("intakeMelt").split("/")[0].trim()
                                : it === "finished" ? t("intakeFinished").split(" ")[0]
                                : it === "restock" ? t("intakeRestock").split(" ")[0]
                                : it}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-bold text-foreground">{formatAmount(p.total_amount ?? p.totalAmount)}</p>
                      {parseFloat(p.remaining_amount ?? p.remainingAmount) > 0 && (
                        <p className="text-xs text-amber-400 mt-0.5">{formatAmount(p.remaining_amount ?? p.remainingAmount)} {t("due")}</p>
                      )}
                      <span className={`inline-block mt-1 text-[10px] font-semibold px-2 py-0.5 rounded-full ${st.bg} ${st.text}`}>
                        {p.status === "completed" ? t("paid") : p.status === "partial" ? t("partial") : t("pending")}
                      </span>
                    </div>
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
