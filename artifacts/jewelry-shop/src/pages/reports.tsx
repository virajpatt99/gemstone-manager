import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, Download, BarChart2, TrendingUp, FileSpreadsheet, Clock, User, Shield, ChevronRight, ChevronLeft } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { useLang } from "@/contexts/LangContext";
import InventoryReportsPanel from "@/components/InventoryReportsPanel";

function getMetals(t: (key: keyof import("@/lib/i18n").Translations) => string) {
  return [
    { key: "all",      label: t("allMetals"), color: "text-foreground",        bg: "bg-card",           border: "border-border",        icon: "🏆" },
    { key: "gold",     label: t("goldMetal"), color: "text-yellow-400",        bg: "bg-yellow-400/10",  border: "border-yellow-400/30", icon: "🥇" },
    { key: "silver",   label: t("silverMetal"), color: "text-slate-300",         bg: "bg-slate-300/10",   border: "border-slate-300/30",  icon: "🥈" },
    { key: "diamond",  label: t("diamond"),    color: "text-cyan-400",          bg: "bg-cyan-400/10",    border: "border-cyan-400/30",   icon: "💎" },
    { key: "platinum", label: t("platinum"),   color: "text-violet-400",        bg: "bg-violet-400/10",  border: "border-violet-400/30", icon: "💿" },
    { key: "other",    label: t("other"),      color: "text-muted-foreground",  bg: "bg-muted/10",       border: "border-border",        icon: "🔮" },
  ];
}
const PERIODS = ["daily", "monthly", "yearly"] as const;
type Period = typeof PERIODS[number];
const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

function fmt(v: number) { return "₹" + Number(v).toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 0 }); }
function fmtW(v: number) { return Number(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " g"; }

interface MetalStat { metalType: string; count: number; totalAmount: number; totalWeight: number; }
interface PeriodTotals { billCount: number; totalAmount: number; totalWeight: number; }
interface MetalStats {
  daily: MetalStat[];
  monthly: MetalStat[];
  yearly: MetalStat[];
  totals?: { daily: PeriodTotals; monthly: PeriodTotals; yearly: PeriodTotals };
}
interface AuditLog { id: number; userId: number | null; userName: string | null; action: string; entity: string; entityId: number | null; createdAt: string; }
type WizardStep = "category" | "period-type" | "dates" | "summary";
type PeriodType = "monthly" | "yearly" | "custom";
type ReportSection = "sales" | "inventory";

export default function ReportsPage() {
  const [, navigate] = useLocation();
  const { user } = useAuth();
  const { toast } = useToast();
  const { t } = useLang();

  const [activePeriod, setActivePeriod] = useState<Period>("monthly");
  const [stats, setStats] = useState<MetalStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [showAudit, setShowAudit] = useState(false);

  const [wizardStep, setWizardStep] = useState<WizardStep>("category");
  const [exportMetal, setExportMetal] = useState("all");
  const [exportPeriodType, setExportPeriodType] = useState<PeriodType>("yearly");
  const [exportYear, setExportYear] = useState(new Date().getFullYear());
  const [exportMonth, setExportMonth] = useState(new Date().getMonth());
  const [exportFrom, setExportFrom] = useState("");
  const [exportTo, setExportTo] = useState("");
  const [exporting, setExporting] = useState(false);
  const [sectionTab, setSectionTab] = useState<ReportSection>("sales");

  useEffect(() => {
    setStatsLoading(true);
    setStatsError(false);
    fetch("/api/reports/metal-stats", { credentials: "include" })
      .then((r) => {
        if (!r.ok) throw new Error("Failed to load report stats");
        return r.json();
      })
      .then((d) => { if (d) setStats(d); })
      .catch(() => setStatsError(true))
      .finally(() => setStatsLoading(false));
  }, []);

  const loadAuditLogs = () => {
    if (user?.role !== "owner") return;
    setAuditLoading(true);
    fetch("/api/reports/audit-logs", { credentials: "include" })
      .then((r) => r.ok ? r.json() : [])
      .then((d) => setAuditLogs(Array.isArray(d) ? d : []))
      .catch(() => setAuditLogs([]))
      .finally(() => setAuditLoading(false));
  };

  const getExportLabel = () => {
    if (exportPeriodType === "yearly") return `${exportYear}`;
    if (exportPeriodType === "monthly") return `${MONTHS[exportMonth]} ${exportYear}`;
    return `${exportFrom} to ${exportTo}`;
  };

  const buildExportParams = () => {
    const p = new URLSearchParams();
    if (exportMetal !== "all") p.set("metalType", exportMetal);
    if (exportPeriodType === "yearly") {
      p.set("year", String(exportYear));
    } else if (exportPeriodType === "monthly") {
      const mm = String(exportMonth + 1).padStart(2, "0");
      const lastDay = new Date(exportYear, exportMonth + 1, 0).getDate();
      p.set("from", `${exportYear}-${mm}-01`);
      p.set("to", `${exportYear}-${mm}-${lastDay}`);
    } else {
      p.set("from", exportFrom);
      p.set("to", exportTo);
    }
    return p;
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const res = await fetch(`/api/reports/export?${buildExportParams()}`, { credentials: "include" });
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const metalSuffix = exportMetal !== "all" ? `_${exportMetal}` : "";
      a.href = url;
      a.download = `Sales_${getExportLabel().replace(/ /g, "_")}${metalSuffix}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      toast({ title: t("excelDownloaded") });
      setWizardStep("category");
    } catch {
      toast({ title: t("exportFailed"), variant: "destructive" });
    } finally {
      setExporting(false);
    }
  };

  const currentStats = stats?.[activePeriod] ?? [];
  const periodTotals = stats?.totals?.[activePeriod];
  const totalForPeriod = periodTotals?.totalAmount ?? currentStats.reduce((s, m) => s + m.totalAmount, 0);
  const totalCountForPeriod = periodTotals?.billCount ?? currentStats.reduce((s, m) => s + m.count, 0);
  const years = Array.from({ length: 6 }, (_, i) => new Date().getFullYear() - i);
  const METALS = getMetals(t);
  const STAT_METALS = METALS.filter((m) => m.key !== "all");
  const periodLabel = activePeriod === "daily" ? t("todayLabel") : activePeriod === "monthly" ? t("thisMonth") : t("thisYear");
  const metalInfo = METALS.find((m) => m.key === exportMetal)!;
  const canAdvanceFromDates = exportPeriodType !== "custom" || (!!exportFrom && !!exportTo && exportFrom <= exportTo);
  const WIZARD_STEPS: WizardStep[] = ["category", "period-type", "dates", "summary"];
  const stepIdx = WIZARD_STEPS.indexOf(wizardStep);

  return (
    <div className="min-h-screen bg-background pb-28">
      <div className="px-5 pt-12 pb-4">
        <div className="flex items-center gap-3 mb-6">
          <button onClick={() => navigate("/")} className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-card border border-border hover:bg-secondary transition-all active:scale-95">
            <ArrowLeft size={18} className="text-foreground" /><span className="text-sm font-medium">{t("back")}</span>
          </button>
          <div className="flex items-center gap-2"><BarChart2 size={22} className="text-primary" /><h1 className="text-xl font-bold text-foreground">{t("reportsTitle")}</h1></div>
        </div>

        <div className="flex gap-2 mb-6 bg-card border border-border rounded-xl p-1">
          {(["sales", "inventory"] as ReportSection[]).map((tab) => (
            <button key={tab} onClick={() => setSectionTab(tab)}
              className={`flex-1 h-9 rounded-lg text-sm font-semibold transition-all ${sectionTab === tab ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>
              {tab === "sales" ? t("reportTabSales") : t("reportTabInventory")}
            </button>
          ))}
        </div>

        {sectionTab === "inventory" ? (
          <InventoryReportsPanel />
        ) : (
        <>
        {/* Period tabs */}
        <div className="flex gap-2 mb-6 bg-card border border-border rounded-xl p-1">
          {PERIODS.map((p) => (
            <button key={p} onClick={() => setActivePeriod(p)}
              className={`flex-1 h-9 rounded-lg text-sm font-semibold transition-all ${activePeriod === p ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>
              {p === "daily" ? t("daily") : p === "monthly" ? t("monthly") : t("yearly")}
            </button>
          ))}
        </div>

        {/* Stats */}
        {statsLoading ? (
          <div className="flex justify-center py-12"><div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" /></div>
        ) : statsError ? (
          <div className="bg-destructive/10 border border-destructive/30 rounded-2xl p-4 mb-6 text-sm text-destructive">
            {t("couldNotLoadReport")}
          </div>
        ) : (
          <>
            <div className="bg-card border border-border rounded-2xl p-4 mb-4">
              <div className="flex items-center justify-between mb-3">
                <span className="text-muted-foreground text-sm font-medium">{periodLabel} — {t("allMetals")}</span>
                <TrendingUp size={16} className="text-primary" />
              </div>
              <div className="flex gap-6">
                <div><div className="text-2xl font-bold text-foreground">{fmt(totalForPeriod)}</div><div className="text-xs text-muted-foreground">{t("revenue")}</div></div>
                <div><div className="text-2xl font-bold text-foreground">{totalCountForPeriod}</div><div className="text-xs text-muted-foreground">{t("billsCount")}</div></div>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 mb-6">
              {STAT_METALS.map((metal) => {
                const stat = currentStats.find((s) => s.metalType === metal.key);
                if (!stat && metal.key !== "gold") return null;
                return (
                  <motion.div key={metal.key} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                    className={`${metal.bg} border ${metal.border} rounded-2xl p-4`}>
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2"><span className="text-xl">{metal.icon}</span><span className={`font-bold text-base ${metal.color}`}>{metal.label}</span></div>
                      <span className="text-xs text-muted-foreground bg-background/50 px-2 py-0.5 rounded-full">{stat?.count ?? 0} {t("billsCount")}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div><div className={`text-xl font-bold ${metal.color}`}>{fmt(stat?.totalAmount ?? 0)}</div><div className="text-xs text-muted-foreground">{t("revenue")}</div></div>
                      <div><div className="text-xl font-bold text-foreground">{fmtW(stat?.totalWeight ?? 0)}</div><div className="text-xs text-muted-foreground">{t("totalWeight")}</div></div>
                    </div>
                    {totalForPeriod > 0 && (stat?.totalAmount ?? 0) > 0 && (
                      <div className="mt-3">
                        <div className="h-1.5 bg-background/40 rounded-full overflow-hidden">
                          <div className="h-full rounded-full bg-current opacity-70" style={{ width: `${Math.min(100, ((stat?.totalAmount ?? 0) / totalForPeriod) * 100).toFixed(1)}%`, color: "inherit" }} />
                        </div>
                        <div className="text-xs text-muted-foreground mt-1">{(((stat?.totalAmount ?? 0) / totalForPeriod) * 100).toFixed(1)}{t("percentOfTotal")}</div>
                      </div>
                    )}
                  </motion.div>
                );
              })}
            </div>
          </>
        )}

        {/* ── Excel Export Wizard ── */}
        <div className="bg-card border border-border rounded-2xl p-4 mb-4">
          <div className="flex items-center gap-2 mb-4">
            <FileSpreadsheet size={18} className="text-emerald-400" />
            <h2 className="font-bold text-foreground">{t("exportExcel")}</h2>
          </div>

          {/* Progress bar */}
          <div className="flex gap-1 mb-5">
            {WIZARD_STEPS.map((_, i) => (
              <div key={i} className={`flex-1 h-1.5 rounded-full transition-all duration-300 ${i <= stepIdx ? "bg-emerald-500" : "bg-muted/40"}`} />
            ))}
          </div>

          <AnimatePresence mode="wait">
            {/* Step 1: Category */}
            {wizardStep === "category" && (
              <motion.div key="category" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }}>
                <p className="text-sm font-semibold text-foreground mb-3">Step 1 of 4 · {t("stepCategory")}</p>
                <div className="grid grid-cols-2 gap-2">
                  {METALS.map((m) => (
                    <button key={m.key} onClick={() => { setExportMetal(m.key); setWizardStep("period-type"); }}
                      className={`flex items-center gap-2 h-12 px-3 rounded-xl border text-sm font-semibold transition-all active:scale-95 ${m.bg} ${m.border} ${m.color}`}>
                      <span className="text-lg">{m.icon}</span>{m.label}
                    </button>
                  ))}
                </div>
              </motion.div>
            )}

            {/* Step 2: Period Type */}
            {wizardStep === "period-type" && (
              <motion.div key="period-type" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }}>
                <div className="flex items-center gap-2 mb-4">
                  <button onClick={() => setWizardStep("category")} className="p-1.5 rounded-lg hover:bg-secondary transition-all"><ChevronLeft size={16} className="text-muted-foreground" /></button>
                  <p className="text-sm font-semibold text-foreground flex-1">Step 2 of 4 · {t("stepPeriod")}</p>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${metalInfo.bg} ${metalInfo.color} border ${metalInfo.border}`}>{metalInfo.icon} {metalInfo.label}</span>
                </div>
                <div className="flex flex-col gap-2">
                  {([
                    { key: "monthly" as PeriodType,  icon: "📅", label: t("monthly"),           sub: "Export a specific month" },
                    { key: "yearly"  as PeriodType,  icon: "📆", label: t("yearly"),             sub: "Export a full calendar year" },
                    { key: "custom"  as PeriodType,  icon: "🗓️", label: t("customRange"),  sub: "Pick any from–to dates" },
                  ]).map((pt) => (
                    <button key={pt.key} onClick={() => { setExportPeriodType(pt.key); setWizardStep("dates"); }}
                      className={`flex items-center gap-3 p-4 rounded-xl border text-left transition-all active:scale-95 ${exportPeriodType === pt.key ? "bg-primary/10 border-primary/40" : "bg-background border-border hover:border-primary/30"}`}>
                      <span className="text-2xl">{pt.icon}</span>
                      <div className="flex-1"><p className="font-semibold text-foreground text-sm">{pt.label}</p><p className="text-xs text-muted-foreground">{pt.sub}</p></div>
                      <ChevronRight size={16} className="text-muted-foreground" />
                    </button>
                  ))}
                </div>
              </motion.div>
            )}

            {/* Step 3: Dates */}
            {wizardStep === "dates" && (
              <motion.div key="dates" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }}>
                <div className="flex items-center gap-2 mb-4">
                  <button onClick={() => setWizardStep("period-type")} className="p-1.5 rounded-lg hover:bg-secondary transition-all"><ChevronLeft size={16} className="text-muted-foreground" /></button>
                  <p className="text-sm font-semibold text-foreground">Step 3 of 4 · {exportPeriodType === "monthly" ? t("stepDates") : exportPeriodType === "yearly" ? t("year") : t("customRange")}</p>
                </div>

                {exportPeriodType === "monthly" && (
                  <div className="flex flex-col gap-4">
                    <div>
                      <label className="block text-xs text-muted-foreground mb-2">{t("month")}</label>
                      <div className="grid grid-cols-4 gap-1.5">
                        {MONTHS.map((m, i) => (
                          <button key={m} onClick={() => setExportMonth(i)}
                            className={`h-9 rounded-xl text-xs font-semibold border transition-all active:scale-95 ${exportMonth === i ? "bg-primary text-primary-foreground border-primary" : "bg-secondary border-border text-muted-foreground"}`}>
                            {m}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs text-muted-foreground mb-2">{t("year")}</label>
                      <div className="flex gap-2 flex-wrap">
                        {years.map((y) => (
                          <button key={y} onClick={() => setExportYear(y)}
                            className={`h-9 px-4 rounded-xl text-sm font-semibold border transition-all active:scale-95 ${exportYear === y ? "bg-primary text-primary-foreground border-primary" : "bg-secondary border-border text-muted-foreground"}`}>
                            {y}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {exportPeriodType === "yearly" && (
                  <div className="grid grid-cols-3 gap-2">
                    {years.map((y) => (
                      <button key={y} onClick={() => setExportYear(y)}
                        className={`h-13 py-3 rounded-xl text-base font-bold border transition-all active:scale-95 ${exportYear === y ? "bg-primary text-primary-foreground border-primary" : "bg-secondary border-border text-muted-foreground hover:border-primary/30"}`}>
                        {y}
                      </button>
                    ))}
                  </div>
                )}

                {exportPeriodType === "custom" && (
                  <div className="flex flex-col gap-3">
                    <div>
                      <label className="block text-xs text-muted-foreground mb-1.5">{t("fromDate")}</label>
                      <input type="date" value={exportFrom} onChange={(e) => setExportFrom(e.target.value)}
                        className="w-full h-11 bg-background border border-border rounded-xl px-3 text-foreground focus:outline-none focus:border-primary text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs text-muted-foreground mb-1.5">{t("toDate")}</label>
                      <input type="date" value={exportTo} min={exportFrom} onChange={(e) => setExportTo(e.target.value)}
                        className="w-full h-11 bg-background border border-border rounded-xl px-3 text-foreground focus:outline-none focus:border-primary text-sm" />
                    </div>
                    {exportFrom && exportTo && exportFrom > exportTo && (
                      <p className="text-xs text-rose-400">{t("endDateAfterStart")}</p>
                    )}
                  </div>
                )}

                <button onClick={() => setWizardStep("summary")} disabled={!canAdvanceFromDates}
                  className="w-full h-12 mt-4 bg-primary text-primary-foreground rounded-xl font-semibold flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-40">
                  {t("previewSummary")} <ChevronRight size={16} />
                </button>
              </motion.div>
            )}

            {/* Step 4: Summary + Download */}
            {wizardStep === "summary" && (
              <motion.div key="summary" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }}>
                <div className="flex items-center gap-2 mb-4">
                  <button onClick={() => setWizardStep("dates")} className="p-1.5 rounded-lg hover:bg-secondary transition-all"><ChevronLeft size={16} className="text-muted-foreground" /></button>
                  <p className="text-sm font-semibold text-foreground">Step 4 of 4 · {t("stepSummary")}</p>
                </div>
                <div className="bg-emerald-500/10 border border-emerald-500/25 rounded-2xl p-4 mb-4 flex flex-col gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 bg-emerald-500/20 rounded-full flex items-center justify-center">
                      <FileSpreadsheet size={22} className="text-emerald-400" />
                    </div>
                    <div><p className="font-bold text-foreground">{t("salesExportReady")}</p><p className="text-xs text-muted-foreground">Multi-sheet Excel workbook</p></div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-sm">
                    <div className="bg-background/60 rounded-xl p-3">
                      <p className="text-[10px] text-muted-foreground mb-0.5 uppercase tracking-wide">Category</p>
                      <p className="font-semibold text-foreground">{metalInfo.icon} {metalInfo.label}</p>
                    </div>
                    <div className="bg-background/60 rounded-xl p-3">
                      <p className="text-[10px] text-muted-foreground mb-0.5 uppercase tracking-wide">Period</p>
                      <p className="font-semibold text-foreground">{getExportLabel()}</p>
                    </div>
                    <div className="bg-background/60 rounded-xl p-3 col-span-2">
                      <p className="text-[10px] text-muted-foreground mb-0.5 uppercase tracking-wide">Filename</p>
                      <p className="font-mono text-xs text-foreground">Sales_{getExportLabel().replace(/ /g,"_")}{exportMetal !== "all" ? `_${exportMetal}` : ""}.xlsx</p>
                    </div>
                  </div>
                </div>
                <button onClick={handleExport} disabled={exporting}
                  className="w-full h-14 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-bold flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-50 text-base">
                  {exporting
                    ? <><div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" /> {t("preparing")}</>
                    : <><Download size={20} /> {t("downloadExcel")}</>}
                </button>
                <button onClick={() => setWizardStep("category")} className="w-full h-10 mt-2 text-sm text-muted-foreground hover:text-foreground transition-all">
                  {t("startOver")}
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Audit Log */}
        {user?.role === "owner" && (
          <div className="bg-card border border-border rounded-2xl p-4 mb-4">
            <button onClick={() => { setShowAudit((v) => !v); if (!showAudit) loadAuditLogs(); }} className="flex items-center justify-between w-full">
              <div className="flex items-center gap-2">
                <Shield size={18} className="text-violet-400" />
                <h2 className="font-bold text-foreground">{t("auditLog")}</h2>
                <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full">{t("ownerOnly")}</span>
              </div>
              <span className="text-xs text-muted-foreground">{showAudit ? t("hide") : t("show")}</span>
            </button>
            {showAudit && (
              <div className="mt-4">
                {auditLoading
                  ? <div className="flex justify-center py-6"><div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" /></div>
                  : auditLogs.length === 0
                  ? <div className="text-center py-6 text-muted-foreground text-sm">{t("noAuditLogs")}</div>
                  : <div className="flex flex-col gap-2">
                      {auditLogs.map((log) => (
                        <div key={log.id} className="flex items-start gap-3 py-2 border-b border-border last:border-0">
                          <div className="w-8 h-8 rounded-full bg-violet-400/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                            <User size={14} className="text-violet-400" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-sm text-foreground">{log.userName ?? t("unknown")}</span>
                              <span className="text-xs text-primary bg-primary/10 px-2 py-0.5 rounded-full">{log.action}</span>
                              <span className="text-xs text-muted-foreground">{log.entity}{log.entityId ? ` #${log.entityId}` : ""}</span>
                            </div>
                            <div className="flex items-center gap-1 mt-0.5">
                              <Clock size={11} className="text-muted-foreground" />
                              <span className="text-xs text-muted-foreground">{new Date(log.createdAt).toLocaleString("en-IN")}</span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                }
              </div>
            )}
          </div>
        )}
        </>
        )}
      </div>
    </div>
  );
}
