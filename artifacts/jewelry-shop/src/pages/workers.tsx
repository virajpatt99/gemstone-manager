import { useState, useRef } from "react";
import { useLocation } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft, Plus, Trash2, ShieldCheck, X, Edit3, KeyRound,
  FileText, Upload, Download, Eye, ChevronRight,
  Calendar, Phone, Mail, MapPin, StickyNote, AlertTriangle
} from "lucide-react";
import { useListUsers, useCreateUser, useDeleteUser, getListUsersQueryKey } from "@workspace/api-client-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useLang } from "@/contexts/LangContext";
import { useAuth } from "@/contexts/AuthContext";
import { docTypeLabel, DOC_TYPE_OPTIONS } from "@/lib/docTypeLabels";
import { pickUserAvatarUrl, resolveAvatarDisplaySrc } from "@/lib/userAvatar";
import { ConsequentialConfirm } from "@/components/ConsequentialConfirm";

const ROLE_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  owner:    { bg: "bg-primary/20",     text: "text-primary",     border: "border-primary/30" },
  manager:  { bg: "bg-violet-500/20",  text: "text-violet-400",  border: "border-violet-500/30" },
  worker:   { bg: "bg-blue-500/20",    text: "text-blue-400",    border: "border-blue-500/30" },
  customer: { bg: "bg-emerald-500/20", text: "text-emerald-400", border: "border-emerald-500/30" },
};

function UserAvatar({
  name,
  user,
  size = "md",
}: {
  name: string;
  user?: { id?: number; avatarUrl?: string | null; avatar_url?: string | null };
  size?: "sm" | "md" | "lg";
}) {
  const dim = size === "sm" ? "w-9 h-9 text-base" : size === "lg" ? "w-16 h-16 text-2xl" : "w-11 h-11 text-lg";
  const initial = (name ?? "?")[0].toUpperCase();
  const src = resolveAvatarDisplaySrc(pickUserAvatarUrl(user), user?.id);
  return (
    <div className={`${dim} rounded-full bg-primary/20 border border-primary/30 flex items-center justify-center flex-shrink-0 overflow-hidden`}>
      {src ? (
        <img src={src} alt="" className="w-full h-full object-cover" loading="lazy" />
      ) : (
        <span className="font-bold text-primary">{initial}</span>
      )}
    </div>
  );
}

export default function WorkersPage() {
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { lang, t } = useLang();
  const { user: currentUser } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data: users, isLoading } = useListUsers({ query: { queryKey: getListUsersQueryKey() } });
  const { data: archivedUsers = [] } = useQuery<any[]>({
    queryKey: ["users-archived"],
    queryFn: async () => {
      const r = await fetch("/api/users?archivedOnly=1", { credentials: "include" });
      if (!r.ok) return [];
      return r.json();
    },
  });
  const createUser = useCreateUser();
  const deleteUser = useDeleteUser();

  const [showAdd, setShowAdd] = useState(false);
  const [addName, setAddName] = useState("");
  const [addMobile, setAddMobile] = useState("");
  const [addPin, setAddPin] = useState("");
  const [addRole, setAddRole] = useState<"worker" | "manager">("worker");
  const [addEmail, setAddEmail] = useState("");
  const [addAddress, setAddAddress] = useState("");
  const [addJoining, setAddJoining] = useState(new Date().toISOString().split("T")[0]);

  const [selectedUser, setSelectedUser] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<"profile" | "documents">("profile");

  const [editName, setEditName] = useState("");
  const [editMobile, setEditMobile] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editJoining, setEditJoining] = useState("");
  const [editRole, setEditRole] = useState<string>("");
  const [editStatus, setEditStatus] = useState<"active" | "inactive">("active");
  const [showPinReset, setShowPinReset] = useState(false);
  const [newPin, setNewPin] = useState("");
  const [saving, setSaving] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [docToDelete, setDocToDelete] = useState<number | null>(null);

  const [documents, setDocuments] = useState<any[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [uploadDocType, setUploadDocType] = useState("aadhaar");
  const [uploading, setUploading] = useState(false);

  const roleLabel = (r: string) =>
    r === "owner" ? t("roleOwner") : r === "manager" ? t("roleManager") : r === "worker" ? t("roleWorker") : t("roleCustomer");

  const openProfile = async (u: any) => {
    setSelectedUser(u);
    setEditName(u.name ?? "");
    setEditMobile(u.mobile ?? "");
    setEditEmail(u.email ?? "");
    setEditAddress(u.address ?? "");
    setEditNotes(u.notes ?? "");
    setEditJoining(u.joining_date ?? u.joiningDate ?? new Date().toISOString().split("T")[0]);
    setEditRole(u.role);
    setEditStatus((u.status ?? "active") as "active" | "inactive");
    setShowPinReset(false);
    setNewPin("");
    setActiveTab("profile");
    setDocuments([]);
    loadDocuments(u.id);
  };

  const loadDocuments = async (userId: number) => {
    setDocsLoading(true);
    try {
      const res = await fetch(`/api/users/${userId}/documents`, { credentials: "include" });
      if (res.ok) setDocuments(await res.json());
    } catch { /* ignore */ } finally { setDocsLoading(false); }
  };

  const handleSaveProfile = async () => {
    if (!selectedUser) return;
    setSaving(true);
    try {
      const body: Record<string, any> = {
        name: editName, mobile: editMobile, email: editEmail,
        address: editAddress, notes: editNotes,
        joining_date: editJoining, role: editRole, status: editStatus,
      };
      if (showPinReset && newPin.length >= 4) body.pin = newPin;
      const res = await fetch(`/api/users/${selectedUser.id}`, {
        method: "PATCH", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error();
      queryClient.invalidateQueries({ queryKey: getListUsersQueryKey() });
      toast({ title: t("profileSaved") });
      setShowPinReset(false);
      setNewPin("");
      setSelectedUser((prev: any) => ({ ...prev, ...body, name: editName }));
    } catch {
      toast({ title: t("failedSaveChanges"), variant: "destructive" });
    } finally { setSaving(false); }
  };

  const handleUploadDoc = async (file: File) => {
    if (!selectedUser) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("doc_type", uploadDocType);
      const res = await fetch(`/api/users/${selectedUser.id}/documents`, {
        method: "POST", credentials: "include", body: fd,
      });
      if (!res.ok) throw new Error();
      const doc = await res.json();
      setDocuments((prev) => [doc, ...prev]);
      toast({ title: t("documentUploaded") });
    } catch {
      toast({ title: t("uploadFailed"), variant: "destructive" });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDeleteDoc = async (docId: number) => {
    if (!selectedUser) return;
    try {
      await fetch(`/api/users/${selectedUser.id}/documents/${docId}`, { method: "DELETE", credentials: "include" });
      setDocuments((prev) => prev.filter((d) => d.id !== docId));
      toast({ title: t("documentRemoved") });
    } catch {
      toast({ title: t("failedRemoveDocument"), variant: "destructive" });
    }
  };

  const handleCreateStaff = () => {
    if (!addName || !addMobile || !addPin) {
      toast({ title: t("staffFieldsRequired"), variant: "destructive" });
      return;
    }
    createUser.mutate(
      { data: { name: addName, mobile: addMobile, pin: addPin, role: addRole } as any },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListUsersQueryKey() });
          toast({ title: addRole === "manager" ? t("managerAdded") : t("workerAdded") });
          setShowAdd(false);
          setAddName(""); setAddMobile(""); setAddPin(""); setAddRole("worker");
          setAddEmail(""); setAddAddress(""); setAddJoining(new Date().toISOString().split("T")[0]);
        },
        onError: () => toast({ title: t("failedAddStaff"), variant: "destructive" }),
      }
    );
  };

  const staffDeleteErrorMessage = (err: unknown) => {
    if (err && typeof err === "object" && "data" in err) {
      const data = (err as { data?: { error?: string } }).data;
      if (typeof data?.error === "string" && data.error.trim()) return data.error;
    }
    if (err instanceof Error && err.message.trim()) return err.message;
    return t("failedRemoveStaff");
  };

  const handleDelete = (id: number) => {
    deleteUser.mutate({ id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListUsersQueryKey() });
        queryClient.invalidateQueries({ queryKey: ["users-archived"] });
        toast({ title: t("staffRemoved") });
        setShowDeleteConfirm(false);
        setSelectedUser(null);
      },
      onError: (err) => toast({ title: staffDeleteErrorMessage(err), variant: "destructive" }),
    });
  };

  const staffUsers = (users as any[] ?? []).filter(
    (u: any) => u.role !== "customer" && u.status !== "archived",
  );

  const canRemoveStaff = (target: { id?: number; role?: string; status?: string }) => {
    if (!currentUser || target.id === currentUser.id) return false;
    if (target.role === "owner") return false;
    if (target.status === "archived") return false;
    if (currentUser.role === "owner") return true;
    if (currentUser.role === "manager") return target.role === "worker";
    return false;
  };

  return (
    <div className="mlj-page-canvas">
      <div className="mlj-page-inner">
        {/* Header */}
        <div className="flex items-center gap-3 mb-6">
          <button onClick={() => navigate("/")} className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-card border border-border hover:bg-secondary transition-all active:scale-95">
            <ArrowLeft size={18} className="text-foreground" />
            <span className="text-sm font-medium">{t("back")}</span>
          </button>
          <h1 className="text-xl font-bold text-foreground">{t("team")}</h1>
          <div className="ml-auto flex items-center gap-2">
            <button onClick={() => setShowAdd(true)} className="w-11 h-11 bg-primary rounded-xl flex items-center justify-center active:scale-90 transition-all">
              <Plus size={22} className="text-primary-foreground" />
            </button>
          </div>
        </div>

        {/* Staff list */}
        {isLoading ? (
          <div className="flex flex-col gap-3">
            {[0, 1, 2].map((i) => <div key={i} className="h-20 rounded-2xl bg-card animate-pulse" />)}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {staffUsers.map((u: any, i: number) => {
              const rs = ROLE_COLORS[u.role] ?? ROLE_COLORS.worker;
              const isInactive = u.status === "inactive";
              return (
                <motion.button key={u.id}
                  initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}
                  onClick={() => openProfile(u)}
                  className={`flex items-center gap-3 bg-card border rounded-2xl p-4 text-left hover:border-primary/40 hover:bg-primary/5 transition-all active:scale-[0.99] ${isInactive ? "opacity-60" : ""} border-border`}>
                  <div className="relative">
                    <UserAvatar name={u.name} user={u} />
                    <div className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-card ${isInactive ? "bg-rose-500" : "bg-emerald-500"}`} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="font-semibold text-foreground truncate">{u.name}</p>
                      {u.role === "manager" && <ShieldCheck size={14} className="text-violet-400 shrink-0" />}
                    </div>
                    <p className="text-sm text-muted-foreground">{u.mobile}</p>
                  </div>
                  <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${rs.bg} ${rs.text} ${rs.border}`}>
                    {roleLabel(u.role)}
                  </span>
                  <ChevronRight size={16} className="text-muted-foreground shrink-0" />
                </motion.button>
              );
            })}
            {staffUsers.length === 0 && (
              <div className="text-center py-12 text-muted-foreground">
                <p className="mb-1 font-semibold">{t("noStaffYet")}</p>
                <p className="text-sm">{t("tapToAddStaff")}</p>
              </div>
            )}
            {archivedUsers.length > 0 && (
              <div className="mt-6">
                <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">
                  {t("archivedStaff")}
                </h2>
                <div className="flex flex-col gap-3">
                  {(archivedUsers as any[])
                    .filter((u) => u.role !== "customer")
                    .map((u: any) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => openProfile(u)}
                        className="flex items-center gap-3 bg-card/60 border border-border rounded-2xl p-4 text-left opacity-80 hover:opacity-100"
                      >
                        <UserAvatar name={u.name} user={u} />
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-foreground truncate">{u.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {u.mobile}
                            {u.archived_at ? ` · ${String(u.archived_at).slice(0, 10)}` : ""}
                          </p>
                        </div>
                        <span className="text-[10px] bg-muted text-muted-foreground px-2 py-0.5 rounded-full">
                          archived
                        </span>
                      </button>
                    ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Staff Profile Bottom Sheet ── */}
      <AnimatePresence>
        {selectedUser && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 flex items-end z-50"
            onClick={(e) => { if (e.target === e.currentTarget) setSelectedUser(null); }}>
            <motion.div initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 28, stiffness: 280 }}
              className="w-full bg-card rounded-t-3xl max-h-[92vh] flex flex-col">

              {/* Sheet header */}
              <div className="flex items-center gap-3 px-5 pt-5 pb-4 border-b border-border shrink-0">
                <UserAvatar name={selectedUser.name} user={selectedUser} size="lg" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-bold text-foreground text-lg truncate">{selectedUser.name}</p>
                    {(selectedUser.status ?? "active") === "inactive" && (
                      <span className="text-[10px] bg-rose-500/20 text-rose-400 border border-rose-500/30 px-2 py-0.5 rounded-full">{t("inactiveBadge")}</span>
                    )}
                  </div>
                  <p className="text-sm text-muted-foreground">{selectedUser.mobile}</p>
                </div>
                <button onClick={() => setSelectedUser(null)} className="w-9 h-9 bg-secondary rounded-full flex items-center justify-center shrink-0">
                  <X size={16} className="text-muted-foreground" />
                </button>
              </div>

              {/* Tabs */}
              <div className="flex gap-1 px-5 py-3 shrink-0">
                {(["profile", "documents"] as const).map((tab) => (
                  <button key={tab} onClick={() => setActiveTab(tab)}
                    className={`flex-1 h-9 rounded-xl text-sm font-semibold border transition-all ${activeTab === tab ? "bg-primary text-primary-foreground border-primary" : "bg-secondary border-border text-muted-foreground"}`}>
                    {tab === "profile" ? `👤 ${t("profileTab")}` : `📁 ${t("idProofsTab")}`}
                  </button>
                ))}
              </div>

              <div className="overflow-y-auto flex-1 min-h-0 px-5">

                {/* ── Profile Tab ── */}
                {activeTab === "profile" && (
                  <div className="flex flex-col gap-4 pt-1 pb-4">

                    {/* Role & Status (non-owners only) */}
                    {selectedUser.role !== "owner" && (
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs text-muted-foreground mb-1.5">{t("roleLabel")}</label>
                          <div className="flex gap-1.5">
                            {(["worker", "manager"] as const).map((r) => (
                              <button key={r} onClick={() => setEditRole(r)}
                                className={`flex-1 h-9 rounded-xl border text-xs font-semibold transition-all active:scale-95 ${editRole === r ? "bg-primary text-primary-foreground border-primary" : "bg-secondary border-border text-muted-foreground"}`}>
                                {r === "manager" ? `👔 ${t("roleShortMgr")}` : `👷 ${t("roleShortWorker")}`}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs text-muted-foreground mb-1.5">{t("statusLabel")}</label>
                          <div className="flex gap-1.5">
                            {(["active", "inactive"] as const).map((s) => (
                              <button key={s} onClick={() => setEditStatus(s)}
                                className={`flex-1 h-9 rounded-xl border text-xs font-semibold transition-all active:scale-95 ${editStatus === s
                                  ? s === "active" ? "bg-emerald-600 text-white border-emerald-600" : "bg-rose-600 text-white border-rose-600"
                                  : "bg-secondary border-border text-muted-foreground"}`}>
                                {s === "active" ? "✅" : "⛔"}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                    <div>
                      <label className="block text-xs text-muted-foreground mb-1.5 flex items-center gap-1"><Edit3 size={11} /> {t("fullName")}</label>
                      <input value={editName} onChange={(e) => setEditName(e.target.value)}
                        className="w-full h-11 bg-background border border-border rounded-xl px-3 text-foreground focus:outline-none focus:border-primary text-sm" />
                    </div>

                    <div>
                      <label className="block text-xs text-muted-foreground mb-1.5 flex items-center gap-1"><Phone size={11} /> {t("mobile")}</label>
                      <input type="tel" value={editMobile} onChange={(e) => setEditMobile(e.target.value)}
                        className="w-full h-11 bg-background border border-border rounded-xl px-3 text-foreground focus:outline-none focus:border-primary text-sm" />
                    </div>

                    <div>
                      <label className="block text-xs text-muted-foreground mb-1.5 flex items-center gap-1"><Mail size={11} /> {t("emailLabel")}</label>
                      <input type="email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} placeholder={t("emailOptionalPh")}
                        className="w-full h-11 bg-background border border-border rounded-xl px-3 text-foreground focus:outline-none focus:border-primary text-sm" />
                    </div>

                    <div>
                      <label className="block text-xs text-muted-foreground mb-1.5 flex items-center gap-1"><MapPin size={11} /> {t("address")}</label>
                      <textarea value={editAddress} onChange={(e) => setEditAddress(e.target.value)} placeholder={t("addressOptionalPh")} rows={2}
                        className="w-full bg-background border border-border rounded-xl px-3 py-2.5 text-foreground focus:outline-none focus:border-primary text-sm resize-none" />
                    </div>

                    <div>
                      <label className="block text-xs text-muted-foreground mb-1.5 flex items-center gap-1"><Calendar size={11} /> {t("joiningDateLabel")}</label>
                      <input type="date" value={editJoining} onChange={(e) => setEditJoining(e.target.value)}
                        className="w-full h-11 bg-background border border-border rounded-xl px-3 text-foreground focus:outline-none focus:border-primary text-sm" />
                    </div>

                    <div>
                      <label className="block text-xs text-muted-foreground mb-1.5 flex items-center gap-1"><StickyNote size={11} /> {t("notes")}</label>
                      <textarea value={editNotes} onChange={(e) => setEditNotes(e.target.value)} placeholder={t("internalNotesPh")} rows={2}
                        className="w-full bg-background border border-border rounded-xl px-3 py-2.5 text-foreground focus:outline-none focus:border-primary text-sm resize-none" />
                    </div>

                    {/* PIN Reset — owner only */}
                    {currentUser?.role === "owner" && (
                      <div className="border-t border-border pt-3">
                        <button onClick={() => setShowPinReset((v) => !v)}
                          className="flex items-center gap-2 text-sm font-semibold text-primary hover:opacity-80 transition-all">
                          <KeyRound size={15} /> {showPinReset ? t("cancelPinReset") : t("resetLoginPin")}
                        </button>
                        <AnimatePresence>
                          {showPinReset && (
                            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                              className="overflow-hidden mt-3">
                              <input type="password" value={newPin} onChange={(e) => setNewPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                                placeholder={t("newPinPh6")} maxLength={6}
                                className="w-full h-11 bg-background border border-primary/40 rounded-xl px-3 text-foreground focus:outline-none focus:border-primary text-sm tracking-widest text-center" />
                              <p className="text-xs text-muted-foreground mt-1">{t("pinUpdateOnSave")}</p>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    )}

                  </div>
                )}

                {/* ── Documents Tab ── */}
                {activeTab === "documents" && (
                  <div className="flex flex-col gap-4 pt-2 pb-4">
                    {/* Upload panel */}
                    <div className="bg-primary/5 border border-primary/20 rounded-2xl p-4">
                      <p className="text-xs font-semibold text-primary mb-3 uppercase tracking-wide">{t("uploadIdDocument")}</p>
                      <div className="grid grid-cols-3 gap-1.5 mb-3">
                        {DOC_TYPE_OPTIONS.map((d) => (
                          <button key={d.key} onClick={() => setUploadDocType(d.key)}
                            className={`flex flex-col items-center py-2.5 px-1 rounded-xl border text-center transition-all active:scale-95 ${uploadDocType === d.key ? "bg-primary text-primary-foreground border-primary" : "bg-background border-border text-muted-foreground"}`}>
                            <span className="text-lg mb-0.5">{d.icon}</span>
                            <span className="text-[9px] font-semibold leading-tight">{docTypeLabel(d.key, lang)}</span>
                          </button>
                        ))}
                      </div>
                      <button onClick={() => fileInputRef.current?.click()} disabled={uploading}
                        className="w-full h-11 bg-primary text-primary-foreground rounded-xl font-semibold text-sm flex items-center justify-center gap-2 active:scale-95 transition-all disabled:opacity-50">
                        {uploading
                          ? <><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> {t("uploading")}</>
                          : <><Upload size={15} /> {t("chooseFileUpload")}</>}
                      </button>
                      <input ref={fileInputRef} type="file" accept="image/*,application/pdf" className="hidden"
                        onChange={(e) => { const f = e.target.files?.[0]; if (f) handleUploadDoc(f); }} />
                      <p className="text-[10px] text-muted-foreground mt-2 text-center">{t("docUploadHint")}</p>
                    </div>

                    {/* Document list */}
                    {docsLoading ? (
                      <div className="flex justify-center py-8">
                        <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                      </div>
                    ) : documents.length === 0 ? (
                      <div className="text-center py-8">
                        <FileText size={36} className="text-muted-foreground mx-auto mb-3 opacity-40" />
                        <p className="text-muted-foreground text-sm">{t("noDocumentsYet")}</p>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {documents.map((doc: any) => {
                          const dt = DOC_TYPE_OPTIONS.find((d) => d.key === doc.doc_type) ?? DOC_TYPE_OPTIONS[4];
                          const fileUrl = doc.fileUrl ?? doc.file_url ?? doc.storage_path ?? doc.file_path ?? `/api/users/${selectedUser?.id}/documents/${doc.id}/file`;
                          return (
                            <div key={doc.id} className="flex items-center gap-3 p-3 bg-background border border-border rounded-xl">
                              <span className="text-2xl">{dt.icon}</span>
                              <div className="flex-1 min-w-0">
                                <p className="font-semibold text-foreground text-sm truncate">{doc.doc_name ?? doc.original_name ?? docTypeLabel(doc.doc_type ?? "other", lang)}</p>
                                <p className="text-xs text-muted-foreground">{docTypeLabel(doc.doc_type ?? "other", lang)} · {new Date(doc.uploaded_at ?? doc.createdAt).toLocaleDateString("en-IN")}</p>
                              </div>
                              <a href={fileUrl} target="_blank" rel="noopener noreferrer"
                                className="w-8 h-8 bg-primary/10 rounded-lg flex items-center justify-center hover:bg-primary/20 transition-all">
                                <Eye size={14} className="text-primary" />
                              </a>
                              <a href={fileUrl} download
                                className="w-8 h-8 bg-emerald-500/10 rounded-lg flex items-center justify-center hover:bg-emerald-500/20 transition-all">
                                <Download size={14} className="text-emerald-400" />
                              </a>
                              <button onClick={() => setDocToDelete(doc.id)}
                                className="w-8 h-8 bg-destructive/10 rounded-lg flex items-center justify-center hover:bg-destructive/20 transition-all">
                                <X size={14} className="text-destructive" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {activeTab === "profile" && (
                <div className="shrink-0 px-5 pt-3 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] border-t border-border bg-card space-y-2">
                  <button onClick={handleSaveProfile} disabled={saving}
                    className="w-full py-4 bg-primary text-primary-foreground rounded-2xl font-bold text-base disabled:opacity-40 active:scale-95 transition-all">
                    {saving ? t("saving") : t("saveChanges")}
                  </button>
                  {canRemoveStaff(selectedUser) && (
                    <button onClick={() => setShowDeleteConfirm(true)}
                      className="w-full h-11 bg-destructive/15 border border-destructive/30 text-destructive rounded-2xl font-semibold text-sm flex items-center justify-center gap-2 active:scale-95 transition-all">
                      <Trash2 size={15} /> {t("removeStaffMember")}
                    </button>
                  )}
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Delete confirmation modal */}
      <AnimatePresence>
        {showDeleteConfirm && selectedUser && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/70 flex items-center justify-center px-6 z-[60]">
            <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
              className="w-full max-w-sm bg-card rounded-3xl p-6 flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 bg-destructive/15 rounded-full flex items-center justify-center">
                  <AlertTriangle size={22} className="text-destructive" />
                </div>
                <div>
                  <p className="font-bold text-foreground">{t("removeStaffConfirm")}</p>
                  <p className="text-sm text-muted-foreground">{selectedUser.name}</p>
                </div>
              </div>
              <p className="text-sm text-muted-foreground">{t("removeStaffWarning")}</p>
              <div className="flex gap-2">
                <button onClick={() => setShowDeleteConfirm(false)}
                  className="flex-1 h-11 bg-secondary rounded-xl font-semibold text-sm text-foreground active:scale-95 transition-all">{t("cancel")}</button>
                <button onClick={() => handleDelete(selectedUser.id)} disabled={deleteUser.isPending}
                  className="flex-1 h-11 bg-destructive text-white rounded-xl font-semibold text-sm active:scale-95 transition-all disabled:opacity-50">
                  {deleteUser.isPending ? t("removing") : t("delete")}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Add staff bottom sheet */}
      <AnimatePresence>
        {showAdd && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 flex items-end z-50"
            onClick={(e) => { if (e.target === e.currentTarget) setShowAdd(false); }}>
            <motion.div initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 28, stiffness: 300 }}
              className="w-full bg-card rounded-t-3xl max-h-[85vh] flex flex-col">
              <div className="overflow-y-auto flex-1 min-h-0 p-5 flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xl font-bold text-foreground">{t("addTeamMember")}</h3>
                  <button onClick={() => setShowAdd(false)} className="w-9 h-9 bg-secondary rounded-full flex items-center justify-center">
                    <X size={16} className="text-muted-foreground" />
                  </button>
                </div>

                <div className="flex gap-2">
                  {(["worker", "manager"] as const).map((r) => (
                    <button key={r} onClick={() => setAddRole(r)}
                      className={`flex-1 py-3 rounded-xl border text-sm font-semibold transition-all active:scale-95 ${addRole === r ? "bg-primary text-primary-foreground border-primary" : "bg-secondary border-border text-muted-foreground"}`}>
                      {r === "manager" ? `👔 ${t("roleManager")}` : `👷 ${t("roleWorker")}`}
                    </button>
                  ))}
                </div>

                <input value={addName} onChange={(e) => setAddName(e.target.value)} placeholder={t("fullNameRequiredPh")}
                  className="h-12 bg-background border border-border rounded-xl px-4 text-foreground focus:outline-none focus:border-primary text-sm" />
                <input type="tel" value={addMobile} onChange={(e) => setAddMobile(e.target.value)} placeholder={t("mobileRequiredPh")}
                  className="h-12 bg-background border border-border rounded-xl px-4 text-foreground focus:outline-none focus:border-primary text-sm" />
                <input type="password" value={addPin} onChange={(e) => setAddPin(e.target.value.replace(/\D/g,"").slice(0,6))}
                  placeholder={t("loginPinPh6")} maxLength={6}
                  className="h-12 bg-background border border-border rounded-xl px-4 text-foreground focus:outline-none focus:border-primary text-sm tracking-widest text-center" />
                <input type="email" value={addEmail} onChange={(e) => setAddEmail(e.target.value)} placeholder={t("emailOptionalPh")}
                  className="h-12 bg-background border border-border rounded-xl px-4 text-foreground focus:outline-none focus:border-primary text-sm" />
                <input value={addAddress} onChange={(e) => setAddAddress(e.target.value)} placeholder={t("addressOptionalPh")}
                  className="h-12 bg-background border border-border rounded-xl px-4 text-foreground focus:outline-none focus:border-primary text-sm" />
                <div>
                  <label className="block text-xs text-muted-foreground mb-1.5">{t("joiningDateLabel")}</label>
                  <input type="date" value={addJoining} onChange={(e) => setAddJoining(e.target.value)}
                    className="w-full h-11 bg-background border border-border rounded-xl px-3 text-foreground focus:outline-none focus:border-primary text-sm" />
                </div>

              </div>
              <div className="shrink-0 p-5 pt-0 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] border-t border-border bg-card">
                <button onClick={handleCreateStaff} disabled={createUser.isPending}
                  className="w-full h-14 bg-primary text-primary-foreground rounded-2xl text-base font-bold disabled:opacity-40 active:scale-95 transition-all">
                  {createUser.isPending ? t("adding") : t("addTeamMember")}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      <ConsequentialConfirm
        open={docToDelete != null}
        title={t("delete")}
        body={t("cannotBeUndone")}
        confirmLabel={t("delete")}
        cancelLabel={t("cancel")}
        destructive
        onCancel={() => setDocToDelete(null)}
        onConfirm={() => {
          const id = docToDelete;
          setDocToDelete(null);
          if (id != null) void handleDeleteDoc(id);
        }}
      />
    </div>
  );
}
