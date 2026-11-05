import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { ArrowLeft, Truck, Package, IndianRupee, Plus } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useLang } from "@/contexts/LangContext";
import { useAuth } from "@/contexts/AuthContext";
import { lineItemDisplayName } from "@/lib/itemDisplay";
import { formatPurityValue } from "@/lib/purity";
import { productStaffReference, purchaseListLabels, purchaseNumberListLabel } from "@/lib/businessRefDisplay";
import { ProductPhotoCapture } from "@/components/ProductPhotoCapture";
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

function intakeTypeLabel(type: string, t: (k: string) => string) {
  switch (type) {
    case "material": return t("intakeMaterial");
    case "melt": return t("intakeMelt");
    case "finished": return t("intakeFinished");
    case "restock": return t("intakeRestock");
    default: return t("legacyIntakeFinished");
  }
}

function lotStatusLabel(status: string, t: (k: string) => string) {
  if (status === "processed") return t("statusProcessed");
  if (status === "consumed") return t("statusConsumed");
  if (status === "cancelled") return t("statusCancelled");
  return t("statusAvailable");
}

export default function PurchaseDetailPage({ id }: { id: number }) {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const { t, lang } = useLang();
  const { user } = useAuth();
  const canEdit = user?.role === "owner" || user?.role === "manager";
  const canUploadProductPhoto =
    user?.role === "owner" || user?.role === "manager" || user?.role === "worker";

  const [purchase, setPurchase] = useState<any>(null);
  const [payments, setPayments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showPayment, setShowPayment] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().split("T")[0]);
  const [paymentNotes, setPaymentNotes] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const [pRes, payRes] = await Promise.all([
        fetch(`/api/purchases/${id}`, { credentials: "include" }),
        fetch(`/api/purchases/${id}/payments`, { credentials: "include" }),
      ]);
      if (!pRes.ok) throw new Error();
      setPurchase(await pRes.json());
      setPayments(payRes.ok ? await payRes.json() : []);
    } catch {
      setPurchase(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [id]);

  const purchaseLabels = purchase ? purchaseListLabels(purchase) : null;

  const handleAddPayment = async () => {
    const amount = parseFloat(paymentAmount);
    if (!amount || amount <= 0) return;
    try {
      const res = await fetch(`/api/purchases/${id}/payments`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount, paymentDate, notes: paymentNotes || undefined }),
      });
      if (!res.ok) throw new Error();
      toast({ title: t("paymentRecorded") });
      setShowPayment(false);
      setPaymentAmount("");
      setPaymentNotes("");
      load();
    } catch {
      toast({ title: t("paymentFailed"), variant: "destructive" });
    }
  };

  if (loading || !purchase) {
    return (
      <div className="mlj-page-canvas p-5 pt-12">
        <div className="h-8 w-40 bg-card rounded-xl animate-pulse mb-4" />
        {[0, 1, 2].map((i) => <div key={i} className="h-24 rounded-2xl bg-card animate-pulse mb-3" />)}
      </div>
    );
  }

  const st = STATUS_STYLES[purchase.status] ?? STATUS_STYLES.pending;
  const statusLabel = purchase.status === "completed" ? t("paid") : purchase.status === "partial" ? t("partial") : t("pending");
  const docUrl = purchase.document_url ?? purchase.documentUrl;

  return (
    <div className="mlj-page-canvas pb-28">
      <div className="px-5 pt-12 pb-4 max-w-lg mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <button onClick={() => navigate("/purchases")} className="p-2.5 rounded-xl bg-card border border-border">
            <ArrowLeft size={18} />
          </button>
          <h1 className="text-xl font-bold flex-1">{t("purchaseDetails")}</h1>
          <span className={`text-xs font-semibold px-3 py-1.5 rounded-full ${st.bg} ${st.text}`}>{statusLabel}</span>
        </div>

        <div className="p-4 rounded-2xl bg-card border border-border mb-4 space-y-2">
          <div className="flex items-center gap-2 text-muted-foreground text-xs uppercase tracking-wide">
            <Truck size={14} /> {t("supplierLabel")}
          </div>
          <p className="font-semibold text-lg">{purchase.supplier_name ?? purchase.supplierName}</p>
          {(purchase.supplier_mobile ?? purchase.supplierMobile) && (
            <p className="text-sm text-muted-foreground">{purchase.supplier_mobile ?? purchase.supplierMobile}</p>
          )}
          {(purchase.supplier_city ?? purchase.supplierCity) && (
            <p className="text-sm text-muted-foreground">{purchase.supplier_city ?? purchase.supplierCity}</p>
          )}
          <div className="flex justify-between text-sm pt-2 border-t border-border gap-2">
            <div className="min-w-0 space-y-1">
              <p className="text-xs text-muted-foreground">
                <span>{t("purchaseNumberInternal")}: </span>
                <span className="font-mono text-foreground">
                  {purchase ? purchaseNumberListLabel(purchase) : "—"}
                </span>
              </p>
              <p className="text-xs text-muted-foreground">
                <span>{t("supplierBillNumber")}: </span>
                <span className="font-mono">
                  {purchaseLabels?.supplierBill ?? t("notProvided")}
                </span>
              </p>
            </div>
            <span className="shrink-0">{formatDate(purchase.purchase_date ?? purchase.purchaseDate)}</span>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-card border border-border mb-4">
          <div className="flex items-center gap-2 text-muted-foreground text-xs uppercase tracking-wide mb-3">
            <Package size={14} /> {t("itemsLabel2")} ({purchase.items?.length ?? 0})
          </div>
          <div className="space-y-3">
            {(purchase.items ?? []).map((it: any) => {
              const intake = it.intake_type ?? it.intakeType ?? "finished";
              const isMaterial = intake === "material" || intake === "melt";
              return (
                <div key={it.id} className="pb-3 border-b border-border last:border-0 last:pb-0">
                  <p className="font-medium">{lineItemDisplayName(it, lang)}</p>
                  <p className="text-xs text-primary font-semibold mt-0.5">{t("intakeLabel")}: {intakeTypeLabel(intake, t)}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {it.metalType === "silver" ? t("silver") : t("gold")} · {formatPurityValue(it.metalType, it.purity)} · {it.pcs} {t("pcs")} · {it.netWeight}g {t("netWt")}
                  </p>
                  {isMaterial && (
                    <div className="mt-1.5 px-2 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20">
                      <p className="text-xs text-amber-400">{t("notRetailProduct")}</p>
                      {it.material_lot_id && (
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {t("materialStockLot")}{" "}
                          {it.material_lot_code ? (
                            <span className="font-mono">{it.material_lot_code}</span>
                          ) : (
                            `#${it.material_lot_id}`
                          )}{" "}
                          · {lotStatusLabel(it.material_lot_status ?? "available", t)}
                        </p>
                      )}
                    </div>
                  )}
                  {(intake === "finished" || intake === "restock") && it.product_id && (
                    <>
                      <p className="text-xs text-muted-foreground font-mono mt-0.5">
                        {productStaffReference({
                          id: it.product_id,
                          barcode: it.product_barcode,
                          display_code: it.product_display_code,
                          item_type_key: it.item_type_key,
                          category: it.productCategory,
                          metal_type: it.metalType,
                        }).primary}
                      </p>
                      {canUploadProductPhoto && (
                        <div className="mt-2 rounded-xl border border-border bg-background/60 p-2.5">
                          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide mb-1">
                            {t("takePhoto")} · {t("chooseFromGallery")}
                          </p>
                          <ProductPhotoCapture
                            productId={Number(it.product_id)}
                            images={(it.productImages ?? []).map((img: any) => ({
                              id: img.id,
                              url: img.url,
                            }))}
                            onAttached={() => {
                              toast({ title: t("photoUploaded") });
                              load();
                            }}
                            onError={(message) => {
                              toast({ title: message || t("photoUploadFailedFormat"), variant: "destructive" });
                            }}
                          />
                        </div>
                      )}
                    </>
                  )}
                  {it.metalRate && (
                    <p className="text-xs text-muted-foreground">{t("rateLabel")}: ₹{Number(it.metalRate).toLocaleString("en-IN")}/g</p>
                  )}
                  <p className="text-sm font-semibold text-right mt-1">{formatAmount(it.lineTotal)}</p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-card border border-border mb-4 space-y-2">
          <div className="flex justify-between text-sm"><span className="text-muted-foreground">{t("totalLabel")}</span><span className="font-bold">{formatAmount(purchase.total_amount ?? purchase.totalAmount)}</span></div>
          <div className="flex justify-between text-sm"><span className="text-muted-foreground">{t("paidLabel")}</span><span className="text-emerald-400">{formatAmount(purchase.amount_paid ?? purchase.amountPaid)}</span></div>
          <div className="flex justify-between text-sm"><span className="text-muted-foreground">{t("balanceDue")}</span><span className="text-amber-400 font-semibold">{formatAmount(purchase.remaining_amount ?? purchase.remainingAmount)}</span></div>
          {parseFloat(purchase.gst_amount ?? purchase.gstAmount ?? 0) > 0 && (
            <div className="flex justify-between text-sm"><span className="text-muted-foreground">{t("gst")}</span><span>{formatAmount(purchase.gst_amount ?? purchase.gstAmount)}</span></div>
          )}
        </div>

        {docUrl && (
          <a href={docUrl} target="_blank" rel="noopener noreferrer"
            className="block mb-4 p-3 rounded-xl bg-primary/10 text-primary text-sm font-semibold text-center">
            {t("viewAttachedDoc")}
          </a>
        )}

        {purchase.notes && (
          <div className="p-4 rounded-2xl bg-card border border-border mb-4">
            <p className="text-xs text-muted-foreground uppercase mb-1">{t("notes")}</p>
            <p className="text-sm">{purchase.notes}</p>
          </div>
        )}

        <div className="p-4 rounded-2xl bg-card border border-border mb-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2 text-muted-foreground text-xs uppercase tracking-wide">
              <IndianRupee size={14} /> {t("payments")}
            </div>
            {canEdit && parseFloat(purchase.remaining_amount ?? purchase.remainingAmount) > 0 && (
              <button onClick={() => setShowPayment(true)} className="flex items-center gap-1 text-xs font-semibold text-primary">
                <Plus size={14} /> {t("addPayment")}
              </button>
            )}
          </div>
          {payments.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noPaymentsYet")}</p>
          ) : (
            payments.map((p) => (
              <div key={p.id} className="flex justify-between py-2 border-b border-border last:border-0 text-sm">
                <span>{formatDate(p.paymentDate)}</span>
                <span className="font-semibold">{formatAmount(p.amount)}</span>
              </div>
            ))
          )}
        </div>

        {showPayment && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-4">
            <div className="w-full max-w-sm bg-card rounded-2xl p-5 border border-border space-y-3">
              <h3 className="font-bold">{t("recordPayment")}</h3>
              <input value={paymentAmount} onChange={(e) => setPaymentAmount(e.target.value)} placeholder={t("amount")} type="number"
                className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-sm" />
              <input type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-sm" />
              <input value={paymentNotes} onChange={(e) => setPaymentNotes(e.target.value)} placeholder={t("optionalNotes")}
                className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-sm" />
              <div className="flex gap-2">
                <button onClick={() => setShowPayment(false)} className="flex-1 py-2.5 rounded-xl border border-border">{t("cancel")}</button>
                <button onClick={handleAddPayment} className="flex-1 py-2.5 rounded-xl bg-primary text-primary-foreground font-semibold">{t("save")}</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
