import { useRef, useState } from "react";
import { useLocation } from "wouter";
import { ArrowLeft, FolderOpen, FileText, CheckCircle, AlertCircle, Loader2, X, Upload, FileSpreadsheet, Link, ShoppingBag, Package } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useLang } from "@/contexts/LangContext";

interface FileProg {
  file: File;
  status: "pending" | "uploading" | "done" | "error";
  error?: string;
  matched?: boolean;
  matchedName?: string;
}

function isPdf(file: File) {
  return file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
}

export default function NewBillPage() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const { t } = useLang();

  const folderRef = useRef<HTMLInputElement>(null);
  const filesRef = useRef<HTMLInputElement>(null);

  const [billType, setBillType] = useState<"sales" | "purchase">(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      return params.get("type") === "purchase" ? "purchase" : "sales";
    }
    return "sales";
  });
  const [metalType, setMetalType] = useState<"gold" | "silver">("gold");

  const [files, setFiles] = useState<FileProg[]>([]);
  const [uploading, setUploading] = useState(false);
  const [done, setDone] = useState(false);
  const [merging, setMerging] = useState(false);
  const [mergeResult, setMergeResult] = useState<{ linked: number; skipped: number } | null>(null);

  const isSales = billType === "sales";
  const accentClass = isSales ? "text-amber-500" : "text-violet-500";
  const accentBg = isSales ? "bg-amber-500" : "bg-violet-500";
  const accentBgLight = isSales ? "bg-amber-500/15" : "bg-violet-500/15";
  const accentBorder = isSales ? "border-amber-500/40" : "border-violet-500/40";

  const addFiles = (incoming: FileList | null) => {
    if (!incoming) return;
    const pdfs = Array.from(incoming).filter(isPdf);
    if (!pdfs.length) {
      toast({ title: "No PDF files found", description: "Only PDF files are supported.", variant: "destructive" });
      return;
    }
    setFiles((prev) => {
      const existing = new Set(prev.map((f) => f.file.name + f.file.size));
      const next = pdfs
        .filter((f) => !existing.has(f.name + f.size))
        .map((f) => ({ file: f, status: "pending" as const }));
      return [...prev, ...next];
    });
    setDone(false);
  };

  const remove = (i: number) => setFiles((p) => p.filter((_, idx) => idx !== i));

  const reset = () => {
    setFiles([]);
    setDone(false);
    if (folderRef.current) folderRef.current.value = "";
    if (filesRef.current) filesRef.current.value = "";
  };

  const uploadAll = async () => {
    if (!files.length || uploading) return;
    setUploading(true);
    setDone(false);
    setMergeResult(null);

    const updated = [...files];
    for (let i = 0; i < updated.length; i++) {
      if (updated[i].status === "done") continue;
      updated[i] = { ...updated[i], status: "uploading" };
      setFiles([...updated]);

      try {
        const fd = new FormData();
        fd.append("file", updated[i].file);
        fd.append("billType", billType);
        fd.append("metalType", metalType);
        const res = await fetch("/api/bills/upload-and-match", {
          method: "POST",
          credentials: "include",
          body: fd,
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error ?? `Upload failed (${res.status})`);
        }
        const { matched, bill } = await res.json();
        updated[i] = { ...updated[i], status: "done", matched, matchedName: bill?.customerName };
      } catch (e: any) {
        updated[i] = { ...updated[i], status: "error", error: e.message };
      }
      setFiles([...updated]);
    }

    setUploading(false);

    const anyUnmatched = updated.some((f) => f.status === "done" && !f.matched);
    if (anyUnmatched) {
      setMerging(true);
      try {
        const res = await fetch("/api/bills/rematch", { method: "POST", credentials: "include" });
        if (res.ok) {
          const data = await res.json();
          setMergeResult(data);
          if (data.linked > 0) {
            updated.forEach((f, i) => {
              if (f.status === "done" && !f.matched) updated[i] = { ...f, matched: true };
            });
            setFiles([...updated]);
          }
        }
      } catch {} finally {
        setMerging(false);
      }
    }

    setDone(true);
    const doneCount = updated.filter((f) => f.status === "done").length;
    const matchedDirect = updated.filter((f) => f.status === "done" && f.matched).length;
    const errCount = updated.filter((f) => f.status === "error").length;
    toast({
      title: `${doneCount} of ${updated.length} bills saved`,
      description: matchedDirect > 0
        ? `${matchedDirect} merged with Excel records${errCount ? ` · ${errCount} failed` : ""}`
        : errCount ? `${errCount} failed` : "Saved — import your Excel file to merge data",
    });
  };

  const doneCount = files.filter((f) => f.status === "done").length;
  const matchedCount = files.filter((f) => f.status === "done" && f.matched).length;
  const pendingCount = files.filter((f) => f.status === "pending").length;
  const errorCount = files.filter((f) => f.status === "error").length;

  return (
    <div className="min-h-screen bg-background pb-12">
      <div className="sticky top-0 z-40 bg-card/95 backdrop-blur-sm border-b border-border px-4 py-3 flex items-center gap-3">
        <button
          onClick={() => navigate("/bills")}
          className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary transition-colors px-2 py-1.5 rounded-lg hover:bg-primary/10"
        >
          <ArrowLeft size={16} />
          {t("back")}
        </button>
        <h1 className="text-lg font-bold text-foreground">{t("uploadBills")}</h1>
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

        {/* Metal Type */}
        <div className="bg-card border border-border rounded-2xl p-1 flex gap-1">
          <button
            onClick={() => setMetalType("gold")}
            className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition-all ${metalType === "gold" ? "bg-yellow-500 text-white shadow-sm" : "text-muted-foreground hover:text-yellow-500"}`}
          >
            🥇 Gold
          </button>
          <button
            onClick={() => setMetalType("silver")}
            className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition-all ${metalType === "silver" ? "bg-slate-400 text-white shadow-sm" : "text-muted-foreground hover:text-slate-400"}`}
          >
            ⚪ Silver
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={() => folderRef.current?.click()}
            className={`border-2 border-dashed rounded-2xl p-5 flex flex-col items-center gap-3 hover:bg-primary/5 active:scale-95 transition-all ${accentBorder} hover:border-opacity-100`}
          >
            <div className={`w-14 h-14 rounded-full flex items-center justify-center ${accentBgLight}`}>
              <FolderOpen size={28} className={accentClass} />
            </div>
            <div className="text-center">
              <p className="text-sm font-bold text-foreground">{t("selectFolder")}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{t("folderUploadDesc")}</p>
            </div>
          </button>

          <button
            onClick={() => filesRef.current?.click()}
            className="border-2 border-dashed border-border rounded-2xl p-5 flex flex-col items-center gap-3 hover:border-primary/50 hover:bg-primary/5 active:scale-95 transition-all"
          >
            <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center">
              <FileText size={28} className="text-muted-foreground" />
            </div>
            <div className="text-center">
              <p className="text-sm font-bold text-foreground">{t("selectPdfs")}</p>
              <p className="text-xs text-muted-foreground mt-0.5">PDF</p>
            </div>
          </button>
        </div>

        <input ref={folderRef} type="file" multiple accept=".pdf,application/pdf" className="hidden"
          // @ts-ignore
          webkitdirectory=""
          onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
        <input ref={filesRef} type="file" multiple accept=".pdf,application/pdf" className="hidden"
          onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />

        {files.length > 0 && (
          <div className="bg-card border border-border rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-border flex items-center justify-between">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-sm font-semibold text-foreground">{files.length} PDF{files.length !== 1 ? "s" : ""}</p>
                {matchedCount > 0 && (
                  <span className="text-xs bg-green-500/15 text-green-500 px-2 py-0.5 rounded-full font-medium flex items-center gap-1">
                    <Link size={9} />{matchedCount} linked
                  </span>
                )}
                {doneCount - matchedCount > 0 && (
                  <span className="text-xs bg-blue-500/15 text-blue-400 px-2 py-0.5 rounded-full font-medium">{doneCount - matchedCount} new</span>
                )}
                {errorCount > 0 && (
                  <span className="text-xs bg-destructive/15 text-destructive px-2 py-0.5 rounded-full font-medium">{errorCount} failed</span>
                )}
              </div>
              {!uploading && (
                <button onClick={reset} className="text-xs text-destructive font-medium">{t("clearAll")}</button>
              )}
            </div>

            <div className="max-h-72 overflow-y-auto divide-y divide-border">
              {files.map((fp, i) => (
                <div key={i} className="flex items-center gap-3 px-4 py-2.5">
                  <FileText size={16} className="text-red-400 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-foreground truncate">{fp.file.name}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {fp.file.size > 1024 * 1024
                        ? `${(fp.file.size / 1024 / 1024).toFixed(1)} MB`
                        : `${(fp.file.size / 1024).toFixed(0)} KB`}
                      {fp.status === "done" && fp.matched && <span className="text-green-500 ml-1">— Linked to {fp.matchedName}</span>}
                      {fp.status === "done" && !fp.matched && <span className="text-blue-400 ml-1">— New record created</span>}
                      {fp.error && <span className="text-destructive ml-1">— {fp.error}</span>}
                    </p>
                  </div>
                  <div className="shrink-0 w-5 flex justify-center">
                    {fp.status === "pending" && !uploading && (
                      <button onClick={() => remove(i)} className="text-muted-foreground hover:text-destructive transition-colors">
                        <X size={14} />
                      </button>
                    )}
                    {fp.status === "uploading" && <Loader2 size={14} className="animate-spin text-primary" />}
                    {fp.status === "done" && fp.matched && <CheckCircle size={14} className="text-green-500" />}
                    {fp.status === "done" && !fp.matched && <CheckCircle size={14} className="text-blue-400" />}
                    {fp.status === "error" && <AlertCircle size={14} className="text-destructive" />}
                  </div>
                </div>
              ))}
            </div>

            {done && (
              <div className={`px-4 py-2.5 border-t flex items-center gap-2 ${errorCount === 0 ? "bg-green-500/5 border-green-500/20" : "bg-amber-500/5 border-amber-500/20"}`}>
                <CheckCircle size={14} className={errorCount === 0 ? "text-green-500 shrink-0" : "text-amber-500 shrink-0"} />
                <p className={`text-xs font-medium ${errorCount === 0 ? "text-green-500" : "text-amber-500"}`}>
                  {matchedCount > 0 && `${matchedCount} linked to Excel records · `}
                  {doneCount - matchedCount > 0 && `${doneCount - matchedCount} new · `}
                  {errorCount > 0 ? `${errorCount} failed` : t("allFilesUploaded")}
                </p>
              </div>
            )}
          </div>
        )}

        {files.length > 0 && !done && (
          <button
            onClick={uploadAll}
            disabled={uploading || merging || pendingCount + errorCount === 0}
            className={`w-full text-white rounded-2xl py-4 text-base font-bold disabled:opacity-50 flex items-center justify-center gap-2 active:scale-95 transition-all ${accentBg}`}
          >
            {merging
              ? <><Loader2 size={18} className="animate-spin" />{t("importing")}…</>
              : uploading
              ? <><Loader2 size={18} className="animate-spin" />{t("uploading")} {doneCount}/{files.length}</>
              : <><Upload size={18} />{t("upload")} {pendingCount + errorCount} PDF{(pendingCount + errorCount) !== 1 ? "s" : ""}</>
            }
          </button>
        )}

        {done && (
          <button
            onClick={() => navigate("/bills")}
            className="w-full border border-primary text-primary rounded-2xl py-4 text-base font-semibold hover:bg-primary/10 transition-colors"
          >
            {t("viewAllBills")} →
          </button>
        )}

        {files.length === 0 && (
          <div className="bg-primary/5 border border-primary/20 rounded-2xl p-4 space-y-2">
            <p className="font-semibold text-foreground text-sm">How smart matching works</p>
            <p className="text-sm text-muted-foreground">① {t("uploadBills")}</p>
            <p className="text-sm text-muted-foreground">② Each PDF is automatically matched to your Excel data</p>
            <p className="text-sm text-muted-foreground">③ Search "Chetan" — you'll see his bill details <strong>and</strong> his PDF together</p>
            <div className="mt-2 pt-2 border-t border-primary/10 space-y-1">
              <p className="text-xs text-muted-foreground font-medium">Matching is done by:</p>
              <p className="text-xs text-muted-foreground">• Bill number in filename — e.g. <code className="bg-muted px-1 rounded">101.pdf</code> → Bill No. 101</p>
              <p className="text-xs text-muted-foreground">• Customer name in filename — e.g. <code className="bg-muted px-1 rounded">chetan.pdf</code> → Chetan's record</p>
            </div>
          </div>
        )}

        <button
          onClick={() => navigate(`/bills/import?type=${billType}`)}
          className="w-full flex items-center justify-center gap-2 py-3 rounded-xl border border-border text-sm text-muted-foreground hover:text-primary hover:border-primary/40 transition-colors"
        >
          <FileSpreadsheet size={15} className="text-green-500" />
          {t("importFromExcelInstead")}
        </button>

      </div>
    </div>
  );
}
