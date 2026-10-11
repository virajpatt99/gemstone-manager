import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { Plus, Repeat } from "lucide-react";
import { useLang } from "@/contexts/LangContext";
import { MljPageShell, MljPrimaryIconButton, MljLoadingState, MljEmptyState, MljListCard } from "@/components/MljPageLayout";

const fmt = (v: number | string) => "₹" + Number(v).toLocaleString("en-IN", { minimumFractionDigits: 2 });

export default function ExchangesPage() {
  const [, navigate] = useLocation();
  const { t } = useLang();
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/exchanges", { credentials: "include" })
      .then((r) => r.json())
      .then((data) => setRows(Array.isArray(data) ? data : []))
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <MljPageShell
      title={t("exchanges")}
      actions={
        <MljPrimaryIconButton onClick={() => navigate("/exchanges/new")}>
          <Plus size={22} className="text-primary-foreground" />
        </MljPrimaryIconButton>
      }
    >
        {loading ? (
          <MljLoadingState />
        ) : rows.length === 0 ? (
          <MljEmptyState title={t("noExchangesYet")} />
        ) : (
          <div className="space-y-3">
            {rows.map((ex) => (
              <MljListCard key={ex.id} onClick={() => navigate(`/exchanges/${ex.id}`)}>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold">{ex.exchangeNumber ?? `${t("draft")} #${ex.id}`}</div>
                    <div className="text-sm text-muted-foreground">Sale #{ex.originalSaleId} · {ex.customerName}</div>
                  </div>
                  <span className={`text-xs px-2 py-1 rounded-full ${ex.status === "confirmed" ? "bg-emerald-500/20 text-emerald-400" : "bg-amber-500/20 text-amber-400"}`}>
                    {ex.status === "confirmed" ? t("confirmed") : t("draft")}
                  </span>
                </div>
                <div className="mt-2 text-sm flex justify-between">
                  <span>{t("replacement")} {fmt(ex.replacementValue)}</span>
                  {parseFloat(ex.customerDueAmount) > 0 && <span className="text-amber-400">{t("due")} {fmt(ex.customerDueAmount)}</span>}
                </div>
              </MljListCard>
            ))}
          </div>
        )}
    </MljPageShell>
  );
}
