import { useState } from "react";
import { useLocation } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import { Plus, Search, Users, Phone, RefreshCw, MapPin, X } from "lucide-react";
import { useListCustomers, getListCustomersQueryKey } from "@workspace/api-client-react";
import { useLang } from "@/contexts/LangContext";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { getCustomerDisplayName } from "@/lib/customerName";
import { VoiceAwareInput } from "@/components/VoiceAwareField";
import { ConsequentialConfirm } from "@/components/ConsequentialConfirm";

export default function CustomersPage() {
  const [, navigate] = useLocation();
  const { t, lang } = useLang();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [askSync, setAskSync] = useState(false);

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
        title: created > 0 ? `${created} ${t("customers")} — ${t("importSuccess")}` : t("usingExistingCustomer"),
        description: created > 0 && skipped > 0 ? `${skipped} ${t("existingCustomerFound")}` : undefined,
      });
    } catch {
      toast({ title: t("failed"), variant: "destructive" });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="mlj-page-canvas">
      <div className="mlj-page-inner">
        <div className="flex items-center justify-between mb-5 border-b border-border/80 pb-4 mlj-subtle-divider">
          <h1 className="mlj-page-title">{t("customers")}</h1>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setAskSync(true)}
              disabled={syncing}
              title={t("syncCustomersFromBills")}
              className="w-11 h-11 bg-card border border-border rounded-xl flex items-center justify-center active:scale-90 transition-all hover:border-primary/40 disabled:opacity-50"
            >
              <RefreshCw size={18} className={`text-muted-foreground ${syncing ? "animate-spin" : ""}`} />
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
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none z-[1]" />
          <VoiceAwareInput
            data-testid="input-search-customers"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("searchByNameOrMobile")}
            className="w-full h-11 bg-card border border-border rounded-xl pl-9 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary transition-colors"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-11 top-1/2 -translate-y-1/2 z-[3] w-7 h-7 flex items-center justify-center text-muted-foreground hover:text-foreground"
            >
              <X size={13} />
            </button>
          )}
        </div>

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
                onClick={() => setAskSync(true)}
                disabled={syncing}
                className="px-5 py-3 bg-card border border-border text-foreground rounded-xl font-semibold active:scale-95 transition-all flex items-center gap-2"
              >
                <RefreshCw size={16} className={syncing ? "animate-spin" : ""} />
                {t("syncCustomersFromBills")}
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
                  {customer.city && (
                    <div className="flex items-center gap-1 mt-0.5">
                      <MapPin size={11} className="text-muted-foreground shrink-0" />
                      <p className="text-xs text-muted-foreground truncate" data-testid={`customer-city-${customer.id}`}>{customer.city}</p>
                    </div>
                  )}
                </div>
              </motion.button>
            ))}
          </div>
        )}
        <ConsequentialConfirm
          open={askSync}
          title={t("syncCustomersFromBills")}
          body={t("cannotBeUndone")}
          confirmLabel={syncing ? t("importing") : t("relinkConfirmAction")}
          cancelLabel={t("cancel")}
          pending={syncing}
          onCancel={() => setAskSync(false)}
          onConfirm={() => {
            setAskSync(false);
            void handleSync();
          }}
        />
      </div>
    </div>
  );
}
