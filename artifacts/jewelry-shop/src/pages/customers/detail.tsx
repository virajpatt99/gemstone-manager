import { useState } from "react";
import { useLocation } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, Phone, MapPin, ShoppingBag, FileText, Hash, Calendar, IndianRupee, MessageCircle, Pencil, X, Check } from "lucide-react";
import { getCustomerDisplayName } from "@/lib/customerName";
import { useGetCustomer, useGetCustomerSales, getGetCustomerQueryKey, getGetCustomerSalesQueryKey, getListCustomersQueryKey } from "@workspace/api-client-react";
import { useListBills } from "@workspace/api-client-react";
import { useLang } from "@/contexts/LangContext";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { saleStatusLabelKey, saleStatusStyleKey } from "@/lib/saleStatusDisplay";

const STATUS_STYLES: Record<string, { bg: string; text: string }> = {
  pending: { bg: "bg-amber-500/20", text: "text-amber-400" },
  partial: { bg: "bg-blue-500/20", text: "text-blue-400" },
  completed: { bg: "bg-emerald-500/20", text: "text-emerald-400" },
  voided: { bg: "bg-red-500/20", text: "text-red-400" },
};

function formatAmount(v: number | string) { return "₹" + Number(v).toLocaleString("en-IN"); }
function formatDate(d: string) { return new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }); }

export default function CustomerDetailPage({ id }: { id: number }) {
  const [, navigate] = useLocation();
  const { t, lang } = useLang();
  const { toast } = useToast();
  const { user: authUser } = useAuth();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<"purchases" | "bills">("purchases");
  const [accountPin, setAccountPin] = useState("");
  const [creatingAccount, setCreatingAccount] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [editName, setEditName] = useState("");
  const [editMobile, setEditMobile] = useState("");
  const [editCity, setEditCity] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editGender, setEditGender] = useState<"male" | "female" | "unknown">("unknown");
  const [saving, setSaving] = useState(false);

  const { data: customer, isLoading } = useGetCustomer(id, { query: { enabled: !!id, queryKey: getGetCustomerQueryKey(id) } });
  const { data: sales = [] } = useGetCustomerSales(id, { query: { enabled: !!id, queryKey: getGetCustomerSalesQueryKey(id) } });
  const customerMobile = (customer as any)?.mobile;
  const { data: bills = [] } = useListBills(
    { customerMobile: customerMobile || undefined },
    { query: { enabled: !!customerMobile, queryKey: ["listBills", customerMobile] } }
  );

  const openEdit = () => {
    const c = customer as any;
    setEditName(c?.name ?? "");
    setEditMobile(c?.mobile ?? "");
    setEditCity(c?.city ?? c?.address ?? "");
    setEditNotes(c?.notes ?? "");
    setEditGender(c?.gender ?? "unknown");
    setShowEdit(true);
  };

  const handleCreateAccount = async () => {
    if (!accountPin || accountPin.length < 4) {
      toast({ title: t("enterPin4"), variant: "destructive" });
      return;
    }
    setCreatingAccount(true);
    try {
      const res = await fetch(`/api/customers/${id}/create-account`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: accountPin }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error ?? "Failed");
      queryClient.invalidateQueries({ queryKey: getGetCustomerQueryKey(id) });
      toast({ title: t("customerLoginCreated") });
      setAccountPin("");
    } catch (e: any) {
      toast({ title: e.message ?? t("failedCreateLogin"), variant: "destructive" });
    } finally {
      setCreatingAccount(false);
    }
  };

  const handleSave = async () => {
    if (!editName) {
      toast({ title: t("nameRequired"), variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/customers/${id}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName,
          mobile: editMobile,
          city: editCity.trim() || null,
          notes: editNotes || undefined,
          gender: editGender,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      queryClient.invalidateQueries({ queryKey: getGetCustomerQueryKey(id) });
      queryClient.invalidateQueries({ queryKey: getListCustomersQueryKey() });
      toast({ title: t("contactUpdated") });
      setShowEdit(false);
    } catch {
      toast({ title: t("failedSaveChanges"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  if (isLoading || !customer) {
    return (
      <div className="mlj-page-canvas p-5 pt-12">
        <div className="h-6 w-40 bg-card rounded-xl animate-pulse mb-4" />
        <div className="h-32 rounded-2xl bg-card animate-pulse" />
      </div>
    );
  }

  const c = customer as any;
  const salesList = (sales ?? []) as any[];
  const billsList = (bills ?? []) as any[];

  const whatsappUrl = c.mobile
    ? `https://wa.me/91${c.mobile.replace(/\D/g, "")}?text=${encodeURIComponent(`Hello ${c.name}, regarding your account at Mavji Laxman Jewellers.`)}`
    : null;

  return (
    <div className="mlj-page-canvas pb-28">
      <div className="px-5 pt-12 pb-4">
        <div className="flex items-center gap-3 mb-5">
          <button onClick={() => navigate("/customers")} data-testid="button-back" className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-card border border-border hover:bg-secondary hover:border-primary/40 transition-all active:scale-95">
            <ArrowLeft size={18} className="text-foreground" />
            <span className="text-foreground text-sm font-medium">{t("back")}</span>
          </button>
          <h1 className="text-xl font-bold text-foreground">{t("customers")}</h1>
          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={openEdit}
              className="w-10 h-10 bg-card border border-border rounded-xl flex items-center justify-center active:scale-90 transition-all hover:border-primary/40"
              title={t("editContact")}
            >
              <Pencil size={16} className="text-muted-foreground" />
            </button>
            
          </div>
        </div>

        <div className="bg-card border border-border rounded-2xl p-5 mb-4">
          <div className="flex items-center gap-4 mb-4">
            <div className="w-16 h-16 rounded-full bg-primary/20 flex items-center justify-center flex-shrink-0">
              <span className="text-primary font-bold text-2xl">{c.name[0]}</span>
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="text-xl font-bold text-foreground">{getCustomerDisplayName(c.name, c.gender, lang)}</h2>
              {c.city && (
                <div className="flex items-center gap-1.5 mt-0.5">
                  <MapPin size={13} className="text-muted-foreground shrink-0" />
                  <span className="text-sm text-muted-foreground truncate" data-testid="customer-detail-city">{c.city}</span>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3">
            {c.mobile ? (
              <div className="flex items-center gap-2 flex-1 bg-background rounded-xl px-3 py-2.5 border border-border">
                <Phone size={15} className="text-primary shrink-0" />
                <span className="text-foreground font-semibold text-base">{c.mobile}</span>
              </div>
            ) : (
              <button
                onClick={openEdit}
                className="flex items-center gap-2 flex-1 bg-amber-500/10 border border-amber-500/30 border-dashed rounded-xl px-3 py-2.5 active:scale-95 transition-all"
              >
                <Phone size={15} className="text-amber-400 shrink-0" />
                <span className="text-amber-400 font-medium text-sm">{t("tapToAddMobile")}</span>
              </button>
            )}
            {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 bg-[#25D366]/15 border border-[#25D366]/30 text-[#25D366] rounded-xl px-3 py-2.5 text-sm font-semibold hover:bg-[#25D366]/25 transition-colors"
              >
                <MessageCircle size={16} />
                WhatsApp
              </a>
            )}
          </div>

          {c.notes && <p className="text-muted-foreground text-sm mt-3 pt-3 border-t border-border">{c.notes}</p>}
        </div>

        {authUser?.role === "owner" && (
          <div className="bg-card border border-border rounded-2xl p-4 mb-4">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">{t("customerLogin")}</p>
            {(c.userId ?? c.user_id) ? (
              <p className="text-sm text-emerald-400">{t("linkedLoginAccount").replace("#{id}", String(c.userId ?? c.user_id))}</p>
            ) : (
              <div className="flex flex-col sm:flex-row gap-2 min-w-0">
                <input
                  type="password"
                  value={accountPin}
                  onChange={(e) => setAccountPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder={t("pin4Placeholder")}
                  maxLength={6}
                  className="flex-1 min-w-0 h-11 bg-background border border-border rounded-xl px-3 text-sm tracking-widest text-center"
                />
                <button
                  type="button"
                  onClick={handleCreateAccount}
                  disabled={creatingAccount || !c.mobile}
                  className="w-full sm:w-auto shrink-0 px-4 h-11 bg-primary text-primary-foreground rounded-xl text-sm font-semibold disabled:opacity-40 whitespace-nowrap"
                >
                  {creatingAccount ? t("creatingLogin") : t("createLogin")}
                </button>
              </div>
            )}
          </div>
        )}

        <div className="flex bg-card border border-border rounded-xl p-1 mb-4 gap-1">
          <button
            onClick={() => setActiveTab("purchases")}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg text-sm font-semibold transition-all ${activeTab === "purchases" ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground hover:text-foreground"}`}
          >
            <ShoppingBag size={15} />
            {t("purchasesTab")}
            {salesList.length > 0 && (
              <span className={`text-xs px-1.5 py-0.5 rounded-full font-bold ${activeTab === "purchases" ? "bg-white/20" : "bg-muted"}`}>{salesList.length}</span>
            )}
          </button>
          <button
            onClick={() => setActiveTab("bills")}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg text-sm font-semibold transition-all ${activeTab === "bills" ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground hover:text-foreground"}`}
          >
            <FileText size={15} />
            {t("billsTab")}
            {billsList.length > 0 && (
              <span className={`text-xs px-1.5 py-0.5 rounded-full font-bold ${activeTab === "bills" ? "bg-white/20" : "bg-muted"}`}>{billsList.length}</span>
            )}
          </button>
        </div>

        {activeTab === "purchases" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">{t("purchaseHistory")}</h2>
              <button onClick={() => navigate("/sales/new")} className="text-primary text-sm font-medium">+ {t("newSale")}</button>
            </div>
            {salesList.length === 0 ? (
              <div className="bg-card border border-border rounded-2xl p-8 text-center">
                <ShoppingBag size={32} className="text-muted-foreground mx-auto mb-2" />
                <p className="text-muted-foreground text-sm">{t("noPurchasesYet")}</p>
              </div>
            ) : (
              salesList.map((sale: any, i: number) => {
                const styleKey = saleStatusStyleKey(sale);
                const ss = STATUS_STYLES[styleKey] ?? STATUS_STYLES.pending;
                const sk = saleStatusLabelKey(sale);
                return (
                  <motion.button
                    key={sale.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.04 }}
                    onClick={() => navigate(`/sales/${sale.id}`)}
                    data-testid={`customer-sale-${sale.id}`}
                    className="w-full flex items-center gap-3 bg-card border border-border rounded-2xl p-4 text-left active:scale-95 transition-all hover:border-primary/40"
                  >
                    <div className="w-10 h-10 rounded-xl bg-primary/15 flex items-center justify-center flex-shrink-0">
                      <ShoppingBag size={18} className="text-primary" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-foreground truncate">{sale.items?.length ? sale.items.map((it: any) => it.productName).join(", ") : sale.productName}</p>
                      <p className="text-xs text-muted-foreground">{formatDate(sale.saleDate)}{sale.items?.length > 1 ? ` · ${sale.items.length} ${t("itemsLabel")}` : ""}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-bold text-foreground text-sm">{formatAmount(sale.totalAmount)}</p>
                      <span className={`text-xs font-medium ${ss.text}`}>{t(sk as any)}</span>
                    </div>
                  </motion.button>
                );
              })
            )}
          </div>
        )}

        {activeTab === "bills" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">{t("billsTab")}</h2>
              <button onClick={() => navigate("/bills/new")} className="text-primary text-sm font-medium">+ {t("uploadBill")}</button>
            </div>
            {billsList.length === 0 ? (
              <div className="bg-card border border-border rounded-2xl p-8 text-center">
                <FileText size={32} className="text-muted-foreground mx-auto mb-2" />
                <p className="text-muted-foreground text-sm">{t("noBillsForCustomer")}</p>
              </div>
            ) : (
              billsList.map((bill: any, i: number) => (
                <motion.button
                  key={bill.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.04 }}
                  onClick={() => navigate(`/bills/${bill.id}`)}
                  className="w-full flex items-center gap-3 bg-card border border-border rounded-2xl p-4 text-left active:scale-95 transition-all hover:border-primary/40"
                >
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${bill.fileUrl ? (bill.fileType === "pdf" ? "bg-red-500/15" : "bg-blue-500/15") : "bg-muted"}`}>
                    <FileText size={18} className={bill.fileType === "pdf" ? "text-red-400" : "text-blue-400"} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      {bill.billNumber && bill.billNumber !== "N/A" && (
                        <span className="flex items-center gap-0.5 text-xs font-medium text-foreground">
                          <Hash size={10} />{bill.billNumber}
                        </span>
                      )}
                      {bill.year && <span className="text-xs bg-primary/10 text-primary px-1.5 py-0.5 rounded-full">{bill.year}</span>}
                    </div>
                    {bill.billDate && (
                      <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                        <Calendar size={10} />{formatDate(bill.billDate)}
                      </p>
                    )}
                    {bill.item && <p className="text-xs text-muted-foreground truncate mt-0.5">{bill.item}</p>}
                  </div>
                  {bill.finalAmount && (
                    <div className="text-right shrink-0">
                      <p className="font-bold text-primary text-sm flex items-center gap-0.5">
                        <IndianRupee size={12} />{Number(bill.finalAmount).toLocaleString("en-IN")}
                      </p>
                    </div>
                  )}
                </motion.button>
              ))
            )}
          </div>
        )}
      </div>

      <AnimatePresence>
        {showEdit && (
          <div className="fixed inset-0 bg-black/60 flex items-end z-50 p-4" onClick={(e) => { if (e.target === e.currentTarget) setShowEdit(false); }}>
            <motion.div
              initial={{ y: 120, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 120, opacity: 0 }}
              transition={{ type: "spring", damping: 26, stiffness: 300 }}
              className="w-full bg-card rounded-3xl p-5 flex flex-col gap-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-foreground">{t("editContact")}</h3>
                <button onClick={() => setShowEdit(false)} className="w-9 h-9 rounded-xl bg-secondary flex items-center justify-center active:scale-90">
                  <X size={18} className="text-muted-foreground" />
                </button>
              </div>

              <div className="flex flex-col gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">{t("fullName")}</label>
                  <input
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    placeholder={t("fullName")}
                    className="w-full h-12 bg-background border border-border rounded-xl px-4 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">{t("genderLabel")}</label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setEditGender("male")}
                      className={`flex-1 h-11 rounded-xl border text-sm font-semibold transition-all active:scale-95 ${editGender === "male" ? "bg-primary text-primary-foreground border-primary" : "bg-background border-border text-foreground hover:border-primary/40"}`}
                    >
                      ♂ {t("genderMale")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditGender("female")}
                      className={`flex-1 h-11 rounded-xl border text-sm font-semibold transition-all active:scale-95 ${editGender === "female" ? "bg-primary text-primary-foreground border-primary" : "bg-background border-border text-foreground hover:border-primary/40"}`}
                    >
                      ♀ {t("genderFemale")}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">{t("mobileNumber")}</label>
                  <input
                    value={editMobile}
                    onChange={(e) => setEditMobile(e.target.value)}
                    type="tel"
                    placeholder={t("mobilePlaceholder")}
                    className="w-full h-12 bg-background border border-border rounded-xl px-4 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">{t("cityField")}</label>
                  <input
                    value={editCity}
                    onChange={(e) => setEditCity(e.target.value)}
                    placeholder={t("cityField")}
                    className="w-full h-12 bg-background border border-border rounded-xl px-4 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">{t("notes")}</label>
                  <textarea
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder={t("notes")}
                    rows={2}
                    className="w-full bg-background border border-border rounded-xl px-4 py-3 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary resize-none"
                  />
                </div>
              </div>

              <button
                onClick={handleSave}
                disabled={saving || !editName}
                className="w-full h-13 bg-primary text-primary-foreground rounded-2xl font-semibold text-base flex items-center justify-center gap-2 disabled:opacity-40 active:scale-95 transition-all py-3.5"
              >
                {saving ? t("saving") : (<><Check size={18} /> {t("saveContact")}</>)}
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
