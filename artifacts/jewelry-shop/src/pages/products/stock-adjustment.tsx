import { useRef, useState } from "react";
import { useLocation } from "wouter";
import { ArrowLeft, ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { useGetProduct } from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import { useLang } from "@/contexts/LangContext";
import { productDisplayName } from "@/lib/itemDisplay";
import { getApiErrorMessage } from "@/lib/apiErrorMessage";
import { isStockReasonValid, stockReasonFieldError } from "@/lib/stockReasonValidation";
import { ConsequentialConfirm } from "@/components/ConsequentialConfirm";

export default function ProductStockAdjustmentPage({ productId }: { productId: number }) {
  const [, navigate] = useLocation();
  const { t, lang } = useLang();
  const { toast } = useToast();
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const { data: product, isLoading, isError, error, refetch, isFetching } = useGetProduct(productId);
  const [physicalCount, setPhysicalCount] = useState("");
  const [reason, setReason] = useState("");
  const [reasonTouched, setReasonTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [askConfirm, setAskConfirm] = useState(false);

  const p = product as any;
  const systemQty = p?.quantity ?? 0;
  const physical = physicalCount === "" ? null : parseInt(physicalCount, 10);
  const delta = physical != null && Number.isFinite(physical) ? physical - systemQty : null;
  const reasonErrorKey = stockReasonFieldError(reason);
  const reasonFieldMessage =
    reasonErrorKey === "required"
      ? t("adjustReasonFieldRequired")
      : reasonErrorKey === "tooShort"
        ? t("adjustReasonFieldTooShort")
        : null;
  const showReasonError = reasonTouched && !!reasonFieldMessage;
  const physicalValid = physical != null && Number.isFinite(physical) && physical >= 0;
  const canSubmit =
    physicalValid &&
    delta !== 0 &&
    isStockReasonValid(reason) &&
    !submitting;

  const focusReasonField = () => {
    setReasonTouched(true);
    reasonRef.current?.focus();
    reasonRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const handleSubmit = async () => {
    setReasonTouched(true);
    if (!physicalValid) {
      toast({ title: t("physicalCountRequired"), variant: "destructive" });
      return;
    }
    if (!isStockReasonValid(reason)) {
      focusReasonField();
      return;
    }
    if (delta === 0) {
      toast({ title: t("adjustNoChange"), variant: "destructive" });
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/stock-adjustments", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId,
          physicalCount: physical,
          reason: reason.trim(),
          idempotencyKey: crypto.randomUUID(),
          expectedQuantity: systemQty,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || t("stockAdjustFailed"));
      toast({ title: t("stockAdjustSuccess") });
      navigate(`/products/${productId}`);
    } catch (err: unknown) {
      toast({
        title: getApiErrorMessage(err, t("stockAdjustFailed")),
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (isLoading && !p) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (isError || !p) {
    return (
      <div className="mlj-page-canvas flex flex-col items-center justify-center px-5 pb-28">
        <p className="text-lg font-semibold text-foreground mb-2">{t("productLoadFailed")}</p>
        <p className="text-sm text-muted-foreground text-center mb-4">
          {getApiErrorMessage(error, t("failed"))}
        </p>
        <button
          type="button"
          onClick={() => refetch()}
          disabled={isFetching}
          className="h-11 px-4 rounded-xl bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-50"
        >
          {isFetching ? t("preparing") : t("retryLoad")}
        </button>
      </div>
    );
  }

  return (
    <div className="mlj-page-canvas pb-28">
      <div className="px-5 pt-12 pb-4">
        <button
          type="button"
          onClick={() => navigate(`/products/${productId}`)}
          className="flex items-center gap-1.5 mb-4 text-sm font-medium"
        >
          <ArrowLeft size={18} />{t("back")}
        </button>
        <h1 className="text-xl font-bold">{t("stockAdjustmentTitle")}</h1>
        <p className="text-sm text-muted-foreground mt-1">{productDisplayName(p, lang)}</p>
      </div>
      <div className="px-5 flex flex-col gap-4">
        <div className="bg-card border border-border rounded-xl p-4">
          <p className="text-sm text-muted-foreground">{t("systemQuantity")}</p>
          <p className="text-2xl font-bold">{systemQty}</p>
        </div>
        <div>
          <label className="text-sm text-muted-foreground">{t("physicalCount")} *</label>
          <input
            type="number"
            min="0"
            value={physicalCount}
            onChange={(e) => setPhysicalCount(e.target.value)}
            className="w-full h-12 mt-1 bg-card border border-border rounded-xl px-4"
          />
        </div>
        {delta != null && Number.isFinite(delta) && delta !== 0 && (
          <div className={`flex items-center gap-2 font-semibold ${delta > 0 ? "text-emerald-400" : "text-rose-400"}`}>
            {delta > 0 ? <ArrowUpRight size={18} /> : <ArrowDownLeft size={18} />}
            {t("difference")}: {delta > 0 ? "+" : ""}{delta}
          </div>
        )}
        <div>
          <label htmlFor="stock-adjust-reason" className="text-sm text-muted-foreground">
            {t("reason")} *
          </label>
          <textarea
            id="stock-adjust-reason"
            ref={reasonRef}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            onBlur={() => setReasonTouched(true)}
            rows={3}
            placeholder={t("adjustReasonPlaceholder")}
            aria-invalid={showReasonError}
            aria-describedby={showReasonError ? "stock-adjust-reason-error" : undefined}
            className={`w-full mt-1 bg-card border rounded-xl px-4 py-3 resize-none focus:outline-none focus:border-primary ${
              showReasonError ? "border-destructive/70" : "border-border"
            }`}
          />
          {showReasonError && (
            <p id="stock-adjust-reason-error" className="text-xs text-destructive mt-1.5">
              {reasonFieldMessage}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => setAskConfirm(true)}
          disabled={!canSubmit}
          className="h-12 bg-primary text-primary-foreground rounded-xl font-semibold disabled:opacity-40"
        >
          {submitting ? t("preparing") : t("confirmStockAdjustment")}
        </button>
        <ConsequentialConfirm
          open={askConfirm}
          title={t("confirmStockAdjustment")}
          body={t("cannotBeUndone")}
          confirmLabel={t("relinkConfirmAction")}
          cancelLabel={t("cancel")}
          pending={submitting}
          onCancel={() => setAskConfirm(false)}
          onConfirm={() => {
            setAskConfirm(false);
            void handleSubmit();
          }}
        />
      </div>
    </div>
  );
}
