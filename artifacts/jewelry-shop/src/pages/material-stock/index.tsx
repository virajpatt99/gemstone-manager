import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { ArrowLeft, Layers, FlaskConical, PackagePlus, Search } from "lucide-react";
import { useLang } from "@/contexts/LangContext";
import { getItemDisplayName } from "@/lib/itemDisplay";
import { formatPurityValue } from "@/lib/purity";
import { materialLotStatusLabel, lotOriginLabel } from "@/lib/materialStockStatus";
import { materialLotStaffReference } from "@/lib/businessRefDisplay";
import { VoiceAwareInput } from "@/components/VoiceAwareField";

function formatDate(d: string) {
  return new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export default function MaterialStockPage() {
  const [, navigate] = useLocation();
  const { t, lang } = useLang();
  const [metal, setMetal] = useState("");
  const [status, setStatus] = useState("available");
  const [query, setQuery] = useState("");
  const [lots, setLots] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams();
    if (metal) params.set("metal", metal);
    if (status) params.set("status", status);
    if (query.trim()) params.set("q", query.trim());
    setLoading(true);
    fetch(`/api/material-stock?${params}`, { credentials: "include" })
      .then((r) => r.json())
      .then((data) => setLots(Array.isArray(data) ? data : []))
      .catch(() => setLots([]))
      .finally(() => setLoading(false));
  }, [metal, status, query]);

  const displayName = (lot: any) => {
    const fromMaster = getItemDisplayName(
      { itemTypeKey: lot.item_type_key ?? lot.itemTypeKey, name: lot.material_name ?? lot.materialName },
      lang,
    );
    if (lot.material_name && lot.item_type_key && lot.material_name !== fromMaster) {
      return lot.material_name;
    }
    return fromMaster || lot.material_name || lot.materialName || "—";
  };

  return (
    <div className="mlj-page-canvas">
      <div className="mlj-page-inner max-w-lg mx-auto">
        <div className="flex items-center gap-3 mb-3">
          <button onClick={() => navigate("/purchases")} className="p-2.5 rounded-xl bg-card border border-border">
            <ArrowLeft size={18} />
          </button>
          <h1 className="text-xl font-bold flex-1">{t("materialStock")}</h1>
          <div className="flex gap-1 flex-wrap justify-end">
            <button
              type="button"
              onClick={() => navigate("/material-stock/opening")}
              className="text-xs font-semibold text-violet-400 px-2.5 py-1.5 rounded-lg bg-violet-500/10"
            >
              {t("materialOpeningAction")}
            </button>
            <button
              type="button"
              onClick={() => navigate("/material-stock/create-product")}
              className="text-xs font-semibold text-emerald-400 px-2.5 py-1.5 rounded-lg bg-emerald-500/10 flex items-center gap-1"
            >
              <PackagePlus size={14} />
              {t("createFinishedProduct")}
            </button>
            <button
              type="button"
              onClick={() => navigate("/material-stock/refine")}
              className="text-xs font-semibold text-primary px-2.5 py-1.5 rounded-lg bg-primary/10 flex items-center gap-1"
            >
              <FlaskConical size={14} />
              {t("refineRework")}
            </button>
          </div>
        </div>

        <div className="flex gap-2 mb-3">
          <VoiceAwareInput
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("searchMaterialLots")}
            className="flex-1 px-3 py-2.5 rounded-xl bg-card border border-border text-sm"
          />
          <span className="flex items-center px-3 rounded-xl bg-card border border-border text-muted-foreground">
            <Search size={16} />
          </span>
        </div>

        <div className="flex gap-2 mb-4">
          <select value={metal} onChange={(e) => setMetal(e.target.value)}
            className="flex-1 px-3 py-2.5 rounded-xl bg-card border border-border text-sm">
            <option value="">{t("allMetals")}</option>
            <option value="gold">{t("gold")}</option>
            <option value="silver">{t("silver")}</option>
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value)}
            className="flex-1 px-3 py-2.5 rounded-xl bg-card border border-border text-sm">
            <option value="available">{t("statusAvailable")}</option>
            <option value="partially_consumed">{t("statusPartiallyConsumed")}</option>
            <option value="processed">{t("statusProcessed")}</option>
            <option value="consumed">{t("statusConsumed")}</option>
            <option value="cancelled">{t("statusCancelled")}</option>
            <option value="">{t("allSales")}</option>
          </select>
        </div>

        {loading ? (
          <div className="flex flex-col gap-3">
            {[0, 1, 2].map((i) => <div key={i} className="h-24 rounded-2xl bg-card animate-pulse" />)}
          </div>
        ) : lots.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-16 text-muted-foreground">
            <Layers size={40} className="opacity-40" />
            <p className="text-sm">{t("noMaterialLotsAvailable")}</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {lots.map((lot) => {
              const lotRef = materialLotStaffReference(lot);
              return (
              <button
                key={lot.id}
                type="button"
                onClick={() => navigate(`/material-stock/${lot.id}`)}
                className="w-full text-left p-4 rounded-2xl bg-card border border-border hover:border-primary/30 transition-all active:scale-[0.98]"
              >
                <p className="font-semibold text-foreground">{displayName(lot)}</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {lotRef.primary}
                  {" · "}
                  {(lot.metal_type ?? lot.metalType) === "silver" ? t("silver") : t("gold")}
                  {" · "}
                  {formatPurityValue(lot.metal_type ?? lot.metalType, lot.purity)}
                  {" · "}
                  {t("remainingNetWeight")}: {lot.remaining_net_weight ?? lot.net_weight ?? lot.netWeight}g
                  {lot.pcs > 1 ? ` · ${lot.pcs} ${t("pcs")}` : ""}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {lot.supplier_name} · {formatDate(lot.purchase_date ?? "")}
                </p>
                <div className="flex justify-between items-center mt-2">
                  <div className="flex gap-1 flex-wrap">
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-400">
                      {lotOriginLabel(lot.lot_origin ?? lot.lotOrigin, t)}
                    </span>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400">
                      {materialLotStatusLabel(lot.status, t)}
                    </span>
                  </div>
                  <span className="text-xs text-primary">{lotRef.secondary ?? t("materialLotRefLabel")}</span>
                </div>
              </button>
            );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
