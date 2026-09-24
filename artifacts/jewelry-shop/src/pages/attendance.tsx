import { useState } from "react";
import { useLocation } from "wouter";
import { motion } from "framer-motion";
import { ArrowLeft, Clock, Users, ChevronLeft, ChevronRight } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useLang } from "@/contexts/LangContext";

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
  const mins = (h2 * 60 + m2) - (h1 * 60 + m1);
  if (mins <= 0) return null;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}

function formatDate(d: string) {
  const date = new Date(d + "T00:00:00");
  return date.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

function todayStr() {
  return new Date().toISOString().split("T")[0];
}

function addDays(d: string, n: number) {
  const date = new Date(d + "T00:00:00");
  date.setDate(date.getDate() + n);
  return date.toISOString().split("T")[0];
}

export default function AttendancePage() {
  const [, navigate] = useLocation();
  const { t } = useLang();
  const [filterDate, setFilterDate] = useState(todayStr());

  const { data: records = [], isLoading } = useQuery<any[]>({
    queryKey: ["attendance", filterDate],
    queryFn: async () => {
      const r = await fetch(`/api/attendance?date=${filterDate}`, { credentials: "include" });
      if (!r.ok) throw new Error("Failed");
      return r.json();
    },
  });

  const isToday = filterDate === todayStr();

  return (
    <div className="min-h-screen bg-background pb-28">
      <div className="sticky top-0 z-40 bg-card/95 backdrop-blur-sm border-b border-border px-4 pt-4 pb-3">
        <div className="flex items-center gap-3 mb-1">
          <button onClick={() => navigate("/")} className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-secondary border border-border active:scale-95 transition-all">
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
            onClick={() => setFilterDate(d => addDays(d, -1))}
            className="w-10 h-10 rounded-xl bg-card border border-border flex items-center justify-center active:scale-95 transition-all"
          >
            <ChevronLeft size={18} className="text-foreground" />
          </button>
          <div className="flex-1 text-center">
            <p className="text-sm font-bold text-foreground">{isToday ? t("today") : formatDate(filterDate)}</p>
            <p className="text-xs text-muted-foreground">{filterDate}</p>
          </div>
          <button
            onClick={() => setFilterDate(d => addDays(d, 1))}
            disabled={isToday}
            className="w-10 h-10 rounded-xl bg-card border border-border flex items-center justify-center active:scale-95 transition-all disabled:opacity-30"
          >
            <ChevronRight size={18} className="text-foreground" />
          </button>
        </div>

        {isLoading ? (
          <div className="flex flex-col gap-3">
            {[0, 1, 2].map(i => <div key={i} className="h-20 rounded-2xl bg-card animate-pulse" />)}
          </div>
        ) : records.length === 0 ? (
          <div className="bg-card border border-border rounded-2xl p-10 text-center">
            <Users size={32} className="text-muted-foreground mx-auto mb-3" />
            <p className="text-foreground font-semibold">{t("noAttendanceRecords")}</p>
            <p className="text-sm text-muted-foreground mt-1">{t("noWorkersToday")}</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {records.map((rec: any, i: number) => {
              const hours = calcHours(rec.clock_in, rec.clock_out);
              const hasBoth = rec.clock_in && rec.clock_out;
              return (
                <motion.div
                  key={rec.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.05 }}
                  className="bg-card border border-border rounded-2xl p-4"
                >
                  <div className="flex items-center gap-3 mb-3">
                    <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center shrink-0">
                      <span className="text-primary font-bold">{rec.worker_name[0]}</span>
                    </div>
                    <div className="flex-1">
                      <p className="font-semibold text-foreground">{rec.worker_name}</p>
                      {hours && (
                        <p className="text-xs text-emerald-400 font-medium">{hours} {t("workedHours")}</p>
                      )}
                    </div>
                    <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${hasBoth ? "bg-emerald-500/15 text-emerald-400" : rec.clock_out ? "bg-amber-500/15 text-amber-400" : "bg-blue-500/15 text-blue-400"}`}>
                      {hasBoth ? t("done") : rec.clock_in ? t("working") : t("absent")}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="bg-emerald-500/8 border border-emerald-500/20 rounded-xl p-3 text-center">
                      <p className="text-[10px] font-semibold text-emerald-400 uppercase tracking-wide mb-1">{t("clockIn")}</p>
                      <p className="text-base font-bold text-foreground">{formatTime(rec.clock_in)}</p>
                    </div>
                    <div className="bg-rose-500/8 border border-rose-500/20 rounded-xl p-3 text-center">
                      <p className="text-[10px] font-semibold text-rose-400 uppercase tracking-wide mb-1">{t("clockOut")}</p>
                      <p className="text-base font-bold text-foreground">{formatTime(rec.clock_out)}</p>
                    </div>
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
