import { useEffect, useState, useMemo } from "react";
import { useLocation } from "wouter";
import { ArrowLeft, X } from "lucide-react";
import { useLang } from "@/contexts/LangContext";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { MOBILE_NAV_MIN_PADDING_CLASS } from "@/lib/layoutConstants";
import {
  buildCustomOrderPrefillFromOrder,
  canDeleteDraftCustomOrder,
  canEditCustomOrderFields,
  isCustomOrderTerminalLocked,
  storeCustomOrderPrefill,
} from "@/lib/customOrderPrefill";
import { formatCustomOrderSaleLinkLabel } from "@/lib/gst-invoice";
import type { Translations } from "@/lib/i18n";
import { ConsequentialConfirm } from "@/components/ConsequentialConfirm";
import { ProductPhotoPicker } from "@/components/ProductPhotoPicker";
import { uploadProductImage, ProductImageUploadError } from "@/lib/productImageUpload";
import { revokePreparedPreview } from "@/lib/prepareProductImageUpload";

const STATUS_KEYS: Record<string, keyof Translations> = {
  requested: "customOrderStatusRequested",
  in_progress: "customOrderStatusInProgress",
  ready: "customOrderStatusReady",
  bill_draft: "customOrderStatusBillDraft",
  fulfilled: "customOrderStatusFulfilled",
  fulfilment_review: "customOrderStatusFulfilmentReview",
  ready_for_rebill: "customOrderStatusReadyForRebill",
  cancelled: "customOrderStatusCancelled",
};

function allowedNextStatuses(current: string): string[] {
  if (isCustomOrderTerminalLocked(current)) return [];
  const map: Record<string, string[]> = {
    requested: ["in_progress", "cancelled"],
    in_progress: ["ready", "cancelled", "requested"],
    ready: ["in_progress", "cancelled"],
    bill_draft: ["cancelled"],
  };
  return map[current] ?? [];
}

function canFulfilOrder(order: {
  status: string;
  saleId?: number | null;
  replacementSaleId?: number | null;
}): boolean {
  if (order.replacementSaleId != null) return false;
  if (order.status === "cancelled" || order.status === "fulfilment_review") return false;
  if (order.status === "ready_for_rebill") return order.saleId != null;
  if (order.saleId != null) return false;
  if (order.status === "fulfilled") return false;
  return (
    order.status === "ready"
    || order.status === "in_progress"
    || order.status === "bill_draft"
    || order.status === "requested"
  );
}

export default function CustomOrderDetailPage({ id }: { id: number }) {
  const [, navigate] = useLocation();
  const { t } = useLang();
  const { toast } = useToast();
  const { user } = useAuth();
  const [order, setOrder] = useState<any>(null);
  const [linkSaleId, setLinkSaleId] = useState("");
  const [linking, setLinking] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editPurity, setEditPurity] = useState("");
  const [editNetWeight, setEditNetWeight] = useState("");
  const [editAgreedPrice, setEditAgreedPrice] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  /** Current product-gallery images (editable). Never write into handover_image_url from this UI. */
  const [galleryImages, setGalleryImages] = useState<Array<{ id?: number; url: string }>>([]);
  const [handoverUrl, setHandoverUrl] = useState<string | null>(null);
  const [linkedProductId, setLinkedProductId] = useState<number | null>(null);
  const [photoPreviewOpen, setPhotoPreviewOpen] = useState(false);
  const [photoLoadFailed, setPhotoLoadFailed] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [showPhotoPicker, setShowPhotoPicker] = useState(false);
  const isOwner = user?.role === "owner";
  const isManager = user?.role === "owner" || user?.role === "manager";
  const canManageDesignPhoto =
    user?.role === "owner" || user?.role === "manager" || user?.role === "worker";

  const reload = () =>
    fetch(`/api/custom-orders/${id}`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then(setOrder);

  useEffect(() => {
    void reload();
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    setPhotoLoadFailed(false);
    setShowPhotoPicker(false);

    const toImages = (product: any): Array<{ id?: number; url: string }> => {
      const images = Array.isArray(product?.images) ? product.images : [];
      return images
        .map((img: any) => ({ id: img.id, url: String(img.url ?? "") }))
        .filter((img: { url: string }) => img.url.length > 0);
    };

    const isCustomisedOrigin = (origin: unknown) => {
      const o = String(origin ?? "").trim();
      return o === "bill_only" || o === "custom_order";
    };

    const loadProductBundle = async (productId: number, requireCustomised: boolean) => {
      const res = await fetch(`/api/products/${productId}`, { credentials: "include" });
      if (!res.ok) return null;
      const product = await res.json();
      if (requireCustomised && !isCustomisedOrigin(product?.originType ?? product?.origin_type)) {
        return null;
      }
      return { productId, images: toImages(product) };
    };

    /** Sale-line fallback: only bill_only / custom_order products (or unknown origin). */
    const loadCustomisedProductImages = async (productId: number) =>
      loadProductBundle(productId, true);

    void (async () => {
      const snap = String(
        (order as any)?.handoverImageUrl
        ?? (order as any)?.handover_image_url
        ?? "",
      ).trim();
      if (!cancelled) setHandoverUrl(snap || null);

      try {
        const linkedId = order?.productId != null ? Number(order.productId) : NaN;
        if (Number.isFinite(linkedId) && linkedId > 0) {
          const bundle = await loadProductBundle(linkedId, false);
          if (!cancelled) {
            setLinkedProductId(bundle?.productId ?? linkedId);
            setGalleryImages(bundle?.images ?? []);
          }
          return;
        }

        const saleId = order?.saleId != null ? Number(order.saleId) : NaN;
        if (!Number.isFinite(saleId) || saleId <= 0) {
          if (!cancelled) {
            setLinkedProductId(null);
            setGalleryImages([]);
          }
          return;
        }
        const saleRes = await fetch(`/api/sales/${saleId}`, { credentials: "include" });
        if (!saleRes.ok) {
          if (!cancelled) {
            setLinkedProductId(null);
            setGalleryImages([]);
          }
          return;
        }
        const sale = await saleRes.json();
        const items = Array.isArray(sale?.items) ? sale.items : [];
        const candidateIds: number[] = [];
        for (const it of items) {
          const pid = Number(it.productId ?? it.product_id);
          if (!Number.isFinite(pid) || pid <= 0) continue;
          const origin = it.originType ?? it.origin_type;
          if (origin == null || String(origin).trim() === "" || isCustomisedOrigin(origin)) {
            candidateIds.push(pid);
          }
        }
        for (const pid of candidateIds) {
          const bundle = await loadCustomisedProductImages(pid);
          if (bundle) {
            if (!cancelled) {
              setLinkedProductId(bundle.productId);
              setGalleryImages(bundle.images);
            }
            return;
          }
        }
        if (!cancelled) {
          setLinkedProductId(null);
          setGalleryImages([]);
        }
      } catch {
        if (!cancelled) {
          setLinkedProductId(null);
          setGalleryImages([]);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [order?.productId, order?.saleId, (order as any)?.handoverImageUrl, (order as any)?.handover_image_url]);

  // Design Reference prefers the live product gallery so staff can add/replace after
  // fulfilment. Handover snapshot is kept immutable and shown only as fallback / note.
  const galleryPrimaryUrl = galleryImages[0]?.url ?? null;
  const primaryPhotoUrl = galleryPrimaryUrl ?? handoverUrl;
  const showingHandoverOnly = !galleryPrimaryUrl && Boolean(handoverUrl);
  const handoverDiffers =
    Boolean(handoverUrl)
    && Boolean(galleryPrimaryUrl)
    && handoverUrl !== galleryPrimaryUrl;

  const refreshGallery = async (productId: number) => {
    const res = await fetch(`/api/products/${productId}`, { credentials: "include" });
    if (!res.ok) return;
    const product = await res.json();
    const images = Array.isArray(product?.images) ? product.images : [];
    setGalleryImages(
      images
        .map((img: any) => ({ id: img.id, url: String(img.url ?? "") }))
        .filter((img: { url: string }) => img.url.length > 0),
    );
    setPhotoLoadFailed(false);
  };

  const handleAcceptDesignPhoto = async (file: File) => {
    if (photoBusy) return;
    if (linkedProductId == null || linkedProductId <= 0) {
      toast({ title: t("customOrderPhotoNeedsProduct"), variant: "destructive" });
      return;
    }
    setPhotoBusy(true);
    try {
      const { url, prepared } = await uploadProductImage(file, undefined, { productId: linkedProductId });
      const addRes = await fetch(`/api/products/${linkedProductId}/images`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const added = await addRes.json().catch(() => null);
      if (!addRes.ok) {
        throw new ProductImageUploadError(String(added?.error ?? t("photoUploadFailedFormat")));
      }
      const imageId = Number(added?.id);
      if (Number.isFinite(imageId) && imageId > 0) {
        const primaryRes = await fetch(
          `/api/products/${linkedProductId}/images/${imageId}/primary`,
          { method: "POST", credentials: "include" },
        );
        if (!primaryRes.ok) {
          const body = await primaryRes.json().catch(() => null);
          throw new ProductImageUploadError(String(body?.error ?? t("photoUploadFailedFormat")));
        }
      }
      revokePreparedPreview(prepared);
      await refreshGallery(linkedProductId);
      setShowPhotoPicker(false);
      toast({
        title: t("photoUploaded"),
        description: handoverUrl ? t("customOrderHandoverPhotoKept") : undefined,
      });
    } catch (err) {
      toast({
        title: err instanceof ProductImageUploadError ? err.message : t("photoUploadFailedFormat"),
        variant: "destructive",
      });
    } finally {
      setPhotoBusy(false);
    }
  };

  const [pendingStatus, setPendingStatus] = useState<string | null>(null);
  const [askRebill, setAskRebill] = useState(false);
  const [askLink, setAskLink] = useState(false);
  const nextStatuses = useMemo(() => {
    if (!order) return [];
    return allowedNextStatuses(order.status);
  }, [order]);

  const setStatus = async (status: string) => {
    const res = await fetch(`/api/custom-orders/${id}`, {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) await reload();
    else {
      const body = await res.json().catch(() => null);
      toast({ title: body?.error ?? t("failed"), variant: "destructive" });
    }
  };

  const beginEdit = () => {
    if (!isOwner || !order || !canDeleteDraftCustomOrder(order)) return;
    setEditPurity(String(order.purity ?? ""));
    setEditNetWeight(String(order.netWeight ?? ""));
    setEditAgreedPrice(String(order.agreedPrice ?? ""));
    setEditNotes(String(order.notes ?? ""));
    setEditing(true);
  };

  const saveEdit = async () => {
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/custom-orders/${id}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purity: editPurity.trim() || null,
          netWeight: editNetWeight.trim() || null,
          agreedPrice: editAgreedPrice.trim() || null,
          notes: editNotes.trim() || null,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        toast({ title: body?.error ?? t("failed"), variant: "destructive" });
        return;
      }
      setOrder(body);
      setEditing(false);
      toast({ title: t("profileSaved") });
    } finally {
      setSavingEdit(false);
    }
  };

  const recreateFromOrder = () => {
    if (!isOwner || !order) return;
    storeCustomOrderPrefill(buildCustomOrderPrefillFromOrder(order, order.id ?? id));
    navigate("/custom-orders/new?prefill=1");
  };

  const removeDraftOrder = async () => {
    if (!isOwner || !order || !canDeleteDraftCustomOrder(order)) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/custom-orders/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok && res.status !== 204) {
        const body = await res.json().catch(() => null);
        toast({ title: body?.error ?? t("failed"), variant: "destructive" });
        return;
      }
      toast({ title: t("customOrderDraftRemoved") });
      navigate("/custom-orders");
    } finally {
      setDeleting(false);
      setAskDelete(false);
    }
  };

  const approveRebill = async () => {
    const res = await fetch(`/api/custom-orders/${id}/approve-rebill`, {
      method: "POST",
      credentials: "include",
    });
    if (res.ok) {
      toast({ title: "Replacement sale approved" });
      await reload();
    } else {
      const body = await res.json().catch(() => null);
      toast({ title: body?.error ?? "Approve failed", variant: "destructive" });
    }
  };

  const revokeRebill = async () => {
    const res = await fetch(`/api/custom-orders/${id}/revoke-rebill`, {
      method: "POST",
      credentials: "include",
    });
    if (res.ok) {
      toast({ title: "Approval revoked — awaiting decision again" });
      await reload();
    } else {
      const body = await res.json().catch(() => null);
      toast({ title: body?.error ?? "Revoke failed", variant: "destructive" });
    }
  };

  const rejectRebill = async () => {
    const res = await fetch(`/api/custom-orders/${id}/reject-rebill`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "Owner rejected rebill for now" }),
    });
    if (res.ok) {
      toast({ title: "Rejection recorded (still awaiting later approval)" });
      await reload();
    } else {
      const body = await res.json().catch(() => null);
      toast({ title: body?.error ?? "Reject failed", variant: "destructive" });
    }
  };

  const canLinkExistingSale =
    isManager
    && order
    && order.saleId == null
    && order.replacementSaleId == null
    && ["requested", "in_progress", "ready"].includes(order.status);

  const linkExistingSale = async () => {
    const saleId = parseInt(linkSaleId.trim(), 10);
    if (!Number.isFinite(saleId) || saleId <= 0) {
      setLinkError(t("customOrderSaleIdPlaceholder"));
      return;
    }
    setLinking(true);
    setLinkError(null);
    try {
      const res = await fetch(`/api/custom-orders/${id}/link-sale`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ saleId }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setLinkError(body?.error ?? t("customOrderLinkSaleFailed"));
        return;
      }
      setLinkSaleId("");
      await reload();
    } finally {
      setLinking(false);
    }
  };

  if (!order) {
    return <div className="p-8 text-muted-foreground text-sm">{t("loading")}</div>;
  }

  const fulfilEligible = canFulfilOrder(order);
  const fieldsEditable =
    isOwner
    && canEditCustomOrderFields(order.status)
    && canDeleteDraftCustomOrder(order);
  const canRemoveDraft = isOwner && canDeleteDraftCustomOrder(order);
  const locked = isCustomOrderTerminalLocked(order.status);

  return (
    <div className={`mlj-page-canvas ${MOBILE_NAV_MIN_PADDING_CLASS}`}>
      <div className="px-5 pt-12 pb-4 flex items-center gap-3">
        <button type="button" onClick={() => navigate("/custom-orders")} className="p-2 rounded-xl bg-card border border-border">
          <ArrowLeft size={18} />
        </button>
        <h1 className="text-lg font-bold truncate flex-1">{order.description}</h1>
      </div>
      <div className="px-5 flex flex-col gap-4 pb-8">
        {(order.status === "fulfilment_review" || order.fulfilmentSaleVoided) && (
          <p className="text-xs font-medium text-amber-900 dark:text-amber-200 bg-amber-500/15 border border-amber-500/30 rounded-xl px-3 py-2">
            {t("customOrderVoidedFulfilmentHint")}
          </p>
        )}

        <div className="bg-card border border-border rounded-2xl p-4 text-sm space-y-2">
          <p>
            <span className="text-muted-foreground">{t("statusLabel")}: </span>
            <span className="inline-flex items-center h-7 px-2.5 rounded-lg bg-secondary border border-border text-xs font-semibold">
              {t(STATUS_KEYS[order.status] ?? "customOrderStatusRequested")}
            </span>
            {order.fulfilmentSaleVoided && order.status === "fulfilled" ? (
              <span className="ml-2 text-xs text-amber-800 dark:text-amber-200">· Linked sale voided</span>
            ) : null}
          </p>
          <p><span className="text-muted-foreground">{t("customer")}: </span>{order.customerName}</p>
          {!editing ? (
            <>
              <p><span className="text-muted-foreground">{t("purity")}: </span>{order.purity ?? "—"}</p>
              <p><span className="text-muted-foreground">{t("netWtField")}: </span>{order.netWeight ?? "—"}</p>
              <p><span className="text-muted-foreground">{t("customOrderAgreedPrice")}: </span>{order.agreedPrice ?? "—"}</p>
              {order.notes && (
                <p><span className="text-muted-foreground">{t("saleNotes")}: </span>{order.notes}</p>
              )}
            </>
          ) : (
            <div className="flex flex-col gap-3 pt-1">
              <div>
                <label className="text-xs text-muted-foreground font-medium">{t("purity")}</label>
                <input value={editPurity} onChange={(e) => setEditPurity(e.target.value)} className="w-full h-11 mt-1 bg-background border border-border rounded-xl px-3 text-sm" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground font-medium">{t("netWtField")}</label>
                <input value={editNetWeight} onChange={(e) => setEditNetWeight(e.target.value)} className="w-full h-11 mt-1 bg-background border border-border rounded-xl px-3 text-sm" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground font-medium">{t("customOrderAgreedPrice")}</label>
                <input value={editAgreedPrice} onChange={(e) => setEditAgreedPrice(e.target.value)} className="w-full h-11 mt-1 bg-background border border-border rounded-xl px-3 text-sm" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground font-medium">{t("saleNotes")}</label>
                <textarea value={editNotes} onChange={(e) => setEditNotes(e.target.value)} rows={2} className="w-full mt-1 bg-background border border-border rounded-xl px-3 py-2 text-sm resize-none" />
              </div>
              <div className="flex gap-2">
                <button type="button" disabled={savingEdit} onClick={() => void saveEdit()} className="flex-1 h-11 rounded-xl bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-40">
                  {savingEdit ? t("saving") : t("saveChanges")}
                </button>
                <button type="button" disabled={savingEdit} onClick={() => setEditing(false)} className="h-11 px-4 rounded-xl bg-secondary border border-border text-sm font-semibold">
                  {t("cancelEdit")}
                </button>
              </div>
            </div>
          )}
          {order.saleId && (
            <button type="button" className="block text-primary font-semibold text-left" onClick={() => navigate(`/sales/${order.saleId}`)}>
              {order.fulfilmentSaleVoided ? t("customOrderOriginalVoidedSale") : t("viewSaleDetails")}{" "}
              {formatCustomOrderSaleLinkLabel(order.saleId)}
            </button>
          )}
          {order.replacementSaleId && (
            <button type="button" className="block text-primary font-semibold text-left" onClick={() => navigate(`/sales/${order.replacementSaleId}`)}>
              {order.replacementSaleVoided ? t("customOrderReplacementVoidedSale") : t("customOrderReplacementSale")}{" "}
              {formatCustomOrderSaleLinkLabel(order.replacementSaleId)}
            </button>
          )}
        </div>

        <div className="bg-card border border-border rounded-2xl p-4 flex flex-col gap-3" data-testid="custom-order-design-reference">
          <p className="text-sm font-semibold">{t("customOrderDesignReference")}</p>
          {primaryPhotoUrl && !photoLoadFailed ? (
            <>
              <button
                type="button"
                onClick={() => setPhotoPreviewOpen(true)}
                className="w-full overflow-hidden rounded-2xl border border-border bg-muted/30 active:scale-[0.99] transition-transform"
                data-testid="custom-order-screenshot"
              >
                <img
                  src={primaryPhotoUrl}
                  alt={t("customOrderDesignReference")}
                  className="w-full max-h-64 object-contain bg-black/5"
                  onError={() => {
                    setPhotoLoadFailed(true);
                    setPhotoPreviewOpen(false);
                  }}
                />
              </button>
              {showingHandoverOnly ? (
                <p className="text-xs text-muted-foreground">{t("customOrderHandoverPhotoKept")}</p>
              ) : null}
              {handoverDiffers ? (
                <p className="text-xs text-muted-foreground">{t("customOrderHandoverPhotoKept")}</p>
              ) : null}
            </>
          ) : null}

          {canManageDesignPhoto ? (
            showPhotoPicker || !primaryPhotoUrl || photoLoadFailed ? (
              <div className="flex flex-col gap-2">
                {primaryPhotoUrl && !photoLoadFailed ? (
                  <button
                    type="button"
                    disabled={photoBusy}
                    onClick={() => setShowPhotoPicker(false)}
                    className="h-10 rounded-xl border border-border bg-secondary text-sm font-semibold disabled:opacity-50"
                  >
                    {t("cancelEdit")}
                  </button>
                ) : null}
                {linkedProductId != null ? (
                  <ProductPhotoPicker
                    disabled={photoBusy}
                    confirmGallery
                    onAccept={(file) => { void handleAcceptDesignPhoto(file); }}
                  />
                ) : (
                  <p className="text-xs text-amber-700 dark:text-amber-300">{t("customOrderPhotoNeedsProduct")}</p>
                )}
                {photoBusy ? (
                  <p className="text-xs text-muted-foreground text-center">{t("uploadingPhoto")}</p>
                ) : null}
              </div>
            ) : (
              <button
                type="button"
                disabled={photoBusy}
                onClick={() => setShowPhotoPicker(true)}
                data-testid="custom-order-change-photo"
                className="h-11 rounded-xl bg-secondary border border-border text-sm font-semibold disabled:opacity-50"
              >
                {t("changePhoto")}
              </button>
            )
          ) : null}
        </div>

        {photoPreviewOpen && primaryPhotoUrl && !photoLoadFailed && (
          <div
            className="fixed inset-0 z-[80] bg-black/90 flex flex-col"
            role="dialog"
            aria-modal="true"
            data-testid="custom-order-photo-lightbox"
          >
            <div className="flex justify-end p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
              <button
                type="button"
                onClick={() => setPhotoPreviewOpen(false)}
                className="w-11 h-11 rounded-full bg-white/15 flex items-center justify-center"
                aria-label={t("close")}
              >
                <X size={22} className="text-white" />
              </button>
            </div>
            <button
              type="button"
              className="flex-1 flex items-center justify-center px-3 pb-8"
              onClick={() => setPhotoPreviewOpen(false)}
            >
              <img
                src={primaryPhotoUrl}
                alt={t("customOrderDesignReference")}
                className="max-w-full max-h-[80vh] object-contain"
                onError={() => {
                  setPhotoLoadFailed(true);
                  setPhotoPreviewOpen(false);
                }}
              />
            </button>
          </div>
        )}

        {isOwner && order.status === "cancelled" && !editing && (
          <div className="bg-card border border-border rounded-2xl p-4 flex flex-col gap-3">
            <p className="text-xs text-muted-foreground">{t("customOrderCancelledImmutableHint")}</p>
            <button
              type="button"
              className="h-12 rounded-2xl bg-primary text-primary-foreground font-bold text-sm"
              onClick={recreateFromOrder}
              data-testid="custom-order-recreate"
            >
              {t("customOrderCreateFromDetails")}
            </button>
          </div>
        )}

        {fieldsEditable && !editing && (
          <button
            type="button"
            className="h-12 rounded-2xl bg-secondary border border-border font-bold text-sm"
            onClick={beginEdit}
            data-testid="custom-order-edit"
          >
            {t("edit")}
          </button>
        )}

        {canRemoveDraft && !editing && (
          <button
            type="button"
            className="h-12 rounded-2xl bg-destructive/10 border border-destructive/40 text-destructive font-bold text-sm"
            onClick={() => setAskDelete(true)}
            data-testid="custom-order-delete-draft"
            disabled={deleting}
          >
            {t("customOrderRemoveDraft")}
          </button>
        )}

        {order.status === "fulfilment_review" && isOwner && order.replacementSaleId == null && (
          <button
            type="button"
            className="h-12 rounded-2xl bg-secondary border border-border font-bold text-sm"
            onClick={() => setAskRebill(true)}
            data-testid="custom-order-approve-rebill"
          >
            {t("customOrderApproveRebill")}
          </button>
        )}
        {order.status === "fulfilment_review" && isOwner && (
          <button
            type="button"
            className="h-12 rounded-2xl bg-destructive/10 border border-destructive/30 text-destructive font-bold text-sm"
            onClick={() => void rejectRebill()}
            data-testid="custom-order-reject-rebill"
          >
            Record rejection (can approve later)
          </button>
        )}
        {order.status === "ready_for_rebill" && isOwner && order.replacementSaleId == null && (
          <button
            type="button"
            className="h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-200 font-bold text-sm"
            onClick={() => void revokeRebill()}
            data-testid="custom-order-revoke-rebill"
          >
            Revoke rebill approval
          </button>
        )}

        {fulfilEligible && (
          <button
            type="button"
            className="h-12 rounded-2xl bg-primary text-primary-foreground font-bold text-sm"
            onClick={() => navigate(`/sales/new?customOrderId=${id}`)}
          >
            {order.status === "ready_for_rebill" ? t("customOrderCreateReplacementSale") : t("customOrderFulfilSale")}
          </button>
        )}

        {canLinkExistingSale && (
          <div className="bg-card border border-border rounded-2xl p-4 flex flex-col gap-3">
            <p className="text-sm font-semibold">{t("customOrderLinkExistingSale")}</p>
            <p className="text-xs text-muted-foreground">{t("customOrderLinkSaleHint")}</p>
            <input
              type="number"
              min="1"
              value={linkSaleId}
              onChange={(e) => setLinkSaleId(e.target.value)}
              placeholder={t("customOrderSaleIdPlaceholder")}
              className="w-full h-11 bg-background border border-border rounded-xl px-3 text-sm"
            />
            {linkError && <p className="text-xs text-destructive">{linkError}</p>}
            <button
              type="button"
              disabled={linking || !linkSaleId.trim()}
              className="h-11 rounded-xl bg-secondary border border-border font-bold text-sm disabled:opacity-40"
              onClick={() => setAskLink(true)}
            >
              {t("customOrderLinkSaleButton")}
            </button>
          </div>
        )}

        {!locked && nextStatuses.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {nextStatuses.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  if (s === "cancelled") setPendingStatus(s);
                  else void setStatus(s);
                }}
                className="h-10 px-3 rounded-xl border text-xs font-semibold bg-secondary border-border"
              >
                {t(STATUS_KEYS[s])}
              </button>
            ))}
          </div>
        )}
        {pendingStatus && (
          <div className="fixed inset-0 bg-black/60 flex items-end z-[70] p-4">
            <div className="w-full bg-card rounded-3xl p-6 flex flex-col gap-4 border border-primary/20">
              <h3 className="text-xl font-bold text-foreground text-center">{t("customOrderStatusCancelled")}</h3>
              <p className="text-muted-foreground text-sm text-center">{order.description}</p>
              <p className="text-muted-foreground text-sm text-center">{t("cannotBeUndone")}</p>
              <button
                type="button"
                onClick={() => {
                  const next = pendingStatus;
                  setPendingStatus(null);
                  void setStatus(next);
                }}
                className="w-full h-14 bg-destructive text-white rounded-2xl font-semibold"
              >
                {t("relinkConfirmAction")}
              </button>
              <button type="button" onClick={() => setPendingStatus(null)} className="w-full h-14 bg-secondary rounded-2xl font-semibold text-foreground">
                {t("cancel")}
              </button>
            </div>
          </div>
        )}
        <ConsequentialConfirm
          open={askRebill}
          title={t("customOrderApproveRebill")}
          body={t("cannotBeUndone")}
          confirmLabel={t("relinkConfirmAction")}
          cancelLabel={t("cancel")}
          onCancel={() => setAskRebill(false)}
          onConfirm={() => {
            setAskRebill(false);
            void approveRebill();
          }}
        />
        <ConsequentialConfirm
          open={askDelete}
          title={t("customOrderRemoveDraft")}
          body={t("customOrderRemoveDraftHint")}
          confirmLabel={t("relinkConfirmAction")}
          cancelLabel={t("cancel")}
          onCancel={() => setAskDelete(false)}
          onConfirm={() => {
            void removeDraftOrder();
          }}
        />
        <ConsequentialConfirm
          open={askLink}
          title={t("customOrderLinkExistingSale")}
          body={t("cannotBeUndone")}
          confirmLabel={t("relinkConfirmAction")}
          cancelLabel={t("cancel")}
          pending={linking}
          onCancel={() => setAskLink(false)}
          onConfirm={() => {
            setAskLink(false);
            void linkExistingSale();
          }}
        />
      </div>
    </div>
  );
}
