import { useState, useRef } from "react";
import { useLocation } from "wouter";
import { ArrowLeft, FileSpreadsheet, Loader2, CheckCircle, AlertCircle, Info, ShoppingBag, Package } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useLang } from "@/contexts/LangContext";
import { MOBILE_NAV_MIN_PADDING_CLASS } from "@/lib/layoutConstants";

type ImportState = "idle" | "uploading" | "done" | "error";

export default function ImportBillsPage() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const { t } = useLang();

  const excelInputRef = useRef<HTMLInputElement>(null);

  const [billType, setBillType] = useState<"sales" | "purchase">(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      return params.get("type") === "purchase" ? "purchase" : "sales";
    }
    return "sales";
  });

  const [excelFile, setExcelFile] = useState<File | null>(null);
  const [yearHint, setYearHint] = useState("");
  const [state, setState] = useState<ImportState>("idle");
  const [importResult, setImportResult] = useState<{ imported: number; sheets: number } | null>(null);
  const [errorMsg, setErrorMsg] = useState("");

  const isSales = billType === "sales";
  const accentBg = isSales ? "bg-amber-500" : "bg-violet-500";

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (selected) {
      setExcelFile(selected);
      setState("idle");
      setImportResult(null);
      setErrorMsg("");
    }
  };

  const handleImport = async () => {
    if (!excelFile) return;
    setState("uploading");
    setErrorMsg("");
    try {
      const formData = new FormData();
      formData.append("file", excelFile);
      if (yearHint) formData.append("year", yearHint);
      formData.append("billType", billType);
      const res = await fetch("/api/bills/import", {
        method: "POST",
        credentials: "include",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? t("failed"));
        setState("error");
        return;
      }
      setImportResult({ imported: data.imported, sheets: data.sheets });
      setState("done");
      toast({ title: `${t("importSuccess")}: ${data.imported} · ${data.sheets}` });
    } catch {
      setErrorMsg(t("loadFailed"));
      setState("error");
    }
  };

  return (
    <div className={`min-h-screen bg-background ${MOBILE_NAV_MIN_PADDING_CLASS}`}>
      <div className="sticky top-0 z-40 bg-card/95 backdrop-blur-sm border-b border-border px-4 py-3 flex items-center gap-3">
        <button
          onClick={() => navigate("/bills")}
          className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary px-2 py-1.5 rounded-lg hover:bg-primary/10 transition-colors"
        >
          <ArrowLeft size={16} />{t("back")}
        </button>
        <h1 className="text-lg font-bold text-foreground">{t("importExcel")}</h1>
      </div>

      <div className="px-4 pt-5 max-w-lg mx-auto space-y-4">

        {/* Bill Type Selector */}
        <div className="bg-card border border-border rounded-2xl p-1 flex gap-1">
          <button
            onClick={() => setBillType("sales")}
            className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-semibold transition-all ${billType === "sales" ? "bg-amber-500 text-white shadow-sm" : "text-muted-foreground hover:text-amber-500"}`}
          >
            <ShoppingBag size={16} />
            {t("salesBills")}
          </button>
          <button
            onClick={() => setBillType("purchase")}
            className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-semibold transition-all ${billType === "purchase" ? "bg-violet-500 text-white shadow-sm" : "text-muted-foreground hover:text-violet-500"}`}
          >
            <Package size={16} />
            {t("purchaseBills")}
          </button>
        </div>

        <div className="bg-primary/5 border border-primary/20 rounded-2xl p-4 flex gap-3">
          <Info size={18} className="text-primary shrink-0 mt-0.5" />
          <div className="text-sm text-muted-foreground space-y-1">
            <p className="font-medium text-foreground">{t("importDesc")}</p>
            <p>• {t("selectFile")} (.xlsx, .xls)</p>
            <p>• {t("customerName")}, {t("billNumber")}, {t("date")}, {t("mobile")}, {t("city")}, {t("item")}, {t("amount")}</p>
            <p>• 50 MB</p>
          </div>
        </div>

        <button
          onClick={() => excelInputRef.current?.click()}
          className={`w-full border-2 border-dashed rounded-2xl p-8 flex flex-col items-center gap-3 transition-all active:scale-95 ${excelFile ? "border-primary/50 bg-primary/5" : "border-border hover:border-primary/40 hover:bg-primary/5"}`}
        >
          <div className="w-16 h-16 rounded-full bg-green-500/15 flex items-center justify-center">
            <FileSpreadsheet size={28} className="text-green-500" />
          </div>
          {excelFile ? (
            <div className="text-center">
              <p className="font-semibold text-foreground">{excelFile.name}</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {(excelFile.size / 1024).toFixed(0)} KB — {t("edit")}
              </p>
            </div>
          ) : (
            <div className="text-center">
              <p className="font-semibold text-foreground">{t("selectFile")}</p>
              <p className="text-xs text-muted-foreground mt-0.5">.xlsx or .xls</p>
            </div>
          )}
        </button>
        <input
          ref={excelInputRef}
          type="file"
          accept=".xlsx,.xls"
          className="hidden"
          onChange={handleFileSelect}
        />

        <div className="bg-card border border-border rounded-2xl p-4">
          <label className="text-sm text-muted-foreground mb-2 block">
            {t("year")}
          </label>
          <input
            type="number"
            value={yearHint}
            onChange={(e) => setYearHint(e.target.value)}
            placeholder="e.g. 2019"
            min="1990"
            max="2099"
            className="w-full bg-background border border-border rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-primary"
          />
        </div>

        {state === "done" && importResult && (
          <div className="bg-green-500/10 border border-green-500/30 rounded-2xl p-4 flex items-center gap-3">
            <CheckCircle size={24} className="text-green-500 shrink-0" />
            <div>
              <p className="font-semibold text-green-500">{t("importSuccess")}</p>
              <p className="text-sm text-muted-foreground">
                {importResult.imported} · {importResult.sheets} → {isSales ? t("salesBills") : t("purchaseBills")}
              </p>
            </div>
          </div>
        )}

        {state === "error" && (
          <div className="bg-destructive/10 border border-destructive/30 rounded-2xl p-4 flex items-center gap-3">
            <AlertCircle size={24} className="text-destructive shrink-0" />
            <p className="text-sm text-destructive">{errorMsg}</p>
          </div>
        )}

        <button
          onClick={handleImport}
          disabled={!excelFile || state === "uploading"}
          className={`w-full text-white rounded-xl py-4 text-base font-bold disabled:opacity-50 flex items-center justify-center gap-2 active:scale-95 ${accentBg}`}
        >
          {state === "uploading"
            ? <><Loader2 size={18} className="animate-spin" />{t("importing")}</>
            : <><FileSpreadsheet size={18} />{t("importExcel")}</>
          }
        </button>

        {state === "done" && (
          <button
            onClick={() => navigate("/bills")}
            className="w-full border border-primary text-primary rounded-xl py-3 text-sm font-semibold hover:bg-primary/10"
          >
            {t("viewImportedBills")} →
          </button>
        )}
      </div>
    </div>
  );
}
