import { useState } from "react";
import { useLocation } from "wouter";
import { motion } from "framer-motion";
import { ArrowLeft, User, Package, Plus, IndianRupee, Printer, Repeat, Ban, Trash2, MessageCircle } from "lucide-react";
import {
  invoiceFromSavedSale,
  printGSTInvoice,
  type InvoiceSnapshot,
} from "@/lib/gst-invoice";
import {
  downloadInvoicePrintBlob,
  openPrintInvoiceForShare,
  shareInvoiceOnWhatsApp,
  sharePreparedInvoiceFile,
} from "@/lib/shareInvoiceWhatsApp";
import type { Language } from "@/lib/i18n";
import { useAuth } from "@/contexts/AuthContext";
import {
  useGetSale,
  useGetSalePayments,
  useAddPayment,
  getGetSaleQueryKey,
  getGetSalePaymentsQueryKey,
  getListSalesQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useLang } from "@/contexts/LangContext";
import { getPaymentMethodLabel } from "@/lib/invoice-i18n";
import { isSaleVoided, saleStatusLabelKey, saleStatusStyleKey } from "@/lib/saleStatusDisplay";
import { formatRupees } from "@/lib/moneyFormat";
import { saleInvoiceListLabel } from "@/lib/businessRefDisplay";

const PAYMENT_METHOD_KEYS = ["cash", "upi", "bank_transfer", "card", "mixed"] as const;
type PaymentMethodKey = (typeof PAYMENT_METHOD_KEYS)[number];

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

export default function SaleDetailPage({ id }: { id: number }) {
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { t, lang } = useLang();
  const { user } = useAuth();
  const canEdit = user?.role === "owner";
  const canExchange = user?.role === "owner" || user?.role === "manager";
  const canVoid = canExchange;
  const canDeleteVoided = user?.role === "owner";
  const addPayment = useAddPayment();
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [showVoidModal, setShowVoidModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmInvoice, setDeleteConfirmInvoice] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [sharingWa, setSharingWa] = useState(false);
  const [waFallback, setWaFallback] = useState<{
    blob: Blob;
    fileName: string;
    waUrl: string;
    note: string;
    snapshot: InvoiceSnapshot;
    lang: Language;
  } | null>(null);
  const [waNativeReady, setWaNativeReady] = useState<{
    file: File;
    blob: Blob;
    fileName: string;
  } | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [voiding, setVoiding] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().split("T")[0]);
  const [paymentNotes, setPaymentNotes] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodKey>("cash");

  const { data: sale, isLoading } = useGetSale(id, { query: { enabled: !!id, queryKey: getGetSaleQueryKey(id) } });
  const { data: payments } = useGetSalePayments(id, { query: { enabled: !!id, queryKey: getGetSalePaymentsQueryKey(id) } });

  const handleAddPayment = () => {
    if (!paymentAmount) return;
    addPayment.mutate(
      {
        id,
        data: {
          amount: parseFloat(paymentAmount),
          paymentDate,
          notes: paymentNotes || undefined,
          paymentMethod,
        },
      },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getGetSaleQueryKey(id) });
          queryClient.invalidateQueries({ queryKey: getGetSalePaymentsQueryKey(id) });
          queryClient.invalidateQueries({ queryKey: getListSalesQueryKey() });
          toast({ title: t("paymentRecorded") });
          setShowPaymentModal(false);
          setPaymentAmount("");
          setPaymentNotes("");
          setPaymentMethod("cash");
        },
        onError: () => toast({ title: t("paymentFailed"), variant: "destructive" }),
      }
    );
  };

  if (isLoading || !sale) {
    return (
      <div className="mlj-page-canvas">
        <div className="p-5 pt-12 flex flex-col gap-4">
          <div className="h-8 w-40 bg-card rounded-xl animate-pulse" />
          {[0,1,2].map(i => <div key={i} className="h-24 rounded-2xl bg-card animate-pulse" />)}
        </div>
      </div>
    );
  }

  const s = sale as any;
  const isVoided = isSaleVoided(s);
  const statusStyle = STATUS_STYLES[saleStatusStyleKey(s)] ?? STATUS_STYLES.pending;
  const statusKey = saleStatusLabelKey(s);
  const invoiceDisplay = saleInvoiceListLabel(s);
  const lineItems = s.items?.length
    ? s.items
    : [{ productId: s.productId, productName: s.productName, productCategory: s.productCategory, pcs: 1 }];

  const handleVoidSale = async () => {
    if (!voidReason.trim()) return;
    setVoiding(true);
    try {
      const res = await fetch(`/api/sales/${id}/void`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ reason: voidReason.trim() }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error ?? "Failed");
      queryClient.invalidateQueries({ queryKey: getGetSaleQueryKey(id) });
      queryClient.invalidateQueries({ queryKey: getListSalesQueryKey() });
      toast({ title: t("voidSaleSuccess") });
      setShowVoidModal(false);
      setVoidReason("");
    } catch (err) {
      toast({
        title: t("voidSaleFailed"),
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      });
    } finally {
      setVoiding(false);
    }
  };

  const handleDeleteVoidedSale = async () => {
    const expected = String(s.invoiceNumber ?? s.invoice_number ?? "").trim();
    if (!expected || deleteConfirmInvoice.trim() !== expected) {
      toast({ title: "Type the exact invoice number to confirm", variant: "destructive" });
      return;
    }
    setDeleting(true);
    try {
      const res = await fetch(`/api/sales/${id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ confirmInvoiceNumber: deleteConfirmInvoice.trim() }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error ?? "Failed");
      queryClient.invalidateQueries({ queryKey: getListSalesQueryKey() });
      toast({ title: "Voided bill removed from lists (invoice number retained)" });
      setShowDeleteModal(false);
      navigate("/sales");
    } catch (err) {
      toast({
        title: "Could not delete voided bill",
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="mlj-page-canvas pb-28">
      <div className="px-5 pt-12 pb-4">
        <div className="flex flex-col gap-3 mb-6">
          <div className="flex items-center gap-3 min-w-0">
            <button onClick={() => navigate("/sales")} data-testid="button-back" className="flex shrink-0 items-center gap-1.5 px-3 py-2.5 rounded-xl bg-card border border-border hover:bg-secondary hover:border-primary/40 transition-all active:scale-95">
              <ArrowLeft size={18} className="text-foreground" />
              <span className="text-foreground text-sm font-medium">{t("back")}</span>
            </button>
            <h1 className="text-xl font-bold text-foreground flex-1 min-w-0 truncate">{t("saleDetails")}</h1>
            <span className={`shrink-0 text-xs font-semibold px-3 py-1.5 rounded-full ${statusStyle.bg} ${statusStyle.text}`}>
              {t(statusKey as any)}
            </span>
          </div>
          <p className="text-sm font-mono text-primary" data-testid="sale-invoice-number">
            <span className="text-muted-foreground font-sans">{t("invoiceNoLabel")}: </span>
            {invoiceDisplay}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {canExchange && !isVoided && (
              <button
                onClick={() => navigate(`/exchanges/new?saleId=${s.id}`)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-card border border-border text-sm font-semibold active:scale-95 transition-all"
              >
                <Repeat size={16} /> Exchange
              </button>
            )}
            {canVoid && !isVoided && (
              <button
                data-testid="button-void-sale"
                onClick={() => setShowVoidModal(true)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-sm font-semibold active:scale-95 transition-all"
              >
                <Ban size={16} /> {t("voidSale")}
              </button>
            )}
            <button
              onClick={() => {
                const ok = printGSTInvoice(
                  invoiceFromSavedSale(s, {
                    name: s.customerName,
                    mobile: s.customerMobile,
                    city: s.customerCity,
                    address: s.customerAddress,
                    id: s.customerId,
                    gstin: s.customerGstin ?? s.customer_gstin ?? null,
                  }, lang),
                  lang,
                );
                if (!ok) toast({ title: t("allowPopupsPrint"), variant: "destructive" });
              }}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-primary/15 text-primary text-sm font-semibold active:scale-95 transition-all"
            >
              <Printer size={16} /> Print Invoice
            </button>
            {!isVoided && (
              <button
                type="button"
                data-testid="button-share-whatsapp-invoice"
                disabled={sharingWa}
                onClick={async () => {
                  setSharingWa(true);
                  try {
                    const snapshot = invoiceFromSavedSale(s, {
                      name: s.customerName,
                      mobile: s.customerMobile,
                      city: s.customerCity,
                      address: s.customerAddress,
                      id: s.customerId,
                      gstin: s.customerGstin ?? s.customer_gstin ?? null,
                    }, lang);
                    const result = await shareInvoiceOnWhatsApp({
                      snapshot,
                      customerMobile: s.customerMobile,
                      lang,
                    });
                    if (!result.ok) {
                      if (result.error === "share_cancelled") return;
                      const msg =
                        result.error === "no_mobile"
                          ? "Customer mobile number is missing — update the customer contact"
                          : result.error === "invalid_mobile"
                            ? "Customer mobile number is invalid"
                            : result.error === "pdf_failed"
                              ? (result.detail?.trim()
                                  || "Could not prepare the Print Invoice document")
                              : "Could not open share sheet";
                      toast({
                        title: msg,
                        description:
                          result.error === "pdf_failed" && result.code
                            ? `Code: ${result.code}`
                            : undefined,
                        variant: "destructive",
                      });
                      return;
                    }
                    if (result.mode === "web-share-file") {
                      toast({ title: "Choose WhatsApp, then Send" });
                      return;
                    }
                    if (result.mode === "native-share-ready") {
                      setWaNativeReady({
                        file: result.file,
                        blob: result.blob,
                        fileName: result.fileName,
                      });
                      return;
                    }
                    setWaFallback({
                      blob: result.blob,
                      fileName: result.fileName,
                      waUrl: result.waUrl,
                      note: result.note,
                      snapshot: result.snapshot,
                      lang: result.lang,
                    });
                  } finally {
                    setSharingWa(false);
                  }
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/15 text-emerald-400 text-sm font-semibold active:scale-95 transition-all disabled:opacity-40"
              >
                <MessageCircle size={16} /> Share on WhatsApp
              </button>
            )}
            {canDeleteVoided && isVoided && (
              <button
                type="button"
                data-testid="button-delete-voided-sale"
                onClick={() => {
                  setDeleteConfirmInvoice("");
                  setShowDeleteModal(true);
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-destructive/15 text-destructive text-sm font-semibold active:scale-95 transition-all"
              >
                <Trash2 size={16} /> Delete voided bill
              </button>
            )}
          </div>
        </div>

        <div className="bg-card border border-border rounded-2xl p-5 mb-4">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-12 h-12 rounded-full bg-primary/20 flex items-center justify-center">
              <User size={22} className="text-primary" />
            </div>
            <div>
              <p className="font-bold text-foreground text-lg">{s.customerName}</p>
              <p className="text-muted-foreground text-sm">{s.customerMobile}</p>
              {s.customerCity && (
                <p className="text-muted-foreground text-xs mt-0.5" data-testid="sale-customer-city">{s.customerCity}</p>
              )}
            </div>
            <button onClick={() => navigate(`/customers/${s.customerId}`)} className="ml-auto text-primary text-sm">
              {t("view")}
            </button>
          </div>
          <div className="flex flex-col gap-2">
            {lineItems.map((it: any, idx: number) => (
              <div key={it.id ?? idx} className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-primary/15 flex items-center justify-center shrink-0">
                  <Package size={20} className="text-primary" />
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-foreground truncate">{it.productName}</p>
                  <p className="text-muted-foreground text-xs capitalize">
                    {[it.productCategory, it.netWeight ? `${it.netWeight}g` : null, it.purity, it.pcs > 1 ? `${it.pcs} pcs` : null].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <div className="ml-auto text-right shrink-0">
                  {it.lineTotal != null && <p className="text-sm font-semibold text-foreground">{formatAmount(it.lineTotal)}</p>}
                  <button onClick={() => navigate(`/products/${it.productId}`)} className="text-primary text-xs">
                    {t("view")}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 sm:gap-3 mb-5">
          <div className="bg-card border border-border rounded-2xl p-2.5 sm:p-3 text-center min-w-0">
            <p className="text-[10px] sm:text-xs text-muted-foreground mb-1 leading-tight truncate px-0.5">{t("totalAmount")}</p>
            <p className="font-bold text-foreground text-[11px] sm:text-sm tabular-nums leading-snug break-all">{formatAmount(s.totalAmount)}</p>
          </div>
          <div className="bg-card border border-border rounded-2xl p-2.5 sm:p-3 text-center min-w-0">
            <p className="text-[10px] sm:text-xs text-muted-foreground mb-1 leading-tight truncate px-0.5">{t("paid")}</p>
            <p className="font-bold text-emerald-400 text-[11px] sm:text-sm tabular-nums leading-snug break-all">{formatAmount(s.advancePaid)}</p>
          </div>
          <div className="bg-card border border-border rounded-2xl p-2.5 sm:p-3 text-center min-w-0">
            <p className="text-[10px] sm:text-xs text-muted-foreground mb-1 leading-tight truncate px-0.5">{t("due")}</p>
            <p
              data-testid="sale-detail-due-amount"
              className={`font-bold text-[11px] sm:text-sm tabular-nums leading-snug break-all ${
                isVoided
                  ? "text-muted-foreground"
                  : Number(s.remainingAmount) > 0
                    ? "text-amber-400"
                    : "text-emerald-400"
              }`}
            >
              {isVoided ? "—" : formatAmount(s.remainingAmount)}
            </p>
          </div>
        </div>

        <div className="bg-card border border-border rounded-2xl p-4 mb-5">
          <p className="text-xs text-muted-foreground mb-1">Original payment method</p>
          <p className="text-foreground font-medium" data-testid="sale-original-payment-method">
            {s.paymentMethod
              ? getPaymentMethodLabel(lang, String(s.paymentMethod))
              : "Not recorded"}
          </p>
        </div>

        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-semibold text-foreground">{t("paymentHistory")}</h2>
          {canEdit && !isVoided && Number(s.remainingAmount) > 0 && (
            <button
              data-testid="button-add-payment"
              onClick={() => setShowPaymentModal(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-primary/20 text-primary rounded-lg text-sm font-medium"
            >
              <Plus size={14} /> {t("recordPayment")}
            </button>
          )}
        </div>

        <div className="flex flex-col gap-2">
          {(payments ?? []).length === 0 ? (
            <div className="bg-card border border-border rounded-2xl p-5 text-center">
              <p className="text-muted-foreground text-sm">{t("noPaymentsYet")}</p>
            </div>
          ) : (
            payments?.map((p: any, i: number) => (
              <motion.div
                key={p.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05 }}
                data-testid={`payment-${p.id}`}
                className="flex items-center gap-3 bg-card border border-border rounded-2xl p-4"
              >
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 flex items-center justify-center">
                  <IndianRupee size={18} className="text-emerald-400" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-emerald-400">{formatAmount(p.amount)}</p>
                  <p className="text-xs text-muted-foreground">{formatDate(p.paymentDate)}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {p.paymentMethod
                      ? getPaymentMethodLabel(lang, String(p.paymentMethod))
                      : "Not recorded"}
                    {" · "}
                    {p.recordedBy != null
                      ? `User #${p.recordedBy}`
                      : "—"}
                  </p>
                  {p.notes && <p className="text-xs text-muted-foreground mt-0.5">{p.notes}</p>}
                </div>
              </motion.div>
            ))
          )}
        </div>

        <div className="mt-5 bg-card border border-border rounded-2xl p-4">
          <p className="text-xs text-muted-foreground mb-1">{t("saleDate")}</p>
          <p className="text-foreground font-medium">{formatDate(s.saleDate)}</p>
          {isVoided && (
            <div className="mt-4 pt-4 border-t border-border flex flex-col gap-2">
              <p className="text-xs text-muted-foreground">{t("voidedAt")}</p>
              <p className="text-sm text-foreground">
                {s.voidedAt || s.voided_at
                  ? new Date(s.voidedAt ?? s.voided_at).toLocaleString("en-IN")
                  : "—"}
              </p>
              {(s.voidedByName || s.voided_by) && (
                <>
                  <p className="text-xs text-muted-foreground mt-2">{t("voidedBy")}</p>
                  <p className="text-sm text-foreground">{s.voidedByName ?? `#${s.voided_by}`}</p>
                </>
              )}
              {(s.voidReason || s.void_reason) && (
                <>
                  <p className="text-xs text-muted-foreground mt-2">{t("voidReason")}</p>
                  <p className="text-sm text-foreground">{s.voidReason ?? s.void_reason}</p>
                </>
              )}
            </div>
          )}
          {s.notes && <>
            <p className="text-xs text-muted-foreground mt-3 mb-1">{t("notes")}</p>
            <p className="text-foreground text-sm">{s.notes}</p>
          </>}
        </div>
      </div>

      {waNativeReady && (
        <div className="fixed inset-0 bg-black/60 flex items-end z-50 p-4">
          <motion.div initial={{ y: 100, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="w-full bg-card rounded-3xl p-6 flex flex-col gap-4">
            <h3 className="text-xl font-bold text-foreground">PDF ready to share</h3>
            <p className="text-sm text-muted-foreground">
              Tap below to open the share sheet with Gold invoice PDF attached. Choose WhatsApp, then the customer, then Send. The chat message is left empty.
            </p>
            <button
              type="button"
              data-testid="button-native-share-invoice-now"
              className="w-full h-14 rounded-2xl bg-emerald-500 text-white font-bold text-base"
              onClick={async () => {
                const status = await sharePreparedInvoiceFile(waNativeReady.file);
                if (status === "shared") {
                  toast({ title: "Choose WhatsApp, then Send" });
                  setWaNativeReady(null);
                  return;
                }
                if (status === "cancelled") return;
                toast({
                  title: "Share sheet unavailable",
                  description: "You can download the PDF optionally.",
                  variant: "destructive",
                });
              }}
            >
              Share PDF now
            </button>
            <button
              type="button"
              className="w-full h-12 rounded-2xl bg-secondary border border-border font-semibold text-foreground"
              onClick={() => {
                downloadInvoicePrintBlob(waNativeReady.blob, waNativeReady.fileName);
                toast({ title: "PDF saved (optional)" });
              }}
            >
              Download PDF (optional)
            </button>
            <button
              type="button"
              onClick={() => setWaNativeReady(null)}
              className="w-full h-12 bg-secondary rounded-2xl font-medium text-foreground"
            >
              {t("cancel")}
            </button>
          </motion.div>
        </div>
      )}

      {waFallback && (
        <div className="fixed inset-0 bg-black/60 flex items-end z-50 p-4">
          <motion.div initial={{ y: 100, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="w-full bg-card rounded-3xl p-6 flex flex-col gap-4">
            <h3 className="text-xl font-bold text-foreground">Share invoice PDF</h3>
            <p className="text-sm text-muted-foreground">{waFallback.note}</p>
            <p className="text-xs text-muted-foreground">
              Chat message is left empty. Nothing is sent automatically.
            </p>
            <button
              type="button"
              data-testid="button-download-invoice-print"
              className="w-full h-12 rounded-2xl bg-secondary border border-border font-semibold text-foreground"
              onClick={() => {
                downloadInvoicePrintBlob(waFallback.blob, waFallback.fileName);
                toast({ title: "PDF downloaded (optional)" });
              }}
            >
              Download PDF (optional)
            </button>
            <button
              type="button"
              data-testid="button-open-print-invoice-for-pdf"
              className="w-full h-12 rounded-2xl bg-primary/15 text-primary font-semibold"
              onClick={() => {
                openPrintInvoiceForShare(waFallback.snapshot, waFallback.lang);
              }}
            >
              Open Print Invoice
            </button>
            <button
              type="button"
              data-testid="button-open-whatsapp-customer"
              className="w-full h-12 rounded-2xl bg-emerald-500/20 text-emerald-300 font-semibold"
              onClick={() => {
                window.open(waFallback.waUrl, "_blank", "noopener,noreferrer");
              }}
            >
              Open customer WhatsApp chat
            </button>
            <button
              type="button"
              onClick={() => setWaFallback(null)}
              className="w-full h-12 bg-secondary rounded-2xl font-medium text-foreground"
            >
              {t("cancel")}
            </button>
          </motion.div>
        </div>
      )}

      {showDeleteModal && (
        <div className="fixed inset-0 bg-black/60 flex items-end z-50 p-4">
          <motion.div initial={{ y: 100, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="w-full bg-card rounded-3xl p-6 flex flex-col gap-4">
            <h3 className="text-xl font-bold text-foreground">Delete voided bill</h3>
            <p className="text-sm text-muted-foreground">
              Only allowed when this is the latest issued invoice in this Gold/Silver bill book.
              Stock and HUID were already handled on void. The invoice number{" "}
              <span className="font-mono text-foreground">{invoiceDisplay}</span> will never be reused.
            </p>
            <div>
              <label className="block text-sm text-muted-foreground mb-2">Type invoice number to confirm</label>
              <input
                data-testid="input-delete-confirm-invoice"
                value={deleteConfirmInvoice}
                onChange={(e) => setDeleteConfirmInvoice(e.target.value)}
                placeholder={String(s.invoiceNumber ?? s.invoice_number ?? "")}
                className="w-full h-12 bg-background border border-border rounded-xl px-4 text-foreground font-mono"
              />
            </div>
            <button
              data-testid="button-confirm-delete-voided"
              onClick={handleDeleteVoidedSale}
              disabled={deleting || !deleteConfirmInvoice.trim()}
              className="w-full h-14 bg-destructive text-white rounded-2xl text-lg font-semibold disabled:opacity-40"
            >
              {deleting ? t("saving") : "Delete voided bill"}
            </button>
            <button onClick={() => setShowDeleteModal(false)} className="w-full h-12 bg-secondary rounded-2xl font-medium text-foreground">{t("cancel")}</button>
          </motion.div>
        </div>
      )}

      {showVoidModal && (
        <div className="fixed inset-0 bg-black/60 flex items-end z-50 p-4">
          <motion.div initial={{ y: 100, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="w-full bg-card rounded-3xl p-6 flex flex-col gap-4">
            <h3 className="text-xl font-bold text-foreground">{t("voidSaleTitle")}</h3>
            <p className="text-sm text-muted-foreground">{t("voidSaleConfirm")}</p>
            <div className="bg-background border border-border rounded-xl p-3 text-sm">
              <p><span className="text-muted-foreground">{t("invoiceNoLabel")}:</span> {invoiceDisplay}</p>
              <ul className="mt-2 flex flex-col gap-1">
                {lineItems.map((it: any, idx: number) => (
                  <li key={it.id ?? idx} className="text-foreground">
                    {it.productName} — {it.pcs ?? 1} {t("pcs")}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <label className="block text-sm text-muted-foreground mb-2">{t("voidSaleReason")}</label>
              <textarea
                data-testid="input-void-reason"
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                placeholder={t("voidSaleReasonPh")}
                className="w-full min-h-[88px] bg-background border border-border rounded-xl px-4 py-3 text-foreground focus:outline-none focus:border-primary"
              />
            </div>
            <button
              data-testid="button-confirm-void"
              onClick={handleVoidSale}
              disabled={voiding || !voidReason.trim()}
              className="w-full h-14 bg-red-600 text-white rounded-2xl text-lg font-semibold disabled:opacity-40"
            >
              {voiding ? t("saving") : t("voidSale")}
            </button>
            <button onClick={() => setShowVoidModal(false)} className="w-full h-12 bg-secondary rounded-2xl font-medium text-foreground">{t("cancel")}</button>
          </motion.div>
        </div>
      )}

      {showPaymentModal && (
        <div className="fixed inset-0 bg-black/60 flex items-end z-50 p-4">
          <motion.div initial={{ y: 100, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="w-full bg-card rounded-3xl p-6 flex flex-col gap-4">
            <h3 className="text-xl font-bold text-foreground">{t("recordPayment")}</h3>
            <div>
              <label className="block text-sm text-muted-foreground mb-2">{t("amount")}</label>
              <input
                data-testid="input-payment-amount"
                type="number"
                value={paymentAmount}
                onChange={(e) => setPaymentAmount(e.target.value)}
                placeholder={`Max: ${formatAmount(s.remainingAmount)}`}
                className="w-full h-14 bg-background border border-border rounded-xl px-4 text-foreground focus:outline-none focus:border-primary text-lg"
                autoFocus
              />
            </div>
            <div>
              <label className="block text-sm text-muted-foreground mb-2">{t("date")}</label>
              <input
                data-testid="input-payment-date"
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full h-14 bg-background border border-border rounded-xl px-4 text-foreground focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-sm text-muted-foreground mb-2">{t("paymentMethodLabel")}</label>
              <div className="grid grid-cols-2 gap-2" data-testid="payment-method-selector">
                {PAYMENT_METHOD_KEYS.map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setPaymentMethod(key)}
                    className={`h-10 rounded-xl border text-xs font-semibold transition-all active:scale-95 ${
                      paymentMethod === key
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-secondary border-border text-muted-foreground"
                    }`}
                  >
                    {getPaymentMethodLabel(lang, key)}
                  </button>
                ))}
              </div>
            </div>
            <button
              data-testid="button-confirm-payment"
              onClick={handleAddPayment}
              disabled={addPayment.isPending || !paymentAmount}
              className="w-full h-14 bg-primary text-primary-foreground rounded-2xl text-lg font-semibold disabled:opacity-40"
            >
              {addPayment.isPending ? t("saving") : t("savePayment")}
            </button>
            <button onClick={() => setShowPaymentModal(false)} className="w-full h-12 bg-secondary rounded-2xl font-medium text-foreground">{t("cancel")}</button>
          </motion.div>
        </div>
      )}
    </div>
  );
}
