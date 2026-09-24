import { useMemo, useState } from "react";
import { X } from "lucide-react";
import {
  getPurityOptionsForMetal,
  validateMetalPurity,
  type ProductMetal,
} from "@workspace/jewellery-items";

interface ProductPurityPickerProps {
  metalType: ProductMetal;
  purity: string;
  onPurityChange: (value: string) => void;
  t: (key: string) => string;
}

export function ProductPurityPicker({ metalType, purity, onPurityChange, t }: ProductPurityPickerProps) {
  const [showEditor, setShowEditor] = useState(false);
  const [newPurityInput, setNewPurityInput] = useState("");
  const [customPurities, setCustomPurities] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(`customPurities:${metalType}`) || "[]");
    } catch {
      return [];
    }
  });

  const baseOptions = useMemo(() => [...getPurityOptionsForMetal(metalType)], [metalType]);
  const allPurities = useMemo(() => {
    const merged = [...baseOptions];
    for (const p of customPurities) {
      if (!merged.includes(p)) merged.push(p);
    }
    return merged;
  }, [baseOptions, customPurities]);

  const validation = purity ? validateMetalPurity(metalType, purity) : null;
  const purityError = validation && !validation.valid ? validation.error : "";

  const addCustomPurity = () => {
    const val = newPurityInput.trim();
    if (!val) {
      setNewPurityInput("");
      return;
    }
    const check = validateMetalPurity(metalType, val);
    if (!check.valid) return;
    const normalized = check.normalized ?? val;
    if (allPurities.includes(normalized)) {
      setNewPurityInput("");
      return;
    }
    const updated = [...customPurities, normalized];
    setCustomPurities(updated);
    localStorage.setItem(`customPurities:${metalType}`, JSON.stringify(updated));
    setNewPurityInput("");
  };

  const removeCustomPurity = (p: string) => {
    const updated = customPurities.filter((x) => x !== p);
    setCustomPurities(updated);
    localStorage.setItem(`customPurities:${metalType}`, JSON.stringify(updated));
    if (purity === p) onPurityChange("");
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <label className="text-sm text-muted-foreground font-medium">{t("purity")} *</label>
        <button
          type="button"
          onClick={() => setShowEditor((v) => !v)}
          className="text-xs text-primary font-semibold bg-primary/10 border border-primary/25 px-2.5 py-1 rounded-lg active:scale-95 transition-all"
        >
          {showEditor ? t("doneEditingPurities") : `✏️ ${t("editPurities")}`}
        </button>
      </div>
      <p className="text-xs text-muted-foreground mb-2">
        {metalType === "gold" ? t("goldPurityHint") : t("silverPurityHint")}
      </p>
      {showEditor && (
        <div className="mb-3 p-3 bg-card border border-border rounded-xl flex flex-col gap-2">
          <p className="text-xs text-muted-foreground font-medium">{t("editPurities")}</p>
          <div className="flex flex-wrap gap-1.5">
            {customPurities.map((p) => (
              <div key={p} className="flex items-center gap-1 bg-primary/10 border border-primary/30 rounded-lg px-2 py-1">
                <span className="text-xs text-primary font-semibold">{p}</span>
                <button type="button" onClick={() => removeCustomPurity(p)} className="text-rose-400 hover:text-rose-300 ml-1">
                  <X size={11} />
                </button>
              </div>
            ))}
            {customPurities.length === 0 && <p className="text-xs text-muted-foreground">{t("noDocumentsYet")}</p>}
          </div>
          <div className="flex gap-2">
            <input
              value={newPurityInput}
              onChange={(e) => setNewPurityInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addCustomPurity()}
              placeholder={metalType === "gold" ? "e.g. 916, 750" : "e.g. 925, 999"}
              maxLength={12}
              className="flex-1 h-9 bg-background border border-border rounded-lg px-3 text-sm text-foreground focus:outline-none focus:border-primary"
            />
            <button
              type="button"
              onClick={addCustomPurity}
              className="h-9 px-3 bg-primary text-primary-foreground rounded-lg text-sm font-semibold active:scale-95 transition-all"
            >
              {t("add")}
            </button>
          </div>
        </div>
      )}
      <div className="flex gap-2 flex-wrap">
        {allPurities.map((p) => {
          const isInvalid = purity === p && !!purityError;
          const isCustom = customPurities.includes(p);
          return (
            <button
              key={p}
              type="button"
              onClick={() => onPurityChange(p)}
              className={`px-4 py-2.5 rounded-xl border text-sm font-medium transition-all active:scale-90 ${
                purity === p
                  ? isInvalid
                    ? "bg-rose-500/20 text-rose-400 border-rose-500/60"
                    : "bg-primary text-primary-foreground border-primary"
                  : isCustom
                    ? "bg-violet-500/10 border-violet-500/30 text-violet-300"
                    : "bg-card border-border text-muted-foreground"
              }`}
            >
              {p}
            </button>
          );
        })}
      </div>
      {purityError && (
        <div className="flex items-center gap-2 mt-1.5 px-3 py-2 bg-rose-500/10 border border-rose-500/30 rounded-xl">
          <span className="text-rose-400 text-xs font-semibold">{purityError}</span>
        </div>
      )}
    </div>
  );
}
