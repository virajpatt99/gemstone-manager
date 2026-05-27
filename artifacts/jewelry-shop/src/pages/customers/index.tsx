import { useState } from "react";
import { useLocation } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import { Plus, Search, Users, Phone, RefreshCw, MapPin, Radio, Mic, MicOff } from "lucide-react";
import { useListCustomers, getListCustomersQueryKey } from "@workspace/api-client-react";
import { useLang } from "@/contexts/LangContext";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { getCustomerDisplayName } from "@/lib/customerName";
import { useVoiceSearch } from "@/hooks/useVoiceSearch";

export default function CustomersPage() {
  const [, navigate] = useLocation();
  const { t, lang } = useLang();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [syncing, setSyncing] = useState(false);

  const { listening, start: startVoice, stop: stopVoice } = useVoiceSearch({
    lang,
    onResult: (text) => setSearch(text),
    onError: (msg) => toast({ title: msg, variant: "destructive" }),
  });

  const { data: customers, isLoading } = useListCustomers(
    { search: search || undefined },
    { query: { queryKey: getListCustomersQueryKey({ search: search || undefined }) } }
  );

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await fetch("/api/customers/sync-from-bills", {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed");
      const { created, skipped } = await res.json();
      queryClient.invalidateQueries({ queryKey: getListCustomersQueryKey() });
      toast({
        title: created > 0 ? `${created} customer${created !== 1 ? "s" : ""} imported from bills` : "All customers already up to date",
        description: created > 0 && skipped > 0 ? `${skipped} already existed` : undefined,
      });
    } catch {
      toast({ title: "Sync failed", variant: "destructive" });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="min-h-screen bg-background pb-28">
      <div className="px-5 pt-12 pb-4">
        <div className="flex items-center justify-between mb-5">
          <h1 className="text-2xl font-bold text-foreground">{t("customers")}</h1>
          <div className="flex items-center gap-2">
            <button
              onClick={handleSync}
              disabled={syncing}
              title="Sync customers from bill records"
              className="w-11 h-11 bg-card border border-border rounded-xl flex items-center justify-center active:scale-90 transition-all hover:border-primary/40 disabled:opacity-50"
            >
              <RefreshCw size={18} className={`text-muted-foreground ${syncing ? "animate-spin" : ""}`} />
            </button>
            <button
              onClick={() => navigate("/customers/broadcast")}
              title="WhatsApp Broadcast"
              className="w-11 h-11 bg-[#25D366]/15 border border-[#25D366]/30 rounded-xl flex items-center justify-center active:scale-90 transition-all hover:bg-[#25D366]/25"
            >
              <Radio size={18} className="text-[#25D366]" />
            </button>
            <button
              onClick={() => navigate("/customers/new")}
              data-testid="button-add-customer"
              className="w-11 h-11 bg-primary rounded-xl flex items-center justify-center active:scale-90 transition-all shadow"
            >
              <Plus size={22} className="text-primary-foreground" />
            </button>
            
          </div>
        </div>

        <div className="relative mb-5">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
          <input
            data-testid="input-search-customers"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={listening ? "🎤 Listening…" : t("searchByNameOrMobile")}
            className={`w-full h-11 bg-card border rounded-xl pl-9 pr-12 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none transition-colors ${listening ? "border-red-500/60 focus:border-red-500" : "border-border focus:border-primary"}`}
          />
          <button
            type="button"
            onClick={listening ? stopVoice : startVoice}
            className={`absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center transition-all active:scale-90 ${listening ? "bg-red-500 text-white shadow-md shadow-red-500/40" : "bg-secondary text-muted-foreground hover:bg-primary/15 hover:text-primary"}`}
          >
            {listening
              ? <motion.div animate={{ scale: [1, 1.25, 1] }} transition={{ repeat: Infinity, duration: 0.7 }}><MicOff size={14} /></motion.div>
              : <Mic size={14} />}
          </button>
        </div>

        <AnimatePresence>
          {listening && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="flex items-center gap-2 px-3 py-2 mb-3 bg-red-500/10 border border-red-500/25 rounded-xl"
            >
              <motion.div className="w-2 h-2 rounded-full bg-red-500 shrink-0" animate={{ scale: [1, 1.6, 1] }} transition={{ repeat: Infinity, duration: 0.7 }} />
              <span className="text-xs text-red-400 font-medium">Listening — speak the customer name or number</span>
              {search && <span className="ml-auto text-xs text-foreground font-semibold truncate max-w-[120px]">"{search}"</span>}
            </motion.div>
          )}
        </AnimatePresence>

        {isLoading ? (
          <div className="flex flex-col gap-3">
            {[0,1,2,3].map(i => <div key={i} className="h-20 rounded-2xl bg-card animate-pulse" />)}
          </div>
        ) : (customers?.length ?? 0) === 0 ? (
          <div className="flex flex-col items-center gap-4 py-20">
            <div className="w-20 h-20 rounded-full bg-card border border-border flex items-center justify-center">
              <Users size={36} className="text-muted-foreground" />
            </div>
            <div className="text-center">
              <p className="text-foreground font-semibold mb-1">{t("noCustomersYet")}</p>
              <p className="text-muted-foreground text-sm">{t("addFirstCustomer")}</p>
            </div>
            <div className="flex gap-3">
              <button
                onClick={handleSync}
                disabled={syncing}
                className="px-5 py-3 bg-card border border-border text-foreground rounded-xl font-semibold active:scale-95 transition-all flex items-center gap-2"
              >
                <RefreshCw size={16} className={syncing ? "animate-spin" : ""} />
                Sync from Bills
              </button>
              <button
                onClick={() => navigate("/customers/new")}
                className="px-5 py-3 bg-primary text-primary-foreground rounded-xl font-semibold active:scale-95 transition-all"
              >
                {t("addCustomer")}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {customers?.map((customer: any, i: number) => (
              <motion.button
                key={customer.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
                onClick={() => navigate(`/customers/${customer.id}`)}
                data-testid={`customer-card-${customer.id}`}
                className="flex items-center gap-4 bg-card border border-border rounded-2xl p-4 text-left active:scale-95 transition-all hover:border-primary/40 hover:bg-primary/5"
              >
                <div className="w-12 h-12 rounded-full bg-primary/20 flex items-center justify-center flex-shrink-0">
                  <span className="text-primary font-bold text-lg">{customer.name[0]}</span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-foreground text-base">{getCustomerDisplayName(customer.name, customer.gender, lang)}</p>
                  {customer.mobile && (
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <Phone size={13} className="text-primary shrink-0" />
                      <p className="text-sm font-medium text-foreground">{customer.mobile}</p>
                    </div>
                  )}
                  {customer.address && (
                    <div className="flex items-center gap-1 mt-0.5">
                      <MapPin size={11} className="text-muted-foreground shrink-0" />
                      <p className="text-xs text-muted-foreground truncate">{customer.address}</p>
                    </div>
                  )}
                </div>
              </motion.button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
