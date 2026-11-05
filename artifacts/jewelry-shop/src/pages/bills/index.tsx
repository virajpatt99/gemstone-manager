import { useState, useEffect, useRef } from "react";
import { useLocation } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import { FileText, Search, X, ChevronRight, Calendar, Phone, Hash, FileSpreadsheet, MapPin, IndianRupee, Upload, Link, RefreshCw, ShoppingBag, Package } from "lucide-react";
import { useListBills } from "@workspace/api-client-react";
import { BottomNav } from "@/components/BottomNav";
import { useToast } from "@/hooks/use-toast";
import { useLang } from "@/contexts/LangContext";
import { MOBILE_NAV_MIN_PADDING_CLASS } from "@/lib/layoutConstants";
import { isSaleLinkedBillVoided } from "@/lib/saleStatusDisplay";

function BillStatusIcon({ bill }: { bill: any }) {
  const hasFile = !!bill.fileUrl;
  const fromExcel = bill.importSource?.startsWith("excel");

  if (hasFile && fromExcel) {
    return (
      <div className="shrink-0 w-10 h-10 rounded-xl flex items-center justify-center bg-green-500/15 relative">
        <FileText size={20} className="text-green-500" />
        <div className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-green-500 flex items-center justify-center">
          <Link size={8} className="text-white" />
        </div>
      </div>
    );
  }
  if (hasFile && !fromExcel) {
    return (
      <div className="shrink-0 w-10 h-10 rounded-xl flex items-center justify-center bg-red-500/15">
        <FileText size={20} className="text-red-400" />
      </div>
    );
  }
  return (
    <div className="shrink-0 w-10 h-10 rounded-xl flex items-center justify-center bg-blue-500/10">
      <FileSpreadsheet size={20} className="text-blue-400" />
    </div>
  );
}

type BillTab = "sales" | "purchase";

export default function BillsPage() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const { t, lang } = useLang();
  const [activeTab, setActiveTab] = useState<BillTab>("sales");
  const [search, setSearch] = useState("");
  const [yearFilter, setYearFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [showDateFilter, setShowDateFilter] = useState(false);
  const [relinking, setRelinking] = useState(false);
  const [confirmRelink, setConfirmRelink] = useState(false);
  const relinkStarted = useRef(false);
  const [metalFilter, setMetalFilter] = useState("");
  const [purchaseBills, setPurchaseBills] = useState<any[]>([]);
  const [purchaseLoading, setPurchaseLoading] = useState(false);

  useEffect(() => {
    if (activeTab !== "purchase") return;
    setPurchaseLoading(true);
    const params = new URLSearchParams();
    if (search) params.set("q", search);
    if (yearFilter) params.set("year", yearFilter);
    if (dateFrom) params.set("dateFrom", dateFrom);
    if (dateTo) params.set("dateTo", dateTo);
    fetch(`/api/purchase-bills?${params}`, { credentials: "include" })
      .then((r) => r.json())
      .then((data) => setPurchaseBills(Array.isArray(data) ? data : []))
      .catch(() => setPurchaseBills([]))
      .finally(() => setPurchaseLoading(false));
  }, [activeTab, search, yearFilter, dateFrom, dateTo]);

  const { data: bills = [], isLoading, refetch } = useListBills({
    q: search || undefined,
    year: yearFilter ? parseInt(yearFilter) : undefined,
    dateFrom: dateFrom || undefined,
    dateTo: dateTo || undefined,
    billType: activeTab,
    metalType: metalFilter || undefined,
  } as any);

  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 10 }, (_, i) => currentYear - i);

  const mergedCount = bills.filter((b) => b.fileUrl && b.importSource?.startsWith("excel")).length;
  const pdfOnlyCount = bills.filter((b) => b.fileUrl && !b.importSource?.startsWith("excel")).length;
  const excelOnlyCount = bills.filter((b) => !b.fileUrl).length;
  const canRelink = pdfOnlyCount > 0 && excelOnlyCount > 0;

  const handleRematch = async () => {
    setRelinking(true);
    try {
      const res = await fetch("/api/bills/rematch", { method: "POST", credentials: "include" });
      if (!res.ok) throw new Error("Failed");
      const { linked, skipped } = await res.json();
      toast({
        title: linked > 0 ? `${linked} ${t("bills")} ${t("importSuccess")}` : t("noResults"),
        description: linked > 0
          ? `${linked} PDF ${t("importExcel")}${skipped > 0 ? ` · ${skipped} ${t("noResults")}` : ""}`
          : t("allFilesUploaded"),
      });
      refetch();
    } catch {
      toast({ title: t("relinkFailed"), variant: "destructive" });
    } finally {
      setRelinking(false);
    }
  };

  const isSales = activeTab === "sales";
  const tabAccent = isSales ? "amber" : "violet";
  const tabColor = isSales
    ? "bg-amber-500 text-white"
    : "bg-violet-500 text-white";
  const tabBorder = isSales ? "border-amber-500/40" : "border-violet-500/40";
  const tabIcon = isSales ? ShoppingBag : Package;
  const TabIcon = tabIcon;

  return (
    <div className={`mlj-page-canvas ${MOBILE_NAV_MIN_PADDING_CLASS}`}>
      <div className="sticky top-0 z-40 bg-card/95 backdrop-blur-sm border-b border-border">
        <div className="px-4 pt-4 pb-3">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h1 className="text-xl font-bold text-foreground">{t("bills")}</h1>
              <p className="text-xs text-muted-foreground">
                {(isSales ? bills.length : purchaseBills.length) > 0
                  ? `${isSales ? bills.length : purchaseBills.length} ${t("billsCount")}`
                  : t("searchBillsPlaceholder")}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => navigate(`/bills/import?type=${activeTab}`)}
                className="flex items-center gap-1.5 bg-card border border-border rounded-xl px-3 py-2.5 text-sm font-medium text-muted-foreground hover:text-primary hover:border-primary/40 transition-all"
              >
                <FileSpreadsheet size={15} className="text-green-500" />
                {t("importExcel")}
              </button>
              {isSales ? (
                <button
                  onClick={() => navigate(`/bills/new?type=sales`)}
                  className={`flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold active:scale-95 transition-all ${tabColor}`}
                >
                  <Upload size={15} />
                  {t("uploadBill")}
                </button>
              ) : (
                <button
                  onClick={() => navigate("/purchase-bills/new")}
                  className="flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold active:scale-95 transition-all bg-violet-500 text-white"
                >
                  <Package size={15} />
                  {t("recordPurchase")}
                </button>
              )}
            </div>
          </div>

          {/* Sales / Purchase Tabs */}
          <div className="flex gap-2 mb-3">
            <button
              onClick={() => { setActiveTab("sales"); setSearch(""); setYearFilter(""); }}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition-all border ${activeTab === "sales" ? "bg-amber-500 text-white border-amber-500 shadow-sm shadow-amber-500/30" : "bg-card text-muted-foreground border-border hover:border-amber-500/40 hover:text-amber-500"}`}
            >
              <ShoppingBag size={15} />
              {t("salesBills")}
            </button>
            <button
              onClick={() => { setActiveTab("purchase"); setSearch(""); setYearFilter(""); }}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition-all border ${activeTab === "purchase" ? "bg-violet-500 text-white border-violet-500 shadow-sm shadow-violet-500/30" : "bg-card text-muted-foreground border-border hover:border-violet-500/40 hover:text-violet-500"}`}
            >
              <Package size={15} />
              {t("purchaseBills")}
            </button>
          </div>

          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("searchBillsPlaceholder")}
              className="w-full border border-border rounded-xl pl-9 pr-10 py-3 text-sm focus:outline-none focus:border-primary transition-colors bg-background"
            />
            <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
              {search && (
                <button onClick={() => setSearch("")} className="w-7 h-7 flex items-center justify-center text-muted-foreground hover:text-foreground">
                  <X size={13} />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 mt-2">
            <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide flex-1">
              <button
                onClick={() => setYearFilter("")}
                className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${!yearFilter ? "bg-primary text-primary-foreground" : "bg-card border border-border text-muted-foreground"}`}
              >
                {t("allYears")}
              </button>
              {years.map((y) => (
                <button
                  key={y}
                  onClick={() => setYearFilter(yearFilter === String(y) ? "" : String(y))}
                  className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${yearFilter === String(y) ? "bg-primary text-primary-foreground" : "bg-card border border-border text-muted-foreground"}`}
                >
                  {y}
                </button>
              ))}
            </div>
            <button
              onClick={() => setShowDateFilter(!showDateFilter)}
              className={`shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${showDateFilter || dateFrom || dateTo ? "border-primary text-primary bg-primary/10" : "border-border text-muted-foreground"}`}
            >
              <Calendar size={12} />
              {t("date")}
            </button>
          </div>

          <div className="flex gap-2 mt-2">
            {(["", "gold", "silver"] as const).map((m) => (
              <button key={m} onClick={() => setMetalFilter(m)}
                className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium transition-all border ${
                  metalFilter === m ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border text-muted-foreground"
                }`}
              >
                {m === "" ? t("allMetals") : m === "gold" ? `🥇 ${t("gold")}` : `⚪ ${t("silver")}`}
              </button>
            ))}
          </div>

          {showDateFilter && (
            <div className="flex gap-2 mt-2">
              <div className="flex-1">
                <label className="text-xs text-muted-foreground mb-1 block">{t("fromDate")}</label>
                <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)}
                  className="w-full bg-background border border-border rounded-lg px-2 py-1.5 text-xs focus:outline-none focus:border-primary" />
              </div>
              <div className="flex-1">
                <label className="text-xs text-muted-foreground mb-1 block">{t("toDate")}</label>
                <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)}
                  className="w-full bg-background border border-border rounded-lg px-2 py-1.5 text-xs focus:outline-none focus:border-primary" />
              </div>
              {(dateFrom || dateTo) && (
                <button onClick={() => { setDateFrom(""); setDateTo(""); }} className="mt-5 text-xs text-destructive px-2">
                  <X size={14} />
                </button>
              )}
            </div>
          )}
        </div>

        {bills.length > 0 && (
          <div className="flex items-center gap-3 px-4 pb-3 flex-wrap">
            {mergedCount > 0 && (
              <div className="flex items-center gap-1.5 text-xs text-green-500">
                <div className="w-2 h-2 rounded-full bg-green-500" />
                {mergedCount} {t("importSuccess")}
              </div>
            )}
            {pdfOnlyCount > 0 && (
              <div className="flex items-center gap-1.5 text-xs text-red-400">
                <div className="w-2 h-2 rounded-full bg-red-400" />
                {pdfOnlyCount} PDF
              </div>
            )}
            {excelOnlyCount > 0 && (
              <div className="flex items-center gap-1.5 text-xs text-blue-400">
                <div className="w-2 h-2 rounded-full bg-blue-400" />
                {excelOnlyCount} {t("importExcel")}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="px-4 pt-4 space-y-3">
        <AnimatePresence>
          {canRelink && !isLoading && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="bg-amber-500/10 border border-amber-500/30 rounded-2xl px-4 py-3 flex items-center gap-3"
            >
              <div className="w-8 h-8 rounded-full bg-amber-500/20 flex items-center justify-center shrink-0">
                <Link size={16} className="text-amber-500" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-foreground">{t("noResults")}</p>
                <p className="text-xs text-muted-foreground">{pdfOnlyCount} PDF · {excelOnlyCount} {t("importExcel")}</p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmRelink(true)}
                disabled={relinking}
                className="shrink-0 flex items-center gap-1.5 bg-amber-500 text-white rounded-xl px-3 py-2 text-xs font-bold hover:bg-amber-600 active:scale-95 transition-all disabled:opacity-60"
              >
                {relinking
                  ? <><RefreshCw size={12} className="animate-spin" />{t("importing")}</>
                  : <><RefreshCw size={12} />{t("importExcel")}</>
                }
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {(isSales ? isLoading : purchaseLoading) && (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-24 bg-card rounded-2xl border border-border animate-pulse" />
            ))}
          </div>
        )}

        {!isSales && !purchaseLoading && purchaseBills.length === 0 && (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-20 h-20 rounded-full flex items-center justify-center mb-4 bg-violet-500/10">
              <Package size={32} className="text-violet-500" />
            </div>
            <h3 className="text-lg font-semibold text-foreground mb-1">
              {search || yearFilter || dateFrom || dateTo ? t("noBillsFound") : t("noBillsYet")}
            </h3>
            <p className="text-sm text-muted-foreground max-w-xs mb-6">
              {search || yearFilter || dateFrom || dateTo ? t("noResults") : t("recordPurchase")}
            </p>
            {!search && !yearFilter && !dateFrom && !dateTo && (
              <button
                onClick={() => navigate("/purchase-bills/new")}
                className="bg-violet-500 text-white rounded-xl px-6 py-3 text-sm font-semibold flex items-center justify-center gap-2"
              >
                <Package size={16} />
                {t("recordPurchase")}
              </button>
            )}
          </div>
        )}

        {isSales && !isLoading && bills.length === 0 && (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-20 h-20 rounded-full flex items-center justify-center mb-4 bg-amber-500/10">
              <ShoppingBag size={32} className="text-amber-500" />
            </div>
            <h3 className="text-lg font-semibold text-foreground mb-1">
              {search || yearFilter || dateFrom || dateTo ? t("noBillsFound") : `No ${t("salesBills")} yet`}
            </h3>
            <p className="text-sm text-muted-foreground max-w-xs mb-6">
              {search || yearFilter || dateFrom || dateTo ? t("noResults") : t("importDesc")}
            </p>
            {!search && !yearFilter && !dateFrom && !dateTo && (
              <div className="flex flex-col gap-3 w-full max-w-xs">
                <button
                  onClick={() => navigate(`/bills/import?type=sales`)}
                  className="bg-card border border-border rounded-xl px-6 py-3 text-sm font-semibold flex items-center justify-center gap-2 text-foreground"
                >
                  <FileSpreadsheet size={16} className="text-green-500" />
                  {t("importExcel")}
                </button>
                <button
                  onClick={() => navigate(`/bills/new?type=sales`)}
                  className="bg-amber-500 text-white rounded-xl px-6 py-3 text-sm font-semibold flex items-center justify-center gap-2"
                >
                  <Upload size={16} />
                  {t("uploadBill")}
                </button>
              </div>
            )}
          </div>
        )}

        {!isSales && !purchaseLoading && purchaseBills.map((pb, i) => (
          <motion.div
            key={pb.id}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: Math.min(i * 0.03, 0.3) }}
            className="w-full bg-card border border-violet-500/20 rounded-2xl p-4 text-left hover:border-violet-500/40 transition-all"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 flex-1 min-w-0">
                <div className="shrink-0 w-10 h-10 rounded-xl flex items-center justify-center bg-violet-500/10">
                  <Package size={20} className="text-violet-500" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-foreground truncate">{pb.seller_name}</p>
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1">
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                      <Hash size={10} />{pb.bill_number}
                    </span>
                    {pb.seller_mobile && (
                      <span className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Phone size={10} />{pb.seller_mobile}
                      </span>
                    )}
                    {pb.seller_city && (
                      <span className="flex items-center gap-1 text-xs text-muted-foreground">
                        <MapPin size={10} />{pb.seller_city}
                      </span>
                    )}
                    {pb.purchase_date && (
                      <span className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Calendar size={10} />
                        {new Date(pb.purchase_date).toLocaleDateString("en-IN")}
                      </span>
                    )}
                  </div>
                  {pb.net_payable && (
                    <p className="text-xs text-violet-500 font-medium mt-0.5 flex items-center gap-0.5">
                      <IndianRupee size={10} />
                      {Number(pb.net_payable).toLocaleString("en-IN")}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {pb.metal_type === "silver" ? (
                  <span className="text-[10px] bg-slate-500/15 text-slate-400 px-1.5 py-0.5 rounded-full font-medium">{t("silver")}</span>
                ) : (
                  <span className="text-[10px] bg-yellow-500/15 text-yellow-500 px-1.5 py-0.5 rounded-full font-medium">{t("gold")}</span>
                )}
                <ChevronRight size={14} className="text-muted-foreground" />
              </div>
            </div>
          </motion.div>
        ))}

        {isSales && !isLoading && bills.map((bill, i) => {
          const hasFile = !!bill.fileUrl;
          const fromExcel = bill.importSource?.startsWith("excel");
          const isMerged = hasFile && fromExcel;
          const isVoided = isSaleLinkedBillVoided(bill as any);

          return (
            <motion.button
              key={bill.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(i * 0.03, 0.3) }}
              onClick={() => navigate(`/bills/${bill.id}`)}
              data-testid={`sales-bill-card-${bill.id}`}
              data-bill-voided={isVoided ? "true" : "false"}
              className={`w-full bg-card border rounded-2xl p-4 text-left transition-all hover:bg-primary/5 ${
                isVoided
                  ? "border-red-500/35 hover:border-red-500/50"
                  : isMerged
                    ? "border-green-500/30 hover:border-green-500/50"
                    : "border-border hover:border-primary/50"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 flex-1 min-w-0">
                  <BillStatusIcon bill={bill} />
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-foreground truncate">{bill.customerName}</p>
                    <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1">
                      {bill.billNumber && bill.billNumber !== "N/A" && (
                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Hash size={10} />{bill.billNumber}
                        </span>
                      )}
                      {bill.linkedSaleInvoiceNumber && (
                        <span className="flex items-center gap-1 text-xs text-primary font-mono">
                          <Hash size={10} />
                          {bill.linkedSaleInvoiceBook === "silver"
                            ? "Silver"
                            : bill.linkedSaleInvoiceBook === "gold"
                              ? "Gold"
                              : ""}
                          {bill.linkedSaleInvoiceBook ? " · " : ""}
                          {bill.linkedSaleInvoiceNumber}
                        </span>
                      )}
                      {bill.customerMobile && (
                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Phone size={10} />{bill.customerMobile}
                        </span>
                      )}
                      {bill.city && (
                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                          <MapPin size={10} />{bill.city}
                        </span>
                      )}
                      {bill.billDate && (
                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Calendar size={10} />
                          {new Date(bill.billDate).toLocaleDateString("en-IN")}
                        </span>
                      )}
                    </div>
                    {bill.finalAmount && (
                      <p className="text-xs text-primary font-medium mt-0.5 flex items-center gap-0.5">
                        <IndianRupee size={10} />{Number(bill.finalAmount).toLocaleString("en-IN")}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {isVoided && (
                    <span
                      data-testid={`sales-bill-voided-${bill.id}`}
                      className="text-xs bg-red-500/20 text-red-400 px-2 py-0.5 rounded-full font-semibold"
                    >
                      {t("voided")}
                    </span>
                  )}
                  {(bill as any).metal_type === "silver" ? (
                    <span className="text-[10px] bg-slate-500/15 text-slate-400 px-1.5 py-0.5 rounded-full font-medium">{t("silver")}</span>
                  ) : (
                    <span className="text-[10px] bg-yellow-500/15 text-yellow-500 px-1.5 py-0.5 rounded-full font-medium">{t("gold")}</span>
                  )}
                  {bill.year && (
                    <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full font-medium">{bill.year}</span>
                  )}
                  {isMerged && (
                    <span className="text-xs bg-green-500/10 text-green-500 px-2 py-0.5 rounded-full font-medium flex items-center gap-1">
                      <Link size={9} />PDF
                    </span>
                  )}
                  <ChevronRight size={16} className="text-muted-foreground" />
                </div>
              </div>
            </motion.button>
          );
        })}
      </div>

      {confirmRelink && (
        <div className="fixed inset-0 bg-black/60 flex items-end z-50 p-4">
          <div className="w-full bg-card rounded-3xl p-6 flex flex-col gap-4 border border-primary/20">
            <h3 className="text-xl font-bold text-foreground text-center">{t("relinkConfirmTitle")}</h3>
            <p className="text-muted-foreground text-sm text-center">{t("relinkConfirmBody")}</p>
            <button
              type="button"
              disabled={relinking}
              onClick={() => {
                if (relinkStarted.current || relinking) return;
                relinkStarted.current = true;
                setConfirmRelink(false);
                void handleRematch().finally(() => {
                  relinkStarted.current = false;
                });
              }}
              className="w-full h-14 bg-primary text-primary-foreground rounded-2xl font-semibold disabled:opacity-50"
            >
              {relinking ? t("importing") : t("relinkConfirmAction")}
            </button>
            <button type="button" onClick={() => setConfirmRelink(false)} className="w-full h-14 bg-secondary rounded-2xl font-semibold text-foreground">
              {t("cancel")}
            </button>
          </div>
        </div>
      )}

      <BottomNav />
    </div>
  );
}
