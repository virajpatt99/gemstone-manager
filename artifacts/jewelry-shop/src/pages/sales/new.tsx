import { useState, useRef, useEffect } from "react";
import { useLocation } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, Search, ScanBarcode, User, ChevronDown, X, Calculator, Printer, CheckCircle2, Plus, Mic, MicOff, Camera, Users2 } from "lucide-react";
import { BarcodeCameraScanner } from "@/components/BarcodeCameraScanner";
import { useListCustomers, useListUsers, getListSalesQueryKey, getListCustomersQueryKey, getListProductsQueryKey, getListUsersQueryKey } from "@workspace/api-client-react";
import { useAuth } from "@/contexts/AuthContext";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useLang } from "@/contexts/LangContext";
import { useVoiceSearch } from "@/hooks/useVoiceSearch";

const fmt = (v: number) => "₹" + v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtPlain = (v: number) => v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const CATEGORY_LABELS: Record<string, string> = {
  chains: "Chain", earrings: "Earring", pendants: "Pendant", rings: "Ring", bangles: "Bangle", necklaces: "Necklace",
};

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: "Cash",
  upi: "UPI",
  bank_transfer: "Bank Transfer",
  card: "Card",
  mixed: "Mixed Payment",
};

function printGSTInvoice(sale: {
  invoiceNo: string; date: string;
  customer: any; product: any;
  metalRate: number; metalValue: number;
  makingChargeType: string; makingChargeValue: string; makingAmount: number;
  subtotal: number; gst: number; total: number; advancePaid: number; remaining: number;
  paymentMethod: string;
}) {
  const win = window.open("", "_blank");
  if (!win) return;
  const barcode = sale.product.barcode || `MLJ${String(sale.product.id).padStart(8, "0")}`;
  const mcLabel = sale.makingChargeType === "percentage"
    ? `Making Charge (${sale.makingChargeValue}%)`
    : "Making Charge (Fixed)";
  const now = new Date();
  const dateStr = now.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  const timeStr = now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
  const pmLabel = PAYMENT_METHOD_LABELS[sale.paymentMethod] || sale.paymentMethod;

  win.document.write(`<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>GST Invoice - ${sale.invoiceNo}</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: Arial, sans-serif; font-size: 12px; color: #111; background: #fff; }
  .page { width: 80mm; padding: 8mm; margin: 0 auto; }
  .center { text-align: center; }
  .bold { font-weight: bold; }
  .shop-name { font-size: 18px; font-weight: bold; letter-spacing: 0.5px; }
  .shop-sub { font-size: 10px; color: #555; margin-top: 2px; }
  .shop-addr { font-size: 9px; color: #777; margin-top: 2px; line-height: 1.4; }
  .divider { border-top: 1px dashed #999; margin: 6px 0; }
  .divider-solid { border-top: 2px solid #111; margin: 6px 0; }
  .row { display: flex; justify-content: space-between; align-items: flex-start; margin: 3px 0; }
  .row .label { color: #555; flex: 1; }
  .row .value { font-weight: 500; text-align: right; }
  .row.total-row { font-size: 14px; font-weight: bold; margin-top: 4px; }
  .section-title { font-size: 10px; font-weight: bold; text-transform: uppercase; letter-spacing: 0.5px; color: #777; margin: 6px 0 3px; }
  .product-name { font-size: 13px; font-weight: bold; margin: 3px 0; }
  .tag { display: inline-block; background: #f0f0f0; border-radius: 3px; padding: 1px 5px; font-size: 10px; margin: 2px 2px 2px 0; }
  .gst-note { font-size: 9px; color: #777; margin-top: 2px; }
  .footer { text-align: center; font-size: 10px; color: #777; margin-top: 8px; }
  .invoice-no { font-size: 10px; color: #555; }
  .payment-badge { display:inline-block; background:#f0f0f0; border-radius:4px; padding:2px 8px; font-size:11px; font-weight:bold; }
  @media print {
    body { -webkit-print-color-adjust: exact; }
    .no-print { display: none; }
  }
</style>
</head>
<body>
<div class="page">
  <div class="center">
    <div class="shop-name">Mavji Laxman Jewellers</div>
    <div class="shop-sub">GST Invoice</div>
    <div class="shop-addr">
      Shop No. 1, Main Market, City — 000000<br>
      Tel: +91 98765 43210 &nbsp;|&nbsp; GSTIN: 24AXXXX1234Z5
    </div>
  </div>
  <div class="divider-solid"></div>

  <div class="row">
    <span class="label invoice-no">Invoice #${sale.invoiceNo}</span>
    <span class="value invoice-no">${dateStr}, ${timeStr}</span>
  </div>

  <div class="divider"></div>
  <div class="section-title">Bill To</div>
  <div class="bold">${sale.customer.name}</div>
  <div style="color:#555">${sale.customer.mobile}</div>

  <div class="divider"></div>
  <div class="section-title">Product Details</div>
  <div class="product-name">${sale.product.name}</div>
  <div style="margin-bottom:4px">
    <span class="tag">${CATEGORY_LABELS[sale.product.category] || sale.product.category}</span>
    <span class="tag">${sale.product.purity}</span>
    <span class="tag">${sale.product.metal_type === "silver" ? "Silver" : "Gold"}</span>
    <span class="tag">Net ${sale.product.weight}g</span>
    ${sale.product.gross_weight ? `<span class="tag">Gross ${sale.product.gross_weight}g</span>` : ""}
  </div>
  <div class="row"><span class="label">Barcode</span><span class="value" style="font-family:monospace;font-size:10px">${barcode}</span></div>

  <div class="divider"></div>
  <div class="section-title">Price Breakdown</div>

  <div class="row">
    <span class="label">${sale.product.metal_type === "silver" ? "Silver" : "Gold"} Rate</span>
    <span class="value">₹${fmtPlain(sale.metalRate)}/g</span>
  </div>
  <div class="row">
    <span class="label">Metal Value (${sale.product.weight}g × ₹${fmtPlain(sale.metalRate)})</span>
    <span class="value">₹${fmtPlain(sale.metalValue)}</span>
  </div>
  <div class="row">
    <span class="label">${mcLabel}</span>
    <span class="value">₹${fmtPlain(sale.makingAmount)}</span>
  </div>
  <div class="divider"></div>
  <div class="row">
    <span class="label">Subtotal</span>
    <span class="value">₹${fmtPlain(sale.subtotal)}</span>
  </div>
  <div class="row">
    <span class="label">GST @ 3% (1.5% CGST + 1.5% SGST)</span>
    <span class="value">₹${fmtPlain(sale.gst)}</span>
  </div>

  <div class="divider-solid"></div>
  <div class="row total-row">
    <span>TOTAL</span>
    <span>₹${fmtPlain(sale.total)}</span>
  </div>

  ${sale.advancePaid > 0 ? `
  <div class="divider"></div>
  <div class="row"><span class="label">Advance Paid</span><span class="value">₹${fmtPlain(sale.advancePaid)}</span></div>
  <div class="row bold"><span class="label">Balance Due</span><span class="value">₹${fmtPlain(Math.max(0, sale.remaining))}</span></div>
  ` : ""}

  <div class="divider"></div>
  <div class="row">
    <span class="label">Payment Method</span>
    <span class="value"><span class="payment-badge">${pmLabel}</span></span>
  </div>

  <div class="divider"></div>
  <div class="footer">
    <div>Thank you for your purchase!</div>
    <div style="margin-top:3px">Exchange / Repair accepted with this invoice</div>
  </div>
</div>
<div class="no-print" style="text-align:center;padding:16px">
  <button onclick="window.print()" style="padding:10px 28px;background:#b8860b;color:#fff;border:none;border-radius:8px;font-size:14px;cursor:pointer">🖨️ Print Invoice</button>
</div>
<script>window.onload = function() { window.print(); }</script>
</body></html>`);
  win.document.close();
}

export default function NewSalePage() {
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { t, lang } = useLang();
  const { user: authUser } = useAuth();
  const scanRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  const [scanQuery, setScanQuery] = useState("");
  const [searchMode, setSearchMode] = useState<"barcode" | "name" | "id">("barcode");
  const [selectedProduct, setSelectedProduct] = useState<any>(null);
  const [scanning, setScanning] = useState(false);
  const [nameResults, setNameResults] = useState<any[]>([]);
  const [showNameResults, setShowNameResults] = useState(false);
  const [showCameraScanner, setShowCameraScanner] = useState(false);
  const [scannerReady, setScannerReady] = useState(false);
  const [editNetWeight, setEditNetWeight] = useState("");
  const [editGrossWeight, setEditGrossWeight] = useState("");

  const [metalRate, setMetalRate] = useState("");
  const [makingChargeType, setMakingChargeType] = useState<"fixed" | "percentage">("fixed");
  const [makingChargeValue, setMakingChargeValue] = useState("");

  const [customerSearch, setCustomerSearch] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState<any>(null);
  const [showCustomerPicker, setShowCustomerPicker] = useState(false);
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [newCustName, setNewCustName] = useState("");
  const [newCustMobile, setNewCustMobile] = useState("");
  const [newCustCity, setNewCustCity] = useState("");
  const [newCustSaving, setNewCustSaving] = useState(false);

  const voiceName = useVoiceSearch({
    lang,
    onResult: (txt) => setNewCustName(txt),
    onError: (msg) => toast({ title: msg, variant: "destructive" }),
  });
  const voiceSearch = useVoiceSearch({
    lang,
    onResult: (txt) => setCustomerSearch(txt),
    onError: (msg) => toast({ title: msg, variant: "destructive" }),
  });

  useEffect(() => {
    if (voiceSearch.interim) setCustomerSearch(voiceSearch.interim);
  }, [voiceSearch.interim]);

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
  const [saleDate, setSaleDate] = useState(new Date().toISOString().split("T")[0]);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [completedSale, setCompletedSale] = useState<any>(null);

  const { data: customers } = useListCustomers(
    { search: customerSearch || undefined },
    { query: { queryKey: getListCustomersQueryKey({ search: customerSearch || undefined }) } }
  );

  const netWeight = parseFloat(editNetWeight) || parseFloat(selectedProduct?.weight || "0");
  const grossWeightNum = parseFloat(editGrossWeight) > 0 ? parseFloat(editGrossWeight) : netWeight;
  const stoneWeight = Math.max(0, grossWeightNum - netWeight);
  const metalValue = (parseFloat(metalRate) || 0) * netWeight;
  const grossMetalValue = (parseFloat(metalRate) || 0) * grossWeightNum;
  const makingAmount = makingChargeType === "fixed"
    ? (parseFloat(makingChargeValue) || 0)
    : metalValue * (parseFloat(makingChargeValue) || 0) / 100;
  const subtotal = metalValue + makingAmount;
  const gst = subtotal * 0.03;
  const total = subtotal + gst;
  const remaining = total - (parseFloat(advancePaid) || 0);

  const applyProduct = (product: any) => {
    setSelectedProduct(product);
    setMakingChargeType(product.making_charge_type === "percentage" ? "percentage" : "fixed");
    setMakingChargeValue(product.making_charge ? String(product.making_charge) : "");
    setEditNetWeight(product.weight ? String(product.weight) : "");
    setEditGrossWeight(product.gross_weight ? String(product.gross_weight) : "");
    setScanQuery("");
    setShowNameResults(false);
    setNameResults([]);
  };

  const handleScan = async () => {
    const q = scanQuery.trim();
    if (!q) return;
    setScanning(true);
    try {
      if (searchMode === "name") {
        const res = await fetch(`/api/products?search=${encodeURIComponent(q)}`, { credentials: "include" });
        const list = await res.json();
        setNameResults(Array.isArray(list) ? list : []);
        setShowNameResults(true);
        setScanning(false);
        return;
      }
      const url = searchMode === "barcode"
        ? `/api/products/barcode/${encodeURIComponent(q)}`
        : `/api/products/${encodeURIComponent(q)}`;
      const res = await fetch(url, { credentials: "include" });
      if (!res.ok) { toast({ title: "Product not found", variant: "destructive" }); return; }
      applyProduct(await res.json());
    } catch {
      toast({ title: "Search failed", variant: "destructive" });
    } finally {
      setScanning(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => { if (e.key === "Enter") handleScan(); };

  const handleCameraScan = (code: string) => {
    setScanQuery(code);
    setSearchMode("barcode");
    setShowCameraScanner(false);
    setTimeout(() => {
      fetch(`/api/products/barcode/${encodeURIComponent(code)}`, { credentials: "include" })
        .then((r) => r.ok ? r.json() : null)
        .then((p) => { if (p) applyProduct(p); else toast({ title: `No product found for: ${code}`, variant: "destructive" }); })
        .catch(() => toast({ title: "Barcode lookup failed", variant: "destructive" }));
    }, 100);
  };

  useEffect(() => {
    if (!scannerReady || searchMode !== "barcode") return;
    scanRef.current?.focus();
    const handleBlur = () => setTimeout(() => { if (scannerReady) scanRef.current?.focus(); }, 150);
    const input = scanRef.current;
    input?.addEventListener("blur", handleBlur);
    return () => input?.removeEventListener("blur", handleBlur);
  }, [scannerReady, searchMode]);

  const handlePhotoCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    setBillPhotoPreview(URL.createObjectURL(file));
    try {
      const fd = new FormData();
      fd.append("file", file);
      const uploadRes = await fetch("/api/bills/upload", { method: "POST", credentials: "include", body: fd });
      if (!uploadRes.ok) throw new Error();
      const { storagePath } = await uploadRes.json();
      setBillPhotoUrl(storagePath);
      toast({ title: "Bill photo saved" });
    } catch {
      toast({ title: "Photo upload failed", variant: "destructive" });
      setBillPhotoPreview(null);
    } finally {
      setUploadingPhoto(false);
      if (cameraRef.current) cameraRef.current.value = "";
    }
  };

  const handleSubmit = async () => {
    const errors: string[] = [];
    if (!selectedProduct) errors.push("product");
    if (!selectedCustomer) errors.push("customer");
    if (!metalRate || parseFloat(metalRate) <= 0) errors.push(`${selectedProduct?.metal_type === "silver" ? "silver" : "gold"} rate`);
    if (total <= 0) errors.push("pricing");
    if (!soldBy) errors.push("billed by (select a staff member)");
    if (errors.length > 0) {
      toast({ title: `Please fill in: ${errors.join(", ")}`, variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/sales", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: selectedCustomer.id,
          productId: selectedProduct.id,
          saleDate,
          totalAmount: total,
          advancePaid: parseFloat(advancePaid) || 0,
          notes: notes || undefined,
          paymentMethod,
          metalRate: parseFloat(metalRate) || 0,
          makingChargeType,
          makingChargeValue,
          makingChargeAmount: makingAmount,
          gstAmount: gst,
          metalValue,
          soldBy: soldBy || undefined,
          billPhotoUrl: billPhotoUrl || undefined,
        }),
      });
      if (!res.ok) throw new Error();
      const sale = await res.json();
      queryClient.invalidateQueries({ queryKey: getListSalesQueryKey() });
      queryClient.invalidateQueries({ queryKey: getListProductsQueryKey() });
      setCompletedSale(sale);
    } catch {
      toast({ title: "Failed to record sale", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handlePrintInvoice = () => {
    printGSTInvoice({
      invoiceNo: `MLJ-${String(completedSale?.id ?? "").padStart(6, "0")}`,
      date: saleDate,
      customer: selectedCustomer,
      product: selectedProduct,
      metalRate: parseFloat(metalRate) || 0,
      metalValue,
      makingChargeType,
      makingChargeValue,
      makingAmount,
      subtotal,
      gst,
      total,
      advancePaid: parseFloat(advancePaid) || 0,
      remaining,
      paymentMethod,
    });
  };

  // ── Sale completed screen ──
  if (completedSale) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center px-6 pb-28">
        <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="flex flex-col items-center gap-6 w-full max-w-sm">
          <div className="w-20 h-20 bg-emerald-500/20 rounded-full flex items-center justify-center">
            <CheckCircle2 size={48} className="text-emerald-400" />
          </div>
          <div className="text-center">
            <h2 className="text-2xl font-bold text-foreground mb-1">Sale Recorded!</h2>
            <p className="text-muted-foreground text-sm">Invoice #{String(completedSale.id).padStart(6, "0")}</p>
          </div>

          <div className="w-full bg-card border border-border rounded-2xl p-5">
            <div className="flex justify-between text-sm mb-2">
              <span className="text-muted-foreground">Customer</span>
              <span className="font-semibold text-foreground">{selectedCustomer?.name}</span>
            </div>
            <div className="flex justify-between text-sm mb-2">
              <span className="text-muted-foreground">Product</span>
              <span className="font-semibold text-foreground truncate ml-4">{selectedProduct?.name}</span>
            </div>
            <div className="flex justify-between text-sm mb-2">
              <span className="text-muted-foreground">Metal Value</span>
              <span className="font-semibold text-foreground">{fmt(metalValue)}</span>
            </div>
            <div className="flex justify-between text-sm mb-2">
              <span className="text-muted-foreground">Making Charge</span>
              <span className="font-semibold text-foreground">{fmt(makingAmount)}</span>
            </div>
            <div className="flex justify-between text-sm mb-2">
              <span className="text-muted-foreground">GST (3%)</span>
              <span className="font-semibold text-foreground">{fmt(gst)}</span>
            </div>
            <div className="border-t border-border pt-3 mt-2 flex justify-between">
              <span className="font-bold text-foreground">Total</span>
              <span className="font-bold text-primary text-lg">{fmt(total)}</span>
            </div>
            {(parseFloat(advancePaid) || 0) > 0 && (
              <div className="flex justify-between text-sm mt-2">
                <span className="text-muted-foreground">Balance Due</span>
                <span className="font-bold text-amber-400">{fmt(Math.max(0, remaining))}</span>
              </div>
            )}
          </div>

          <button onClick={handlePrintInvoice}
            className="w-full h-14 bg-primary text-primary-foreground rounded-2xl text-base font-bold flex items-center justify-center gap-2 active:scale-95 transition-all">
            <Printer size={20} /> Print GST Invoice
          </button>

          <button onClick={() => navigate("/sales")}
            className="w-full h-12 bg-secondary text-foreground rounded-2xl font-semibold active:scale-95 transition-all">
            Back to Sales
          </button>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-32">
      <div className="px-5 pt-12 pb-4 flex items-center gap-3">
        <button onClick={() => navigate("/sales")} className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-card border border-border hover:bg-secondary transition-all active:scale-95">
          <ArrowLeft size={18} className="text-foreground" />
          <span className="text-sm font-medium">{t("back")}</span>
        </button>
        <h1 className="text-xl font-bold text-foreground">{t("newSale")}</h1>
        
      </div>

      <div className="px-5 flex flex-col gap-5">
        {/* Search / Scan */}
        <div className="bg-card border border-border rounded-2xl p-4">
          <p className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
            <ScanBarcode size={16} className="text-primary" /> Find Product
          </p>
          <div className="flex gap-1.5 mb-3">
            {(["barcode", "name", "id"] as const).map((m) => (
              <button key={m} onClick={() => { setSearchMode(m); setScanQuery(""); setShowNameResults(false); }}
                className={`flex-1 h-9 rounded-xl text-xs font-semibold transition-all active:scale-95 border ${searchMode === m ? "bg-primary text-primary-foreground border-primary" : "bg-secondary border-border text-muted-foreground"}`}>
                {m === "barcode" ? "📷 Barcode" : m === "name" ? "🔤 Name" : "#️⃣ ID"}
              </button>
            ))}
          </div>
          {searchMode === "barcode" && (
            <div className="flex gap-2 mb-2">
              <button
                onClick={() => setShowCameraScanner(true)}
                className="flex-1 h-10 bg-primary/10 border border-primary/30 text-primary rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-primary/20 active:scale-95 transition-all"
              >
                <Camera size={15} /> Camera Scan
              </button>
              <button
                onClick={() => { setScannerReady((v) => !v); if (!scannerReady) setTimeout(() => scanRef.current?.focus(), 50); }}
                className={`flex-1 h-10 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 active:scale-95 transition-all ${
                  scannerReady
                    ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-400"
                    : "bg-secondary border-border text-muted-foreground hover:border-primary/30"
                }`}
              >
                {scannerReady ? (
                  <><motion.span className="w-2 h-2 rounded-full bg-emerald-400" animate={{ scale: [1, 1.4, 1] }} transition={{ repeat: Infinity, duration: 1 }} /> Scanner Ready</>
                ) : (
                  <><ScanBarcode size={13} /> USB/BT Scanner</>
                )}
              </button>
            </div>
          )}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <input ref={scanRef} value={scanQuery} onChange={(e) => setScanQuery(e.target.value)} onKeyDown={handleKeyDown}
                placeholder={
                  scannerReady && searchMode === "barcode"
                    ? "⚡ Ready — scan now…"
                    : searchMode === "barcode" ? "Scan or type barcode…"
                    : searchMode === "name" ? "Search product name…"
                    : "Enter product ID…"
                }
                className={`w-full h-12 bg-background border rounded-xl px-4 pr-10 text-foreground placeholder:text-muted-foreground focus:outline-none text-sm transition-colors ${
                  scannerReady && searchMode === "barcode"
                    ? "border-emerald-500/60 focus:border-emerald-400 placeholder:text-emerald-500/70"
                    : "border-border focus:border-primary"
                }`}
              />
              {scanQuery && (
                <button onClick={() => { setScanQuery(""); setShowNameResults(false); }} className="absolute right-3 top-1/2 -translate-y-1/2">
                  <X size={14} className="text-muted-foreground" />
                </button>
              )}
            </div>
            <button onClick={handleScan} disabled={scanning || !scanQuery.trim()}
              className="h-12 px-4 bg-primary text-primary-foreground rounded-xl font-semibold text-sm disabled:opacity-50 active:scale-95 transition-all">
              {scanning ? "…" : <Search size={18} />}
            </button>
          </div>

          <AnimatePresence>
            {showNameResults && nameResults.length > 0 && (
              <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-2 flex flex-col gap-1.5">
                {nameResults.slice(0, 5).map((p: any) => (
                  <button key={p.id} onClick={() => applyProduct(p)}
                    className="flex items-center gap-3 p-3 bg-background rounded-xl border border-border text-left hover:border-primary/40 transition-all">
                    <div>
                      <p className="font-semibold text-foreground text-sm">{p.name}</p>
                      <p className="text-xs text-muted-foreground">{CATEGORY_LABELS[p.category] || p.category} · {p.purity} · {p.weight}g</p>
                    </div>
                    <span className={`ml-auto text-[10px] font-semibold px-2 py-0.5 rounded-full ${p.status === "sold" ? "bg-rose-500/15 text-rose-400" : "bg-emerald-500/15 text-emerald-400"}`}>
                      {p.status === "sold" ? "Sold" : "In Stock"}
                    </span>
                  </button>
                ))}
              </motion.div>
            )}
            {showNameResults && nameResults.length === 0 && (
              <p className="text-sm text-muted-foreground text-center mt-3">No products found</p>
            )}
          </AnimatePresence>
        </div>

        {/* Product Card */}
        <AnimatePresence>
          {selectedProduct && (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              className="bg-card border border-primary/30 rounded-2xl p-4">
              <div className="flex items-start justify-between mb-3">
                <div>
                  <p className="font-bold text-foreground text-base">{selectedProduct.name}</p>
                  <p className="text-sm text-muted-foreground capitalize">{CATEGORY_LABELS[selectedProduct.category] || selectedProduct.category}</p>
                </div>
                <button onClick={() => setSelectedProduct(null)} className="w-7 h-7 bg-secondary rounded-full flex items-center justify-center">
                  <X size={13} className="text-muted-foreground" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                {[
                  { label: "Barcode", value: selectedProduct.barcode || `MLJ${String(selectedProduct.id).padStart(8, "0")}` },
                  { label: "Purity", value: selectedProduct.purity },
                  { label: "Metal", value: selectedProduct.metal_type === "silver" ? "⚪ Silver" : "🥇 Gold" },
                  { label: "Net Wt", value: `${selectedProduct.weight}g` },
                  { label: "Gross Wt", value: selectedProduct.gross_weight ? `${selectedProduct.gross_weight}g` : "—" },
                  { label: "Status", value: selectedProduct.status === "sold" ? "❌ Sold" : "✅ In Stock" },
                ].map(({ label, value }) => (
                  <div key={label} className="bg-background rounded-xl p-2.5">
                    <p className="text-[10px] text-muted-foreground mb-0.5">{label}</p>
                    <p className="text-xs font-semibold text-foreground truncate">{value}</p>
                  </div>
                ))}
              </div>
              {selectedProduct.images?.[0]?.url && (
                <img src={selectedProduct.images[0].url} alt={selectedProduct.name} className="w-full h-32 object-cover rounded-xl mt-3" />
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Price Calculator */}
        {selectedProduct && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="bg-card border border-border rounded-2xl p-4">
            <p className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
              <Calculator size={16} className="text-primary" /> Price Calculator
            </p>

            <div className="grid grid-cols-2 gap-3 mb-3">
              <div>
                <label className="block text-xs text-muted-foreground mb-1.5 font-medium">
                  {selectedProduct.metal_type === "silver" ? "Silver" : "Gold"} Rate (₹/g)
                </label>
                <input type="number" value={metalRate} onChange={(e) => setMetalRate(e.target.value)} placeholder="e.g. 6000"
                  className="w-full h-11 bg-background border border-border rounded-xl px-3 text-foreground focus:outline-none focus:border-primary text-sm" />
              </div>
              <div>
                <label className="block text-xs text-muted-foreground mb-1.5 font-medium">Gross Weight (g)</label>
                <input type="number" min="0" step="0.001" value={editGrossWeight} onChange={(e) => { const v = e.target.value; if (v === "" || parseFloat(v) >= 0) setEditGrossWeight(v); }} placeholder="0.000"
                  className="w-full h-11 bg-background border border-border rounded-xl px-3 text-foreground focus:outline-none focus:border-primary text-sm" />
              </div>
              <div>
                <label className="block text-xs text-muted-foreground mb-1.5 font-medium">Net Weight (g)</label>
                <input type="number" value={editNetWeight} onChange={(e) => setEditNetWeight(e.target.value)} placeholder={String(selectedProduct.weight)}
                  className="w-full h-11 bg-background border border-primary/40 rounded-xl px-3 text-foreground focus:outline-none focus:border-primary text-sm font-semibold" />
              </div>
            </div>

            <div className="mb-4">
              <label className="block text-xs text-muted-foreground mb-1.5 font-medium">Making Charge</label>
              <div className="flex gap-2 mb-2">
                {(["fixed", "percentage"] as const).map((type) => (
                  <button key={type} onClick={() => setMakingChargeType(type)}
                    className={`flex-1 h-9 rounded-xl border text-xs font-semibold transition-all active:scale-95 ${makingChargeType === type ? "bg-primary text-primary-foreground border-primary" : "bg-secondary border-border text-muted-foreground"}`}>
                    {type === "fixed" ? "₹ Fixed" : "% Percentage"}
                  </button>
                ))}
              </div>
              <input type="number" value={makingChargeValue} onChange={(e) => setMakingChargeValue(e.target.value)}
                placeholder={makingChargeType === "fixed" ? "e.g. 5000" : "e.g. 10"}
                className="w-full h-11 bg-background border border-border rounded-xl px-3 text-foreground focus:outline-none focus:border-primary text-sm" />
            </div>

            <div className="bg-background rounded-2xl p-4 flex flex-col gap-2 text-sm">
              <div className="flex justify-between text-muted-foreground">
                <span>Metal Value ({netWeight}g × ₹{metalRate || "0"}/g)</span>
                <span>{fmt(metalValue)}</span>
              </div>
              {stoneWeight > 0 && (
                <div className="flex justify-between text-muted-foreground text-xs opacity-70">
                  <span>Stone/Wastage ({stoneWeight.toFixed(3)}g = {grossWeightNum}g − {netWeight}g)</span>
                  <span className="text-rose-400">not charged</span>
                </div>
              )}
              <div className="flex justify-between text-muted-foreground">
                <span>Making Charge{makingChargeType === "percentage" ? ` (${makingChargeValue || 0}%)` : ""}</span>
                <span>{fmt(makingAmount)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground border-t border-border pt-2 mt-1">
                <span>Subtotal</span>
                <span>{fmt(subtotal)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>GST @ 3% <span className="text-[10px]">(1.5% CGST + 1.5% SGST)</span></span>
                <span>{fmt(gst)}</span>
              </div>
              <div className="flex justify-between text-foreground font-bold text-base border-t border-border pt-2 mt-1">
                <span>Total</span>
                <span className="text-primary">{fmt(total)}</span>
              </div>
            </div>
          </motion.div>
        )}

        {/* Customer */}
        <div className="bg-card border border-border rounded-2xl p-4">
          <p className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
            <User size={16} className="text-primary" /> Customer
          </p>
          {selectedCustomer ? (
            <div className="flex items-center gap-3 p-3 bg-background rounded-xl border border-primary/30">
              <div className="flex-1">
                <p className="font-semibold text-foreground text-sm">{selectedCustomer.name}</p>
                <p className="text-xs text-muted-foreground">{selectedCustomer.mobile}</p>
              </div>
              <button onClick={() => { setSelectedCustomer(null); setCustomerSearch(""); }} className="w-7 h-7 bg-secondary rounded-full flex items-center justify-center">
                <X size={13} className="text-muted-foreground" />
              </button>
            </div>
          ) : (
            <div>
              <div className="relative">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                <input
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  placeholder="Type name or mobile number…"
                  className="w-full h-12 bg-background border border-border rounded-xl pl-9 pr-4 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary text-sm"
                />
              </div>
              {customerSearch.length > 0 && (
                <div className="mt-2 flex flex-col gap-1.5">
                  {(customers as any[] ?? []).length > 0 ? (
                    (customers as any[] ?? []).slice(0, 5).map((c: any) => (
                      <button key={c.id}
                        onClick={() => { setSelectedCustomer(c); setCustomerSearch(""); }}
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
                    <p className="text-xs text-muted-foreground text-center py-2">No customers found for "{customerSearch}"</p>
                  )}
                  <button onClick={() => setShowCustomerPicker(true)}
                    className="flex items-center gap-2 px-3 py-2 rounded-xl text-primary text-xs font-semibold hover:bg-primary/5 active:scale-95 transition-all">
                    <Plus size={13} /> Add new customer
                  </button>
                </div>
              )}
              {!customerSearch && (
                <button onClick={() => setShowCustomerPicker(true)}
                  className="mt-2 w-full flex items-center justify-center gap-2 h-10 rounded-xl border border-dashed border-border text-muted-foreground hover:border-primary/40 hover:text-primary transition-all text-xs font-medium">
                  <Plus size={13} /> Browse all / Add new customer
                </button>
              )}
            </div>
          )}
        </div>

        {/* Sold By */}
        {selectedProduct && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="bg-card border border-border rounded-2xl p-4">
            <p className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
              <Users2 size={16} className="text-primary" /> Billed By <span className="text-red-500 text-xs font-medium">*</span>
            </p>
            {currentUser?.role === "worker" ? (
              <div className="flex items-center gap-3 p-3 bg-background rounded-xl border border-primary/30">
                <div className="w-8 h-8 bg-primary/20 rounded-full flex items-center justify-center shrink-0">
                  <span className="text-primary font-bold text-sm">{(soldByName || "?")[0]}</span>
                </div>
                <p className="font-semibold text-foreground text-sm flex-1">{soldByName}</p>
                <span className="text-xs bg-blue-500/15 text-blue-400 px-2 py-0.5 rounded-full">Worker</span>
              </div>
            ) : soldByName ? (
              <div className="flex items-center gap-3 p-3 bg-background rounded-xl border border-primary/30">
                <div className="w-8 h-8 bg-primary/20 rounded-full flex items-center justify-center shrink-0">
                  <span className="text-primary font-bold text-sm">{soldByName[0]}</span>
                </div>
                <p className="font-semibold text-foreground text-sm flex-1">{soldByName}</p>
                <button onClick={() => setShowWorkerPicker(true)} className="text-xs text-primary font-semibold">Change</button>
              </div>
            ) : (
              <button onClick={() => setShowWorkerPicker(true)}
                className="w-full h-11 flex items-center justify-between px-4 bg-background border border-red-500/40 rounded-xl text-sm text-muted-foreground active:scale-98 transition-all">
                <span>Select staff member… <span className="text-red-500">*</span></span>
                <ChevronDown size={16} />
              </button>
            )}
          </motion.div>
        )}

        {/* Bill Photo */}
        {selectedProduct && selectedCustomer && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="bg-card border border-border rounded-2xl p-4">
            <p className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
              <Camera size={16} className="text-primary" /> Bill Photo
              <span className="text-xs text-muted-foreground font-normal ml-1">(optional)</span>
            </p>
            {billPhotoPreview ? (
              <div className="relative">
                <img src={billPhotoPreview} alt="Bill" className="w-full h-36 object-cover rounded-xl" />
                {uploadingPhoto && (
                  <div className="absolute inset-0 bg-black/60 flex items-center justify-center rounded-xl">
                    <span className="text-white text-xs font-medium">Uploading…</span>
                  </div>
                )}
                {!uploadingPhoto && (
                  <button onClick={() => { setBillPhotoUrl(null); setBillPhotoPreview(null); }}
                    className="absolute top-2 right-2 w-7 h-7 bg-black/60 rounded-full flex items-center justify-center">
                    <X size={14} className="text-white" />
                  </button>
                )}
                {billPhotoUrl && <p className="mt-1.5 text-xs text-emerald-500 text-center font-medium">✓ Photo saved to bills</p>}
              </div>
            ) : (
              <button onClick={() => cameraRef.current?.click()} disabled={uploadingPhoto}
                className="w-full h-24 border-2 border-dashed border-border rounded-xl flex flex-col items-center justify-center gap-2 text-muted-foreground hover:border-primary/50 hover:text-primary transition-all active:scale-95 disabled:opacity-50">
                <Camera size={24} />
                <span className="text-xs font-medium">Tap to take or upload photo</span>
              </button>
            )}
            <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handlePhotoCapture} />
          </motion.div>
        )}

        {/* Payment Details */}
        {selectedProduct && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="bg-card border border-border rounded-2xl p-4 flex flex-col gap-3">
            <p className="text-sm font-semibold text-foreground">Payment Details</p>

            {/* Payment Method */}
            <div>
              <label className="block text-xs text-muted-foreground mb-2 font-medium">Payment Method</label>
              <div className="grid grid-cols-3 gap-2 mb-1">
                {([
                  { key: "cash",          label: "💵 Cash" },
                  { key: "upi",           label: "📱 UPI" },
                  { key: "bank_transfer", label: "🏦 Bank" },
                  { key: "card",          label: "💳 Card" },
                  { key: "mixed",         label: "🔄 Mixed" },
                ] as const).map(({ key, label }) => (
                  <button key={key} onClick={() => setPaymentMethod(key)}
                    className={`h-10 rounded-xl border text-xs font-semibold transition-all active:scale-95 ${paymentMethod === key ? "bg-primary text-primary-foreground border-primary" : "bg-secondary border-border text-muted-foreground"}`}>
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs text-muted-foreground font-medium">Advance Paid (₹)</label>
                <button type="button" onClick={() => setAdvancePaid(total > 0 ? String(Math.round(total)) : "")}
                  className="text-xs font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1 rounded-lg active:scale-95 transition-all">
                  ✅ Paid Full Amount
                </button>
              </div>
              <input type="number" min="0" value={advancePaid} onChange={(e) => setAdvancePaid(e.target.value)} placeholder="0"
                className="w-full h-11 bg-background border border-border rounded-xl px-3 text-foreground focus:outline-none focus:border-primary text-sm" />
            </div>
            {advancePaid && (
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Remaining</span>
                <span className={`font-bold ${remaining > 0 ? "text-amber-400" : "text-emerald-400"}`}>{fmt(Math.max(0, remaining))}</span>
              </div>
            )}
            <div>
              <label className="block text-xs text-muted-foreground mb-1.5 font-medium">Sale Date</label>
              <input type="date" value={saleDate} onChange={(e) => setSaleDate(e.target.value)}
                className="w-full h-11 bg-background border border-border rounded-xl px-3 text-foreground focus:outline-none focus:border-primary text-sm" />
            </div>
            <div>
              <label className="block text-xs text-muted-foreground mb-1.5 font-medium">Notes</label>
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional notes…" rows={2}
                className="w-full bg-background border border-border rounded-xl px-3 py-2.5 text-foreground focus:outline-none focus:border-primary text-sm resize-none" />
            </div>
          </motion.div>
        )}

        {/* Submit */}
        {selectedProduct && (
          <motion.button initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            onClick={handleSubmit} disabled={saving || !selectedCustomer || !selectedProduct || !metalRate || parseFloat(metalRate) <= 0 || total <= 0 || !soldBy}
            className="w-full h-14 bg-primary text-primary-foreground rounded-2xl text-base font-bold disabled:opacity-40 active:scale-95 transition-all">
            {saving ? "Recording Sale…" : `Record Sale · ${fmt(total)}`}
          </motion.button>
        )}
      </div>

      {/* Worker Picker */}
      <AnimatePresence>
        {showWorkerPicker && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/60 flex items-end z-50">
            <motion.div initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", damping: 28, stiffness: 300 }}
              className="w-full bg-card rounded-t-3xl p-5 max-h-[70vh] flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold text-foreground">Select Staff Member</h3>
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
                      <p className="text-xs text-muted-foreground capitalize">{u.role}</p>
                    </div>
                    {soldBy === u.id && <div className="w-2 h-2 rounded-full bg-primary shrink-0" />}
                  </button>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Customer Picker */}
      <AnimatePresence>
        {showCustomerPicker && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/60 flex items-end z-50">
            <motion.div initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", damping: 28, stiffness: 300 }}
              className="w-full bg-card rounded-t-3xl p-5 max-h-[80vh] flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold text-foreground">{t("searchCustomerTitle")}</h3>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => { setShowAddCustomer((v) => !v); setCustomerSearch(""); voiceSearch.stop(); }}
                    className={`flex items-center gap-1.5 h-8 px-3 rounded-xl text-xs font-semibold transition-all active:scale-95 ${showAddCustomer ? "bg-primary text-primary-foreground" : "bg-primary/15 text-primary border border-primary/30"}`}>
                    <Plus size={13} /> {t("newCustomer")}
                  </button>
                  <button onClick={() => { setShowCustomerPicker(false); setShowAddCustomer(false); voiceName.stop(); voiceSearch.stop(); }} className="w-8 h-8 bg-secondary rounded-full flex items-center justify-center">
                    <X size={16} className="text-muted-foreground" />
                  </button>
                </div>
              </div>

              <AnimatePresence>
                {showAddCustomer && (
                  <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden mb-4">
                    <div className="bg-primary/5 border border-primary/20 rounded-2xl p-4 flex flex-col gap-3">
                      <p className="text-xs font-semibold text-primary">{t("addNewCustomer")}</p>

                      {/* Name field with voice mic */}
                      <div className="relative">
                        <input
                          value={newCustName} onChange={(e) => setNewCustName(e.target.value)}
                          placeholder={t("customerNamePlaceholder")}
                          className="w-full h-12 bg-background border border-border rounded-xl px-3 pr-14 text-sm text-foreground focus:outline-none focus:border-primary" />
                        <button
                          type="button"
                          onClick={() => voiceName.listening ? voiceName.stop() : voiceName.start()}
                          className={`absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-xl flex items-center justify-center transition-all active:scale-90 ${voiceName.listening ? "bg-red-500 text-white shadow-lg shadow-red-500/40" : "bg-secondary text-muted-foreground hover:bg-primary/15 hover:text-primary"}`}>
                          {voiceName.listening
                            ? <motion.div animate={{ scale: [1, 1.2, 1] }} transition={{ repeat: Infinity, duration: 0.8 }}><MicOff size={15} /></motion.div>
                            : <Mic size={15} />}
                        </button>
                      </div>

                      {/* Live listening hint */}
                      <AnimatePresence>
                        {voiceName.listening && (
                          <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
                            className="flex items-center gap-2 px-3 py-2 bg-red-500/10 border border-red-500/25 rounded-xl">
                            <motion.div className="w-2 h-2 rounded-full bg-red-500" animate={{ scale: [1, 1.5, 1] }} transition={{ repeat: Infinity, duration: 0.7 }} />
                            <span className="text-xs text-red-400 font-medium">{t("listening")}</span>
                          </motion.div>
                        )}
                      </AnimatePresence>

                      <input
                        value={newCustMobile} onChange={(e) => setNewCustMobile(e.target.value)}
                        placeholder={t("mobilePlaceholder")} type="tel"
                        className="w-full h-11 bg-background border border-border rounded-xl px-3 text-sm text-foreground focus:outline-none focus:border-primary" />
                      <input
                        value={newCustCity} onChange={(e) => setNewCustCity(e.target.value)}
                        placeholder={`${t("cityAddress")} (optional)`}
                        className="w-full h-11 bg-background border border-border rounded-xl px-3 text-sm text-foreground focus:outline-none focus:border-primary" />
                      <button
                        disabled={!newCustName.trim() || !newCustMobile.trim() || newCustSaving}
                        onClick={async () => {
                          setNewCustSaving(true);
                          try {
                            const res = await fetch("/api/customers", {
                              method: "POST", credentials: "include",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                name: newCustName.trim(),
                                mobile: newCustMobile.trim(),
                                address: newCustCity.trim() || undefined,
                              }),
                            });
                            if (res.status === 409) {
                              const data = await res.json();
                              setSelectedCustomer(data.existing);
                            } else if (res.ok) {
                              setSelectedCustomer(await res.json());
                            } else { throw new Error(); }
                            setShowCustomerPicker(false);
                            setShowAddCustomer(false);
                            setNewCustName(""); setNewCustMobile(""); setNewCustCity("");
                          } catch {
                            toast({ title: t("voiceNotSupported"), variant: "destructive" });
                          } finally { setNewCustSaving(false); }
                        }}
                        className="w-full h-11 bg-primary text-primary-foreground rounded-xl font-semibold text-sm disabled:opacity-40 active:scale-95 transition-all">
                        {newCustSaving ? t("adding") : t("addAndSelectCustomer")}
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {!showAddCustomer && (
                <div className="relative mb-3">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input value={customerSearch} onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder={voiceSearch.listening ? t("listening") : t("searchCustomerPlaceholder")}
                    className={`w-full h-11 bg-background border rounded-xl pl-9 pr-12 text-sm focus:outline-none transition-colors ${voiceSearch.listening ? "border-red-500/60 text-red-400" : "border-border focus:border-primary text-foreground"}`} />
                  <button
                    type="button"
                    onClick={() => voiceSearch.listening ? voiceSearch.stop() : voiceSearch.start()}
                    className={`absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-xl flex items-center justify-center transition-all active:scale-90 ${voiceSearch.listening ? "bg-red-500 text-white" : "bg-secondary text-muted-foreground hover:bg-primary/15 hover:text-primary"}`}>
                    {voiceSearch.listening
                      ? <motion.div animate={{ scale: [1, 1.25, 1] }} transition={{ repeat: Infinity, duration: 0.7 }}><MicOff size={13} /></motion.div>
                      : <Mic size={13} />}
                  </button>
                </div>
              )}
              <div className="overflow-y-auto flex-1 flex flex-col gap-2">
                {(customers as any[] ?? []).map((c: any) => (
                  <button key={c.id} onClick={() => { setSelectedCustomer(c); setShowCustomerPicker(false); setCustomerSearch(""); setShowAddCustomer(false); voiceSearch.stop(); }}
                    className="flex items-center gap-3 p-3 bg-background rounded-xl border border-border text-left hover:border-primary/40 transition-all active:scale-95">
                    <div className="w-9 h-9 bg-primary/10 rounded-full flex items-center justify-center flex-shrink-0">
                      <span className="text-primary font-bold text-sm">{c.name[0]}</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-foreground text-sm truncate">{c.name}</p>
                      <p className="text-xs text-muted-foreground">{c.mobile}</p>
                    </div>
                  </button>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showCameraScanner && (
          <BarcodeCameraScanner
            onScan={handleCameraScan}
            onClose={() => setShowCameraScanner(false)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
