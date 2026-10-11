import { useState, useRef } from "react";
import { motion } from "framer-motion";
import { Edit2, Lock, Check, X, LogOut, Globe, Camera } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useUpdateProfile, getGetMeQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useLogout } from "@workspace/api-client-react";
import { useLang } from "@/contexts/LangContext";
import { LANGUAGES } from "@/lib/i18n";
import { pickUserAvatarUrl, resolveAvatarDisplaySrc } from "@/lib/userAvatar";

export default function ProfilePage() {
  const { user, refetch } = useAuth();
  const queryClient = useQueryClient();
  const [, navigate] = useLocation();
  const updateProfile = useUpdateProfile();
  const logout = useLogout();
  const { lang, setLang, t } = useLang();

  const [editingName, setEditingName] = useState(false);
  const [nameValue, setNameValue] = useState(user?.name ?? "");
  const [nameError, setNameError] = useState("");

  const [changingPin, setChangingPin] = useState(false);
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [pinError, setPinError] = useState("");
  const [pinSuccess, setPinSuccess] = useState(false);

  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const roleKey = user?.role === "owner" ? "roleOwner" : user?.role === "customer" ? "roleCustomer" : user?.role === "manager" ? "roleManager" : "roleWorker";
  const roleColor =
    user?.role === "owner" ? "bg-amber-500/20 text-amber-400 border-amber-500/30" :
    user?.role === "manager" ? "bg-violet-500/20 text-violet-400 border-violet-500/30" :
    user?.role === "customer" ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/30" :
    "bg-blue-500/20 text-blue-400 border-blue-500/30";

  const handleSaveName = () => {
    setNameError("");
    if (nameValue.trim().length < 2) { setNameError(t("nameTooShort")); return; }
    updateProfile.mutate(
      { data: { name: nameValue.trim() } },
      {
        onSuccess: () => { queryClient.invalidateQueries({ queryKey: getGetMeQueryKey() }); refetch(); setEditingName(false); },
        onError: () => { setNameError("Failed to update name. Try again."); },
      }
    );
  };

  const handleSavePin = () => {
    setPinError(""); setPinSuccess(false);
    if (!currentPin || currentPin.length !== 4) { setPinError(t("currentPin") + " required (4 digits)"); return; }
    if (!newPin || newPin.length !== 4 || !/^\d{4}$/.test(newPin)) { setPinError(t("newPin") + " must be 4 digits"); return; }
    if (newPin !== confirmPin) { setPinError(t("confirmPin") + " does not match"); return; }
    updateProfile.mutate(
      { data: { currentPin, newPin } },
      {
        onSuccess: () => { setCurrentPin(""); setNewPin(""); setConfirmPin(""); setChangingPin(false); setPinSuccess(true); setTimeout(() => setPinSuccess(false), 3000); },
        onError: (err: any) => { const msg = err?.response?.data?.error ?? t("failed"); setPinError(msg); },
      }
    );
  };

  const handleLogout = () => {
    logout.mutate(undefined, {
      onSuccess: () => { queryClient.invalidateQueries({ queryKey: getGetMeQueryKey() }); navigate("/login"); },
    });
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) { setPhotoError(t("selectFile")); return; }
    if (file.size > 5 * 1024 * 1024) { setPhotoError("Image must be under 5MB"); return; }

    setUploadingPhoto(true);
    setPhotoError("");
    try {
      const formData = new FormData();
      formData.append("avatar", file);
      const uploadRes = await fetch("/api/auth/upload-avatar", {
        method: "POST",
        credentials: "include",
        body: formData,
      });
      if (!uploadRes.ok) throw new Error("Upload failed");
      const { avatarUrl } = await uploadRes.json();

      updateProfile.mutate(
        { data: { avatarUrl } },
        {
          onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: getGetMeQueryKey() });
            refetch();
          },
          onError: () => setPhotoError(t("uploadFailed")),
        }
      );
    } catch {
      setPhotoError("Upload failed. Try again.");
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const initial = (user?.name ?? "?")[0].toUpperCase();
  const avatarSrc = resolveAvatarDisplaySrc(pickUserAvatarUrl(user), user?.id);

  return (
    <div className="mlj-page-canvas">
      <div className="mlj-page-inner pb-6">

        <div className="flex items-center justify-between mb-8">
          <h1 className="text-xl font-bold text-foreground">{t("myProfile")}</h1>
          <button onClick={handleLogout} disabled={logout.isPending}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-secondary active:scale-90 transition-all">
            <LogOut size={16} className="text-muted-foreground" />
            <span className="text-muted-foreground text-sm font-medium">{t("logout")}</span>
          </button>
        </div>

        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
          className="flex flex-col items-center gap-3 mb-8">
          <div className="relative">
            <div className="w-20 h-20 rounded-full bg-primary/20 border-2 border-primary/40 overflow-hidden flex items-center justify-center">
              {avatarSrc ? (
                <img src={avatarSrc} alt={user?.name} className="w-full h-full object-cover" />
              ) : (
                <span className="text-3xl font-bold text-primary">{initial}</span>
              )}
            </div>
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingPhoto}
              className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-primary flex items-center justify-center shadow-md border-2 border-background active:scale-90 transition-all disabled:opacity-50"
            >
              {uploadingPhoto ? (
                <div className="w-3 h-3 border-2 border-primary-foreground/50 border-t-primary-foreground rounded-full animate-spin" />
              ) : (
                <Camera size={13} className="text-primary-foreground" />
              )}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handlePhotoChange}
            />
          </div>
          {photoError && <p className="text-destructive text-xs text-center">{photoError}</p>}
          {uploadingPhoto && <p className="text-muted-foreground text-xs">{t("uploadingPhoto")}</p>}
          <span className={`text-xs font-semibold px-3 py-1 rounded-full border ${roleColor}`}>{t(roleKey as any)}</span>
        </motion.div>

        <div className="flex flex-col gap-4">
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}
            className="bg-card border border-border rounded-2xl p-4">
            <div className="flex items-center justify-between mb-1">
              <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide">{t("fullName")}</p>
              {!editingName && (
                <button onClick={() => { setEditingName(true); setNameValue(user?.name ?? ""); setNameError(""); }}
                  className="flex items-center gap-1 text-primary text-sm font-medium">
                  <Edit2 size={13} />{t("edit")}
                </button>
              )}
            </div>
            {editingName ? (
              <div className="mt-2 flex flex-col gap-2">
                <input type="text" value={nameValue} onChange={(e) => setNameValue(e.target.value)}
                  className="w-full h-12 bg-background border border-border rounded-xl px-4 text-foreground text-base focus:outline-none focus:border-primary" autoFocus />
                {nameError && <p className="text-destructive text-sm">{nameError}</p>}
                <div className="flex gap-2 mt-1">
                  <button onClick={handleSaveName} disabled={updateProfile.isPending}
                    className="flex-1 h-11 bg-primary text-primary-foreground rounded-xl font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-50">
                    <Check size={16} />{t("save")}
                  </button>
                  <button onClick={() => { setEditingName(false); setNameError(""); }}
                    className="flex-1 h-11 bg-secondary text-foreground rounded-xl font-semibold text-sm flex items-center justify-center gap-2">
                    <X size={16} />{t("cancel")}
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-foreground text-lg font-semibold mt-1">{user?.name}</p>
            )}
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}
            className="bg-card border border-border rounded-2xl p-4">
            <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide mb-1">{t("mobileNumber")}</p>
            <p className="text-foreground text-lg font-semibold">{user?.mobile}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{t("cannotBeChanged")}</p>
          </motion.div>

          {(user?.role === "owner" || user?.role === "customer") && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}
            className="bg-card border border-border rounded-2xl p-4">
            <div className="flex items-center justify-between mb-1">
              <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide">{t("pin")}</p>
              {!changingPin && (
                <button onClick={() => { setChangingPin(true); setPinError(""); setPinSuccess(false); }}
                  className="flex items-center gap-1 text-primary text-sm font-medium">
                  <Lock size={13} />{t("changePin")}
                </button>
              )}
            </div>
            {changingPin ? (
              <div className="mt-2 flex flex-col gap-3">
                {[
                  { label: t("currentPin"), value: currentPin, setter: setCurrentPin },
                  { label: t("newPin"), value: newPin, setter: setNewPin },
                  { label: t("confirmPin"), value: confirmPin, setter: setConfirmPin },
                ].map(({ label, value, setter }) => (
                  <div key={label}>
                    <label className="text-xs text-muted-foreground mb-1 block">{label}</label>
                    <input type="password" inputMode="numeric" maxLength={4} value={value}
                      onChange={(e) => setter(e.target.value.replace(/\D/g, ""))} placeholder="••••"
                      className="w-full h-12 bg-background border border-border rounded-xl px-4 text-foreground text-base focus:outline-none focus:border-primary tracking-widest" />
                  </div>
                ))}
                {pinError && <p className="text-destructive text-sm">{pinError}</p>}
                <div className="flex gap-2">
                  <button onClick={handleSavePin} disabled={updateProfile.isPending}
                    className="flex-1 h-11 bg-primary text-primary-foreground rounded-xl font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-50">
                    <Check size={16} />{t("save")} {t("pin")}
                  </button>
                  <button onClick={() => { setChangingPin(false); setCurrentPin(""); setNewPin(""); setConfirmPin(""); setPinError(""); }}
                    className="flex-1 h-11 bg-secondary text-foreground rounded-xl font-semibold text-sm flex items-center justify-center gap-2">
                    <X size={16} />{t("cancel")}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 mt-1">
                <p className="text-foreground text-lg font-semibold tracking-widest">••••</p>
                {pinSuccess && <span className="text-emerald-400 text-sm font-medium flex items-center gap-1"><Check size={14} />{t("pinUpdated")}</span>}
              </div>
            )}
          </motion.div>
          )}
        </div>

        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 }}
          className="bg-card rounded-2xl border border-border p-5 mt-4">
          <div className="flex items-center gap-2 mb-3">
            <Globe size={16} className="text-primary" />
            <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide">{t("language")}</p>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {LANGUAGES.map((l) => (
              <button key={l.code} onClick={() => setLang(l.code)}
                className={`py-2.5 px-3 rounded-xl border text-sm font-medium transition-all ${lang === l.code ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground hover:border-primary/40"}`}>
                <div className="font-semibold text-xs">{l.native}</div>
                <div className="text-[10px] opacity-70 mt-0.5">{l.label}</div>
              </button>
            ))}
          </div>
        </motion.div>

      </div>
    </div>
  );
}
