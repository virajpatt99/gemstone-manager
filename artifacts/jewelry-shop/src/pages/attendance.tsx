import { useState } from "react";
import { useLocation } from "wouter";
import { motion } from "framer-motion";
import { ArrowLeft, Clock, Users, ChevronLeft, ChevronRight } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLang } from "@/contexts/LangContext";
import { useToast } from "@/hooks/use-toast";
import { addDaysYmd, shopLocalYmd } from "@/lib/shopLocalDate";

function formatTime(t: string | null) {
  if (!t) return "—";
  const [h, m] = t.split(":");
  const hour = parseInt(h);
  const ampm = hour >= 12 ? "PM" : "AM";
  const h12 = hour % 12 || 12;
  return `${h12}:${m} ${ampm}`;
}

function calcHours(clockIn: string | null, clockOut: string | null) {
  if (!clockIn || !clockOut) return null;
  const [h1, m1] = clockIn.split(":").map(Number);
  const [h2, m2] = clockOut.split(":").map(Number);
  const mins = h2 * 60 + m2 - (h1 * 60 + m1);
  if (mins <= 0) return null;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}

function formatDate(d: string) {
  const date = new Date(d + "T12:00:00");
  return date.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

type RosterRow = {
  userId: number;
  workerName: string;
  role: string;
  date: string;
  recordId: number | null;
  clockIn: string | null;
  clockOut: string | null;
  markStatus: string | null;
  recorded: boolean;
};

type AttendancePayload = {
  date: string;
  shopToday: string;
  roster: RosterRow[];
};

export default function AttendancePage() {
  const [, navigate] = useLocation();
  const { t } = useLang();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [filterDate, setFilterDate] = useState(() => shopLocalYmd());

  const { data, isLoading } = useQuery<AttendancePayload>({
    queryKey: ["attendance", filterDate],
    queryFn: async () => {
      const r = await fetch(`/api/attendance?date=${filterDate}`, { credentials: "include" });
      if (!r.ok) throw new Error("Failed");
      return r.json();
    },
  });

  const markMutation = useMutation({
    mutationFn: async (payload: { userId: number; markStatus: "present" | "absent" }) => {
      const r = await fetch("/api/attendance/mark", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: payload.userId, date: filterDate, markStatus: payload.markStatus }),
      });
      if (!r.ok) {
        const err = await r.json().catch(() => ({}));
        throw new Error(err.error || "Failed to mark attendance");
      }
      return r.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["attendance", filterDate] });
    },
    onError: (err: Error) => {
      toast({ title: t("failed"), description: err.message, variant: "destructive" });
    },
  });

  const shopToday = data?.shopToday ?? shopLocalYmd();
  const isToday = filterDate === shopToday;
  const canGoNext = filterDate < shopToday;
  const roster = data?.roster ?? [];

  return (
    <div className="mlj-page-canvas">
      <div className="sticky top-0 z-40 bg-card/95 backdrop-blur-sm border-b border-border px-4 pt-4 pb-3 md:px-8">
        <div className="flex items-center gap-3 mb-1">
          <button
            onClick={() => navigate("/")}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-secondary border border-border active:scale-95 transition-all"
          >
            <ArrowLeft size={18} className="text-foreground" />
            <span className="text-sm font-medium">{t("back")}</span>
          </button>
          <div>
            <h1 className="text-xl font-bold text-foreground flex items-center gap-2">
              <Clock size={20} className="text-primary" /> {t("attendance")}
            </h1>
          </div>
        </div>
      </div>

      <div className="px-4 pt-4 flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFilterDate((d) => addDaysYmd(d, -1))}
            className="w-10 h-10 rounded-xl bg-card border border-border flex items-center justify-center active:scale-95 transition-all"
            aria-label="Previous day"
          >
            <ChevronLeft size={18} className="text-foreground" />
          </button>
          <div className="flex-1 text-center">
            <p className="text-sm font-bold text-foreground">{isToday ? t("today") : formatDate(filterDate)}</p>
            <p className="text-xs text-muted-foreground">{filterDate}</p>
          </div>
          <button
            type="button"
            onClick={() => setFilterDate((d) => addDaysYmd(d, 1))}
            disabled={!canGoNext}
            className="w-10 h-10 rounded-xl bg-card border border-border flex items-center justify-center active:scale-95 transition-all disabled:opacity-30"
            aria-label="Next day"
          >
            <ChevronRight size={18} className="text-foreground" />
          </button>
        </div>

        {isLoading ? (
          <div className="flex flex-col gap-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-20 rounded-2xl bg-card animate-pulse" />
            ))}
          </div>
        ) : roster.length === 0 ? (
          <div className="bg-card border border-border rounded-2xl p-10 text-center">
            <Users size={32} className="text-muted-foreground mx-auto mb-3" />
            <p className="text-foreground font-semibold">{t("noAttendanceRecords")}</p>
            <p className="text-sm text-muted-foreground mt-1">{t("noWorkersToday")}</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {roster.map((rec, i) => {
              const hours = calcHours(rec.clockIn, rec.clockOut);
              const hasBoth = Boolean(rec.clockIn && rec.clockOut);
              const statusLabel =
                rec.markStatus === "absent"
                  ? t("absent")
                  : hasBoth
                    ? t("done")
                    : rec.clockIn
                      ? t("working")
                      : rec.markStatus === "present"
                        ? t("present")
                        : t("absent");
              const statusClass =
                rec.markStatus === "absent"
                  ? "bg-rose-500/15 text-rose-400"
                  : hasBoth
                    ? "bg-emerald-500/15 text-emerald-400"
                    : rec.clockIn || rec.markStatus === "present"
                      ? "bg-blue-500/15 text-blue-400"
                      : "bg-muted text-muted-foreground";

              return (
                <motion.div
                  key={rec.userId}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.03 }}
                  className="bg-card border border-border rounded-2xl p-4"
                >
                  <div className="flex items-center gap-3 mb-3">
                    <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center shrink-0">
                      <span className="text-primary font-bold">{rec.workerName?.[0] ?? "?"}</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-foreground truncate">{rec.workerName}</p>
                      <p className="text-[10px] text-muted-foreground">
                        {rec.recorded ? t("recorded") : t("notRecorded")}
                        {hours ? ` · ${hours} ${t("workedHours")}` : ""}
                      </p>
                    </div>
                    <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${statusClass}`}>
                      {statusLabel}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 mb-3">
                    <div className="bg-emerald-500/8 border border-emerald-500/20 rounded-xl p-3 text-center">
                      <p className="text-[10px] font-semibold text-emerald-400 uppercase tracking-wide mb-1">
                        {t("clockIn")}
                      </p>
                      <p className="text-base font-bold text-foreground">{formatTime(rec.clockIn)}</p>
                    </div>
                    <div className="bg-rose-500/8 border border-rose-500/20 rounded-xl p-3 text-center">
                      <p className="text-[10px] font-semibold text-rose-400 uppercase tracking-wide mb-1">
                        {t("clockOut")}
                      </p>
                      <p className="text-base font-bold text-foreground">{formatTime(rec.clockOut)}</p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={markMutation.isPending}
                      onClick={() => markMutation.mutate({ userId: rec.userId, markStatus: "present" })}
                      className={`flex-1 text-xs font-semibold py-2 rounded-xl border active:scale-[0.98] ${
                        rec.markStatus === "present"
                          ? "bg-emerald-500/20 border-emerald-500/40 text-emerald-300"
                          : "bg-secondary border-border text-foreground"
                      }`}
                    >
                      {t("present")}
                    </button>
                    <button
                      type="button"
                      disabled={markMutation.isPending}
                      onClick={() => markMutation.mutate({ userId: rec.userId, markStatus: "absent" })}
                      className={`flex-1 text-xs font-semibold py-2 rounded-xl border active:scale-[0.98] ${
                        rec.markStatus === "absent"
                          ? "bg-rose-500/20 border-rose-500/40 text-rose-300"
                          : "bg-secondary border-border text-foreground"
                      }`}
                    >
                      {t("absent")}
                    </button>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
