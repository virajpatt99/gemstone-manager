import { useState, useEffect, useMemo } from "react";
import { productMatchesLowStockAlert } from "@workspace/jewellery-items/inventoryCatalog";
import { useLocation } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import { Package, ShoppingBag, Users, AlertTriangle, TrendingUp, Plus, ChevronRight, LogOut, Gem, Clock, Delete, CalendarDays, ScanBarcode, Receipt, Wallet, UserCheck, UserX } from "lucide-react";
import logoUrl from "/mlj-logo-transparent.png";
import {
  useGetDashboardSummary, useGetRecentSales, useGetPendingPayments, useGetInventoryAlerts,
  getGetDashboardSummaryQueryKey, getGetRecentSalesQueryKey, getGetPendingPaymentsQueryKey, getGetInventoryAlertsQueryKey,
} from "@workspace/api-client-react";
import { useAuth } from "@/contexts/AuthContext";
import { useLang } from "@/contexts/LangContext";
import { useToast } from "@/hooks/use-toast";
import { MOBILE_NAV_MIN_PADDING_CLASS } from "@/lib/layoutConstants";
import { formatRupees } from "@/lib/moneyFormat";
import { saleStatusLabelKey, saleStatusStyleKey } from "@/lib/saleStatusDisplay";

const fadeIn = {
  hidden: { opacity: 0, y: 16 },
  visible: (i: number) => ({ opacity: 1, y: 0, transition: { delay: i * 0.06 } }),
};

const STATUS_COLOR: Record<string, string> = {
  pending: "text-amber-400",
  partial: "text-blue-400",
  completed: "text-emerald-400",
  voided: "text-red-400",
};

function formatAmount(v: number | string) {
  return formatRupees(v);
}

function matchesLowStockAlert(p: {
  quantity?: unknown;
  status?: unknown;
  origin_type?: unknown;
  originType?: unknown;
  original_stocked_quantity?: unknown;
  originalStockedQuantity?: unknown;
}) {
  return productMatchesLowStockAlert({
    quantity: Number(p.quantity ?? 0),
    status: p.status as string | null | undefined,
    origin_type: (p.origin_type ?? p.originType) as string | null | undefined,
    original_stocked_quantity: Number(
      p.original_stocked_quantity ?? p.originalStockedQuantity ?? 0,
    ),
  });
}

export default function DashboardPage() {
  const [, navigate] = useLocation();
  const { user } = useAuth();
  const { t } = useLang();
  const { toast } = useToast();
  const { data: summary, isLoading: sumLoading } = useGetDashboardSummary({ query: { queryKey: getGetDashboardSummaryQueryKey() } });
  const { data: recentSales } = useGetRecentSales({ query: { queryKey: getGetRecentSalesQueryKey() } });
  const { data: pendingPayments } = useGetPendingPayments({ query: { queryKey: getGetPendingPaymentsQueryKey() } });
  const { data: alerts } = useGetInventoryAlerts({ query: { queryKey: getGetInventoryAlertsQueryKey() } });
  const inventoryAlerts = useMemo(
    () => (Array.isArray(alerts) ? alerts : []).filter(matchesLowStockAlert),
    [alerts],
  );

  const [showClock, setShowClock] = useState(false);
  const [clockDir, setClockDir] = useState<"in" | "out">("in");
  const [clockStep, setClockStep] = useState<"pin" | "time">("pin");
  const [pinDigits, setPinDigits] = useState<string>("");
  const [pinError, setPinError] = useState(false);
  const [liveTime, setLiveTime] = useState("");
  const [todayRecord, setTodayRecord] = useState<any>(null);
  const [clockSaving, setClockSaving] = useState(false);
  const [todayStats, setTodayStats] = useState<{ billsToday: number; amountToday: number; pendingAmount: number; teamToday: any[] } | null>(null);

  const isWorker = user?.role === "worker";
  const isManager = user?.role === "manager";

  const fetchToday = () => {
    if (!isWorker && !isManager) return;
    fetch("/api/attendance/today", { credentials: "include" })
      .then(r => r.ok ? r.json() : null)
      .then(d => setTodayRecord(d))
      .catch(() => {});
  };

  const fetchTodayStats = () => {
    if (!isManager) return;
    fetch("/api/dashboard/today-stats", { credentials: "include" })
      .then(r => r.ok ? r.json() : null)
      .then(d => setTodayStats(d))
      .catch(() => {});
  };

  useEffect(() => { fetchToday(); }, [isWorker, isManager]);
  useEffect(() => { fetchTodayStats(); }, [isManager]);

  useEffect(() => {
    if (!showClock || clockStep !== "time") return;
    setLiveTime(nowTimeStr());
    const id = setInterval(() => setLiveTime(nowTimeStr()), 1000);
    return () => clearInterval(id);
  }, [showClock, clockStep]);

  const nowTimeStr = () => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  };

  const openClock = (dir: "in" | "out") => {
    setClockDir(dir);
    setClockStep("pin");
    setPinDigits("");
    setPinError(false);
    setShowClock(true);
  };

  const handlePinDigit = (d: string) => {
    if (pinDigits.length >= 4) return;
    const next = pinDigits + d;
    setPinDigits(next);
    if (next.length === 4) {
      setClockStep("time");
    }
  };

  const handleClockConfirm = async () => {
    setClockSaving(true);
    try {
      const endpoint = clockDir === "in" ? "/api/attendance/clock-in" : "/api/attendance/clock-out";
      const res = await fetch(endpoint, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pinDigits, time: nowTimeStr() }),
      });
      if (res.status === 401) {
        setPinError(true);
        setPinDigits("");
        setClockStep("pin");
        setTimeout(() => setPinError(false), 1000);
        return;
      }
      if (!res.ok) throw new Error("Failed");
      toast({ title: clockDir === "in" ? `✅ ${t("clockIn")}!` : `👋 ${t("clockOut")}!`, description: nowTimeStr() });
      setShowClock(false);
      fetchToday();
    } catch {
      toast({ title: t("failed"), variant: "destructive" });
    } finally {
      setClockSaving(false);
    }
  };

  const formatTime12 = (t: string | null) => {
    if (!t) return null;
    const [h, m] = t.split(":");
    const hour = parseInt(h);
    return `${hour % 12 || 12}:${m} ${hour >= 12 ? "PM" : "AM"}`;
  };

  if (isWorker) {
    const hasClockedIn = !!todayRecord?.clock_in;
    const hasClockedOut = !!todayRecord?.clock_out;

    return (
      <div className={`mlj-page-canvas ${MOBILE_NAV_MIN_PADDING_CLASS}`}>
        <div className="px-5 pt-12 pb-6">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <div className="w-14 h-10 rounded-xl overflow-hidden border border-primary/30 shadow flex-shrink-0 bg-card/30 flex items-center justify-center p-0.5">
                <img src={logoUrl} alt="logo" className="w-full h-full object-contain" />
              </div>
              <div>
                <p className="text-muted-foreground text-xs">{t("welcome")}</p>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg font-bold text-foreground">{user?.name}</h1>
                  {isManager && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-400 border border-violet-500/30">
                      {t("managerBadge")}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="bg-card border border-border rounded-2xl p-4 mb-5">
            <div className="flex items-center gap-2 mb-3">
              <Clock size={16} className="text-primary" />
              <span className="text-sm font-semibold text-foreground">{t("todaysAttendance")}</span>
            </div>
            <div className="grid grid-cols-2 gap-2 mb-3">
              <div className={`rounded-xl p-3 text-center border ${hasClockedIn ? "bg-emerald-500/10 border-emerald-500/25" : "bg-secondary border-border"}`}>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground mb-0.5">{t("clockIn")}</p>
                <p className={`text-base font-bold ${hasClockedIn ? "text-emerald-400" : "text-muted-foreground"}`}>
                  {hasClockedIn ? formatTime12(todayRecord.clock_in) : "—"}
                </p>
              </div>
              <div className={`rounded-xl p-3 text-center border ${hasClockedOut ? "bg-rose-500/10 border-rose-500/25" : "bg-secondary border-border"}`}>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground mb-0.5">{t("clockOut")}</p>
                <p className={`text-base font-bold ${hasClockedOut ? "text-rose-400" : "text-muted-foreground"}`}>
                  {hasClockedOut ? formatTime12(todayRecord.clock_out) : "—"}
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => openClock("in")}
                className="flex-1 h-12 bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 active:scale-95 transition-all"
              >
                <Clock size={15} /> {hasClockedIn ? t("updateClockIn") : t("clockIn")}
              </button>
              <button
                onClick={() => openClock("out")}
                disabled={!hasClockedIn}
                className="flex-1 h-12 bg-rose-500/15 border border-rose-500/30 text-rose-400 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 active:scale-95 transition-all disabled:opacity-30"
              >
                <LogOut size={15} /> {hasClockedOut ? t("updateClockOut") : t("clockOut")}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4">
            {[
              { label: t("addProduct"), icon: Package, color: "bg-primary/20 border-primary/30", action: "/products/new" },
              { label: t("createBill"), icon: ShoppingBag, color: "bg-emerald-500/20 border-emerald-500/30", action: "/sales/new" },
              { label: t("viewProducts"), icon: Gem, color: "bg-blue-500/20 border-blue-500/30", action: "/products" },
              { label: t("customers"), icon: Users, color: "bg-purple-500/20 border-purple-500/30", action: "/customers" },
              ...(isManager ? [
                { label: t("staffAttendance"), icon: CalendarDays, color: "bg-primary/10 border-primary/20", action: "/attendance" },
                { label: t("barcodeManagement"), icon: ScanBarcode, color: "bg-amber-500/10 border-amber-500/20", action: "/barcodes" },
              ] : []),
            ].map((item, i) => (
              <motion.button
                key={item.label}
                custom={i}
                initial="hidden"
                animate="visible"
                variants={fadeIn}
                onClick={() => navigate(item.action)}
                className={`flex items-center gap-4 p-5 rounded-2xl border ${item.color} text-left active:scale-95 transition-all`}
              >
                <div className={`w-14 h-14 rounded-xl ${item.color} flex items-center justify-center`}>
                  <item.icon size={28} className="text-foreground" />
                </div>
                <span className="text-xl font-semibold text-foreground">{item.label}</span>
                <ChevronRight size={20} className="ml-auto text-muted-foreground" />
              </motion.button>
            ))}
          </div>
        </div>

        <AnimatePresence>
          {showClock && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/70 z-50 flex items-end"
              onClick={() => setShowClock(false)}
            >
              <motion.div
                initial={{ y: "100%" }}
                animate={{ y: 0 }}
                exit={{ y: "100%" }}
                transition={{ type: "spring", damping: 28, stiffness: 300 }}
                className="w-full bg-card rounded-t-3xl p-6"
                onClick={e => e.stopPropagation()}
              >
                {clockStep === "pin" ? (
                  <>
                    <p className="text-center text-lg font-bold text-foreground mb-1">
                      {clockDir === "in" ? t("clockIn") : t("clockOut")}
                    </p>
                    <p className="text-center text-sm text-muted-foreground mb-6">{t("enterPinConfirm")}</p>

                    <div className="flex justify-center gap-4 mb-8">
                      {[0, 1, 2, 3].map(i => (
                        <motion.div
                          key={i}
                          animate={pinError ? { x: [0, -8, 8, -8, 8, 0] } : {}}
                          transition={{ duration: 0.4 }}
                          className={`w-4 h-4 rounded-full border-2 transition-all ${pinDigits.length > i ? (pinError ? "bg-destructive border-destructive" : "bg-primary border-primary") : "border-muted-foreground"}`}
                        />
                      ))}
                    </div>

                    <div className="grid grid-cols-3 gap-3 max-w-xs mx-auto">
                      {["1","2","3","4","5","6","7","8","9"].map(d => (
                        <button
                          key={d}
                          onClick={() => handlePinDigit(d)}
                          className="h-16 rounded-2xl bg-secondary text-foreground text-2xl font-semibold active:scale-90 active:bg-primary/20 transition-all"
                        >
                          {d}
                        </button>
                      ))}
                      <button onClick={() => setShowClock(false)} className="h-16 rounded-2xl bg-secondary text-muted-foreground text-sm font-semibold active:scale-90 transition-all">
                        {t("cancel")}
                      </button>
                      <button
                        onClick={() => handlePinDigit("0")}
                        className="h-16 rounded-2xl bg-secondary text-foreground text-2xl font-semibold active:scale-90 active:bg-primary/20 transition-all"
                      >
                        0
                      </button>
                      <button
                        onClick={() => setPinDigits(p => p.slice(0, -1))}
                        className="h-16 rounded-2xl bg-secondary text-foreground flex items-center justify-center active:scale-90 transition-all"
                      >
                        <Delete size={20} />
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="text-center text-lg font-bold text-foreground mb-1">
                      {clockDir === "in" ? t("clockIn") : t("clockOut")}
                    </p>
                    <p className="text-center text-sm text-muted-foreground mb-6">{t("currentTimeCannotChange")}</p>

                    <div className="flex flex-col items-center mb-8">
                      <div className={`px-8 py-5 rounded-2xl border-2 ${clockDir === "in" ? "bg-emerald-500/10 border-emerald-500/30" : "bg-rose-500/10 border-rose-500/30"}`}>
                        <p className={`text-5xl font-bold tabular-nums tracking-tight ${clockDir === "in" ? "text-emerald-400" : "text-rose-400"}`}>
                          {liveTime || nowTimeStr()}
                        </p>
                      </div>
                      <p className="text-xs text-muted-foreground mt-2">🔒 {t("cannotBeChanged")}</p>
                    </div>

                    <button
                      onClick={handleClockConfirm}
                      disabled={clockSaving}
                      className={`w-full h-14 rounded-2xl text-white text-lg font-bold active:scale-95 transition-all disabled:opacity-50 ${clockDir === "in" ? "bg-emerald-500" : "bg-rose-500"}`}
                    >
                      {clockSaving ? t("saving") : clockDir === "in" ? `✅ ${t("clockIn")}` : `👋 ${t("clockOut")}`}
                    </button>
                    <button onClick={() => setClockStep("pin")} className="w-full h-11 mt-2 rounded-2xl bg-secondary text-muted-foreground font-medium">
                      {t("back")}
                    </button>
                  </>
                )}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  }

  if (isManager) {
    const hasClockedIn = !!todayRecord?.clock_in;
    const hasClockedOut = !!todayRecord?.clock_out;
    const pendingList = (pendingPayments as any[] ?? []).slice(0, 4);
    const recentList = (recentSales as any[] ?? []).slice(0, 4);
    const alertList = inventoryAlerts.slice(0, 3);

    return (
      <div className="mlj-page-canvas pb-28">
        <div className="px-5 pt-12 pb-6">

          {/* Header */}
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-3">
              <div className="w-14 h-10 rounded-xl overflow-hidden border border-violet-500/30 shadow flex-shrink-0 bg-card/30 flex items-center justify-center p-0.5">
                <img src={logoUrl} alt="logo" className="w-full h-full object-contain" />
              </div>
              <div>
                <p className="text-muted-foreground text-xs">{t("welcomeBack")}</p>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg font-bold text-foreground">{user?.name}</h1>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-400 border border-violet-500/30">{t("managerBadge")}</span>
                </div>
              </div>
            </div>
          </div>

          <motion.button
            custom={1}
            initial="hidden"
            animate="visible"
            variants={fadeIn}
            onClick={() => navigate("/sales/new")}
            className="w-full h-16 mlj-gold-cta rounded-2xl text-lg flex items-center justify-center gap-3 mb-4"
          >
            <ShoppingBag size={24} /> {t("createBill")}
          </motion.button>

          <motion.div custom={2} initial="hidden" animate="visible" variants={fadeIn}
            className="grid grid-cols-2 gap-3 mb-4">
            {[
              { label: t("sales"), icon: Receipt, color: "bg-card border-border hover:border-primary/35", action: "/sales" },
              { label: t("products"), icon: Gem, color: "bg-card border-border hover:border-primary/35", action: "/products" },
              { label: t("customers"), icon: Users, color: "bg-card border-border hover:border-primary/35", action: "/customers" },
              { label: t("barcodeManagement"), icon: ScanBarcode, color: "bg-card border-border hover:border-primary/35", action: "/barcodes" },
            ].map((item) => (
              <button key={item.label} onClick={() => navigate(item.action)}
                className={`flex items-center gap-3 p-4 rounded-2xl border ${item.color} active:scale-95 transition-all`}>
                <item.icon size={20} className="text-primary" />
                <span className="font-semibold text-sm text-foreground">{item.label}</span>
              </button>
            ))}
          </motion.div>

          {/* My attendance */}
          <motion.div custom={2} initial="hidden" animate="visible" variants={fadeIn}
            className="bg-card border border-border rounded-2xl p-4 mb-4">
            <div className="flex items-center gap-2 mb-3">
              <Clock size={15} className="text-violet-400" />
              <span className="text-sm font-semibold text-foreground">{t("myAttendance")}</span>
            </div>
            <div className="grid grid-cols-2 gap-2 mb-3">
              <div className={`rounded-xl p-3 text-center border ${hasClockedIn ? "bg-emerald-500/10 border-emerald-500/25" : "bg-secondary border-border"}`}>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground mb-0.5">{t("clockIn")}</p>
                <p className={`text-base font-bold ${hasClockedIn ? "text-emerald-400" : "text-muted-foreground"}`}>
                  {hasClockedIn ? formatTime12(todayRecord.clock_in) : "—"}
                </p>
              </div>
              <div className={`rounded-xl p-3 text-center border ${hasClockedOut ? "bg-rose-500/10 border-rose-500/25" : "bg-secondary border-border"}`}>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground mb-0.5">{t("clockOut")}</p>
                <p className={`text-base font-bold ${hasClockedOut ? "text-rose-400" : "text-muted-foreground"}`}>
                  {hasClockedOut ? formatTime12(todayRecord.clock_out) : "—"}
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <button onClick={() => openClock("in")}
                className="flex-1 h-11 bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 active:scale-95 transition-all">
                <Clock size={14} /> {hasClockedIn ? t("updateClockIn") : t("clockIn")}
              </button>
              <button onClick={() => openClock("out")} disabled={!hasClockedIn}
                className="flex-1 h-11 bg-rose-500/15 border border-rose-500/30 text-rose-400 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 active:scale-95 transition-all disabled:opacity-30">
                <LogOut size={14} /> {hasClockedOut ? t("updateClockOut") : t("clockOut")}
              </button>
            </div>
          </motion.div>

          {/* Staff on duty today */}
          {(todayStats?.teamToday?.length ?? 0) > 0 && (
            <motion.div custom={3} initial="hidden" animate="visible" variants={fadeIn}
              className="bg-card border border-border rounded-2xl p-4 mb-4">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <CalendarDays size={15} className="text-violet-400" />
                  <span className="text-sm font-semibold text-foreground">{t("staffToday")}</span>
                </div>
                <button onClick={() => navigate("/attendance")} className="text-xs text-primary">{t("viewAll")}</button>
              </div>
              <div className="flex flex-col gap-2">
                {todayStats!.teamToday.map((m: any, i: number) => (
                  <div key={i} className="flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center ${m.clock_in ? "bg-emerald-500/15" : "bg-secondary"}`}>
                      {m.clock_in ? <UserCheck size={14} className="text-emerald-400" /> : <UserX size={14} className="text-muted-foreground" />}
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-medium text-foreground leading-tight">{m.name}</p>
                      <p className="text-[11px] text-muted-foreground capitalize">{m.role}</p>
                    </div>
                    <div className="text-right">
                      {m.clock_in ? (
                        <p className="text-xs text-emerald-400 font-medium">{formatTime12(m.clock_in)}{m.clock_out ? ` → ${formatTime12(m.clock_out)}` : ` (${t("working")})`}</p>
                      ) : (
                        <p className="text-xs text-muted-foreground">{t("notIn")}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          )}

          {/* Pending payments */}
          {pendingList.length > 0 && (
            <motion.div custom={4} initial="hidden" animate="visible" variants={fadeIn} className="mb-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-foreground">{t("pendingPayments")}</h2>
                <button onClick={() => navigate("/sales")} className="text-primary text-xs">{t("seeAll")}</button>
              </div>
              <div className="flex flex-col gap-2">
                {pendingList.map((sale: any) => (
                  <button key={sale.id} onClick={() => navigate(`/sales/${sale.id}`)}
                    className="flex items-center gap-3 bg-card border border-border rounded-2xl p-3.5 text-left active:scale-95 transition-all hover:border-amber-500/40">
                    <div className="w-9 h-9 rounded-xl bg-amber-500/15 flex items-center justify-center flex-shrink-0">
                      <ShoppingBag size={16} className="text-amber-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-foreground text-sm truncate">{sale.customerName}</p>
                      <p className="text-xs text-muted-foreground truncate">{sale.items?.length ? sale.items.map((it: any) => it.productName).join(", ") : sale.productName}</p>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <p className="font-bold text-amber-400 text-sm">{formatAmount(sale.remainingAmount)}</p>
                      <p className="text-[10px] text-muted-foreground">{t("due")}</p>
                    </div>
                  </button>
                ))}
              </div>
            </motion.div>
          )}

          {/* Recent sales */}
          {recentList.length > 0 && (
            <motion.div custom={5} initial="hidden" animate="visible" variants={fadeIn} className="mb-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-foreground">{t("recentSales")}</h2>
                <button onClick={() => navigate("/sales")} className="text-primary text-xs">{t("seeAll")}</button>
              </div>
              <div className="flex flex-col gap-2">
                {recentList.map((sale: any) => (
                  <button key={sale.id} onClick={() => navigate(`/sales/${sale.id}`)}
                    className="flex items-center gap-3 bg-card border border-border rounded-2xl p-3.5 text-left active:scale-95 transition-all hover:border-primary/30">
                    <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center flex-shrink-0">
                      <ShoppingBag size={16} className="text-primary" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-foreground text-sm truncate">{sale.customerName}</p>
                      <p className="text-xs text-muted-foreground truncate">{sale.items?.length ? sale.items.map((it: any) => it.productName).join(", ") : sale.productName}</p>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <p className="font-bold text-foreground text-sm">{formatAmount(sale.totalAmount)}</p>
                      <p className={`text-[10px] font-medium ${STATUS_COLOR[saleStatusStyleKey(sale)]}`}>{t(saleStatusLabelKey(sale) as any)}</p>
                    </div>
                  </button>
                ))}
              </div>
            </motion.div>
          )}

          {/* Low stock alerts */}
          {alertList.length > 0 && (
            <motion.div custom={6} initial="hidden" animate="visible" variants={fadeIn} className="mb-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-foreground">{t("lowStock")}</h2>
                <button onClick={() => navigate("/products")} className="text-primary text-xs">{t("viewAll")}</button>
              </div>
              <div className="flex flex-col gap-2">
                {alertList.map((p: any) => (
                  <button key={p.id} onClick={() => navigate(`/products/${p.id}`)}
                    className="flex items-center gap-3 bg-card border border-amber-500/30 rounded-2xl p-3.5 text-left active:scale-95 transition-all">
                    <div className="w-9 h-9 rounded-xl bg-amber-500/15 flex items-center justify-center flex-shrink-0">
                      <AlertTriangle size={16} className="text-amber-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-foreground text-sm truncate">{p.name}</p>
                      <p className="text-xs text-muted-foreground">{p.category} · {p.purity}</p>
                    </div>
                    <p className="text-amber-400 font-bold text-sm flex-shrink-0">{p.quantity} {t("left")}</p>
                  </button>
                ))}
              </div>
            </motion.div>
          )}

          {/* Secondary links */}
          <motion.div custom={7} initial="hidden" animate="visible" variants={fadeIn}
            className="grid grid-cols-2 gap-3 mb-2">
            <button onClick={() => navigate("/attendance")}
              className="flex items-center gap-2 p-3.5 rounded-2xl bg-card border border-border text-left active:scale-95 transition-all">
              <CalendarDays size={16} className="text-muted-foreground" />
              <span className="text-sm font-medium text-foreground">{t("attendance")}</span>
              <ChevronRight size={14} className="ml-auto text-muted-foreground" />
            </button>
            <button onClick={() => navigate("/barcodes")}
              className="flex items-center gap-2 p-3.5 rounded-2xl bg-card border border-border text-left active:scale-95 transition-all">
              <ScanBarcode size={16} className="text-muted-foreground" />
              <span className="text-sm font-medium text-foreground">{t("barcodes")}</span>
              <ChevronRight size={14} className="ml-auto text-muted-foreground" />
            </button>
          </motion.div>

        </div>

        {/* Clock in/out bottom sheet */}
        <AnimatePresence>
          {showClock && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/70 z-50 flex items-end" onClick={() => setShowClock(false)}>
              <motion.div initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }}
                transition={{ type: "spring", damping: 28, stiffness: 300 }}
                className="w-full bg-card rounded-t-3xl p-6" onClick={e => e.stopPropagation()}>
                {clockStep === "pin" ? (
                  <>
                    <p className="text-center text-lg font-bold text-foreground mb-1">{clockDir === "in" ? t("clockIn") : t("clockOut")}</p>
                    <p className="text-center text-sm text-muted-foreground mb-6">{t("enterPinConfirm")}</p>
                    <div className="flex justify-center gap-4 mb-8">
                      {[0,1,2,3].map(i => (
                        <motion.div key={i} animate={pinError ? { x: [0,-8,8,-8,8,0] } : {}} transition={{ duration: 0.4 }}
                          className={`w-4 h-4 rounded-full border-2 transition-all ${pinDigits.length > i ? (pinError ? "bg-destructive border-destructive" : "bg-violet-400 border-violet-400") : "border-muted-foreground"}`} />
                      ))}
                    </div>
                    <div className="grid grid-cols-3 gap-3 max-w-xs mx-auto">
                      {["1","2","3","4","5","6","7","8","9"].map(d => (
                        <button key={d} onClick={() => handlePinDigit(d)}
                          className="h-16 rounded-2xl bg-secondary text-foreground text-2xl font-semibold active:scale-90 active:bg-violet-500/20 transition-all">{d}</button>
                      ))}
                      <button onClick={() => setShowClock(false)} className="h-16 rounded-2xl bg-secondary text-muted-foreground text-sm font-semibold active:scale-90 transition-all">{t("cancel")}</button>
                      <button onClick={() => handlePinDigit("0")} className="h-16 rounded-2xl bg-secondary text-foreground text-2xl font-semibold active:scale-90 active:bg-violet-500/20 transition-all">0</button>
                      <button onClick={() => setPinDigits(p => p.slice(0,-1))} className="h-16 rounded-2xl bg-secondary text-foreground flex items-center justify-center active:scale-90 transition-all"><Delete size={20} /></button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="text-center text-lg font-bold text-foreground mb-1">{clockDir === "in" ? t("clockIn") : t("clockOut")}</p>
                    <p className="text-center text-sm text-muted-foreground mb-6">{t("currentTimeCannotChange")}</p>
                    <div className="flex flex-col items-center mb-8">
                      <div className={`px-8 py-5 rounded-2xl border-2 ${clockDir === "in" ? "bg-emerald-500/10 border-emerald-500/30" : "bg-rose-500/10 border-rose-500/30"}`}>
                        <p className={`text-5xl font-bold tabular-nums tracking-tight ${clockDir === "in" ? "text-emerald-400" : "text-rose-400"}`}>{liveTime || nowTimeStr()}</p>
                      </div>
                      <p className="text-xs text-muted-foreground mt-2">🔒 {t("cannotBeChanged")}</p>
                    </div>
                    <button onClick={handleClockConfirm} disabled={clockSaving}
                      className={`w-full h-14 rounded-2xl text-white text-lg font-bold active:scale-95 transition-all disabled:opacity-50 ${clockDir === "in" ? "bg-emerald-500" : "bg-rose-500"}`}>
                      {clockSaving ? t("saving") : clockDir === "in" ? `✅ ${t("clockIn")}` : `👋 ${t("clockOut")}`}
                    </button>
                    <button onClick={() => setClockStep("pin")} className="w-full h-11 mt-2 rounded-2xl bg-secondary text-muted-foreground font-medium">{t("back")}</button>
                  </>
                )}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  }

  return (
    <div className="mlj-page-canvas pb-28">
      <div className="mlj-page-inner pb-4">
        <section className="mlj-dashboard-hero relative z-[1] p-5 md:p-6 mb-6">
          <div className="relative z-[1] flex items-center justify-between mb-5">
            <div className="flex items-center gap-3">
              <div className="w-20 h-14 rounded-2xl overflow-hidden border-2 border-primary/45 shadow-lg flex-shrink-0 ring-2 ring-primary/15 bg-card/20 flex items-center justify-center p-1">
                <img src={logoUrl} alt="logo" className="w-full h-full object-contain" />
              </div>
              <div>
                <p className="text-primary/90 text-xs font-medium tracking-wide uppercase mlj-display">{t("goodDay")}</p>
                <h1 className="text-xl md:text-2xl font-bold text-foreground mlj-display">{user?.name}</h1>
                <p className="text-[11px] text-muted-foreground mt-0.5 tracking-wide">Mavjibhai Laxmanbhai Jewellers</p>
              </div>
            </div>
          </div>

          <motion.button
            custom={0} initial="hidden" animate="visible" variants={fadeIn}
            onClick={() => navigate("/sales/new")}
            className="relative z-[1] w-full h-[4.25rem] mlj-gold-cta rounded-2xl text-lg flex items-center justify-center gap-3"
          >
            <ShoppingBag size={26} strokeWidth={2.25} /> {t("createBill")}
          </motion.button>
        </section>

        {sumLoading ? (
          <div className="grid grid-cols-2 gap-3 mb-6">
            {[0,1,2,3].map(i => <div key={i} className="h-24 rounded-2xl bg-card animate-pulse" />)}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 mb-6">
            {[
              { label: t("totalProducts"), value: summary?.totalProducts ?? 0, icon: Package, color: "text-primary", bg: "bg-primary/10" },
              { label: t("totalCustomers"), value: summary?.totalCustomers ?? 0, icon: Users, color: "text-blue-400", bg: "bg-blue-500/10" },
              { label: t("totalSales"), value: formatAmount(summary?.totalRevenue ?? 0), icon: TrendingUp, color: "text-emerald-400", bg: "bg-emerald-500/10" },
              { label: t("pendingAmount"), value: formatAmount(summary?.pendingAmount ?? 0), icon: AlertTriangle, color: "text-amber-400", bg: "bg-amber-500/10" },
            ].map((stat, i) => (
              <motion.div
                key={stat.label}
                custom={i}
                initial="hidden"
                animate="visible"
                variants={fadeIn}
                className="mlj-stat-card"
                data-testid={`stat-${stat.label.toLowerCase().replace(" ", "-")}`}
              >
                <div className={`w-10 h-10 ${stat.bg} rounded-xl flex items-center justify-center mb-3`}>
                  <stat.icon size={20} className={stat.color} />
                </div>
                <p className="text-xl font-bold text-foreground">{stat.value}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{stat.label}</p>
              </motion.div>
            ))}
          </div>
        )}

        <div className="mb-5 flex flex-col gap-2">
          <button
            onClick={() => navigate("/attendance")}
            className="w-full flex items-center gap-3 p-4 rounded-2xl bg-card border border-border hover:border-primary/40 hover:bg-primary/5 active:scale-95 transition-all"
          >
            <div className="w-10 h-10 rounded-xl bg-primary/15 flex items-center justify-center shrink-0">
              <CalendarDays size={20} className="text-primary" />
            </div>
            <div className="text-left flex-1">
              <p className="font-semibold text-foreground text-sm">{t("staffAttendance")}</p>
              <p className="text-xs text-muted-foreground">{t("staffAttendanceDesc")}</p>
            </div>
            <ChevronRight size={18} className="text-muted-foreground" />
          </button>
          <button
            onClick={() => navigate("/barcodes")}
            className="w-full flex items-center gap-3 p-4 rounded-2xl bg-card border border-border hover:border-primary/40 hover:bg-primary/5 active:scale-95 transition-all"
          >
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 flex items-center justify-center shrink-0">
              <ScanBarcode size={20} className="text-amber-500" />
            </div>
            <div className="text-left flex-1">
              <p className="font-semibold text-foreground text-sm">{t("barcodeManagement")}</p>
              <p className="text-xs text-muted-foreground">{t("barcodeManagementDesc")}</p>
            </div>
            <ChevronRight size={18} className="text-muted-foreground" />
          </button>
        </div>

        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-semibold text-foreground">{t("pendingPayments")}</h2>
          <button onClick={() => navigate("/sales")} className="text-primary text-sm">{t("seeAll")}</button>
        </div>
        <div className="flex flex-col gap-2 mb-6">
          {(pendingPayments?.slice(0, 3) ?? []).length === 0 ? (
            <div className="bg-card border border-border rounded-2xl p-6 text-center">
              <p className="text-muted-foreground text-sm">{t("noPendingPayments")}</p>
            </div>
          ) : (
            pendingPayments?.slice(0, 3).map((sale: any, i: number) => (
              <motion.button
                key={sale.id}
                custom={i + 4}
                initial="hidden"
                animate="visible"
                variants={fadeIn}
                onClick={() => navigate(`/sales/${sale.id}`)}
                data-testid={`pending-sale-${sale.id}`}
                className="flex items-center gap-3 bg-card border border-border rounded-2xl p-4 text-left active:scale-95 transition-all hover:border-primary/40 hover:bg-primary/5"
              >
                <div className="w-10 h-10 rounded-xl bg-amber-500/20 flex items-center justify-center">
                  <ShoppingBag size={18} className="text-amber-400" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-foreground truncate">{sale.customerName}</p>
                  <p className="text-xs text-muted-foreground truncate">{sale.items?.length ? sale.items.map((it: any) => it.productName).join(", ") : sale.productName}</p>
                </div>
                <div className="text-right">
                  <p className="font-bold text-amber-400">{formatAmount(sale.remainingAmount)}</p>
                  <p className="text-xs text-muted-foreground">{t("due")}</p>
                </div>
              </motion.button>
            ))
          )}
        </div>

        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-semibold text-foreground">{t("recentSales")}</h2>
          <button onClick={() => navigate("/sales")} className="text-primary text-sm">{t("seeAll")}</button>
        </div>
        <div className="flex flex-col gap-2 mb-6">
          {(recentSales?.slice(0, 4) ?? []).length === 0 ? (
            <div className="bg-card border border-border rounded-2xl p-6 text-center">
              <p className="text-muted-foreground text-sm">{t("noRecentSales")}</p>
            </div>
          ) : (
            recentSales?.slice(0, 4).map((sale: any, i: number) => (
              <motion.button
                key={sale.id}
                custom={i + 8}
                initial="hidden"
                animate="visible"
                variants={fadeIn}
                onClick={() => navigate(`/sales/${sale.id}`)}
                data-testid={`recent-sale-${sale.id}`}
                className="flex items-center gap-3 bg-card border border-border rounded-2xl p-4 text-left active:scale-95 transition-all hover:border-primary/40 hover:bg-primary/5"
              >
                <div className="w-10 h-10 rounded-xl bg-primary/15 flex items-center justify-center">
                  <ShoppingBag size={18} className="text-primary" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-foreground truncate">{sale.customerName}</p>
                  <p className="text-xs text-muted-foreground truncate">{sale.items?.length ? sale.items.map((it: any) => it.productName).join(", ") : sale.productName}</p>
                </div>
                <div className="text-right">
                  <p className="font-bold text-foreground">{formatAmount(sale.totalAmount)}</p>
                  <p className={`text-xs font-medium ${STATUS_COLOR[saleStatusStyleKey(sale)]}`}>{t(saleStatusLabelKey(sale) as any)}</p>
                </div>
              </motion.button>
            ))
          )}
        </div>

        {inventoryAlerts.length > 0 && (
          <>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-semibold text-foreground">{t("lowStock")}</h2>
              <button onClick={() => navigate("/products")} className="text-primary text-sm">{t("viewAll")}</button>
            </div>
            <div className="flex flex-col gap-2">
              {inventoryAlerts.slice(0, 3).map((p: any, i: number) => (
                <motion.button
                  key={p.id}
                  custom={i + 12}
                  initial="hidden"
                  animate="visible"
                  variants={fadeIn}
                  onClick={() => navigate(`/products/${p.id}`)}
                  data-testid={`alert-product-${p.id}`}
                  className="flex items-center gap-3 bg-card border border-amber-500/30 rounded-2xl p-4 text-left active:scale-95 transition-all hover:border-amber-500/60 hover:bg-amber-500/5"
                >
                  <div className="w-10 h-10 rounded-xl bg-amber-500/20 flex items-center justify-center">
                    <AlertTriangle size={18} className="text-amber-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-foreground truncate">{p.name}</p>
                    <p className="text-xs text-muted-foreground">{p.category} · {p.purity}</p>
                  </div>
                  <p className="text-amber-400 font-bold">{p.quantity} {t("left")}</p>
                </motion.button>
              ))}
            </div>
          </>
        )}
      </div>

    </div>
  );
}
