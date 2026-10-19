import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Plus, Search, X } from "lucide-react";
import { VoiceAwareInput } from "@/components/VoiceAwareField";
import { MODAL_FOOTER_ABOVE_NAV_CLASS } from "@/lib/layoutConstants";
import { useToast } from "@/hooks/use-toast";

export type CustomerSelectRow = {
  id: number;
  name: string;
  mobile: string;
  city?: string | null;
  gstin?: string | null;
};

type Props = {
  open: boolean;
  customers: CustomerSelectRow[];
  t: (key: string) => string;
  onClose: () => void;
  onSelect: (customer: CustomerSelectRow) => void;
  /** When true, shows inline create-customer form (sale flow). */
  allowCreate?: boolean;
};

/**
 * Shared mobile-first customer picker. Sits above the fixed bottom nav (z-[60])
 * with a scrollable list that keeps search + results visible in the viewport.
 */
export function CustomerSelectSheet({
  open,
  customers,
  t,
  onClose,
  onSelect,
  allowCreate = true,
}: Props) {
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState("");
  const [newMobile, setNewMobile] = useState("");
  const [newCity, setNewCity] = useState("");
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q)
        || String(c.mobile ?? "").includes(q)
        || String(c.city ?? "").toLowerCase().includes(q),
    );
  }, [customers, search]);

  const resetAndClose = () => {
    setSearch("");
    setShowAdd(false);
    setNewName("");
    setNewMobile("");
    setNewCity("");
    onClose();
  };

  const createCustomer = async () => {
    if (!newName.trim() || !newMobile.trim()) return;
    setSaving(true);
    try {
      const res = await fetch("/api/customers", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName.trim(),
          mobile: newMobile.trim(),
          city: newCity.trim() || undefined,
        }),
      });
      if (res.status === 409) {
        const data = await res.json();
        onSelect(data.existing);
      } else if (res.ok) {
        onSelect(await res.json());
      } else {
        throw new Error();
      }
      resetAndClose();
    } catch {
      toast({ title: t("failed"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-black/60 flex items-end z-[60]"
          data-testid="customer-select-sheet"
          onClick={(e) => {
            if (e.target === e.currentTarget) resetAndClose();
          }}
        >
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 28, stiffness: 300 }}
            className={`w-full bg-card rounded-t-3xl max-h-[min(90vh,100dvh)] flex flex-col min-h-0 ${MODAL_FOOTER_ABOVE_NAV_CLASS}`}
            role="dialog"
            aria-modal="true"
            aria-label={t("searchCustomerTitle")}
          >
            <div className="shrink-0 px-5 pt-5 pb-3 flex items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-foreground">{t("searchCustomerTitle")}</h3>
              <div className="flex items-center gap-2">
                {allowCreate && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowAdd((v) => !v);
                      setSearch("");
                    }}
                    className={`flex items-center gap-1.5 h-8 px-3 rounded-xl text-xs font-semibold transition-all active:scale-95 ${
                      showAdd
                        ? "bg-primary text-primary-foreground"
                        : "bg-primary/15 text-primary border border-primary/30"
                    }`}
                  >
                    <Plus size={13} /> {t("newCustomer")}
                  </button>
                )}
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="w-8 h-8 bg-secondary rounded-full flex items-center justify-center"
                  aria-label={t("close")}
                >
                  <X size={16} className="text-muted-foreground" />
                </button>
              </div>
            </div>

            <AnimatePresence>
              {showAdd && allowCreate && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden shrink-0 px-5 mb-3"
                >
                  <div className="bg-primary/5 border border-primary/20 rounded-2xl p-4 flex flex-col gap-3">
                    <p className="text-xs font-semibold text-primary">{t("addNewCustomer")}</p>
                    <input
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder={t("customerNamePlaceholder")}
                      className="w-full h-12 bg-background border border-border rounded-xl px-3 text-sm text-foreground focus:outline-none focus:border-primary"
                    />
                    <input
                      value={newMobile}
                      onChange={(e) => setNewMobile(e.target.value)}
                      placeholder={t("mobilePlaceholder")}
                      type="tel"
                      className="w-full h-11 bg-background border border-border rounded-xl px-3 text-sm text-foreground focus:outline-none focus:border-primary"
                    />
                    <input
                      value={newCity}
                      onChange={(e) => setNewCity(e.target.value)}
                      placeholder={`${t("cityField")} ${t("billPhotoOptional")}`}
                      className="w-full h-11 bg-background border border-border rounded-xl px-3 text-sm text-foreground focus:outline-none focus:border-primary"
                    />
                    <button
                      type="button"
                      disabled={!newName.trim() || !newMobile.trim() || saving}
                      onClick={() => void createCustomer()}
                      className="w-full h-11 bg-primary text-primary-foreground rounded-xl font-semibold text-sm disabled:opacity-40 active:scale-95 transition-all"
                    >
                      {saving ? t("adding") : t("addAndSelectCustomer")}
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {!showAdd && (
              <div className="shrink-0 px-5 mb-3">
                <div className="relative">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground z-[1]" />
                  <VoiceAwareInput
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t("searchCustomerPlaceholder")}
                    className="w-full h-11 bg-background border border-border rounded-xl pl-9 pr-4 text-sm focus:outline-none focus:border-primary text-foreground"
                  />
                </div>
              </div>
            )}

            <div
              className="overflow-y-auto overscroll-contain flex-1 min-h-0 px-5 pb-2 flex flex-col gap-2"
              data-testid="customer-select-list"
            >
              {!showAdd && filtered.length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-8 px-2">
                  {customers.length === 0
                    ? t("noCustomersYet")
                    : t("noCustomersFor").replace("{query}", search)}
                </p>
              )}
              {!showAdd
                && filtered.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      onSelect(c);
                      resetAndClose();
                    }}
                    className="flex items-center gap-3 p-3 bg-background rounded-xl border border-border text-left hover:border-primary/40 transition-all active:scale-95"
                  >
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
  );
}
