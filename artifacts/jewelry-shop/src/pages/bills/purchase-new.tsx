import { useState, useRef } from "react";
import { useLocation } from "wouter";
import { motion } from "framer-motion";
import { ArrowLeft, Camera, X, Printer } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useLang } from "@/contexts/LangContext";
import type { Language } from "@/lib/i18n";
import { getInvoiceLabels, getPaymentMethodLabel, getPurchasePrintLabels } from "@/lib/invoice-i18n";
import { useToast } from "@/hooks/use-toast";
import {
  FIXED_ABOVE_BOTTOM_NAV_CLASS,
  PAGE_PADDING_WITH_FIXED_FOOTER_CLASS,
} from "@/lib/layoutConstants";

const PURCHASE_PAYMENT_METHODS = [
  { id: "cash", label: "Cash" },
  { id: "online", label: "Online / UPI" },
  { id: "cheque", label: "Cheque" },
  { id: "bank_transfer", label: "Bank Transfer" },
];

function purchasePaymentLabel(lang: Language, method: string): string {
  const mapped = getPaymentMethodLabel(lang, method);
  if (mapped !== method) return mapped;
  return PURCHASE_PAYMENT_METHODS.find((p) => p.id === method)?.label ?? method;
}

const PURITIES = ["24K", "22K", "20K", "18K", "14K", "10K", "Silver 925", "Other"];

const fmtPlain = (v: number) =>
  v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function printPurchaseInvoice(bill: {
  billNumber: string;
  purchaseDate: string;
  sellerName: string;
  sellerMobile: string;
  sellerAddress?: string;
  sellerCity?: string;
  metalType: string;
  itemDescription?: string;
  grossWeight?: string;
  netWeight?: string;
  purity?: string;
  metalRate?: string;
  metalValue?: string;
  makingChargeDeduction?: string;
  netPayable: string;
  paymentMethod: string;
  notes?: string;
  recordedBy?: string;
}, lang: Language = "en") {
  const win = window.open("", "_blank");
  if (!win) return;
  const L = getPurchasePrintLabels(lang);
  const inv = getInvoiceLabels(lang);
  const now = new Date();
  const dateStr = now.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  const timeStr = now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
  const metalLabel = bill.metalType === "silver" ? inv.metalSilver : inv.metalGold;
  const pmLabel = purchasePaymentLabel(lang, bill.paymentMethod);

  win.document.write(`<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Purchase Bill - ${bill.billNumber}</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: Arial, sans-serif; font-size: 12px; color: #111; background: #fff; }
  .page { width: 80mm; padding: 8mm; margin: 0 auto; }
  .center { text-align: center; }
  .bold { font-weight: bold; }
  .shop-name { font-size: 17px; font-weight: bold; letter-spacing: 0.4px; }
  .shop-sub { font-size: 10px; color: #555; margin-top: 2px; }
  .shop-addr { font-size: 9px; color: #777; margin-top: 2px; line-height: 1.4; }
  .divider { border-top: 1px dashed #999; margin: 6px 0; }
  .divider-solid { border-top: 2px solid #111; margin: 6px 0; }
  .row { display: flex; justify-content: space-between; align-items: flex-start; margin: 3px 0; }
  .row .label { color: #555; flex: 1; }
  .row .value { font-weight: 500; text-align: right; }
  .row.total-row { font-size: 14px; font-weight: bold; margin-top: 4px; }
  .section-title { font-size: 10px; font-weight: bold; text-transform: uppercase; letter-spacing: 0.5px; color: #777; margin: 6px 0 3px; }
  .tag { display: inline-block; background: #f0f0f0; border-radius: 3px; padding: 1px 5px; font-size: 10px; margin: 2px 2px 2px 0; }
  .footer { text-align: center; font-size: 10px; color: #777; margin-top: 8px; }
  .badge { background: #e0d4b0; border-radius: 4px; padding: 2px 8px; font-size: 11px; font-weight: bold; }
  .purchase-header { background: #f5f0e8; border: 1px solid #d4c090; border-radius: 4px; padding: 4px 8px; margin: 4px 0; text-align: center; font-weight: bold; font-size: 11px; color: #7a5c00; }
  @media print {
    body { -webkit-print-color-adjust: exact; }
    .no-print { display: none; }
  }
</style>
</head>
<body>
<div class="page">
  <div class="center">
    <div class="shop-name">MAVJIBHAI LAXMANBHAI JEWELLERS</div>
    <div class="shop-sub">(Meghpur Vada)</div>
    <div class="shop-addr">
      Opp. Minarva Colddrinks, MG Road, Veraval<br>
      Gir Somnath, Gujarat — 362265<br>
      Tel: +91 99259 64441 &nbsp;|&nbsp; GSTIN: 24AUPPP9571N1ZL
    </div>
  </div>

  <div class="divider-solid"></div>
  <div class="purchase-header">${L.purchaseBillTitle}</div>

  <div class="row" style="margin-top:6px">
    <span class="label" style="font-size:10px">${L.billNo}</span>
    <span class="value" style="font-size:10px;font-family:monospace">${bill.billNumber}</span>
  </div>
  <div class="row">
    <span class="label" style="font-size:10px">${L.date}</span>
    <span class="value" style="font-size:10px">${bill.purchaseDate} &nbsp;(${dateStr} ${timeStr})</span>
  </div>

  <div class="divider"></div>
  <div class="section-title">${L.sellerDetails}</div>
  <div class="bold" style="font-size:13px">${bill.sellerName}</div>
  <div style="color:#555">${bill.sellerMobile}</div>
  ${bill.sellerAddress || bill.sellerCity ? `<div style="color:#777;font-size:10px">${[bill.sellerAddress, bill.sellerCity].filter(Boolean).join(", ")}</div>` : ""}

  <div class="divider"></div>
  <div class="section-title">${L.itemDetails}</div>
  ${bill.itemDescription ? `<div style="font-weight:600;margin-bottom:3px">${bill.itemDescription}</div>` : ""}
  <div>
    <span class="tag">${metalLabel}</span>
    ${bill.purity ? `<span class="tag">${bill.purity}</span>` : ""}
    ${bill.grossWeight ? `<span class="tag">${L.grossLabel} ${bill.grossWeight}g</span>` : ""}
    ${bill.netWeight ? `<span class="tag">${L.netLabel} ${bill.netWeight}g</span>` : ""}
  </div>

  ${bill.metalRate || bill.metalValue ? `
  <div class="divider"></div>
  <div class="section-title">${L.priceBreakdown}</div>
  ${bill.metalRate ? `<div class="row"><span class="label">${metalLabel} ${L.metalRate}</span><span class="value">₹${fmtPlain(parseFloat(bill.metalRate))}/g</span></div>` : ""}
  ${bill.metalValue ? `<div class="row"><span class="label">${L.metalValue}</span><span class="value">₹${fmtPlain(parseFloat(bill.metalValue))}</span></div>` : ""}
  ${bill.makingChargeDeduction && parseFloat(bill.makingChargeDeduction) > 0 ? `<div class="row"><span class="label">${L.makingChargeDeduction}</span><span class="value">- ₹${fmtPlain(parseFloat(bill.makingChargeDeduction))}</span></div>` : ""}
  ` : ""}

  <div class="divider-solid"></div>
  <div class="row total-row">
    <span>${L.netPayable}</span>
    <span>₹${fmtPlain(parseFloat(bill.netPayable))}</span>
  </div>

  <div class="divider"></div>
  <div class="row">
    <span class="label">${L.paymentMethod}</span>
    <span class="value"><span class="badge">${pmLabel}</span></span>
  </div>

  ${bill.notes ? `<div class="divider"></div><div style="font-size:10px;color:#555">${bill.notes}</div>` : ""}

  <div class="divider"></div>
  <div class="footer">
    <div>${L.sellerSignature}: ___________________</div>
    <div style="margin-top:12px">${L.shopSignature}: ___________________</div>
    <div style="margin-top:8px;font-size:9px">${L.computerGenerated}</div>
  </div>
</div>
<div class="no-print" style="text-align:center;padding:16px">
  <button onclick="window.print()" style="padding:10px 28px;background:#b8860b;color:#fff;border:none;border-radius:8px;font-size:14px;cursor:pointer">${L.printBill}</button>
</div>
<script>window.onload = function() { window.print(); }</script>
</body></html>`);
  win.document.close();
}

export default function NewPurchaseBillPage() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const { t, lang } = useLang();
  const { user } = useAuth();

  const fileRef = useRef<HTMLInputElement>(null);

  const [sellerName, setSellerName] = useState("");
  const [sellerMobile, setSellerMobile] = useState("");
  const [sellerAddress, setSellerAddress] = useState("");
  const [sellerCity, setSellerCity] = useState("");
  const [metalType, setMetalType] = useState<"gold" | "silver">("gold");
  const [itemDescription, setItemDescription] = useState("");
  const [grossWeight, setGrossWeight] = useState("");
  const [netWeight, setNetWeight] = useState("");
  const [purity, setPurity] = useState("");
  const [metalRate, setMetalRate] = useState("");
  const [metalValue, setMetalValue] = useState("");
  const [makingChargeDeduction, setMakingChargeDeduction] = useState("");
  const [netPayable, setNetPayable] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [notes, setNotes] = useState("");
  const [idProofUrl, setIdProofUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const calcMetalValue = (rateStr: string, weightStr: string) => {
    const rate = parseFloat(rateStr);
    const weight = parseFloat(weightStr || netWeight);
    if (!isNaN(rate) && !isNaN(weight) && weight > 0) {
      const val = rate * weight;
      setMetalValue(val.toFixed(2));
      const deduction = parseFloat(makingChargeDeduction) || 0;
      setNetPayable(Math.max(0, val - deduction).toFixed(2));
    }
  };

  const calcNetPayable = (valStr: string, deductionStr: string) => {
    const val = parseFloat(valStr || metalValue);
    const deduction = parseFloat(deductionStr);
    if (!isNaN(val)) {
      setNetPayable(Math.max(0, val - (isNaN(deduction) ? 0 : deduction)).toFixed(2));
    }
  };

  const handleIdProofCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", credentials: "include", body: form });
      if (!res.ok) throw new Error("Upload failed");
      const data = await res.json();
      setIdProofUrl(data.url);
      toast({ title: t("idProofUploaded") });
    } catch {
      toast({ title: t("idProofUploadFailed"), variant: "destructive" });
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleSave = async (printAfter = false) => {
    if (!sellerName.trim() || !sellerMobile.trim()) {
      toast({ title: t("sellerNameRequired"), variant: "destructive" });
      return;
    }
    if (!netPayable || parseFloat(netPayable) <= 0) {
      toast({ title: t("netPayableRequired"), variant: "destructive" });
      return;
    }
    const today = new Date().toISOString().split("T")[0];
    setSaving(true);
    try {
      const res = await fetch("/api/purchase-bills", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purchase_date: today,
          seller_name: sellerName.trim(),
          seller_mobile: sellerMobile.trim(),
          seller_address: sellerAddress.trim() || undefined,
          seller_city: sellerCity.trim() || undefined,
          id_proof_url: idProofUrl || undefined,
          metal_type: metalType,
          item_description: itemDescription.trim() || undefined,
          gross_weight: grossWeight ? parseFloat(grossWeight) : undefined,
          net_weight: netWeight ? parseFloat(netWeight) : undefined,
          purity: purity || undefined,
          metal_rate: metalRate ? parseFloat(metalRate) : undefined,
          metal_value: metalValue ? parseFloat(metalValue) : undefined,
          making_charge_deduction: makingChargeDeduction ? parseFloat(makingChargeDeduction) : 0,
          net_payable: parseFloat(netPayable),
          payment_method: paymentMethod,
          notes: notes.trim() || undefined,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      const bill = await res.json();
      toast({ title: t("purchaseBillSaved"), description: bill.bill_number });
      if (printAfter) {
        printPurchaseInvoice({
          billNumber: bill.bill_number,
          purchaseDate: today,
          sellerName, sellerMobile, sellerAddress, sellerCity,
          metalType, itemDescription, grossWeight, netWeight, purity,
          metalRate, metalValue, makingChargeDeduction, netPayable,
          paymentMethod, notes,
          recordedBy: user?.name,
        }, lang);
      }
      navigate("/bills");
    } catch {
      toast({ title: t("failedSavePurchaseBill"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`min-h-screen bg-background ${PAGE_PADDING_WITH_FIXED_FOOTER_CLASS}`}>
      <div className="px-5 pt-12 pb-4">
        <div className="flex items-center gap-3 mb-6">
          <button onClick={() => navigate("/bills")}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-card border border-border hover:bg-secondary hover:border-primary/40 transition-all active:scale-95">
            <ArrowLeft size={18} className="text-foreground" />
            <span className="text-foreground text-sm font-medium">{t("back")}</span>
          </button>
          <h1 className="text-xl font-bold text-foreground">{t("recordPurchaseBill")}</h1>
        </div>

        <div className="flex flex-col gap-5">
          {/* Seller Details */}
          <div className="bg-card border border-border rounded-2xl p-4">
            <h2 className="text-sm font-bold text-foreground mb-3">{t("sellerDetails")} *</h2>
            <div className="flex flex-col gap-3">
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">{t("supplier")} *</label>
                <input value={sellerName} onChange={(e) => setSellerName(e.target.value)}
                  placeholder={t("fullNameSellerPh")}
                  className="w-full h-12 bg-background border border-border rounded-xl px-4 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">{t("mobileRequiredPh")}</label>
                <input value={sellerMobile} onChange={(e) => setSellerMobile(e.target.value)}
                  placeholder={t("mobilePlaceholder")} type="tel"
                  className="w-full h-12 bg-background border border-border rounded-xl px-4 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">{t("address")}</label>
                  <input value={sellerAddress} onChange={(e) => setSellerAddress(e.target.value)}
                    placeholder={t("streetAreaPh")}
                    className="w-full h-11 bg-background border border-border rounded-xl px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">{t("city")}</label>
                  <input value={sellerCity} onChange={(e) => setSellerCity(e.target.value)}
                    placeholder={t("cityPh")}
                    className="w-full h-11 bg-background border border-border rounded-xl px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
                </div>
              </div>
            </div>
          </div>

          {/* ID Proof */}
          <div className="bg-card border border-border rounded-2xl p-4">
            <h2 className="text-sm font-bold text-foreground mb-3">{t("uploadIdDocument")}</h2>
            {idProofUrl ? (
              <div className="relative">
                <img src={idProofUrl} alt="ID Proof" className="w-full h-40 object-cover rounded-xl border border-border" />
                <button onClick={() => setIdProofUrl(null)}
                  className="absolute top-2 right-2 w-7 h-7 bg-red-500 rounded-full flex items-center justify-center active:scale-90">
                  <X size={14} className="text-white" />
                </button>
              </div>
            ) : (
              <button onClick={() => fileRef.current?.click()}
                disabled={uploading}
                className="w-full h-20 border-2 border-dashed border-border rounded-xl flex flex-col items-center justify-center gap-1.5 text-muted-foreground hover:border-primary/40 hover:text-primary transition-all active:scale-95 disabled:opacity-50">
                <Camera size={22} />
                <span className="text-xs font-medium">{uploading ? t("uploading") : t("tapUploadPhoto")}</span>
              </button>
            )}
            <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleIdProofCapture} />
          </div>

          {/* Metal Details */}
          <div className="bg-card border border-border rounded-2xl p-4">
            <h2 className="text-sm font-bold text-foreground mb-3">{t("itemDetails")}</h2>
            <div className="flex flex-col gap-3">
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">{t("allMetals")}</label>
                <div className="flex gap-2">
                  {(["gold", "silver"] as const).map((m) => (
                    <button key={m} onClick={() => setMetalType(m)}
                      className={`flex-1 h-11 rounded-xl border text-sm font-semibold transition-all active:scale-95 ${metalType === m ? "bg-primary text-primary-foreground border-primary" : "bg-background border-border text-muted-foreground"}`}>
                      {m === "gold" ? `🥇 ${t("gold")}` : `⚪ ${t("silver")}`}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">{t("item")}</label>
                <input value={itemDescription} onChange={(e) => setItemDescription(e.target.value)}
                  placeholder={t("customItemPlaceholder")}
                  className="w-full h-11 bg-background border border-border rounded-xl px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">{t("grossWtField")}</label>
                  <input type="number" value={grossWeight} onChange={(e) => setGrossWeight(e.target.value)}
                    placeholder="0.000"
                    className="w-full h-11 bg-background border border-border rounded-xl px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">{t("netWtField")}</label>
                  <input type="number" value={netWeight}
                    onChange={(e) => { setNetWeight(e.target.value); if (metalRate) calcMetalValue(metalRate, e.target.value); }}
                    placeholder="0.000"
                    className="w-full h-11 bg-background border border-border rounded-xl px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
                </div>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">{t("purity")}</label>
                <div className="flex flex-wrap gap-2">
                  {PURITIES.map((p) => (
                    <button key={p} onClick={() => setPurity(p === purity ? "" : p)}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-medium transition-all active:scale-90 ${purity === p ? "bg-primary text-primary-foreground border-primary" : "bg-background border-border text-muted-foreground"}`}>
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Pricing */}
          <div className="bg-card border border-border rounded-2xl p-4">
            <h2 className="text-sm font-bold text-foreground mb-3">{t("purchaseDetails")}</h2>
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">{t("metalRateLabel")}</label>
                  <input type="number" value={metalRate}
                    onChange={(e) => { setMetalRate(e.target.value); calcMetalValue(e.target.value, netWeight); }}
                    placeholder={t("ratePerGramPh")}
                    className="w-full h-11 bg-background border border-border rounded-xl px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">{t("metalValueLabel")}</label>
                  <input type="number" value={metalValue}
                    onChange={(e) => { setMetalValue(e.target.value); calcNetPayable(e.target.value, makingChargeDeduction); }}
                    placeholder={t("autoCalculatedPh")}
                    className="w-full h-11 bg-background border border-border rounded-xl px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
                </div>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">{t("makingChargeAmtLabel")}</label>
                <input type="number" value={makingChargeDeduction}
                  onChange={(e) => { setMakingChargeDeduction(e.target.value); calcNetPayable(metalValue, e.target.value); }}
                  placeholder="0.00"
                  className="w-full h-11 bg-background border border-border rounded-xl px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block font-semibold text-primary">{t("totalPayablePh")} *</label>
                <input type="number" value={netPayable} onChange={(e) => setNetPayable(e.target.value)}
                  placeholder={t("totalPayablePh")}
                  className="w-full h-13 bg-primary/5 border-2 border-primary/40 rounded-xl px-3 text-base font-bold text-primary focus:outline-none focus:border-primary" />
              </div>
            </div>
          </div>

          {/* Payment Method */}
          <div className="bg-card border border-border rounded-2xl p-4">
            <h2 className="text-sm font-bold text-foreground mb-3">{t("paymentMethodLabel")}</h2>
            <div className="grid grid-cols-2 gap-2">
              {PURCHASE_PAYMENT_METHODS.map((pm) => (
                <button key={pm.id} onClick={() => setPaymentMethod(pm.id)}
                  className={`h-11 rounded-xl border text-sm font-medium transition-all active:scale-95 ${paymentMethod === pm.id ? "bg-primary text-primary-foreground border-primary" : "bg-background border-border text-muted-foreground"}`}>
                  {pm.id === "cheque" ? t("cheque") : pm.label}
                </button>
              ))}
            </div>
          </div>

          {/* Notes */}
          <div className="bg-card border border-border rounded-2xl p-4">
            <label className="text-sm font-bold text-foreground mb-2 block">{t("optionalNotes")}</label>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)}
              placeholder={t("purchaseRemarksPh")}
              rows={3}
              className="w-full bg-background border border-border rounded-xl px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary resize-none" />
          </div>
        </div>
      </div>

      {/* Bottom Action Buttons — sit above fixed bottom nav (see sales/new sticky offset) */}
      <div className={`fixed left-0 right-0 z-[60] ${FIXED_ABOVE_BOTTOM_NAV_CLASS} bg-card/95 backdrop-blur-sm border-t border-border px-5 py-4 flex gap-3`}>
        <motion.button
          whileTap={{ scale: 0.97 }}
          onClick={() => handleSave(false)}
          disabled={saving || uploading}
          className="flex-1 h-13 bg-primary/15 text-primary border border-primary/30 rounded-2xl font-semibold text-sm disabled:opacity-40 active:scale-95 transition-all">
          {saving ? t("saving") : t("save")}
        </motion.button>
        <motion.button
          whileTap={{ scale: 0.97 }}
          onClick={() => handleSave(true)}
          disabled={saving || uploading}
          className="flex-1 h-13 bg-primary text-primary-foreground rounded-2xl font-semibold text-sm disabled:opacity-40 active:scale-95 transition-all flex items-center justify-center gap-2">
          <Printer size={17} />
          {saving ? t("saving") : `${t("save")} & ${t("print")}`}
        </motion.button>
      </div>
    </div>
  );
}
