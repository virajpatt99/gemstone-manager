import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { useLocation } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, Search, ScanBarcode, User, ChevronDown, X, Calculator, Printer, CheckCircle2, Plus, Camera, ImagePlus, Users2, PackagePlus } from "lucide-react";
import {
  ProductImageUploadError,
  uploadProductImage,
  type ProductImageUploadPhase,
} from "@/lib/productImageUpload";
import { PRODUCT_IMAGE_ACCEPT_ATTR, productImageRejectReason } from "@/lib/productImageAccept";
import { revokePreparedPreview } from "@/lib/prepareProductImageUpload";
import { BarcodeCameraScanner } from "@/components/BarcodeCameraScanner";
import { useListCustomers, useListUsers, useListProducts, getListSalesQueryKey, getListCustomersQueryKey, getListProductsQueryKey, getListUsersQueryKey } from "@workspace/api-client-react";
import { useAuth } from "@/contexts/AuthContext";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useLang } from "@/contexts/LangContext";
import {
  buildInvoiceHtml,
  formatSaleInvoiceWithBook,
  resolveSaleInvoiceNo,
  printGSTInvoice,
  type InvoiceSnapshot,
} from "@/lib/gst-invoice";
import { derivePaymentStatus } from "@/lib/invoice-template-layout";
import { productDisplayName } from "@/lib/itemDisplay";
import { appendVariantColor, isFixedDesignPrice, isVariantActive, productDesignPrice } from "@workspace/jewellery-items";
import { categoryLabel } from "@/lib/categoryLabels";
import { getPaymentMethodLabel } from "@/lib/invoice-i18n";
import { STICKY_ABOVE_BOTTOM_NAV_CLASS } from "@/lib/layoutConstants";
import { productNeedsStockBeforeSale } from "@/lib/saleStockIntake";
import { SaleAddProductSheet } from "@/components/SaleAddProductSheet";
import { CustomerSelectSheet } from "@/components/CustomerSelectSheet";
import {
  abandonSheetCreatedBillDraft,
  collectLineCustomOrderIds,
  fulfilmentOrderAvailableForNextLine,
  parseFulfilmentOrderId,
} from "@/lib/customOrderFulfilment";
import { findDuplicateHuidInBill, normalizeHuid, validateHuidInput } from "@/lib/huid";
import { parsePaymentAmountInput } from "@/lib/paymentAmountInput";
import {
  filterSaleNameSearchProducts,
  findExactSaleProduct,
} from "@/lib/saleProductSelection";
import { normalizeScannedProductCode } from "@/lib/scannedProductCode";
import { VoiceAwareInput, VoiceAwareTextarea } from "@/components/VoiceAwareField";
import { formatRupees } from "@/lib/moneyFormat";
import {
  clearSaleBillDraft,
  loadSaleBillDraft,
  saleBillDraftHasContent,
  saveSaleBillDraft,
  type SaleBillDraftPayload,
} from "@/lib/saleBillDraft";

const fmt = (v: number) => formatRupees(v);

/** Round to 2 decimal places for currency fields. */
function roundMoney(v: number): number {
  return Math.round(v * 100) / 100;
}

function parseNonNegWeight(raw: string | undefined, fallback = 0): number {
  if (raw == null || raw.trim() === "") return Math.max(0, fallback);
  const n = parseFloat(raw);
  if (Number.isNaN(n) || n < 0) return 0;
  return n;
}

type LineItem = {
  key: string;
  product: any;
  pcs: string;
  netWeight: string;
  grossWeight: string;
  /** Per-line metal rate (₹/g). Independent per karat/item. */
  metalRate: string;
  makingChargeType: "fixed" | "percentage";
  makingChargeValue: string;
  /** Bill-only name override; does not change master product. */
  displayNameOverride: string;
  /** Optional Hallmark Unique ID for this line (also saved on product when set). */
  huid: string;
  /** Locked primary photo URL for this line (avoids stale/mixed gallery state). */
  photoUrl: string | null;
  /** Set when line came from Custom Orders workflow on this bill. */
  customOrderId?: number;
};

export default function NewSalePage() {
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { t, lang } = useLang();
  const roleLabel = (r: string) =>
    r === "owner" ? t("roleOwner") : r === "manager" ? t("roleManager") : r === "worker" ? t("roleWorker") : t("roleCustomer");
  const { user: authUser } = useAuth();
  const [completedSale, setCompletedSale] = useState<any>(null);
  const scanRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  const [nameSearchQuery, setNameSearchQuery] = useState("");
  const [barcodeScanInput, setBarcodeScanInput] = useState("");
  const [lineItems, setLineItems] = useState<LineItem[]>([]);
  const itemKeyRef = useRef(0);
  const customOrderIdRef = useRef<number | null>(null);
  /** Orders created by Add to Bill on this page (never includes a fulfilment ?customOrderId=). */
  const sheetCreatedOrderIdsRef = useRef<Set<number>>(new Set());
  const [fulfilmentOrderId, setFulfilmentOrderId] = useState<number | null>(() =>
    parseFulfilmentOrderId(window.location.search),
  );
  const [billableOrderQuery, setBillableOrderQuery] = useState("");
  const [billableOrderMatches, setBillableOrderMatches] = useState<any[]>([]);
  const [billableOrderSearching, setBillableOrderSearching] = useState(false);
  const [selectedExistingOrderLabel, setSelectedExistingOrderLabel] = useState<string | null>(null);

  const cancelBillDraftOrder = useCallback(async (orderId: number) => {
    const res = await fetch(`/api/custom-orders/${orderId}`, {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "cancelled" }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(String(body.error ?? "Failed to cancel bill draft"));
    }
  }, []);

  const abandonDraftIfSheetCreated = useCallback(
    async (orderId: number | null | undefined) => {
      const result = await abandonSheetCreatedBillDraft(orderId, {
        fulfilmentOrderId,
        sheetCreatedOrderIds: sheetCreatedOrderIdsRef.current,
        cancelOrder: cancelBillDraftOrder,
      });
      if (result.cancelled && orderId != null) {
        sheetCreatedOrderIdsRef.current.delete(orderId);
        if (customOrderIdRef.current === orderId) {
          customOrderIdRef.current = fulfilmentOrderId;
        }
      }
    },
    [cancelBillDraftOrder, fulfilmentOrderId],
  );
  const [customOrderBanner, setCustomOrderBanner] = useState<string | null>(null);
  const [customOrderLockCustomer, setCustomOrderLockCustomer] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [showCameraScanner, setShowCameraScanner] = useState(false);
  const [scannerReady, setScannerReady] = useState(false);

  const [customerSearch, setCustomerSearch] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState<any>(null);
  const [customerGstin, setCustomerGstin] = useState("");
  const [showCustomerPicker, setShowCustomerPicker] = useState(false);

  const currentUser = authUser;
  const [soldBy, setSoldBy] = useState<number | null>(null);
  const [soldByName, setSoldByName] = useState("");
  const [showWorkerPicker, setShowWorkerPicker] = useState(false);
  const [billPhotoUrl, setBillPhotoUrl] = useState<string | null>(null);
  const [billPhotoPreview, setBillPhotoPreview] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // Auto-fill sold-by from the logged-in user
  useEffect(() => {
    if (authUser && !soldBy) {
      setSoldBy(authUser.id);
      setSoldByName(authUser.name);
    }
  }, [authUser]);

  const { data: allUsers = [] } = useListUsers({ query: { queryKey: getListUsersQueryKey() } });
  const staffUsers = (allUsers as any[]).filter((u: any) => u.role !== "customer");

  const [paymentMethod, setPaymentMethod] = useState<"cash" | "upi" | "bank_transfer" | "card" | "mixed">("cash");
  const [advancePaid, setAdvancePaid] = useState("");
  /** Ref mirrors advancePaid so submit always reads the latest committed value. */
  const advancePaidRef = useRef("");
  const setAdvancePaidValue = (value: string) => {
    advancePaidRef.current = value;
    setAdvancePaid(value);
  };
  const resolveAdvancePaidInput = () => {
    const raw = advancePaidRef.current.trim() !== "" ? advancePaidRef.current : advancePaid;
    return parsePaymentAmountInput(raw);
  };
  const payFullAmount = () => {
    if (total <= 0) return;
    setAdvancePaidValue(roundMoney(total).toFixed(2));
  };
  const [saleDate, setSaleDate] = useState(new Date().toISOString().split("T")[0]);
  const [notes, setNotes] = useState("");
  const draftHydratedRef = useRef(false);
  const skipNextDraftSaveRef = useRef(false);
  const [draftRestoredBanner, setDraftRestoredBanner] = useState(false);

  const discardUnfinishedBillDraft = useCallback(async () => {
    const ids = [...sheetCreatedOrderIdsRef.current];
    for (const id of ids) {
      try {
        await abandonDraftIfSheetCreated(id);
      } catch {
        /* best-effort */
      }
    }
    clearSaleBillDraft(authUser?.id);
    setLineItems([]);
    setSelectedCustomer(null);
    setCustomerGstin("");
    setCustomerSearch("");
    setAdvancePaidValue("");
    setNotes("");
    setBillPhotoUrl(null);
    setBillPhotoPreview(null);
    setDraftRestoredBanner(false);
  }, [abandonDraftIfSheetCreated, authUser?.id]);

  // Restore session draft once per mount (survives navigation / refresh; cleared on logout).
  useEffect(() => {
    if (draftHydratedRef.current) return;
    if (!authUser?.id) return;
    draftHydratedRef.current = true;
    const draft = loadSaleBillDraft(authUser.id);
    if (!saleBillDraftHasContent(draft)) return;
    skipNextDraftSaveRef.current = true;
    const d = draft!;
    if (d.fulfilmentOrderId != null) {
      setFulfilmentOrderId(d.fulfilmentOrderId);
      customOrderIdRef.current = d.fulfilmentOrderId;
    }
    if (d.selectedCustomer) setSelectedCustomer(d.selectedCustomer);
    setCustomerGstin(d.customerGstin || "");
    setCustomerSearch(d.customerSearch || "");
    setPaymentMethod((d.paymentMethod as typeof paymentMethod) || "cash");
    setAdvancePaidValue(d.advancePaid || "");
    if (d.saleDate) setSaleDate(d.saleDate);
    setNotes(d.notes || "");
    if (d.soldBy != null) {
      setSoldBy(d.soldBy);
      setSoldByName(d.soldByName || "");
    }
    setBillPhotoUrl(d.billPhotoUrl);
    setBillPhotoPreview(d.billPhotoPreview);
    setCustomOrderBanner(d.customOrderBanner);
    setCustomOrderLockCustomer(!!d.customOrderLockCustomer);
    setSelectedExistingOrderLabel(d.selectedExistingOrderLabel);
    sheetCreatedOrderIdsRef.current = new Set(
      (d.sheetCreatedOrderIds || []).filter((id) => Number.isFinite(id) && id > 0),
    );
    if (typeof d.itemKeyCounter === "number" && d.itemKeyCounter > 0) {
      itemKeyRef.current = d.itemKeyCounter;
    }
    const restoredLines = (d.lineItems || []).map((it, idx) => ({
      ...it,
      key: it.key || String(idx + 1),
      makingChargeType: it.makingChargeType === "percentage" ? "percentage" as const : "fixed" as const,
      photoUrl: it.photoUrl ?? null,
      huid: String(it.huid ?? ""),
    }));
    setLineItems(restoredLines as LineItem[]);
    setDraftRestoredBanner(true);
  }, [authUser?.id]);

  // Autosave unfinished bill into sessionStorage (no invoice reservation).
  useEffect(() => {
    if (!authUser?.id || !draftHydratedRef.current) return;
    if (skipNextDraftSaveRef.current) {
      skipNextDraftSaveRef.current = false;
      return;
    }
    if (completedSale) return;
    const handle = window.setTimeout(() => {
      const payload: SaleBillDraftPayload = {
        v: 1,
        type: "sale",
        userId: authUser.id,
        savedAt: new Date().toISOString(),
        fulfilmentOrderId,
        selectedCustomer,
        customerGstin,
        customerSearch,
        lineItems: lineItems.map((it) => ({
          key: it.key,
          product: it.product,
          pcs: it.pcs,
          netWeight: it.netWeight,
          grossWeight: it.grossWeight,
          metalRate: it.metalRate,
          makingChargeType: it.makingChargeType,
          makingChargeValue: it.makingChargeValue,
          displayNameOverride: it.displayNameOverride,
          huid: it.huid,
          photoUrl: it.photoUrl,
          ...(it.customOrderId != null ? { customOrderId: it.customOrderId } : {}),
        })),
        paymentMethod,
        advancePaid,
        saleDate,
        notes,
        soldBy,
        soldByName,
        billPhotoUrl,
        billPhotoPreview,
        customOrderBanner,
        customOrderLockCustomer,
        selectedExistingOrderLabel,
        sheetCreatedOrderIds: [...sheetCreatedOrderIdsRef.current],
        itemKeyCounter: itemKeyRef.current,
      };
      if (saleBillDraftHasContent(payload)) {
        saveSaleBillDraft(payload);
      } else {
        clearSaleBillDraft(authUser.id);
      }
    }, 400);
    return () => window.clearTimeout(handle);
  }, [
    authUser?.id,
    fulfilmentOrderId,
    selectedCustomer,
    customerGstin,
    customerSearch,
    lineItems,
    paymentMethod,
    advancePaid,
    saleDate,
    notes,
    soldBy,
    soldByName,
    billPhotoUrl,
    billPhotoPreview,
    customOrderBanner,
    customOrderLockCustomer,
    selectedExistingOrderLabel,
    completedSale,
  ]);

  useEffect(() => {
    const coId = fulfilmentOrderId;
    if (coId == null) return;
    customOrderIdRef.current = coId;
    void fetch(`/api/custom-orders/${coId}`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then(async (order) => {
        if (!order?.customerId) return;
        setCustomOrderLockCustomer(true);
        setSelectedCustomer((prev: any) => prev ?? {
          id: order.customerId,
          name: order.customerName,
          mobile: order.customerMobile,
        });
        if (order.description) {
          setNotes((prev) => prev || `Custom order: ${order.description}`);
        }
        setSelectedExistingOrderLabel((prev) =>
          prev ?? `#${order.id} · ${String(order.description ?? "").trim()}`,
        );
        setCustomOrderBanner((prev) => prev ?? t("customOrderFulfillingBanner"));

        // Preserve design photos: auto-add the linked product when the cart is empty.
        const productId = Number(order.productId ?? order.product_id);
        if (!Number.isFinite(productId) || productId <= 0) return;
        setLineItems((prev) => {
          if (prev.length > 0) return prev;
          // Defer async product load without blocking state update.
          void (async () => {
            try {
              const res = await fetch(`/api/products/${productId}`, { credentials: "include" });
              if (!res.ok) return;
              const product = await res.json();
              const handover =
                typeof order.handoverImageUrl === "string" && order.handoverImageUrl.trim()
                  ? order.handoverImageUrl.trim()
                  : typeof order.handover_image_url === "string" && order.handover_image_url.trim()
                    ? order.handover_image_url.trim()
                    : null;
              setLineItems((current) => {
                if (current.length > 0) return current;
                if (current.some((it) => it.customOrderId === coId)) return current;
                const images = Array.isArray(product.images) ? product.images : [];
                const galleryUrl = images[0]?.url ?? images[0]?.Url ?? null;
                const photoUrl =
                  (typeof galleryUrl === "string" && galleryUrl.trim() ? galleryUrl.trim() : null)
                  || handover;
                const makingType =
                  product.making_charge_type === "percentage" || product.makingChargeType === "percentage"
                    ? "percentage" as const
                    : "fixed" as const;
                const makingValue = product.making_charge ?? product.makingCharge ?? "";
                const customName = String(product.name ?? "").trim() || productDisplayName(product, lang);
                return [{
                  key: String(++itemKeyRef.current),
                  product,
                  pcs: "1",
                  netWeight: product.weight ? String(product.weight) : "",
                  grossWeight: (product.gross_weight ?? product.grossWeight)
                    ? String(product.gross_weight ?? product.grossWeight)
                    : "",
                  metalRate: "",
                  makingChargeType: makingType,
                  makingChargeValue: makingValue !== "" && makingValue != null ? String(makingValue) : "",
                  displayNameOverride: customName,
                  huid: String(product.huid ?? "").trim(),
                  photoUrl,
                  customOrderId: coId,
                }];
              });
            } catch {
              /* leave cart empty; staff can open Customised */
            }
          })();
          return prev;
        });
      })
      .catch(() => undefined);
  }, [t, fulfilmentOrderId, lang]);

  useEffect(() => {
    const q = billableOrderQuery.trim();
    if (fulfilmentOrderId != null || q.length < 1) {
      setBillableOrderMatches([]);
      setBillableOrderSearching(false);
      return;
    }
    let cancelled = false;
    setBillableOrderSearching(true);
    const handle = window.setTimeout(() => {
      const params = new URLSearchParams({ billableOnly: "1", q });
      void fetch(`/api/custom-orders?${params}`, { credentials: "include" })
        .then((r) => (r.ok ? r.json() : []))
        .then((rows) => {
          if (!cancelled) setBillableOrderMatches(Array.isArray(rows) ? rows.slice(0, 12) : []);
        })
        .catch(() => {
          if (!cancelled) setBillableOrderMatches([]);
        })
        .finally(() => {
          if (!cancelled) setBillableOrderSearching(false);
        });
    }, 280);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [billableOrderQuery, fulfilmentOrderId]);

  const selectExistingCustomOrder = async (order: any) => {
    const orderId = Number(order?.id);
    if (!Number.isFinite(orderId) || orderId <= 0) return;
    // Do not cancel other customised drafts — multiple orders may share one bill.
    if (lineItems.some((it) => it.customOrderId === orderId)) {
      toast({ title: t("customOrderReuseSelected"), description: `#${orderId}` });
      return;
    }
    setSelectedExistingOrderLabel(
      `#${orderId} · ${String(order.description ?? "").trim() || t("customOrders")}`,
    );
    setBillableOrderQuery("");
    setBillableOrderMatches([]);
    setFulfilmentOrderId(orderId);
    customOrderIdRef.current = orderId;
    setCustomOrderBanner(t("customOrderReuseSelected"));
    setCustomOrderLockCustomer(true);
    if (order.customerId) {
      setSelectedCustomer({
        id: order.customerId,
        name: order.customerName,
        mobile: order.customerMobile,
      });
    }
    if (order.description) {
      setNotes((prev) => prev || `Custom order: ${order.description}`);
    }
  };

  const clearSelectedExistingCustomOrder = () => {
    if (fulfilmentOrderId != null && parseFulfilmentOrderId(window.location.search) === fulfilmentOrderId) {
      return;
    }
    setFulfilmentOrderId(null);
    customOrderIdRef.current = null;
    setSelectedExistingOrderLabel(null);
    setCustomOrderBanner(null);
    setCustomOrderLockCustomer(false);
  };
  const [saving, setSaving] = useState(false);
  const saleIdempotencyRef = useRef<string | null>(null);
  const canUploadBillPhoto = authUser?.role === "owner" || authUser?.role === "manager";
  /** Customised-line reference photos: all staff (same as POST /upload/image). */
  const canUploadCustomProductPhoto =
    authUser?.role === "owner" || authUser?.role === "manager" || authUser?.role === "worker";
  const [invoiceSnapshot, setInvoiceSnapshot] = useState<InvoiceSnapshot | null>(null);
  const [showInvoicePreview, setShowInvoicePreview] = useState(false);
  const [addProductSheetOpen, setAddProductSheetOpen] = useState(false);
  const [addProductSheetMode, setAddProductSheetMode] = useState<"create" | "addStock" | "customisedProduct">("customisedProduct");
  const [customProductPhotoProductId, setCustomProductPhotoProductId] = useState<number | null>(null);
  const [addProductSheetProduct, setAddProductSheetProduct] = useState<any>(undefined);
  const [photoUploadPhase, setPhotoUploadPhase] = useState<ProductImageUploadPhase | null>(null);
  /** True only after storage upload + product image attach both succeed. */
  const [customProductPhotoAttached, setCustomProductPhotoAttached] = useState(false);
  const [scanPreview, setScanPreview] = useState<{
    name: string;
    photoUrl: string | null;
    weight: string;
    huid: string;
    barcode: string;
  } | null>(null);
  const photoUploadBusyRef = useRef(false);
  const galleryRef = useRef<HTMLInputElement>(null);

  const canManageStock = authUser?.role === "owner" || authUser?.role === "manager";
  const scanSectionRef = useRef<HTMLDivElement>(null);

  const { data: customers } = useListCustomers(
    { search: customerSearch || undefined },
    { query: { queryKey: getListCustomersQueryKey({ search: customerSearch || undefined }) } }
  );
  const { data: allProducts = [] } = useListProducts(
    undefined,
    { query: { queryKey: getListProductsQueryKey() } },
  );

  const computeItem = (it: LineItem) => {
    const pcs = Math.max(1, parseInt(it.pcs) || 1);
    const productNet = parseNonNegWeight(it.product?.weight ? String(it.product.weight) : undefined);
    let net = it.netWeight.trim() === ""
      ? productNet
      : parseNonNegWeight(it.netWeight, productNet);
    let gross = parseNonNegWeight(it.grossWeight);
    if (gross <= 0) gross = net;
    if (net > gross && gross > 0) gross = net;

    const rate = parseFloat(it.metalRate) || 0;
    const mcVal = Math.max(0, parseFloat(it.makingChargeValue) || 0);
    const fixedDesign = isFixedDesignPrice(it.product);
    const designPrice = productDesignPrice(it.product) ?? 0;
    if (net <= 0 || (fixedDesign && designPrice <= 0)) {
      return { net, gross, stone: Math.max(0, gross - net), pcs, rate, metalValue: 0, making: 0, taxable: 0, gst: 0, lineTotal: 0, valid: false, fixedDesign, designPrice };
    }
    if (fixedDesign) {
      const rawTaxable = designPrice * pcs;
      const rawGst = rawTaxable * 0.03;
      const rawLineTotal = rawTaxable + rawGst;
      return {
        net, gross, stone: Math.max(0, gross - net), pcs, rate: 0,
        metalValue: 0, making: 0,
        taxable: roundMoney(rawTaxable), gst: roundMoney(rawGst), lineTotal: roundMoney(rawLineTotal),
        valid: true, fixedDesign: true, designPrice,
      };
    }

    if (rate <= 0) {
      return { net, gross, stone: Math.max(0, gross - net), pcs, rate, metalValue: 0, making: 0, taxable: 0, gst: 0, lineTotal: 0, valid: false, fixedDesign: false, designPrice: 0 };
    }

    const rawMetalValue = rate * net * pcs;
    const rawMaking = it.makingChargeType === "fixed"
      ? mcVal * pcs
      : rawMetalValue > 0
        ? (rawMetalValue * mcVal) / 100
        : 0;
    const rawTaxable = rawMetalValue + rawMaking;
    const rawGst = rawTaxable * 0.03;
    const rawLineTotal = rawTaxable + rawGst;
    const metalValue = roundMoney(rawMetalValue);
    const making = roundMoney(rawMaking);
    const taxable = roundMoney(rawTaxable);
    const itemGst = roundMoney(rawGst);
    const lineTotal = roundMoney(rawLineTotal);
    const valid = net > 0 && rate > 0;
    return { net, gross, stone: Math.max(0, gross - net), pcs, rate, metalValue, making, taxable, gst: itemGst, lineTotal, valid, fixedDesign: false, designPrice: 0 };
  };
  const hasCustomOrderLine = lineItems.some((it) => it.customOrderId != null);
  const computedItems = lineItems.map(computeItem);
  const subtotal = roundMoney(computedItems.reduce((a, c) => a + c.taxable, 0));
  const gst = roundMoney(computedItems.reduce((a, c) => a + c.gst, 0));
  const total = roundMoney(computedItems.reduce((a, c) => a + c.lineTotal, 0));
  const advancePreview = resolveAdvancePaidInput();
  const remaining = total - (advancePreview.ok ? roundMoney(advancePreview.value) : 0);
  const hasItems = lineItems.length > 0;

  const cartQtyForProduct = (productId: number, excludeKey?: string) =>
    lineItems
      .filter((it) => it.product.id === productId && it.key !== excludeKey)
      .reduce((a, it) => a + (Math.max(1, parseInt(it.pcs) || 1)), 0);

  const availableQty = useCallback((product: any, excludeKey?: string) =>
    Math.max(0, (parseInt(String(product.quantity)) || 0) - cartQtyForProduct(product.id, excludeKey)), [lineItems]);

  const namePickerProducts = useMemo(
    () => filterSaleNameSearchProducts(
      allProducts as any[],
      nameSearchQuery,
      (product) => availableQty(product),
    ),
    [allProducts, nameSearchQuery, availableQty],
  );

  const openCustomisedProductSheet = () => {
    if (!selectedCustomer) {
      toast({ title: t("customer"), description: t("customOrderSelectCustomerFirst"), variant: "destructive" });
      return;
    }
    setAddProductSheetMode("customisedProduct");
    setAddProductSheetProduct(undefined);
    setAddProductSheetOpen(true);
  };

  const openCreateInventoryProductSheet = () => {
    setAddProductSheetMode("create");
    setAddProductSheetProduct(undefined);
    setAddProductSheetOpen(true);
  };

  const openAddStockSheet = (product: any) => {
    setAddProductSheetMode("addStock");
    setAddProductSheetProduct(product);
    setAddProductSheetOpen(true);
  };

  const handleProductReadyFromSheet = (
    product: any,
    meta?: { customOrderId?: number },
  ) => {
    queryClient.invalidateQueries({ queryKey: getListProductsQueryKey() });
    applyProduct(product, meta?.customOrderId);
    if (meta?.customOrderId != null) {
      // Track sheet-created drafts for remove-line cleanup; never cancel a sibling line's draft.
      const isFulfilmentClaim =
        fulfilmentOrderId != null && meta.customOrderId === fulfilmentOrderId;
      if (!isFulfilmentClaim) {
        sheetCreatedOrderIdsRef.current.add(meta.customOrderId);
      }
      customOrderIdRef.current = meta.customOrderId;
      setCustomProductPhotoProductId(product.id);
    }
    toast({ title: t("saleCustomisedProductAdded") });
  };

  const trySelectProductForSale = (product: any) => {
    if (!isVariantActive(product)) {
      toast({
        title: t("variantInactiveSale"),
        description: productDisplayName(product, lang),
        variant: "destructive",
      });
      return;
    }
    if (productNeedsStockBeforeSale(product) || availableQty(product) <= 0) {
      if (canManageStock) {
        openAddStockSheet(product);
        return;
      }
      toast({
        title: t("outOfStock"),
        description: `${productDisplayName(product, lang)} — ${t("saleStockManagerRequired")}`,
        variant: "destructive",
      });
      return;
    }
    applyProduct(product);
  };

  const primaryPhotoUrl = (p: any): string | null => {
    const images = Array.isArray(p?.images) ? p.images : [];
    const url = images[0]?.url ?? images[0]?.Url;
    return typeof url === "string" && url.trim() ? url.trim() : null;
  };

  const resolveProductWithPhoto = async (product: any): Promise<{ product: any; photoUrl: string | null }> => {
    let next = product;
    let photoUrl = primaryPhotoUrl(next);
    if (photoUrl) return { product: next, photoUrl };
    const productId = Number(next?.id);
    if (!Number.isInteger(productId) || productId <= 0) return { product: next, photoUrl: null };
    try {
      const res = await fetch(`/api/products/${productId}`, { credentials: "include" });
      if (res.ok) {
        const full = await res.json();
        next = {
          ...next,
          ...full,
          images: Array.isArray(full.images) && full.images.length > 0 ? full.images : next.images,
        };
        photoUrl = primaryPhotoUrl(next);
      }
      if (!photoUrl) {
        const parentId = Number(next?.parent_product_id ?? next?.parentProductId);
        if (Number.isInteger(parentId) && parentId > 0) {
          const parentRes = await fetch(`/api/products/${parentId}`, { credentials: "include" });
          if (parentRes.ok) {
            const parent = await parentRes.json();
            const parentImages = Array.isArray(parent.images) ? parent.images : [];
            if (parentImages.length > 0) {
              next = { ...next, images: parentImages };
              photoUrl = primaryPhotoUrl(next);
            }
          }
        }
      }
    } catch {
      /* keep whatever we already have */
    }
    return { product: next, photoUrl };
  };

  const applyProduct = async (product: any, customOrderId?: number) => {
    const isCustomBillLine =
      customOrderId != null || product.origin_type === "bill_only" || product.originType === "bill_only";
    if (!isCustomBillLine) {
      const available = availableQty(product);
      if (available <= 0 || product.status === "sold") {
        toast({
          title: t("outOfStock"),
          description: `${productDisplayName(product, lang)} — ${t("noProductsFound")}`,
          variant: "destructive",
        });
        return;
      }
    }
    const { product: resolved, photoUrl } = await resolveProductWithPhoto(product);
    const makingType =
      resolved.making_charge_type === "percentage" || resolved.makingChargeType === "percentage"
        ? "percentage"
        : "fixed";
    const makingValue = resolved.making_charge ?? resolved.makingCharge ?? "";
    const customName =
      isCustomBillLine
        ? String(resolved.name ?? "").trim() || productDisplayName(resolved, lang)
        : "";
    setLineItems((prev) => {
      const priorRate = prev.find((it) => parseFloat(it.metalRate) > 0)?.metalRate ?? "";
      return [...prev, {
        key: String(++itemKeyRef.current),
        product: resolved,
        pcs: "1",
        netWeight: resolved.weight ? String(resolved.weight) : "",
        grossWeight: (resolved.gross_weight ?? resolved.grossWeight) ? String(resolved.gross_weight ?? resolved.grossWeight) : "",
        metalRate: priorRate,
        makingChargeType: makingType,
        makingChargeValue: makingValue !== "" && makingValue != null ? String(makingValue) : "",
        // Preserve free-text customised description on the bill line.
        displayNameOverride: customName,
        huid: String(resolved.huid ?? "").trim(),
        photoUrl,
        ...(customOrderId != null ? { customOrderId } : {}),
      }];
    });
    setScanPreview({
      name: productDisplayName(resolved, lang),
      photoUrl,
      weight: resolved.weight != null ? `${resolved.weight}g` : "",
      huid: String(resolved.huid ?? "").trim(),
      barcode: String(resolved.barcode ?? "").trim(),
    });
    setNameSearchQuery("");
  };

  const renderPickerProduct = (p: any) => {
    const qtyAvailable = availableQty(p);
    const pieceWeight = p.weight ?? p.gross_weight ?? p.grossWeight;
    const photoUrl = primaryPhotoUrl(p);
    return (
      <button
        key={p.id}
        type="button"
        onClick={() => applyProduct(p)}
        className="flex w-full items-center gap-3 p-3 bg-background rounded-xl border border-border text-left min-w-0 active:scale-[0.99] transition-transform"
      >
        <div className="w-14 h-14 rounded-xl bg-secondary overflow-hidden shrink-0 flex items-center justify-center">
          {photoUrl ? (
            <img src={photoUrl} alt="" className="w-full h-full object-cover" />
          ) : (
            <span className="text-[10px] text-muted-foreground">—</span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-foreground text-sm truncate">{productDisplayName(p, lang)}</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {p.purity} · {pieceWeight}g
            {p.huid ? ` · ${p.huid}` : ""}
          </p>
        </div>
        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 bg-emerald-500/15 text-emerald-400">
          {qtyAvailable} {t("salePcsAvailable")}
        </span>
      </button>
    );
  };
  const updateItem = (key: string, patch: Partial<LineItem>) => {
    setLineItems((prev) => prev.map((it) => {
      if (it.key !== key) return it;
      const next = { ...it, ...patch };
      if (patch.pcs != null) {
        const requested = Math.max(1, parseInt(patch.pcs) || 1);
        const maxAllowed = availableQty(it.product, key) + (Math.max(1, parseInt(it.pcs) || 1));
        if (requested > maxAllowed) {
          toast({
            title: t("insufficientStock"),
            description: `${maxAllowed} ${t("left")} — ${productDisplayName(it.product, lang)}`,
            variant: "destructive",
          });
          next.pcs = String(maxAllowed);
        }
      }
      return next;
    }));
  };
  const removeItem = (key: string) => {
    setLineItems((prev) => {
      const removed = prev.find((it) => it.key === key);
      const next = prev.filter((it) => it.key !== key);
      if (removed?.customOrderId != null) {
        const stillUsed = next.some((it) => it.customOrderId === removed.customOrderId);
        if (!stillUsed) {
          void abandonDraftIfSheetCreated(removed.customOrderId);
        }
      }
      return next;
    });
  };

  const handleNameSearch = () => {
    const q = nameSearchQuery.trim();
    if (!q) return;
    const matches = namePickerProducts;
    if (matches.length === 1) {
      applyProduct(matches[0]);
      return;
    }
    if (matches.length === 0) {
      toast({ title: t("noProductsFound"), variant: "destructive" });
    }
  };

  const handleNameSearchKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") handleNameSearch();
  };

  const lookupBarcodeProduct = async (raw: string) => {
    const code = normalizeScannedProductCode(raw) ?? raw.trim();
    if (!code) {
      toast({ title: t("scanCodeInvalid"), variant: "destructive" });
      return;
    }
    const localMatch = findExactSaleProduct(allProducts as any[], code, "barcode");
    if (localMatch) {
      trySelectProductForSale(localMatch);
      return;
    }
    setScanning(true);
    try {
      const res = await fetch(`/api/products/barcode/${encodeURIComponent(code)}`, { credentials: "include" });
      if (!res.ok) {
        toast({ title: `${t("noProductForBarcode")} ${code}`, variant: "destructive" });
        return;
      }
      trySelectProductForSale(await res.json());
    } catch {
      toast({ title: t("searchFailed"), variant: "destructive" });
    } finally {
      setScanning(false);
    }
  };

  const handleBarcodeScanKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const value = barcodeScanInput.trim();
      setBarcodeScanInput("");
      if (value) lookupBarcodeProduct(value);
    }
  };

  const handleCameraScan = (raw: string) => {
    const code = normalizeScannedProductCode(raw);
    if (!code) {
      toast({ title: t("scanCodeInvalid"), variant: "destructive" });
      return;
    }
    setShowCameraScanner(false);
    lookupBarcodeProduct(code);
  };

  useEffect(() => {
    if (!scannerReady) return;
    scanRef.current?.focus();
    const handleBlur = () => setTimeout(() => { if (scannerReady) scanRef.current?.focus(); }, 150);
    const input = scanRef.current;
    input?.addEventListener("blur", handleBlur);
    return () => input?.removeEventListener("blur", handleBlur);
  }, [scannerReady]);

  const handlePhotoCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    input.value = "";
    if (!file || photoUploadBusyRef.current) return;

    const forCustomProduct = hasCustomOrderLine && customProductPhotoProductId != null;
    if (forCustomProduct && !canUploadCustomProductPhoto) {
      toast({ title: t("uploadFailed"), variant: "destructive" });
      return;
    }
    if (!forCustomProduct && !canUploadBillPhoto) {
      toast({ title: t("uploadFailed"), variant: "destructive" });
      return;
    }

    const reject = productImageRejectReason(file);
    if (reject) {
      toast({ title: t("photoUploadFailedFormat"), description: reject, variant: "destructive" });
      return;
    }

    photoUploadBusyRef.current = true;
    setUploadingPhoto(true);
    setPhotoUploadPhase("preparing");
    setCustomProductPhotoAttached(false);
    let localPreview: string | null = URL.createObjectURL(file);
    setBillPhotoPreview(localPreview);

    try {
      if (forCustomProduct) {
        const { url, prepared } = await uploadProductImage(file, setPhotoUploadPhase, {
          productId: customProductPhotoProductId,
        });
        if (localPreview) {
          URL.revokeObjectURL(localPreview);
          localPreview = null;
        }
        setBillPhotoPreview(prepared.previewUrl);
        const imgRes = await fetch(`/api/products/${customProductPhotoProductId}/images`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url }),
        });
        if (!imgRes.ok) {
          const body = await imgRes.json().catch(() => ({}));
          revokePreparedPreview(prepared);
          throw new ProductImageUploadError(
            String(body.error ?? t("customProductPhotoAttachFailed") ?? "Failed to attach photo to product"),
          );
        }
        // Keep prepared.previewUrl as billPhotoPreview until the user clears it.
        setCustomProductPhotoAttached(true);
        toast({ title: t("customProductPhotoSaved") });
      } else {
        setPhotoUploadPhase("uploading");
        const fd = new FormData();
        fd.append("file", file);
        const uploadRes = await fetch("/api/bills/upload", { method: "POST", credentials: "include", body: fd });
        if (!uploadRes.ok) {
          const body = await uploadRes.json().catch(() => ({}));
          throw new Error(String(body.error ?? "Upload failed"));
        }
        const { storagePath } = await uploadRes.json();
        setBillPhotoUrl(storagePath);
        toast({ title: t("documentUploaded") });
      }
    } catch (err) {
      const description =
        err instanceof ProductImageUploadError
          ? err.message
          : err instanceof Error
            ? err.message
            : undefined;
      toast({ title: t("photoUploadFailedFormat"), description, variant: "destructive" });
      if (localPreview) URL.revokeObjectURL(localPreview);
      setBillPhotoPreview(null);
      setBillPhotoUrl(null);
      setCustomProductPhotoAttached(false);
    } finally {
      photoUploadBusyRef.current = false;
      setUploadingPhoto(false);
      setPhotoUploadPhase(null);
    }
  };

  // Build the line-item payload sent to the API and used by the invoice.
  const itemLabel = (it: LineItem) => {
    const override = it.displayNameOverride.trim();
    if (override) return appendVariantColor(override, it.product);
    return productDisplayName(it.product, lang);
  };

  const buildItems = () => lineItems.map((it, i) => {
    const c = computedItems[i];
    const label = itemLabel(it);
    return {
      productId: it.product.id,
      name: label,
      category: it.product.category,
      purity: it.product.purity,
      metalType: (() => {
        const m = String(it.product.metal_type ?? "").trim().toLowerCase();
        return m === "gold" || m === "silver" ? m : undefined;
      })(),
      barcode: it.product.barcode || `MLJ${String(it.product.id).padStart(8, "0")}`,
      pcs: c.pcs,
      netWeight: String(c.net),
      grossWeight: String(c.gross),
      metalRate: c.fixedDesign ? undefined : c.rate,
      metalValue: c.metalValue,
      makingChargeType: it.makingChargeType,
      makingChargeValue: it.makingChargeValue,
      makingChargeAmount: c.making,
      taxableValue: c.taxable,
      gstAmount: c.gst,
      lineTotal: c.lineTotal,
      description: it.displayNameOverride.trim() || undefined,
      ...(normalizeHuid(it.huid) ? { huid: normalizeHuid(it.huid)! } : {}),
      ...(it.customOrderId != null ? { customOrderId: it.customOrderId } : {}),
    };
  });

  const buildInvoiceSnapshot = (): InvoiceSnapshot => {
    const advanceParsed = resolveAdvancePaidInput();
    const advancePaid = advanceParsed.ok ? roundMoney(advanceParsed.value) : 0;
    const balanceDue = Math.max(0, remaining);
    const snapshot: InvoiceSnapshot = {
      invoiceNo: formatSaleInvoiceWithBook(completedSale ?? {}) || resolveSaleInvoiceNo(completedSale ?? {}) || "—",
      date: saleDate,
      customer: {
        name: selectedCustomer?.name ?? "",
        mobile: selectedCustomer?.mobile,
        address: selectedCustomer?.address,
        city: selectedCustomer?.city,
        gstin: customerGstin.trim() || null,
        customerId: selectedCustomer?.id ?? null,
      },
      items: buildItems().map((it, i) => ({
        name: it.name,
        purity: it.purity,
        metalType: it.metalType,
        pcs: it.pcs,
        grossWeight: it.grossWeight,
        netWeight: it.netWeight,
        metalRate: typeof it.metalRate === "number" ? it.metalRate : parseFloat(String(it.metalRate ?? 0)) || 0,
        metalValue: it.metalValue,
        makingChargeAmount: it.makingChargeAmount,
        taxableValue: it.taxableValue,
        gstAmount: it.gstAmount,
        lineTotal: it.lineTotal,
        barcode: it.barcode,
        productId: it.productId,
        huid: it.huid ?? null,
        pricingMode: isFixedDesignPrice(lineItems[i]?.product) ? "fixed_design_price" : "metal_plus_making",
        designPrice: isFixedDesignPrice(lineItems[i]?.product) ? productDesignPrice(lineItems[i]?.product) : null,
        // Preview matches what create will snapshot (7113); persisted on sale_items at save.
        hsnCode: "7113",
      })),
      metalRate: computedItems.find((c) => !c.fixedDesign && c.rate > 0)?.rate ?? 0,
      subtotal,
      gst,
      total,
      advancePaid,
      remaining: balanceDue,
      paymentMethod,
      salesPerson: soldByName || undefined,
    };
    snapshot.paymentStatus = derivePaymentStatus(snapshot);
    return snapshot;
  };

  const handleSubmit = async () => {
    if (saving) return;
    const errors: string[] = [];
    if (!hasItems) errors.push(t("selectProduct"));
    if (!selectedCustomer) errors.push(t("customer"));
    if (!soldBy) errors.push(t("billedByRequired"));
    lineItems.forEach((it, i) => {
      const c = computedItems[i];
      if (!c.valid) {
        if (!c.fixedDesign && !(parseFloat(it.metalRate) > 0)) {
          errors.push(`${t("metalRateLabel")} (${it.product.name})`);
        } else {
          errors.push(`${t("validNetWeightRequired")} (${it.product.name})`);
        }
      }
      const huidErr = validateHuidInput(it.huid);
      if (huidErr) errors.push(`${t("huidField")}: ${huidErr}`);
    });
    const dupHuid = findDuplicateHuidInBill(lineItems.map((it) => it.huid));
    if (dupHuid) errors.push(`${t("huidField")}: ${dupHuid}`);
    if (total <= 0) errors.push(t("totalLabel"));
    const advanceParsed = resolveAdvancePaidInput();
    if (!advanceParsed.ok) {
      errors.push(
        advanceParsed.error === "required"
          ? "Payment amount is required"
          : advanceParsed.error === "negative"
            ? "Payment amount cannot be negative"
            : "Invalid payment amount",
      );
    }
    const advance = advanceParsed.ok ? roundMoney(advanceParsed.value) : 0;
    if (advanceParsed.ok && advance > roundMoney(total)) {
      errors.push(`${t("advancePaidLabel")} > ${t("totalLabel")}`);
    }
    const lineMetals = lineItems.map((it) => {
      const m = String(it.product.metal_type ?? "").trim().toLowerCase();
      return m === "gold" || m === "silver" ? m : null;
    });
    if (lineMetals.some((m) => m == null)) {
      errors.push("Each product must be Gold or Silver");
    }
    const lineBooks = new Set(lineMetals.filter((m): m is "gold" | "silver" => m != null));
    if (lineBooks.size > 1) {
      errors.push("Gold and Silver items cannot share one invoice");
    }
    if (errors.length > 0) {
      toast({ title: `${t("pleaseFillIn")} ${errors.join(", ")}`, variant: "destructive" });
      return;
    }
    const invoiceBook = lineBooks.size === 1 ? [...lineBooks][0]! : null;
    if (!invoiceBook) {
      toast({ title: "Invoice book (Gold or Silver) is required", variant: "destructive" });
      return;
    }
    if (!saleIdempotencyRef.current) {
      saleIdempotencyRef.current = crypto.randomUUID();
    }
    setSaving(true);
    try {
      const res = await fetch("/api/sales", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotencyKey: saleIdempotencyRef.current,
          customerId: selectedCustomer.id,
          saleDate,
          totalAmount: total,
          advancePaid: advance,
          notes: notes || undefined,
          paymentMethod,
          gstAmount: gst,
          soldBy: soldBy || undefined,
          billPhotoUrl: canUploadBillPhoto ? (billPhotoUrl || undefined) : undefined,
          invoiceBook,
          items: buildItems(),
          ...(customerGstin.trim()
            ? { customerGstin: customerGstin.trim().toUpperCase() }
            : {}),
          ...(() => {
            const orderIds = collectLineCustomOrderIds(lineItems);
            if (orderIds.length === 0 && customOrderIdRef.current != null) {
              return { customOrderId: customOrderIdRef.current, customOrderIds: [customOrderIdRef.current] };
            }
            if (orderIds.length === 0) return {};
            return {
              customOrderIds: orderIds,
              ...(orderIds.length === 1 ? { customOrderId: orderIds[0] } : {}),
            };
          })(),
        }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => null);
        throw new Error(errBody?.error ?? t("failedRecordSale"));
      }
      const sale = await res.json();
      clearSaleBillDraft(authUser?.id);
      setDraftRestoredBanner(false);
      queryClient.invalidateQueries({ queryKey: getListSalesQueryKey() });
      queryClient.invalidateQueries({ queryKey: getListProductsQueryKey() });
      const savedAdvance = parseFloat(sale.advancePaid) || advance;
      const savedRemaining = parseFloat(sale.remainingAmount);
      const snapshot: InvoiceSnapshot = {
        ...buildInvoiceSnapshot(),
        invoiceNo: formatSaleInvoiceWithBook(sale) || resolveSaleInvoiceNo(sale) || "—",
        advancePaid: savedAdvance,
        remaining: Number.isFinite(savedRemaining) ? savedRemaining : Math.max(0, total - savedAdvance),
      };
      setInvoiceSnapshot(snapshot);
      setCompletedSale(sale);
      setShowInvoicePreview(true);
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : t("failedRecordSale"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handlePrintInvoice = () => {
    const snapshot = invoiceSnapshot ?? buildInvoiceSnapshot();
    if (!printGSTInvoice(snapshot, lang)) {
      setShowInvoicePreview(true);
      toast({ title: t("allowPopupsPrint"), variant: "destructive" });
    }
  };

  const scrollToAddProduct = () => {
    scanSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    setTimeout(() => scanRef.current?.focus(), 200);
  };

  // ── Sale completed screen ──
  if (completedSale) {
    const snap = invoiceSnapshot;
    return (
      <div className="mlj-page-canvas flex flex-col items-center px-4 py-8 pb-28">
        <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="flex flex-col items-center gap-5 w-full max-w-3xl">
          <div className="w-20 h-20 bg-emerald-500/20 rounded-full flex items-center justify-center">
            <CheckCircle2 size={48} className="text-emerald-400" />
          </div>
          <div className="text-center">
            <h2 className="text-2xl font-bold text-foreground mb-1">{t("saleRecorded")}</h2>
            <p className="text-muted-foreground text-sm font-mono" data-testid="sale-recorded-invoice">
              {snap?.invoiceNo || formatSaleInvoiceWithBook(completedSale) || resolveSaleInvoiceNo(completedSale) || "—"}
            </p>
          </div>

          <div className="w-full bg-card border border-border rounded-2xl p-5">
            <div className="flex justify-between text-sm mb-2">
              <span className="text-muted-foreground">{t("customer")}</span>
              <span className="font-semibold text-foreground">{snap?.customer.name ?? selectedCustomer?.name}</span>
            </div>
            <div className="flex justify-between text-sm mb-2">
              <span className="text-muted-foreground">{t("itemsLabel")}</span>
              <span className="font-semibold text-foreground">{snap?.items.length ?? lineItems.length} {t("itemsCountSuffix")}</span>
            </div>
            {(snap?.items ?? []).map((it, idx) => (
              <div key={idx} className="flex justify-between text-xs text-muted-foreground mb-1 pl-2 gap-2">
                <span className="truncate">• {it.name} ({it.netWeight}g)</span>
                <span className="shrink-0">{fmt(it.lineTotal ?? it.taxableValue + (it.gstAmount ?? 0))}</span>
              </div>
            ))}
            <div className="flex justify-between text-sm mb-2 mt-1">
              <span className="text-muted-foreground">{t("subtotalLabel")}</span>
              <span className="font-semibold text-foreground">{fmt(snap?.subtotal ?? subtotal)}</span>
            </div>
            <div className="flex justify-between text-sm mb-2">
              <span className="text-muted-foreground">{t("gstPercentLabel")}</span>
              <span className="font-semibold text-foreground">{fmt(snap?.gst ?? gst)}</span>
            </div>
            <div className="border-t border-border pt-3 mt-2 flex justify-between">
              <span className="font-bold text-foreground">{t("totalLabel")}</span>
              <span className="font-bold text-primary text-lg">{fmt(snap?.total ?? total)}</span>
            </div>
            {((snap?.advancePaid ?? parseFloat(advancePaid)) || 0) > 0 && (
              <>
                <div className="flex justify-between text-sm mt-2">
                  <span className="text-muted-foreground">{t("advancePaid")}</span>
                  <span className="font-semibold text-emerald-400">{fmt((snap?.advancePaid ?? parseFloat(advancePaid)) || 0)}</span>
                </div>
                <div className="flex justify-between text-sm mt-1">
                  <span className="text-muted-foreground">{t("balanceDue")}</span>
                  <span className="font-bold text-amber-400">{fmt(snap?.remaining ?? Math.max(0, remaining))}</span>
                </div>
              </>
            )}
          </div>

          <div className="w-full flex flex-col sm:flex-row gap-3">
            <button onClick={handlePrintInvoice}
              className="flex-1 h-14 bg-primary text-primary-foreground rounded-2xl text-base font-bold flex items-center justify-center gap-2 active:scale-95 transition-all">
              <Printer size={20} /> {t("printGstInvoice")}
            </button>
            <button onClick={() => setShowInvoicePreview((v) => !v)}
              className="flex-1 h-14 bg-secondary text-foreground rounded-2xl text-base font-semibold active:scale-95 transition-all">
              {showInvoicePreview ? t("hidePreview") : t("showPreview")}
            </button>
          </div>

          {showInvoicePreview && snap && (
            <div className="w-full bg-white rounded-2xl border border-border overflow-hidden shadow-lg">
              <iframe
                title={t("showPreview")}
                srcDoc={buildInvoiceHtml(snap, lang)}
                className="w-full bg-white"
                style={{ height: "min(1200px, 85vh)", border: "none" }}
              />
            </div>
          )}

          <button onClick={() => navigate(`/sales/${completedSale.id}`)}
            className="w-full h-12 bg-card border border-border text-foreground rounded-2xl font-semibold active:scale-95 transition-all">
            {t("viewSaleDetails")}
          </button>

          <button onClick={() => navigate("/sales")}
            className="w-full h-12 bg-secondary text-foreground rounded-2xl font-semibold active:scale-95 transition-all">
            {t("backToSales")}
          </button>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="mlj-page-canvas pb-32">
      <div className="px-5 pt-12 pb-4 flex items-center gap-3">
        <button onClick={() => navigate("/sales")} className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-card border border-border hover:bg-secondary transition-all active:scale-95">
          <ArrowLeft size={18} className="text-foreground" />
          <span className="text-sm font-medium">{t("back")}</span>
        </button>
        <h1 className="text-xl font-bold text-foreground">{t("newSale")}</h1>
        
      </div>

      <div className="px-5 flex flex-col gap-5">
        {draftRestoredBanner && (
          <div
            className="text-xs font-medium text-foreground bg-secondary border border-border rounded-xl px-3 py-2 flex items-start gap-2"
            data-testid="sale-draft-restored-banner"
          >
            <p className="flex-1">Unfinished bill restored. Continue editing or discard to start fresh.</p>
            <button
              type="button"
              className="shrink-0 text-muted-foreground hover:text-foreground underline"
              data-testid="button-discard-sale-draft"
              onClick={() => {
                void discardUnfinishedBillDraft();
              }}
            >
              Discard
            </button>
          </div>
        )}
        {customOrderBanner && (
          <div className="text-xs font-medium text-primary bg-primary/10 border border-primary/25 rounded-xl px-3 py-2 flex items-start gap-2">
            <p className="flex-1">
              {customOrderBanner}
              {selectedExistingOrderLabel ? ` (${selectedExistingOrderLabel})` : ""}
            </p>
            {fulfilmentOrderId != null
              && parseFulfilmentOrderId(window.location.search) !== fulfilmentOrderId && (
              <button
                type="button"
                className="shrink-0 text-muted-foreground hover:text-foreground"
                onClick={clearSelectedExistingCustomOrder}
                aria-label={t("cancel")}
              >
                <X size={14} />
              </button>
            )}
          </div>
        )}
        {fulfilmentOrderId == null && (
          <div className="bg-card border border-border rounded-2xl p-4">
            <p className="text-sm font-semibold text-foreground mb-2">{t("customOrderFindExisting")}</p>
            <div className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={billableOrderQuery}
                onChange={(e) => setBillableOrderQuery(e.target.value)}
                placeholder={t("customOrderSearchPh")}
                className="w-full h-11 pl-9 pr-3 bg-background border border-border rounded-xl text-sm"
              />
            </div>
            {billableOrderQuery.trim().length > 0 && (
              <div className="mt-2 max-h-48 overflow-y-auto flex flex-col gap-1">
                {billableOrderSearching && (
                  <p className="text-xs text-muted-foreground px-1 py-2">{t("loading")}</p>
                )}
                {!billableOrderSearching && billableOrderMatches.length === 0 && (
                  <p className="text-xs text-muted-foreground px-1 py-2">{t("customOrderNoBillableMatches")}</p>
                )}
                {billableOrderMatches.map((order: any) => (
                  <button
                    key={order.id}
                    type="button"
                    onClick={() => void selectExistingCustomOrder(order)}
                    className="w-full text-left px-3 py-2.5 rounded-xl border border-border bg-secondary/40 hover:bg-secondary active:scale-[0.99] transition-all"
                  >
                    <p className="text-sm font-semibold text-foreground truncate">
                      #{order.id} · {order.description || "—"}
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {[order.customerName, order.category, order.status].filter(Boolean).join(" · ")}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {/* Search / Scan */}
        <div ref={scanSectionRef} className="bg-card border border-border rounded-2xl p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <p className="text-sm font-semibold text-foreground flex items-center gap-2">
              <ScanBarcode size={16} className="text-primary" /> {t("findProduct")}
            </p>
            <div className="flex flex-wrap gap-1.5 justify-end shrink-0">
              <button
                type="button"
                onClick={openCustomisedProductSheet}
                className="flex items-center gap-1 h-9 px-3 rounded-xl bg-primary text-primary-foreground text-xs font-semibold active:scale-95 transition-all"
              >
                <Plus size={14} /> {t("saleCustomisedProductShort")}
              </button>
              {canManageStock && (
                <button
                  type="button"
                  onClick={openCreateInventoryProductSheet}
                  className="flex items-center gap-1 h-9 px-3 rounded-xl bg-primary/10 border border-primary/30 text-primary text-xs font-semibold active:scale-95 transition-all"
                >
                  <PackagePlus size={14} className="hidden xs:inline" /> {t("saleCreateInventoryProductShort")}
                </button>
              )}
            </div>
          </div>
          <div className="flex gap-2 mb-3">
            <button
              type="button"
              onClick={() => setShowCameraScanner(true)}
              className="flex-1 h-10 bg-primary/10 border border-primary/30 text-primary rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-primary/20 active:scale-95 transition-all"
            >
              <Camera size={15} /> {t("cameraScan")}
            </button>
            <button
              type="button"
              onClick={() => { setScannerReady((v) => !v); if (!scannerReady) setTimeout(() => scanRef.current?.focus(), 50); }}
              className={`flex-1 h-10 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 active:scale-95 transition-all ${
                scannerReady
                  ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-400"
                  : "bg-secondary border-border text-muted-foreground hover:border-primary/30"
              }`}
            >
              {scannerReady ? (
                <><motion.span className="w-2 h-2 rounded-full bg-emerald-400" animate={{ scale: [1, 1.4, 1] }} transition={{ repeat: Infinity, duration: 1 }} /> {t("scannerReadyLabel")}</>
              ) : (
                <><ScanBarcode size={13} /> {t("usbBtScanner")}</>
              )}
            </button>
          </div>
          {scannerReady && (
            <input
              ref={scanRef}
              value={barcodeScanInput}
              onChange={(e) => setBarcodeScanInput(e.target.value)}
              onKeyDown={handleBarcodeScanKeyDown}
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              autoComplete="off"
            />
          )}
          <div className="flex gap-2">
            <div className="relative flex-1 min-w-0">
              <VoiceAwareInput
                value={nameSearchQuery}
                onChange={(e) => setNameSearchQuery(e.target.value)}
                onKeyDown={handleNameSearchKeyDown}
                placeholder={t("saleSearchByNamePh")}
                className="w-full h-12 bg-background border border-border rounded-xl px-4 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary text-sm"
              />
              {nameSearchQuery && (
                <button
                  type="button"
                  onClick={() => setNameSearchQuery("")}
                  className="absolute right-11 top-1/2 -translate-y-1/2 z-[3]"
                  aria-label={t("cancelEdit")}
                >
                  <X size={14} className="text-muted-foreground" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={handleNameSearch}
              disabled={!nameSearchQuery.trim()}
              className="h-12 px-4 bg-primary text-primary-foreground rounded-xl font-semibold text-sm disabled:opacity-50 active:scale-95 transition-all shrink-0"
            >
              <Search size={18} />
            </button>
          </div>

          {scanPreview ? (
            <div className="mt-3 rounded-2xl border border-primary/30 bg-primary/5 p-3 flex gap-3 items-start" data-testid="sale-scan-preview">
              <div className="w-28 h-28 rounded-xl bg-secondary overflow-hidden shrink-0 flex items-center justify-center">
                {scanPreview.photoUrl ? (
                  <img
                    src={scanPreview.photoUrl}
                    alt=""
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                      const fallback = e.currentTarget.nextElementSibling as HTMLElement | null;
                      if (fallback) fallback.hidden = false;
                    }}
                  />
                ) : null}
                <span
                  className="text-xs text-muted-foreground px-2 text-center"
                  hidden={Boolean(scanPreview.photoUrl)}
                >
                  —
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-primary uppercase tracking-wide">{t("scannedProductPhoto")}</p>
                <p className="text-sm font-bold text-foreground mt-1 break-words">{scanPreview.name}</p>
                <p className="text-xs text-muted-foreground mt-1 break-words">
                  {[scanPreview.weight, scanPreview.huid, scanPreview.barcode].filter(Boolean).join(" · ")}
                </p>
                <button
                  type="button"
                  className="mt-2 text-xs text-muted-foreground underline"
                  onClick={() => setScanPreview(null)}
                >
                  {t("cancelEdit")}
                </button>
              </div>
            </div>
          ) : null}

          <div className="mt-3">
            {!nameSearchQuery.trim() ? (
              <p className="text-sm text-muted-foreground text-center py-3">{t("saleSearchByNameHint")}</p>
            ) : (
              <>
                <p className="text-xs font-semibold text-muted-foreground mb-2 uppercase tracking-wide">
                  {t("saleAvailableProducts")}
                </p>
                {namePickerProducts.length > 0 ? (
                  <div className="flex flex-col gap-1.5 max-h-72 overflow-y-auto">
                    {namePickerProducts.map(renderPickerProduct)}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground text-center py-3">{t("noProductsFound")}</p>
                )}
              </>
            )}
          </div>
        </div>

        {/* Line items */}
        <AnimatePresence>
          {lineItems.map((it, i) => {
            const c = computedItems[i];
            return (
              <motion.div key={it.key} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                className="bg-card border border-primary/30 rounded-2xl p-4">
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <div className="w-16 h-16 rounded-xl bg-secondary overflow-hidden shrink-0 flex items-center justify-center">
                      {it.photoUrl ? (
                        <img
                          src={it.photoUrl}
                          alt=""
                          className="w-full h-full object-cover"
                          data-testid={`sale-line-photo-${it.key}`}
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                            const fallback = e.currentTarget.nextElementSibling as HTMLElement | null;
                            if (fallback) fallback.hidden = false;
                          }}
                        />
                      ) : null}
                      <span className="text-[10px] text-muted-foreground px-1 text-center" hidden={Boolean(it.photoUrl)}>—</span>
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-foreground text-base break-words">{i + 1}. {itemLabel(it)}</p>
                      <p className="text-xs text-muted-foreground capitalize break-words">
                        {categoryLabel(it.product.category, lang)} · {it.product.purity} · {it.product.metal_type === "silver" ? t("silver") : t("gold")}
                      </p>
                    </div>
                  </div>
                  <button onClick={() => removeItem(it.key)} className="w-7 h-7 bg-secondary rounded-full flex items-center justify-center shrink-0">
                    <X size={13} className="text-muted-foreground" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2 mb-3">
                  <div>
                    <label className="block text-[10px] text-muted-foreground mb-1 font-medium">{t("pcs")}</label>
                    <input type="number" min="1" value={it.pcs} onChange={(e) => updateItem(it.key, { pcs: e.target.value })}
                      className="w-full h-10 bg-background border border-border rounded-xl px-2.5 text-foreground focus:outline-none focus:border-primary text-sm" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-muted-foreground mb-1 font-medium">{t("grossWtField")}</label>
                    <input type="number" min="0" step="0.001" value={it.grossWeight} onChange={(e) => { const v = e.target.value; if (v === "" || parseFloat(v) >= 0) updateItem(it.key, { grossWeight: v }); }} placeholder="0.000"
                      className="w-full h-10 bg-background border border-border rounded-xl px-2.5 text-foreground focus:outline-none focus:border-primary text-sm" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-muted-foreground mb-1 font-medium">{t("netWtField")}</label>
                    <input type="number" min="0" step="0.001" value={it.netWeight} onChange={(e) => { const v = e.target.value; if (v === "" || parseFloat(v) >= 0) updateItem(it.key, { netWeight: v }); }} placeholder={String(it.product.weight ?? "0.000")}
                      className={`w-full h-10 bg-background border rounded-xl px-2.5 text-foreground focus:outline-none focus:border-primary text-sm font-semibold ${!c.valid ? "border-destructive/60" : "border-primary/40"}`} />
                  </div>
                </div>

                <div className="mb-3">
                  <label className="block text-[10px] text-muted-foreground mb-1 font-medium">{t("itemNameOverride")}</label>
                  <VoiceAwareInput
                    type="text"
                    value={it.displayNameOverride}
                    onChange={(e) => updateItem(it.key, { displayNameOverride: e.target.value })}
                    placeholder={productDisplayName(it.product, lang)}
                    className="w-full h-10 bg-background border border-border rounded-xl px-2.5 text-foreground focus:outline-none focus:border-primary text-sm"
                  />
                  <p className="text-[10px] text-muted-foreground mt-1">{t("itemNameOverrideHint")}</p>
                </div>

                <div className="mb-3">
                  <label className="block text-[10px] text-muted-foreground mb-1 font-medium">{t("huidField")}</label>
                  <input
                    type="text"
                    value={it.huid}
                    onChange={(e) => updateItem(it.key, { huid: e.target.value.toUpperCase() })}
                    placeholder={t("huidFieldPlaceholder")}
                    autoComplete="off"
                    spellCheck={false}
                    className="w-full h-10 bg-background border border-border rounded-xl px-2.5 text-foreground focus:outline-none focus:border-primary text-sm tracking-wide"
                  />
                  <p className="text-[10px] text-muted-foreground mt-1">{t("huidFieldHint")}</p>
                </div>

                {c.fixedDesign ? (
                  <div className="mb-3">
                    <p className="text-[10px] text-muted-foreground font-medium">{t("designPriceLabel")}</p>
                    <p className="text-sm font-semibold text-foreground">{formatRupees(c.designPrice)} · {t("designPriceHint")}</p>
                  </div>
                ) : (
                <>
                <div className="mb-3">
                  <label className="block text-[10px] text-muted-foreground mb-1 font-medium flex items-center gap-1.5">
                    <Calculator size={12} className="text-primary" /> {t("metalRateLabel")}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={it.metalRate}
                    onChange={(e) => updateItem(it.key, { metalRate: e.target.value })}
                    placeholder={t("metalRateExample")}
                    className="w-full h-10 bg-background border border-primary/40 rounded-xl px-2.5 text-foreground focus:outline-none focus:border-primary text-sm font-semibold"
                  />
                </div>
                <div className="mb-3">
                  <label className="block text-[10px] text-muted-foreground mb-1 font-medium">{t("makingChargeField")}</label>
                  <div className="grid grid-cols-[auto_1fr] gap-2 items-center">
                    <div className="flex gap-1.5 shrink-0">
                      {(["fixed", "percentage"] as const).map((type) => (
                        <button key={type} type="button" onClick={() => updateItem(it.key, { makingChargeType: type })}
                          className={`h-10 px-3 rounded-xl border text-xs font-semibold whitespace-nowrap transition-all active:scale-95 ${it.makingChargeType === type ? "bg-primary text-primary-foreground border-primary" : "bg-secondary border-border text-muted-foreground"}`}>
                          {type === "fixed" ? t("fixedLabel") : t("percentLabel")}
                        </button>
                      ))}
                    </div>
                    <input type="number" min="0" value={it.makingChargeValue} onChange={(e) => { const v = e.target.value; if (v === "" || parseFloat(v) >= 0) updateItem(it.key, { makingChargeValue: v }); }}
                      placeholder={it.makingChargeType === "fixed" ? "₹5000" : "10%"}
                      className="w-full min-w-0 h-10 bg-background border border-border rounded-xl px-2.5 text-foreground focus:outline-none focus:border-primary text-sm" />
                  </div>
                </div>
                </>
                )}

                {!c.valid && (
                  <p className="text-xs text-destructive mb-2">
                    {!c.fixedDesign && !(parseFloat(it.metalRate) > 0) ? t("metalRateLabel") : t("validNetWeightRequired")}
                  </p>
                )}
                <div className="bg-background rounded-xl p-3 flex flex-col gap-1 text-xs">
                  {c.fixedDesign ? (
                    <div className="flex justify-between text-muted-foreground">
                      <span>{t("designPriceLine")} ({formatRupees(c.designPrice)} × {c.pcs})</span><span>{fmt(c.taxable)}</span>
                    </div>
                  ) : (
                    <>
                  <div className="flex justify-between text-muted-foreground">
                    <span>{t("metalCalc")} ({c.net}g × {c.pcs} pc × ₹{it.metalRate || "0"})</span><span>{fmt(c.metalValue)}</span>
                  </div>
                  {c.stone > 0 && (
                    <div className="flex justify-between text-muted-foreground opacity-70">
                      <span>{t("stoneWastage")} ({c.stone.toFixed(3)}g)</span><span className="text-rose-400">{t("notCharged")}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-muted-foreground">
                    <span>{t("makingLabel")}{it.makingChargeType === "percentage" ? ` (${it.makingChargeValue || 0}%)` : ""}</span><span>{fmt(c.making)}</span>
                  </div>
                    </>
                  )}
                  <div className="flex justify-between text-foreground font-bold border-t border-border pt-1 mt-0.5">
                    <span>{t("itemTotalInclGst")}</span><span className="text-primary">{fmt(c.lineTotal)}</span>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>

        {hasItems && (
          <button onClick={scrollToAddProduct}
            className="w-full h-12 bg-primary/10 border border-primary/30 text-primary rounded-2xl font-semibold text-sm flex items-center justify-center gap-2 active:scale-95 transition-all">
            <Plus size={18} /> {t("addAnotherProduct")}
          </button>
        )}

        {/* Bill totals */}
        {hasItems && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="bg-card border border-border rounded-2xl p-4">
            <div className="flex flex-col gap-2 text-sm">
              <div className="flex justify-between text-muted-foreground">
                <span>{t("subtotalLabel")} ({lineItems.length} {t("itemsCountSuffix")})</span>
                <span>{fmt(subtotal)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>{t("gstBreakdown")}</span>
                <span>{fmt(gst)}</span>
              </div>
              <div className="flex justify-between text-foreground font-bold text-base border-t border-border pt-2 mt-1">
                <span>{t("totalLabel")}</span><span className="text-primary">{fmt(total)}</span>
              </div>
            </div>
          </motion.div>
        )}

        {/* Customer */}
        <div className="bg-card border border-border rounded-2xl p-4">
          <p className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
            <User size={16} className="text-primary" /> {t("customer")}
          </p>
          {selectedCustomer ? (
            <div className="space-y-2">
              <div className="flex items-center gap-3 p-3 bg-background rounded-xl border border-primary/30">
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-foreground text-sm">{selectedCustomer.name}</p>
                  <p className="text-xs text-muted-foreground">{selectedCustomer.mobile}</p>
                </div>
                {!customOrderLockCustomer && (
                  <button onClick={() => { setSelectedCustomer(null); setCustomerGstin(""); setCustomerSearch(""); }} className="w-7 h-7 bg-secondary rounded-full flex items-center justify-center">
                    <X size={13} className="text-muted-foreground" />
                  </button>
                )}
              </div>
              <div>
                <label className="block text-[10px] text-muted-foreground mb-1 font-medium">{t("customerGstin")}</label>
                <input
                  type="text"
                  value={customerGstin}
                  onChange={(e) => setCustomerGstin(e.target.value.toUpperCase())}
                  placeholder="24AAAAA0000A1Z5"
                  maxLength={15}
                  className="w-full h-10 px-3 rounded-xl bg-background border border-border text-sm uppercase tracking-wide"
                />
              </div>
            </div>
          ) : (
            <div>
              <div className="relative">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none z-[1]" />
                <VoiceAwareInput
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  placeholder={t("searchCustomerPlaceholder")}
                  className="w-full h-12 bg-background border border-border rounded-xl pl-9 pr-4 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary text-sm"
                />
              </div>
              {customerSearch.length > 0 && (
                <div className="mt-2 flex flex-col gap-1.5">
                  {(customers as any[] ?? []).length > 0 ? (
                    (customers as any[] ?? []).slice(0, 5).map((c: any) => (
                      <button key={c.id}
                        onClick={() => {
                          setSelectedCustomer(c);
                          setCustomerGstin(String(c.gstin ?? "").trim().toUpperCase());
                          setCustomerSearch("");
                        }}
                        className="flex items-center gap-3 p-3 bg-background rounded-xl border border-border text-left hover:border-primary/40 active:scale-95 transition-all">
                        <div className="w-8 h-8 bg-primary/10 rounded-full flex items-center justify-center shrink-0">
                          <span className="text-primary font-bold text-sm">{c.name[0]}</span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-foreground text-sm truncate">{c.name}</p>
                          <p className="text-xs text-muted-foreground">{c.mobile}</p>
                        </div>
                      </button>
                    ))
                  ) : (
                    <p className="text-xs text-muted-foreground text-center py-2">{t("noCustomersFor").replace("{query}", customerSearch)}</p>
                  )}
                  <button onClick={() => setShowCustomerPicker(true)}
                    className="flex items-center gap-2 px-3 py-2 rounded-xl text-primary text-xs font-semibold hover:bg-primary/5 active:scale-95 transition-all">
                    <Plus size={13} /> {t("addNewCustomerShort")}
                  </button>
                </div>
              )}
              {!customerSearch && (
                <button onClick={() => setShowCustomerPicker(true)}
                  className="mt-2 w-full flex items-center justify-center gap-2 h-10 rounded-xl border border-dashed border-border text-muted-foreground hover:border-primary/40 hover:text-primary transition-all text-xs font-medium">
                  <Plus size={13} /> {t("browseAddCustomer")}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Sold By */}
        {hasItems && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="bg-card border border-border rounded-2xl p-4">
            <p className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
              <Users2 size={16} className="text-primary" /> {t("billedBy")} <span className="text-red-500 text-xs font-medium">*</span>
            </p>
            {currentUser?.role === "worker" ? (
              <div className="flex items-center gap-3 p-3 bg-background rounded-xl border border-primary/30">
                <div className="w-8 h-8 bg-primary/20 rounded-full flex items-center justify-center shrink-0">
                  <span className="text-primary font-bold text-sm">{(soldByName || "?")[0]}</span>
                </div>
                <p className="font-semibold text-foreground text-sm flex-1">{soldByName}</p>
                <span className="text-xs bg-blue-500/15 text-blue-400 px-2 py-0.5 rounded-full">{t("worker")}</span>
              </div>
            ) : soldByName ? (
              <div className="flex items-center gap-3 p-3 bg-background rounded-xl border border-primary/30">
                <div className="w-8 h-8 bg-primary/20 rounded-full flex items-center justify-center shrink-0">
                  <span className="text-primary font-bold text-sm">{soldByName[0]}</span>
                </div>
                <p className="font-semibold text-foreground text-sm flex-1">{soldByName}</p>
                <button onClick={() => setShowWorkerPicker(true)} className="text-xs text-primary font-semibold">{t("changeLabel")}</button>
              </div>
            ) : (
              <button onClick={() => setShowWorkerPicker(true)}
                className="w-full h-11 flex items-center justify-between px-4 bg-background border border-red-500/40 rounded-xl text-sm text-muted-foreground active:scale-98 transition-all">
                <span>{t("billedByRequired")} <span className="text-red-500">*</span></span>
                <ChevronDown size={16} />
              </button>
            )}
          </motion.div>
        )}

        {/* Bill photo (management) or customised product reference photo (all staff) */}
        {hasItems && selectedCustomer && (
          (hasCustomOrderLine && canUploadCustomProductPhoto && customProductPhotoProductId != null)
          || (!hasCustomOrderLine && canUploadBillPhoto)
        ) && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="bg-card border border-border rounded-2xl p-4">
            <p className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
              <Camera size={16} className="text-primary" /> {hasCustomOrderLine ? t("customProductPhoto") : t("billPhoto")}
              <span className="text-xs text-muted-foreground font-normal ml-1">{t("billPhotoOptional")}</span>
            </p>
            {billPhotoPreview ? (
              <div className="relative">
                <img src={billPhotoPreview} alt={hasCustomOrderLine ? t("customProductPhoto") : t("billPhoto")} className="w-full h-36 object-cover rounded-xl" />
                {uploadingPhoto && (
                  <div className="absolute inset-0 bg-black/60 flex items-center justify-center rounded-xl">
                    <span className="text-white text-xs font-medium">
                      {photoUploadPhase === "preparing"
                        ? `${t("uploading")} (${t("photoOptimizing")})`
                        : t("uploading")}
                    </span>
                  </div>
                )}
                {!uploadingPhoto && (
                  <button
                    type="button"
                    onClick={() => {
                      setBillPhotoUrl(null);
                      setBillPhotoPreview(null);
                      setCustomProductPhotoAttached(false);
                    }}
                    className="absolute top-2 right-2 w-7 h-7 bg-black/60 rounded-full flex items-center justify-center"
                  >
                    <X size={14} className="text-white" />
                  </button>
                )}
                {hasCustomOrderLine && customProductPhotoAttached && !uploadingPhoto && (
                  <p className="mt-1.5 text-xs text-emerald-500 text-center font-medium">✓ {t("customProductPhotoSaved")}</p>
                )}
                {!hasCustomOrderLine && billPhotoUrl && (
                  <p className="mt-1.5 text-xs text-emerald-500 text-center font-medium">✓ {t("photoSavedToBills")}</p>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => galleryRef.current?.click()}
                  disabled={uploadingPhoto}
                  className="h-24 border-2 border-dashed border-border rounded-xl flex flex-col items-center justify-center gap-2 text-muted-foreground hover:border-primary/50 hover:text-primary transition-all active:scale-95 disabled:opacity-50"
                >
                  <ImagePlus size={22} />
                  <span className="text-xs font-medium px-1 text-center">{t("chooseFromGallery")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => cameraRef.current?.click()}
                  disabled={uploadingPhoto}
                  className="h-24 border-2 border-dashed border-border rounded-xl flex flex-col items-center justify-center gap-2 text-muted-foreground hover:border-primary/50 hover:text-primary transition-all active:scale-95 disabled:opacity-50"
                >
                  <Camera size={22} />
                  <span className="text-xs font-medium px-1 text-center">{t("takePhoto")}</span>
                </button>
              </div>
            )}
            {/* Gallery: no capture attribute so mobile OS opens the photo library. */}
            <input
              ref={galleryRef}
              type="file"
              accept={PRODUCT_IMAGE_ACCEPT_ATTR}
              className="hidden"
              onChange={handlePhotoCapture}
            />
            {/* Camera: capture hints the rear camera when the user chooses Take photo. */}
            <input
              ref={cameraRef}
              type="file"
              accept={PRODUCT_IMAGE_ACCEPT_ATTR}
              capture="environment"
              className="hidden"
              onChange={handlePhotoCapture}
            />
          </motion.div>
        )}

        {/* Payment Details */}
        {hasItems && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="bg-card border border-border rounded-2xl p-4 flex flex-col gap-3">
            <p className="text-sm font-semibold text-foreground">{t("paymentDetails")}</p>

            {/* Payment Method */}
            <div>
              <label className="block text-xs text-muted-foreground mb-2 font-medium">{t("paymentMethodLabel")}</label>
              <div className="grid grid-cols-3 gap-2 mb-1">
                {([
                  { key: "cash" as const,          label: `💵 ${getPaymentMethodLabel(lang, "cash")}` },
                  { key: "upi" as const,           label: `📱 ${getPaymentMethodLabel(lang, "upi")}` },
                  { key: "bank_transfer" as const, label: `🏦 ${t("bankPayment")}` },
                  { key: "card" as const,          label: `💳 ${t("cardPayment")}` },
                  { key: "mixed" as const,         label: `🔄 ${t("mixedPayment")}` },
                ]).map(({ key, label }) => (
                  <button key={key} onClick={() => setPaymentMethod(key)}
                    className={`h-10 rounded-xl border text-xs font-semibold transition-all active:scale-95 ${paymentMethod === key ? "bg-primary text-primary-foreground border-primary" : "bg-secondary border-border text-muted-foreground"}`}>
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs text-muted-foreground font-medium">{t("advancePaidLabel")}</label>
                <button type="button" onClick={payFullAmount}
                  className="text-xs font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1 rounded-lg active:scale-95 transition-all relative z-[60]">
                  ✅ {t("paidFullAmount")}
                </button>
              </div>
              <input
                type="number"
                min="0"
                step="0.01"
                value={advancePaid}
                onChange={(e) => setAdvancePaidValue(e.target.value)}
                placeholder="Enter amount paid"
                data-testid="input-advance-paid"
                className="w-full h-11 bg-background border border-border rounded-xl px-3 text-foreground focus:outline-none focus:border-primary text-sm"
              />
              <p className="text-[11px] text-muted-foreground mt-1">
                Enter 0 for unpaid, or tap Paid Full Amount. Blank is not allowed.
              </p>
            </div>
            {advancePaid.trim() !== "" && (
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">{t("remainingLabel")}</span>
                <span className={`font-bold ${remaining > 0 ? "text-amber-400" : "text-emerald-400"}`}>{fmt(Math.max(0, remaining))}</span>
              </div>
            )}
            <div>
              <label className="block text-xs text-muted-foreground mb-1.5 font-medium">{t("saleDate")}</label>
              <input type="date" value={saleDate} onChange={(e) => setSaleDate(e.target.value)}
                className="w-full h-11 bg-background border border-border rounded-xl px-3 text-foreground focus:outline-none focus:border-primary text-sm" />
            </div>
            <div>
              <label className="block text-xs text-muted-foreground mb-1.5 font-medium">{t("saleNotes")}</label>
              <VoiceAwareTextarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("saleNotes")} rows={2}
                className="w-full bg-background border border-border rounded-xl px-3 py-2.5 text-foreground focus:outline-none focus:border-primary text-sm resize-none" />
            </div>
          </motion.div>
        )}

        {/* Submit — sticky above bottom nav so Record Sale / Paid Full Amount stay clickable */}
        {hasItems && (
          <div className={`sticky ${STICKY_ABOVE_BOTTOM_NAV_CLASS} z-[60] pt-2 pb-1 bg-gradient-to-t from-background via-background to-transparent`}>
            <motion.button initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
              onClick={handleSubmit} disabled={saving || !selectedCustomer || !hasItems || total <= 0 || !soldBy || computedItems.some((c) => !c.valid)}
              className="w-full h-14 bg-primary text-primary-foreground rounded-2xl text-base font-bold disabled:opacity-40 active:scale-95 transition-all shadow-lg">
              {saving ? t("recordingSale") : `${t("recordSale")} · ${fmt(total)}`}
            </motion.button>
          </div>
        )}
      </div>

      {/* Worker Picker */}
      <AnimatePresence>
        {showWorkerPicker && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/60 flex items-end z-50">
            <motion.div initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", damping: 28, stiffness: 300 }}
              className="w-full bg-card rounded-t-3xl p-5 max-h-[70vh] flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold text-foreground">{t("selectWorkerTitle")}</h3>
                <button onClick={() => setShowWorkerPicker(false)} className="w-8 h-8 bg-secondary rounded-full flex items-center justify-center">
                  <X size={16} className="text-muted-foreground" />
                </button>
              </div>
              <div className="overflow-y-auto flex-1 flex flex-col gap-2">
                {staffUsers.map((u: any) => (
                  <button key={u.id} onClick={() => { setSoldBy(u.id); setSoldByName(u.name); setShowWorkerPicker(false); }}
                    className={`flex items-center gap-3 p-3 rounded-xl border text-left transition-all active:scale-95 ${soldBy === u.id ? "bg-primary/10 border-primary/40" : "bg-background border-border hover:border-primary/40"}`}>
                    <div className="w-9 h-9 bg-primary/15 rounded-full flex items-center justify-center shrink-0">
                      <span className="text-primary font-bold text-sm">{u.name[0]}</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-foreground text-sm truncate">{u.name}</p>
                      <p className="text-xs text-muted-foreground">{roleLabel(u.role)}</p>
                    </div>
                    {soldBy === u.id && <div className="w-2 h-2 rounded-full bg-primary shrink-0" />}
                  </button>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <CustomerSelectSheet
        open={showCustomerPicker}
        customers={(customers as any[]) ?? []}
        t={t}
        onClose={() => setShowCustomerPicker(false)}
        onSelect={(c) => {
          setSelectedCustomer(c);
          setCustomerGstin(String(c.gstin ?? "").trim().toUpperCase());
          setCustomerSearch("");
        }}
      />

      <AnimatePresence>
        {showCameraScanner && (
          <BarcodeCameraScanner
            onScan={handleCameraScan}
            onClose={() => setShowCameraScanner(false)}
          />
        )}
      </AnimatePresence>

      <SaleAddProductSheet
        open={addProductSheetOpen}
        mode={addProductSheetMode}
        existingProduct={addProductSheetProduct}
        customerId={selectedCustomer?.id ?? null}
        fulfilmentOrderId={fulfilmentOrderAvailableForNextLine(fulfilmentOrderId, lineItems)}
        canManageStock={canManageStock}
        lang={lang}
        t={t}
        onClose={() => setAddProductSheetOpen(false)}
        onProductReady={handleProductReadyFromSheet}
        onError={(message) => toast({ title: message, variant: "destructive" })}
      />
    </div>
  );
}
