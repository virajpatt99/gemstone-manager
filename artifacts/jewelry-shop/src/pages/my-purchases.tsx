import { useLocation } from "wouter";
import { motion } from "framer-motion";
import { ShoppingBag, LogOut, Gem } from "lucide-react";
import logoUrl from "/mlj-logo-transparent.png";
import { useGetMe, useListSales, useLogout, getGetMeQueryKey, getListSalesQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { useLang } from "@/contexts/LangContext";
import { MOBILE_NAV_MIN_PADDING_CLASS } from "@/lib/layoutConstants";
import {
  collectibleRemainingAmount,
  isSaleVoided,
  saleStatusLabelKey,
  saleStatusStyleKey,
  shouldShowSaleDueAmount,
  sumCollectibleRemainingAmounts,
} from "@/lib/saleStatusDisplay";

const STATUS_STYLES: Record<string, { bg: string; text: string }> = {
  pending: { bg: "bg-amber-500/15", text: "text-amber-400" },
  partial: { bg: "bg-blue-500/15", text: "text-blue-400" },
  completed: { bg: "bg-emerald-500/15", text: "text-emerald-400" },
  voided: { bg: "bg-red-500/20", text: "text-red-400" },
};

export default function MyPurchasesPage() {
  const [, navigate] = useLocation();
  const { user } = useAuth();
  const { t } = useLang();
  const queryClient = useQueryClient();
  const logout = useLogout();

  const { data: sales, isLoading } = useListSales(undefined, { query: { queryKey: getListSalesQueryKey() } });

  const handleLogout = () => {
    logout.mutate(undefined, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetMeQueryKey() });
        navigate("/login");
      },
    });
  };

  const statusLabel = (sale: any) => {
    const key = saleStatusLabelKey(sale);
    if (key === "paid") return t("fullyPaid");
    if (key === "voided") return t("voided");
    if (key === "partial") return t("partial");
    return t("balanceDue");
  };

  function formatAmount(v: number | string) { return "₹" + Number(v).toLocaleString("en-IN"); }
  function formatDate(d: string) { return new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }); }

  return (
    <div className={`mlj-page-canvas ${MOBILE_NAV_MIN_PADDING_CLASS}`}>
      <div className="px-5 pt-12 pb-4">
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-3">
            <div className="w-14 h-10 rounded-xl overflow-hidden border border-primary/30 shadow bg-card/30 flex items-center justify-center p-0.5">
              <img src={logoUrl} alt="Mavji Laxman Jewellers" className="w-full h-full object-contain" />
            </div>
            <div>
              <p className="text-muted-foreground text-xs">{t("welcome")}</p>
              <h1 className="text-lg font-bold text-foreground">{user?.name}</h1>
            </div>
          </div>
          <button onClick={handleLogout} data-testid="button-logout" className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-secondary">
            <LogOut size={16} className="text-muted-foreground" />
            <span className="text-muted-foreground text-sm font-medium">{t("logout")}</span>
          </button>
        </div>

        {!isLoading && (sales?.length ?? 0) > 0 && (
          <div className="grid grid-cols-2 gap-3 mb-5">
            <div className="p-4 rounded-2xl bg-card border border-border">
              <p className="text-xs text-muted-foreground">{t("totalAmount")}</p>
              <p className="text-lg font-bold text-foreground">
                {formatAmount(
                  (sales as any[]).reduce(
                    (a, s) => (isSaleVoided(s) ? a : a + Number(s.totalAmount)),
                    0,
                  ),
                )}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-card border border-border">
              <p className="text-xs text-muted-foreground">{t("balanceDue")}</p>
              <p className="text-lg font-bold text-amber-400">
                {formatAmount(sumCollectibleRemainingAmounts(sales as any[]))}
              </p>
            </div>
          </div>
        )}

        <h2 className="text-base font-semibold text-foreground mb-4">{t("myPurchases")}</h2>

        {isLoading ? (
          <div className="flex flex-col gap-3">
            {[0,1,2].map(i => <div key={i} className="h-28 rounded-2xl bg-card animate-pulse" />)}
          </div>
        ) : (sales?.length ?? 0) === 0 ? (
          <div className="flex flex-col items-center gap-4 py-20">
            <div className="w-20 h-20 rounded-full bg-card border border-border flex items-center justify-center">
              <ShoppingBag size={36} className="text-muted-foreground" />
            </div>
            <p className="text-foreground font-semibold">{t("noPurchasesYet")}</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {sales?.map((sale: any, i: number) => {
              const styleKey = saleStatusStyleKey(sale);
              const ss = STATUS_STYLES[styleKey] ?? STATUS_STYLES.pending;
              const showDue = shouldShowSaleDueAmount(sale);
              const dueAmount = collectibleRemainingAmount(sale);
              const voided = isSaleVoided(sale);
              return (
                <motion.div
                  key={sale.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.06 }}
                  data-testid={`purchase-${sale.id}`}
                  className="bg-card border border-border rounded-2xl p-4"
                >
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-xl bg-primary/15 flex items-center justify-center">
                        <Gem size={20} className="text-primary" />
                      </div>
                      <div className="min-w-0">
                        {sale.items?.length ? (
                          <>
                            <p className="font-semibold text-foreground truncate">{sale.items.length > 1 ? `${sale.items.length} items` : sale.items[0].productName}</p>
                            <p className="text-xs text-muted-foreground capitalize truncate">{sale.items.map((it: any) => it.productName).join(", ")}</p>
                          </>
                        ) : (
                          <>
                            <p className="font-semibold text-foreground">{sale.productName}</p>
                            <p className="text-xs text-muted-foreground capitalize">{sale.productCategory}</p>
                          </>
                        )}
                      </div>
                    </div>
                    <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${ss.bg} ${ss.text}`}>{statusLabel(sale)}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-3 border-t border-border">
                    <div className="text-center">
                      <p className="text-xs text-muted-foreground">{t("totalAmount")}</p>
                      <p className="font-bold text-foreground text-sm">{formatAmount(sale.totalAmount)}</p>
                    </div>
                    <div className="text-center">
                      <p className="text-xs text-muted-foreground">{t("paid")}</p>
                      <p className="font-bold text-emerald-400 text-sm">{formatAmount(sale.advancePaid)}</p>
                    </div>
                    <div className="text-center">
                      <p className="text-xs text-muted-foreground">{t("due")}</p>
                      <p className={`font-bold text-sm ${voided ? "text-muted-foreground" : showDue ? "text-amber-400" : "text-emerald-400"}`}>
                        {voided ? "—" : formatAmount(dueAmount)}
                      </p>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground mt-2 text-right">{formatDate(sale.saleDate)}</p>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
