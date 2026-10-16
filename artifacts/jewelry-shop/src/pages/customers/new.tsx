import { useState } from "react";
import { useLocation } from "wouter";
import { ArrowLeft, UserCheck, ArrowRight } from "lucide-react";
import { CustomerAutocomplete } from "@/components/CustomerAutocomplete";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";
import { getListCustomersQueryKey } from "@workspace/api-client-react";
import { useLang } from "@/contexts/LangContext";
import { VoiceAwareInput, VoiceAwareTextarea } from "@/components/VoiceAwareField";

export default function NewCustomerPage() {
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { t } = useLang();

  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  /** City / Address UI writes to customers.city (invoice field). Does not invent address. */
  const [city, setCity] = useState("");
  const [notes, setNotes] = useState("");
  const [gender, setGender] = useState<"male" | "female" | "unknown">("unknown");
  const [saving, setSaving] = useState(false);
  const [existingCustomer, setExistingCustomer] = useState<any>(null);

  const handleSelectExisting = (customer: any) => {
    setExistingCustomer(customer);
    setName(customer.name);
    setMobile(customer.mobile);
    setCity(customer.city ?? customer.address ?? "");
    setGender(customer.gender ?? "unknown");
  };

  const handleSubmit = async () => {
    if (!name || !mobile) {
      toast({ title: t("nameMobileRequired"), variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/customers", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, mobile, city: city.trim() || undefined, notes: notes || undefined, gender }),
      });
      if (res.status === 409) {
        const data = await res.json();
        setExistingCustomer(data.existing);
        toast({ title: t("customerAlreadyExists"), variant: "destructive" });
        return;
      }
      if (!res.ok) throw new Error("Failed");
      const customer = await res.json();
      queryClient.invalidateQueries({ queryKey: getListCustomersQueryKey() });
      toast({ title: t("customerAdded") });
      navigate(`/customers/${customer.id}`);
    } catch {
      toast({ title: t("failedAddCustomer"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mlj-page-canvas pb-28">
      <div className="px-5 pt-12 pb-4">
        <div className="flex items-center gap-3 mb-6">
          <button onClick={() => navigate("/customers")} data-testid="button-back" className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-card border border-border hover:bg-secondary hover:border-primary/40 transition-all active:scale-95">
            <ArrowLeft size={18} className="text-foreground" />
            <span className="text-foreground text-sm font-medium">{t("back")}</span>
          </button>
          <h1 className="text-xl font-bold text-foreground">{t("addCustomer")}</h1>
          
        </div>

        <div className="flex flex-col gap-5">
          <div>
            <label className="block text-sm text-muted-foreground mb-2 font-medium">{t("fullName")} *</label>
            <CustomerAutocomplete
              value={name}
              onChange={(v) => { setName(v); setExistingCustomer(null); }}
              onSelect={handleSelectExisting}
              placeholder={t("fullName")}
              dataTestId="input-customer-name"
            />
          </div>

          {existingCustomer && (
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 flex items-center gap-3">
              <UserCheck size={20} className="text-amber-400 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-amber-400 font-semibold text-sm">{t("customerAlreadyExists")}</p>
                <p className="text-muted-foreground text-xs truncate">{existingCustomer.name} · {existingCustomer.mobile}</p>
              </div>
              <button
                onClick={() => navigate(`/customers/${existingCustomer.id}`)}
                className="flex items-center gap-1 text-primary text-sm font-semibold shrink-0 active:scale-95"
              >
                {t("view")} <ArrowRight size={14} />
              </button>
            </div>
          )}

          <div>
            <label className="block text-sm text-muted-foreground mb-2 font-medium">{t("genderLabel")}</label>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setGender("male")}
                className={`flex-1 h-12 rounded-xl border text-sm font-semibold transition-all active:scale-95 ${
                  gender === "male"
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-card border-border text-foreground hover:border-primary/40"
                }`}
              >
                ♂ {t("genderMale")}
              </button>
              <button
                type="button"
                onClick={() => setGender("female")}
                className={`flex-1 h-12 rounded-xl border text-sm font-semibold transition-all active:scale-95 ${
                  gender === "female"
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-card border-border text-foreground hover:border-primary/40"
                }`}
              >
                ♀ {t("genderFemale")}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-sm text-muted-foreground mb-2 font-medium">{t("mobileNumber")} *</label>
            <input
              data-testid="input-customer-mobile"
              type="tel"
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              placeholder={t("mobilePlaceholder")}
              className="w-full h-14 bg-card border border-border rounded-xl px-4 text-lg text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
            />
          </div>
          <div>
            <label className="block text-sm text-muted-foreground mb-2 font-medium">{t("cityField")}</label>
            <VoiceAwareInput
              data-testid="input-customer-city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder={t("cityField")}
              className="w-full h-14 bg-card border border-border rounded-xl px-4 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
            />
          </div>
          <div>
            <label className="block text-sm text-muted-foreground mb-2 font-medium">{t("notes")}</label>
            <VoiceAwareTextarea
              data-testid="input-customer-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t("notes")}
              rows={3}
              className="w-full bg-card border border-border rounded-xl px-4 py-3 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary resize-none"
            />
          </div>
          <button
            data-testid="button-save-customer"
            onClick={handleSubmit}
            disabled={saving || !name || !mobile}
            className="w-full h-14 bg-primary text-primary-foreground rounded-2xl text-lg font-semibold disabled:opacity-40 active:scale-95 transition-all"
          >
            {saving ? t("saving") : t("addCustomer")}
          </button>
        </div>
      </div>
    </div>
  );
}
