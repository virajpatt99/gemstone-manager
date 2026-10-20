import { useState, useEffect, useMemo } from "react";
import { useLocation, useSearch } from "wouter";
import { ArrowLeft, Search, FlaskConical } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useLang } from "@/contexts/LangContext";
import { ProductPurityPicker } from "@/components/ProductPurityPicker";
import { getItemDisplayName } from "@/lib/itemDisplay";
import { formatPurityValue } from "@/lib/purity";
import { materialLotStatusLabel, canRefineMaterialLot } from "@/lib/materialStockStatus";
import { ConsequentialConfirm } from "@/components/ConsequentialConfirm";

const fmt = (v: number | string | null | undefined) =>
  v != null ? "₹" + Number(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—";

function parseG(raw: string): number | null {
  const n = parseFloat(raw.trim());
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 1000) / 1000;
}

function fmtG(n: number): string {
  return n.toFixed(3);
}

export default function MaterialStockRefinePage() {
  const [, navigate] = useLocation();
  const searchString = useSearch();
  const { toast } = useToast();
  const { t, lang } = useLang();

  const preselectedId = useMemo(() => {
    const params = new URLSearchParams(searchString);
    const raw = params.get("lot");
    const id = raw ? parseInt(raw, 10) : NaN;
    return Number.isNaN(id) ? null : id;
  }, [searchString]);

  const [query, setQuery] = useState("");
  const [lots, setLots] = useState<any[]>([]);
  const [selected, setSelected] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [askConfirm, setAskConfirm] = useState(false);
  const [notes, setNotes] = useState("");
  const [inputWeight, setInputWeight] = useState("");
  const [outputWeight, setOutputWeight] = useState("");
  const [outputPurity, setOutputPurity] = useState("");

  const remaining = useMemo(() => {
    if (!selected) return 0;
    const r = selected.remaining_net_weight ?? selected.remainingNetWeight;
    if (r != null) return parseFloat(String(r));
    return parseFloat(String(selected.net_weight ?? selected.netWeight ?? 0));
  }, [selected]);

  const inputNum = parseG(inputWeight);
  const outputNum = parseG(outputWeight);
  const wastageNum =
    inputNum != null && outputNum != null && inputNum >= outputNum
      ? Math.round((inputNum - outputNum) * 1000) / 1000
      : null;

  useEffect(() => {
    if (preselectedId) {
      setLoading(true);
      fetch(`/api/material-stock/${preselectedId}`, { credentials: "include" })
        .then((r) => (r.ok ? r.json() : null))
        .then((lot) => {
          if (lot && canRefineMaterialLot(lot.status, lot.lot_origin ?? lot.lotOrigin)) {
            setSelected(lot);
          } else if (lot) {
            toast({ title: t("lotNotAvailable"), variant: "destructive" });
          }
          setLots([]);
        })
        .finally(() => setLoading(false));
      return;
    }

    setLoading(true);
    fetch(`/api/material-stock?${new URLSearchParams({ q: query.trim() }).toString()}`, { credentials: "include" })
      .then((r) => r.json())
      .then((data) => {
        const rows = Array.isArray(data) ? data : [];
        setLots(
          rows.filter(
            (lot) =>
              canRefineMaterialLot(lot.status, lot.lot_origin ?? lot.lotOrigin) &&
              (lot.lot_origin ?? lot.lotOrigin) !== "refinement",
          ),
        );
      })
      .catch(() => setLots([]))
      .finally(() => setLoading(false));
  }, [preselectedId, query, t, toast]);

  useEffect(() => {
    if (!selected) return;
    const rem = remaining;
    setInputWeight(fmtG(rem > 0 ? rem : 0));
    const metal = (selected.metal_type ?? selected.metalType) === "silver" ? "silver" : "gold";
    setOutputPurity(selected.purity ?? (metal === "silver" ? "925" : "22K"));
    setOutputWeight("");
  }, [selected, remaining]);

  const displayName = (lot: any) =>
    getItemDisplayName(
      { itemTypeKey: lot.item_type_key, name: lot.material_name, transactionName: lot.purchase_item_description },
      lang,
    );

  const handleConfirm = async () => {
    if (!selected?.id) return;
    if (inputNum == null || inputNum <= 0) {
      toast({ title: t("inputWeight"), variant: "destructive" });
      return;
    }
    if (outputNum == null || outputNum <= 0) {
      toast({ title: t("outputWeight"), variant: "destructive" });
      return;
    }
    if (outputNum > inputNum) {
      toast({ title: t("outputWeight"), variant: "destructive" });
      return;
    }
    if (inputNum > remaining) {
      toast({ title: t("exceedsAvailableMaterial"), variant: "destructive" });
      return;
    }
    if (!outputPurity.trim()) {
      toast({ title: t("outputPurity"), variant: "destructive" });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/material-refinements", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          materialLotId: selected.id,
          inputWeight: inputNum,
          outputWeight: outputNum,
          outputPurity: outputPurity.trim(),
          notes: notes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t("refineFailed"));
      toast({ title: t("refineRecorded") });
      const resultingId = data.resultingMaterialLot?.id ?? data.resulting_material_lot?.id;
      navigate(resultingId ? `/material-stock/${resultingId}` : `/material-stock/${selected.id}`);
    } catch (err: any) {
      toast({ title: err.message || t("refineFailed"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const metalType = (selected?.metal_type ?? selected?.metalType) === "silver" ? "silver" : "gold";
  const originalWeight = selected?.original_net_weight ?? selected?.originalNetWeight ?? selected?.net_weight ?? selected?.netWeight;

  return (
    <div className="mlj-page-canvas pb-32">
      <div className="px-5 pt-12 pb-4 max-w-lg mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <button
            onClick={() => navigate(selected ? `/material-stock/${selected.id}` : "/material-stock")}
            className="p-2.5 rounded-xl bg-card border border-border"
          >
            <ArrowLeft size={18} />
          </button>
          <h1 className="text-xl font-bold flex-1">{t("refineReworkTitle")}</h1>
        </div>

        {!selected && !preselectedId && (
          <>
            <p className="text-sm text-muted-foreground mb-3">{t("selectSourceMaterial")}</p>
            <div className="flex gap-2 mb-4">
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("searchMaterialLots")}
                className="flex-1 px-3 py-2.5 rounded-xl bg-card border border-border text-sm"
              />
              <button type="button" className="px-3 py-2.5 rounded-xl bg-primary text-primary-foreground">
                <Search size={16} />
              </button>
            </div>
            {loading ? (
              <div className="h-24 rounded-2xl bg-card animate-pulse" />
            ) : lots.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">{t("noMaterialLotsAvailable")}</p>
            ) : (
              <div className="space-y-2 mb-6">
                {lots.map((lot) => (
                  <button
                    key={lot.id}
                    type="button"
                    onClick={() => setSelected(lot)}
                    className="w-full text-left p-4 rounded-2xl bg-card border border-border hover:border-primary/30"
                  >
                    <p className="font-semibold">{displayName(lot)}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {lot.bill_number ?? `#${lot.purchase_id}`}
                      {" · "}
                      {(lot.metal_type) === "silver" ? t("silver") : t("gold")} {formatPurityValue(lot.metal_type, lot.purity)}
                      {" · "}
                      {t("remainingNetWeight")}: {lot.remaining_net_weight ?? lot.net_weight}g
                    </p>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 mt-2 inline-block">
                      {materialLotStatusLabel(lot.status, t)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {selected && (
          <section className="mb-6 p-4 rounded-2xl bg-card border border-border space-y-3">
            <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{t("sourceMaterial")}</h2>
            <p className="font-semibold text-lg">{displayName(selected)}</p>
            <p className="text-sm text-muted-foreground">
              {metalType === "silver" ? t("silver") : t("gold")}
              {" · "}
              {formatPurityValue(metalType, selected.purity)}
            </p>
            <p className="text-sm">
              {t("originalNetWeight")}: <span className="font-medium">{originalWeight}g</span>
            </p>
            <p className="text-sm">
              {t("remainingNetWeight")}: <span className="font-semibold text-primary">{fmtG(remaining)}g</span>
            </p>
            <p className="text-sm">
              {t("purchaseReference")}: <span className="font-mono font-medium">{selected.bill_number ?? `#${selected.purchase_id}`}</span>
            </p>
            {selected.line_total != null && (
              <p className="text-sm text-muted-foreground">{t("lineTotal")}: {fmt(selected.line_total)}</p>
            )}
            {!preselectedId && (
              <button type="button" onClick={() => setSelected(null)} className="text-xs text-primary font-semibold">
                {t("selectSourceMaterial")}
              </button>
            )}

            <input
              value={inputWeight}
              onChange={(e) => setInputWeight(e.target.value)}
              placeholder={t("inputWeight")}
              className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-sm"
            />
            <input
              value={outputWeight}
              onChange={(e) => setOutputWeight(e.target.value)}
              placeholder={t("outputWeight")}
              className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-sm"
            />
            {wastageNum != null && (
              <p className="text-sm text-muted-foreground">
                {t("wastageWeight")}: <span className="font-medium">{fmtG(wastageNum)}g</span>
              </p>
            )}

            <ProductPurityPicker
              metalType={metalType}
              purity={outputPurity}
              onPurityChange={setOutputPurity}
              t={t}
            />

            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t("notes")}
              className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-sm min-h-[60px]"
            />

            {inputNum != null && outputNum != null && outputNum > 0 && (
              <div className="p-3 rounded-xl bg-muted/50 text-sm space-y-1">
                <p className="text-xs font-semibold text-muted-foreground uppercase">{t("refineSummary")}</p>
                <p>{fmtG(inputNum)}g → {fmtG(outputNum)}g ({t("wastageWeight")}: {fmtG(wastageNum ?? 0)}g)</p>
                <p>{t("outputPurity")}: {formatPurityValue(metalType, outputPurity)}</p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setAskConfirm(true)}
              disabled={saving || loading}
              className="w-full py-3.5 rounded-xl bg-primary text-primary-foreground font-bold flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <FlaskConical size={18} />
              {saving ? t("saving") : t("refineReworkConfirm")}
            </button>
            <ConsequentialConfirm
              open={askConfirm}
              title={t("refineReworkConfirm")}
              body={t("cannotBeUndone")}
              confirmLabel={saving ? t("saving") : t("relinkConfirmAction")}
              cancelLabel={t("cancel")}
              pending={saving}
              onCancel={() => setAskConfirm(false)}
              onConfirm={() => {
                setAskConfirm(false);
                void handleConfirm();
              }}
            />
          </section>
        )}
      </div>
    </div>
  );
}
