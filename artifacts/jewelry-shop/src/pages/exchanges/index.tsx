import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { Plus, Repeat } from "lucide-react";
import { useLang } from "@/contexts/LangContext";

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
    <div className="min-h-screen bg-background pb-28">
      <div className="px-5 pt-12 pb-4">
        <div className="flex items-center justify-between mb-5">
          <h1 className="text-2xl font-bold">{t("exchanges")}</h1>
          <button
            onClick={() => navigate("/exchanges/new")}
            className="w-11 h-11 bg-primary rounded-xl flex items-center justify-center shadow"
          >
            <Plus size={22} className="text-primary-foreground" />
          </button>
        </div>

        {loading ? (
          <div className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-24 rounded-2xl bg-card animate-pulse" />)}</div>
        ) : rows.length === 0 ? (
          <div className="text-center py-16 text-muted-foreground">
            <Repeat size={40} className="mx-auto mb-3 opacity-40" />
            <p>{t("noExchangesYet")}</p>
          </div>
        ) : (
          <div className="space-y-3">
            {rows.map((ex) => (
              <button
                key={ex.id}
                onClick={() => navigate(`/exchanges/${ex.id}`)}
                className="w-full text-left bg-card border border-border rounded-2xl p-4 active:scale-[0.99] transition-all"
              >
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
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
