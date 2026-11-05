import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { ArrowLeft, FlaskConical, PackagePlus } from "lucide-react";
import { useLang } from "@/contexts/LangContext";
import { getItemDisplayName } from "@/lib/itemDisplay";
import { formatPurityValue } from "@/lib/purity";
import { materialLotStaffReference, purchaseListLabels } from "@/lib/businessRefDisplay";
import {
  materialLotStatusLabel,
  lotOriginLabel,
  canRefineMaterialLot,
  canCreateFinishedProductFromLot,
  canCreateFinishedProductFromRefinement,
} from "@/lib/materialStockStatus";

const fmt = (v: number | string | null | undefined) =>
  v != null ? "₹" + Number(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—";

function formatDate(d: string) {
  return new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function readRemaining(lot: any): number {
  const r = lot.remaining_net_weight ?? lot.remainingNetWeight;
  if (r != null) return parseFloat(String(r));
  return parseFloat(String(lot.net_weight ?? lot.netWeight ?? 0));
}

export default function MaterialStockDetailPage({ id }: { id: number }) {
  const [, navigate] = useLocation();
  const { t, lang } = useLang();
  const [lot, setLot] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/material-stock/${id}`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then(setLot)
      .catch(() => setLot(null))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <div className="mlj-page-canvas flex items-center justify-center">
        <div className="h-24 w-full max-w-lg mx-auto rounded-2xl bg-card animate-pulse mx-5" />
      </div>
    );
  }

  if (!lot) {
    return (
      <div className="mlj-page-canvas px-5 pt-12 max-w-lg mx-auto">
        <button onClick={() => navigate("/material-stock")} className="p-2.5 rounded-xl bg-card border border-border mb-4">
          <ArrowLeft size={18} />
        </button>
        <p className="text-muted-foreground">{t("loadFailed")}</p>
      </div>
    );
  }

  const displayName = getItemDisplayName(
    { itemTypeKey: lot.item_type_key, name: lot.material_name, transactionName: lot.purchase_item_description },
    lang,
  );

  const lotOrigin = lot.lot_origin ?? lot.lotOrigin ?? "purchase";
  const remaining = readRemaining(lot);
  const original = lot.original_net_weight ?? lot.originalNetWeight ?? lot.net_weight ?? lot.netWeight;

  const canRefine = canRefineMaterialLot(lot.status, lotOrigin);
  const canCreateProduct = canCreateFinishedProductFromLot(lot.status, remaining, lotOrigin);
  const pendingLegacyRefinement = (lot.refinements ?? []).find(
    (ref: any) => ref.is_legacy && canCreateFinishedProductFromRefinement(ref.resulting_product_id, true),
  );

  const lotRef = materialLotStaffReference(lot);
  const purchaseLabels = lot.purchase_id
    ? purchaseListLabels({
        id: lot.purchase_id,
        purchase_number: lot.purchase_number,
        bill_number: lot.bill_number,
      })
    : null;

  return (
    <div className="mlj-page-canvas pb-32">
      <div className="px-5 pt-12 pb-4 max-w-lg mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <button onClick={() => navigate("/material-stock")} className="p-2.5 rounded-xl bg-card border border-border">
            <ArrowLeft size={18} />
          </button>
          <div className="flex-1 min-w-0">
            <h1 className="text-xl font-bold truncate">{lotRef.primary}</h1>
            {lotRef.secondary ? (
              <p className="text-xs text-muted-foreground">{lotRef.secondary}</p>
            ) : null}
          </div>
        </div>

        <section className="mb-5 p-4 rounded-2xl bg-card border border-border space-y-2">
          <div className="flex gap-2 flex-wrap">
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-400">
              {lotOriginLabel(lotOrigin, t)}
            </span>
            <span className="text-xs font-semibold px-2 py-1 rounded-full bg-amber-500/15 text-amber-400">
              {materialLotStatusLabel(lot.status, t)}
            </span>
          </div>
          <p className="font-semibold text-lg">{displayName}</p>
          <p className="text-sm text-muted-foreground">
            {(lot.metal_type ?? lot.metalType) === "silver" ? t("silver") : t("gold")}
            {" · "}
            {formatPurityValue(lot.metal_type ?? lot.metalType, lot.purity)}
            {lot.pcs > 1 ? ` · ${lot.pcs} ${t("pcs")}` : ""}
          </p>
          <p className="text-sm">
            {t("originalNetWeight")}: <span className="font-medium">{original}g</span>
          </p>
          <p className="text-sm">
            {t("remainingNetWeight")}: <span className="font-semibold text-primary">{remaining.toFixed(3)}g</span>
          </p>
        </section>

        {lot.parent_lot && (
          <section className="mb-5 p-4 rounded-2xl bg-card border border-border space-y-2 text-sm">
            <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{t("parentMaterialLot")}</h2>
            <button
              type="button"
              onClick={() => navigate(`/material-stock/${lot.parent_lot.id}`)}
              className="text-primary font-semibold"
            >
              #{lot.parent_lot.id} · {lot.parent_lot.net_weight}g →
            </button>
          </section>
        )}

        {lotOrigin !== "opening" && lot.purchase_id && (
          <section className="mb-5 p-4 rounded-2xl bg-card border border-border space-y-2 text-sm">
            <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{t("purchaseReference")}</h2>
            <p className="text-sm">
              <span className="text-muted-foreground">{t("purchaseNumberInternal")}: </span>
              <span className="font-mono font-medium">
                {purchaseLabels?.purchaseNumber ?? purchaseLabels?.primary ?? `#${lot.purchase_id}`}
              </span>
            </p>
            <p className="text-xs text-muted-foreground">
              <span>{t("supplierBillNumber")}: </span>
              <span className="font-mono">{purchaseLabels?.supplierBill ?? t("notProvided")}</span>
            </p>
            <p className="text-muted-foreground">{formatDate(lot.purchase_date ?? "")}</p>
            {lot.line_total != null && (
              <p>{t("lineTotal")}: {fmt(lot.line_total)}</p>
            )}
            <button
              type="button"
              onClick={() => navigate(`/purchases/${lot.purchase_id}`)}
              className="text-primary text-sm font-semibold mt-1"
            >
              {t("viewDocument")} →
            </button>
          </section>
        )}

        {(lotOrigin === "opening" || (lot.status === "available" || lot.status === "partially_consumed")) && (
          <button
            type="button"
            onClick={() => navigate(`/material-stock/${lot.id}/adjust`)}
            className="w-full mb-5 h-11 bg-card border border-border rounded-xl text-sm font-semibold"
          >
            {t("materialAdjustmentAction")}
          </button>
        )}

        {(lot.refinements?.length ?? 0) > 0 && (
          <section className="mb-5 p-4 rounded-2xl bg-card border border-border space-y-3">
            <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{t("processingHistory")}</h2>
            {lot.refinements.map((ref: any) => (
              <div key={ref.id} className="pb-2 border-b border-border last:border-0 last:pb-0 space-y-1">
                <p className="font-mono text-sm font-semibold text-primary">{ref.refinement_number}</p>
                <p className="text-xs text-muted-foreground">{formatDate(ref.created_at)}</p>
                {ref.input_weight != null && ref.output_weight != null && (
                  <p className="text-xs">
                    {ref.input_weight}g → {ref.output_weight}g ({t("wastageWeight")}: {ref.wastage_weight}g)
                  </p>
                )}
                {ref.resulting_material_lot_id && (
                  <button
                    type="button"
                    onClick={() => navigate(`/material-stock/${ref.resulting_material_lot_id}`)}
                    className="text-xs text-primary font-semibold"
                  >
                    {t("resultingMaterialLot")} #{ref.resulting_material_lot_id} →
                  </button>
                )}
              </div>
            ))}
          </section>
        )}

        {(lot.resulting_material_lots?.length ?? 0) > 0 && (
          <section className="mb-5 p-4 rounded-2xl bg-card border border-border space-y-2">
            <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{t("resultingMaterialLot")}</h2>
            {lot.resulting_material_lots.map((rl: any) => (
              <button
                key={rl.id}
                type="button"
                onClick={() => navigate(`/material-stock/${rl.id}`)}
                className="w-full text-left text-sm py-1 text-primary font-semibold"
              >
                #{rl.id} · {rl.remaining_net_weight ?? rl.net_weight}g {formatPurityValue(lot.metal_type, rl.purity)} →
              </button>
            ))}
          </section>
        )}

        {(lot.products_from_lot?.length ?? 0) > 0 && (
          <section className="mb-5 p-4 rounded-2xl bg-card border border-border space-y-2">
            <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{t("productsFromLot")}</h2>
            {lot.products_from_lot.map((p: any) => (
              <button
                key={p.id}
                type="button"
                onClick={() => navigate(`/products/${p.id}`)}
                className="w-full text-left text-sm py-1 text-primary font-semibold"
              >
                {p.name} · {p.barcode} · {p.quantity}×{p.weight}g →
              </button>
            ))}
          </section>
        )}

        <div className="flex flex-col gap-2">
          {canRefine && (
            <button
              type="button"
              onClick={() => navigate(`/material-stock/refine?lot=${lot.id}`)}
              className="w-full py-3.5 rounded-xl bg-primary text-primary-foreground font-bold flex items-center justify-center gap-2"
            >
              <FlaskConical size={18} />
              {t("refineRework")}
            </button>
          )}

          {canCreateProduct && (lot.status === "available" || lot.status === "partially_consumed" || lotOrigin === "refinement") && (
            <button
              type="button"
              onClick={() => navigate(`/material-stock/create-product?lot=${lot.id}`)}
              className="w-full py-3.5 rounded-xl bg-emerald-600 text-white font-bold flex items-center justify-center gap-2"
            >
              <PackagePlus size={18} />
              {t("createFinishedProduct")}
            </button>
          )}

          {canCreateProduct && lot.status === "processed" && pendingLegacyRefinement && (
            <button
              type="button"
              onClick={() => navigate(`/material-stock/create-product?refinement=${pendingLegacyRefinement.id}`)}
              className="w-full py-3.5 rounded-xl bg-emerald-600 text-white font-bold flex items-center justify-center gap-2"
            >
              <PackagePlus size={18} />
              {t("createFinishedProduct")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
