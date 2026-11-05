import { useRef, useState } from "react";
import { useLocation } from "wouter";
import { ArrowLeft, FileText, Image, Download, Trash2, Calendar, Phone, Hash, Package, StickyNote, Loader2, MapPin, Weight, IndianRupee, Share2, Printer, MessageCircle, X, Link, Upload, CheckCircle } from "lucide-react";
import { useGetBill, useDeleteBill } from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import { useLang } from "@/contexts/LangContext";
import { useAuth } from "@/contexts/AuthContext";
import { MOBILE_NAV_MIN_PADDING_CLASS } from "@/lib/layoutConstants";
import { isSaleLinkedBillVoided } from "@/lib/saleStatusDisplay";

interface Props { id: number }

export default function BillDetailPage({ id }: Props) {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const { t } = useLang();
  const { user } = useAuth();
  const attachRef = useRef<HTMLInputElement>(null);

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [shareLoading, setShareLoading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [shareMobile, setShareMobile] = useState("");
  const [attaching, setAttaching] = useState(false);

  const { data: bill, isLoading, refetch } = useGetBill(id);
  const deleteBill = useDeleteBill();

  const isLocalUpload = bill?.fileUrl?.startsWith("/api/uploads/");
  const isSupabaseFile = bill?.fileUrl && !bill.fileUrl.startsWith("/objects/") && !isLocalUpload;
  const legacyFileUrl = bill?.fileUrl && bill.fileUrl.startsWith("/objects/") ? `/api/storage/objects/${bill.fileUrl.replace("/objects/", "")}` : null;
  const isPdf = bill?.fileType === "pdf";
  const isMerged = bill?.fileUrl && bill?.importSource?.startsWith("excel");
  const isVoided = bill ? isSaleLinkedBillVoided(bill as any) : false;

  const canManage = user?.role === "owner" || user?.role === "worker";

  const handleDelete = async () => {
    try {
      await deleteBill.mutateAsync({ id });
      toast({ title: t("billDeleted") });
      navigate("/bills");
    } catch {
      toast({ title: t("failedDeleteBill"), variant: "destructive" });
    }
  };

  const loadPreview = async () => {
    if (previewUrl) return;
    if (legacyFileUrl) { setPreviewUrl(legacyFileUrl); return; }
    if (isLocalUpload && bill?.fileUrl) { setPreviewUrl(bill.fileUrl); return; }
    if (!isSupabaseFile) return;
    setPreviewLoading(true);
    try {
      const res = await fetch(`/api/bills/${id}/signed-url`, { method: "POST", credentials: "include" });
      if (!res.ok) throw new Error("Failed");
      const { signedUrl } = await res.json();
      setPreviewUrl(signedUrl);
    } catch {
      toast({ title: t("couldNotLoadPreview"), variant: "destructive" });
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleAttachPdf = async (file: File) => {
    if (!file) return;
    setAttaching(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("billId", String(id));
      const uploadRes = await fetch("/api/bills/upload", {
        method: "POST",
        credentials: "include",
        body: fd,
      });
      if (!uploadRes.ok) throw new Error("Upload failed");
      const { storagePath, fileType, uploadToken } = await uploadRes.json();

      const patchRes = await fetch(`/api/bills/${id}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileUrl: storagePath, fileType, uploadToken }),
      });
      if (!patchRes.ok) throw new Error("Save failed");

      toast({ title: t("pdfAttachedSuccess") });
      setPreviewUrl(null);
      refetch();
    } catch (e: any) {
      toast({ title: t("failedAttachPdf"), description: e.message, variant: "destructive" });
    } finally {
      setAttaching(false);
      if (attachRef.current) attachRef.current.value = "";
    }
  };

  const handlePrint = async () => {
    await loadPreview();
    if (previewUrl) window.open(previewUrl, "_blank");
  };

  const handleOpenShare = () => {
    setShareMobile(bill?.customerMobile ?? "");
    setShowShareModal(true);
  };

  const handleWhatsAppShare = async () => {
    setShareLoading(true);
    try {
      const res = await fetch(`/api/bills/${id}/share`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mobile: shareMobile }),
      });
      if (!res.ok) throw new Error("Share failed");
      const { whatsappUrl } = await res.json();
      window.open(whatsappUrl, "_blank");
      setShowShareModal(false);
    } catch {
      toast({ title: t("failedShareLink"), variant: "destructive" });
    } finally {
      setShareLoading(false);
    }
  };

  const handleCopyLink = async () => {
    setShareLoading(true);
    try {
      const res = await fetch(`/api/bills/${id}/share`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mobile: shareMobile }),
      });
      if (!res.ok) throw new Error("Failed");
      const { message } = await res.json();
      await navigator.clipboard.writeText(message);
      toast({ title: t("billCopied") });
      setShowShareModal(false);
    } catch {
      toast({ title: t("failedCopy"), variant: "destructive" });
    } finally {
      setShareLoading(false);
    }
  };

  const row = (icon: React.ReactNode, label: string, value: string | null | undefined) => {
    if (!value) return null;
    return (
      <div className="flex items-center gap-3 py-2.5 border-t border-border/50">
        <div className="text-muted-foreground shrink-0">{icon}</div>
        <div>
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="text-sm font-medium text-foreground break-all">{value}</p>
        </div>
      </div>
    );
  };

  if (isLoading) {
    return (
      <div className="mlj-page-canvas flex items-center justify-center">
        <Loader2 size={28} className="text-primary animate-spin" />
      </div>
    );
  }

  if (!bill) {
    return (
      <div className="mlj-page-canvas flex flex-col items-center justify-center gap-4">
        <FileText size={40} className="text-muted-foreground" />
        <p className="text-muted-foreground">{t("billNotFound")}</p>
        <button onClick={() => navigate("/bills")} className="text-primary text-sm underline">{t("back")}</button>
      </div>
    );
  }

  return (
    <div className={`mlj-page-canvas ${MOBILE_NAV_MIN_PADDING_CLASS}`}>
      <div className="sticky top-0 z-40 bg-card/95 backdrop-blur-sm border-b border-border px-4 py-3 flex items-center justify-between">
        <button
          onClick={() => navigate("/bills")}
          className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary transition-colors px-2 py-1.5 rounded-lg hover:bg-primary/10"
        >
          <ArrowLeft size={16} />
          {t("back")}
        </button>
        <h1 className="text-lg font-bold text-foreground">{t("billDetails")}</h1>
        {canManage ? (
          <button
            onClick={() => setShowDeleteConfirm(true)}
            className="p-2 rounded-lg text-destructive hover:bg-destructive/10 transition-colors"
          >
            <Trash2 size={18} />
          </button>
        ) : <div className="w-9" />}
      </div>

      <div className="px-4 pt-5 space-y-4 max-w-lg mx-auto">
        <div className="bg-card border border-border rounded-2xl p-4">
          <div className="flex items-center gap-3 mb-3">
            <div className={`w-12 h-12 rounded-xl flex items-center justify-center relative ${isMerged ? "bg-green-500/15" : "bg-primary/15"}`}>
              <FileText size={24} className={isMerged ? "text-green-500" : "text-primary"} />
              {isMerged && (
                <div className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-green-500 flex items-center justify-center">
                  <Link size={10} className="text-white" />
                </div>
              )}
            </div>
            <div className="flex-1">
              <h2 className="text-lg font-bold text-foreground">{bill.customerName}</h2>
              <div className="flex gap-2 mt-0.5 flex-wrap">
                {isVoided && (
                  <span
                    data-testid="bill-detail-voided-badge"
                    className="text-xs bg-red-500/20 text-red-400 px-2 py-0.5 rounded-full font-semibold"
                  >
                    {t("voided")}
                  </span>
                )}
                {bill.year && <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full font-medium">{bill.year}</span>}
                {isMerged && (
                  <span className="text-xs bg-green-500/10 text-green-500 px-2 py-0.5 rounded-full font-medium flex items-center gap-1">
                    <CheckCircle size={9} />{t("importExcel")} + PDF
                  </span>
                )}
                {bill.fileUrl && !isMerged && (
                  <span className="text-xs bg-red-500/10 text-red-400 px-2 py-0.5 rounded-full font-medium">PDF</span>
                )}
                {!bill.fileUrl && bill.importSource?.startsWith("excel") && (
                  <span className="text-xs bg-blue-500/10 text-blue-400 px-2 py-0.5 rounded-full font-medium">{t("importExcel")}</span>
                )}
              </div>
            </div>
          </div>

          {bill.finalAmount && (
            <div className="bg-primary/5 rounded-xl px-4 py-3 mb-3 flex items-center gap-2">
              <IndianRupee size={18} className="text-primary" />
              <span className="text-2xl font-bold text-primary">{Number(bill.finalAmount).toLocaleString("en-IN")}</span>
              {bill.gstAmount && <span className="text-xs text-muted-foreground ml-1">({t("gst")} ₹{Number(bill.gstAmount).toLocaleString("en-IN")})</span>}
            </div>
          )}

          <div className="space-y-0">
            {row(<Hash size={15} />, t("billNumber"), bill.billNumber !== "N/A" ? bill.billNumber : null)}
            {bill.linkedSaleInvoiceNumber
              ? row(
                  <Hash size={15} />,
                  t("invoiceNoLabel"),
                  `${
                    bill.linkedSaleInvoiceBook === "silver"
                      ? "Silver · "
                      : bill.linkedSaleInvoiceBook === "gold"
                        ? "Gold · "
                        : ""
                  }${bill.linkedSaleInvoiceNumber}`,
                )
              : null}
            {row(<Hash size={15} />, t("recordId"), bill.recordId)}
            {bill.scanFileName?.trim()
              ? row(<FileText size={15} />, t("scanFile"), bill.scanFileName.trim())
              : bill.importSource?.startsWith("excel")
                ? row(<FileText size={15} />, t("scanFile"), t("scanFileMissing"))
                : null}
            {(bill.importSource?.startsWith("excel") || bill.fileUrl) &&
              row(<FileText size={15} />, t("scanDocument"), bill.fileUrl ? t("scanDocumentUploaded") : t("scanDocumentMissing"))}
            {row(<Package size={15} />, t("orderId"), bill.orderId)}
            {row(<Phone size={15} />, t("mobile"), bill.customerMobile)}
            {row(<MapPin size={15} />, t("city"), bill.city)}
            {row(<Calendar size={15} />, t("billDate"), bill.billDate ? new Date(bill.billDate).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : null)}
            {row(<Package size={15} />, t("item"), bill.item)}
            {row(<Weight size={15} />, t("weight"), bill.weight ? `${bill.weight} g` : null)}
            {row(<Package size={15} />, t("quantity"), bill.quantity)}
            {row(<StickyNote size={15} />, t("notes"), bill.notes)}
          </div>
        </div>

        {canManage && (
          <div className="grid grid-cols-3 gap-3">
            <button
              onClick={handlePrint}
              disabled={!bill.fileUrl || previewLoading}
              className="flex flex-col items-center gap-1.5 bg-card border border-border rounded-2xl py-3 px-2 hover:border-primary/50 transition-colors disabled:opacity-40"
            >
              {previewLoading ? <Loader2 size={20} className="text-primary animate-spin" /> : <Printer size={20} className="text-primary" />}
              <span className="text-xs font-medium text-foreground">{t("print")}</span>
            </button>
            <button
              onClick={handleOpenShare}
              className="flex flex-col items-center gap-1.5 bg-card border border-border rounded-2xl py-3 px-2 hover:border-primary/50 transition-colors"
            >
              <Share2 size={20} className="text-primary" />
              <span className="text-xs font-medium text-foreground">{t("share")}</span>
            </button>
            <button
              onClick={handleOpenShare}
              className="flex flex-col items-center gap-1.5 bg-[#25D366]/10 border border-[#25D366]/30 rounded-2xl py-3 px-2 hover:bg-[#25D366]/20 transition-colors"
            >
              <MessageCircle size={20} className="text-[#25D366]" />
              <span className="text-xs font-medium text-[#25D366]">WhatsApp</span>
            </button>
          </div>
        )}

        {bill.fileUrl && (
          <div className="bg-card border border-border rounded-2xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-border">
              <div className="flex items-center gap-2">
                {isPdf ? <FileText size={16} className="text-red-400" /> : <Image size={16} className="text-primary" />}
                <span className="text-sm font-medium text-foreground break-all">{bill.scanFileName?.trim() || (isPdf ? "PDF" : t("billDetails"))}</span>
              </div>
              {canManage && (
                <button
                  onClick={async () => { await loadPreview(); if (previewUrl) window.open(previewUrl, "_blank"); }}
                  className="flex items-center gap-1.5 text-xs text-primary font-medium hover:underline"
                >
                  <Download size={14} />{t("download")}
                </button>
              )}
            </div>
            {previewLoading && (
              <div className="flex items-center justify-center h-40">
                <Loader2 size={24} className="animate-spin text-primary" />
              </div>
            )}
            {previewUrl && !previewLoading && (
              isPdf
                ? <iframe src={previewUrl} className="w-full h-[500px] border-0" title="Bill PDF" />
                : <img src={previewUrl} alt="Scanned bill" className="w-full object-contain max-h-[500px] bg-black/10" />
            )}
            {!previewUrl && !previewLoading && (
              <button
                onClick={loadPreview}
                className="w-full py-10 flex flex-col items-center gap-2 text-muted-foreground hover:text-primary transition-colors"
              >
                <Image size={28} />
                <span className="text-sm">{t("loading")}</span>
              </button>
            )}
          </div>
        )}

        {!bill.fileUrl && (
          <div className="bg-card border border-border rounded-2xl p-6 flex flex-col items-center justify-center gap-3 text-center">
            <div className="w-14 h-14 rounded-full bg-blue-500/10 flex items-center justify-center">
              <FileText size={24} className="text-blue-400" />
            </div>
            <div>
              <p className="text-sm font-semibold text-foreground">{t("noPdfAttached")}</p>
              <p className="text-xs text-muted-foreground mt-1">{t("importDesc")}</p>
            </div>
            {canManage && (
              <>
                <input
                  ref={attachRef}
                  type="file"
                  accept=".pdf,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleAttachPdf(f);
                  }}
                />
                <button
                  onClick={() => attachRef.current?.click()}
                  disabled={attaching}
                  className="flex items-center gap-2 bg-primary text-primary-foreground rounded-xl px-5 py-2.5 text-sm font-semibold hover:bg-primary/90 active:scale-95 transition-all disabled:opacity-50"
                >
                  {attaching ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
                  {attaching ? t("uploading") : t("attachPdf")}
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {showDeleteConfirm && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-end justify-center p-4">
          <div className="bg-card rounded-2xl p-6 w-full max-w-sm">
            <h3 className="text-lg font-bold text-foreground mb-2">{t("delete")} {t("bills")}?</h3>
            <p className="text-sm text-muted-foreground mb-6">{t("cannotBeUndone")}</p>
            <div className="flex gap-3">
              <button onClick={() => setShowDeleteConfirm(false)}
                className="flex-1 py-3 rounded-xl border border-border text-sm font-medium">{t("cancel")}</button>
              <button onClick={handleDelete} disabled={deleteBill.isPending}
                className="flex-1 py-3 rounded-xl bg-destructive text-white text-sm font-medium flex items-center justify-center gap-2">
                {deleteBill.isPending && <Loader2 size={16} className="animate-spin" />}
                {t("delete")}
              </button>
            </div>
          </div>
        </div>
      )}

      {showShareModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-end justify-center p-4">
          <div className="bg-card rounded-2xl p-5 w-full max-w-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-foreground">{t("shareBill")}</h3>
              <button onClick={() => setShowShareModal(false)} className="p-1.5 rounded-lg hover:bg-muted transition-colors">
                <X size={18} className="text-muted-foreground" />
              </button>
            </div>

            <div className="bg-muted/40 rounded-xl p-3 space-y-0.5">
              <p className="text-xs text-muted-foreground">{t("customer")}</p>
              <p className="text-sm font-semibold text-foreground">{bill.customerName}</p>
              {bill.billNumber && bill.billNumber !== "N/A" && (
                <p className="text-xs text-muted-foreground">{t("billNumber")}: {bill.billNumber}</p>
              )}
            </div>

            <div>
              <label className="text-xs text-muted-foreground mb-1.5 block">
                WhatsApp {t("mobileNumber")}
              </label>
              <input
                type="tel"
                value={shareMobile}
                onChange={(e) => setShareMobile(e.target.value)}
                placeholder={t("mobilePlaceholder")}
                className="w-full bg-background border border-border rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-primary"
              />
            </div>

            {isSupabaseFile && (
              <div className="bg-green-500/10 border border-green-500/20 rounded-xl px-3 py-2">
                <p className="text-xs text-green-600">📎 {t("sharedDetails")}</p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={handleCopyLink}
                disabled={shareLoading}
                className="flex items-center justify-center gap-2 py-3 rounded-xl border border-border text-sm font-medium hover:bg-muted/50 transition-colors disabled:opacity-50"
              >
                {shareLoading ? <Loader2 size={15} className="animate-spin" /> : <Share2 size={15} />}
                {t("copyText")}
              </button>
              <button
                onClick={handleWhatsAppShare}
                disabled={shareLoading}
                className="flex items-center justify-center gap-2 py-3 rounded-xl bg-[#25D366] text-white text-sm font-semibold hover:bg-[#1ebe5d] transition-colors disabled:opacity-50"
              >
                {shareLoading ? <Loader2 size={15} className="animate-spin" /> : <MessageCircle size={15} />}
                WhatsApp
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
