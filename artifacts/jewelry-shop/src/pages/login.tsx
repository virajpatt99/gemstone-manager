import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import { Delete } from "lucide-react";
import logoUrl from "/logo.jpeg";
import { useLogin, getGetDashboardSummaryQueryKey, getListProductsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { getGetMeQueryKey } from "@workspace/api-client-react";
import { useAuth } from "@/contexts/AuthContext";
import { useLang } from "@/contexts/LangContext";

function WelcomeSplash({ onDone }: { onDone: () => void }) {
  const { t } = useLang();

  useEffect(() => {
    const timer = setTimeout(onDone, 2000);
    return () => clearTimeout(timer);
  }, [onDone]);

  return (
    <motion.div
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.5 }}
      className="fixed inset-0 bg-[hsl(28_22%_3%/0.88)] backdrop-blur-sm flex flex-col items-center justify-center z-50 gap-5"
    >
      <motion.div
        initial={{ scale: 0.7, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
        className="w-32 h-32 rounded-2xl shadow-xl border border-primary/30 bg-card flex items-center justify-center p-1"
      >
        <img src={logoUrl} alt="Mavji Laxman Jewellers" className="w-full h-full object-contain rounded-xl" />
      </motion.div>
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.4, duration: 0.5 }}
        className="flex flex-col items-center gap-1"
      >
        <h1 className="text-2xl font-bold text-foreground text-center">{t("welcomeTitle")}</h1>
        <h2 className="text-xl font-bold text-primary text-center">MAVJIBHAI LAXMANBHAI JEWELLERS</h2>
      </motion.div>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: [0, 1, 0] }}
        transition={{ delay: 1, duration: 1.2, repeat: Infinity }}
        className="w-1.5 h-1.5 rounded-full bg-primary"
      />
    </motion.div>
  );
}

export default function LoginPage() {
  const [, navigate] = useLocation();
  const { user } = useAuth();
  const { t } = useLang();
  const queryClient = useQueryClient();
  const [mobile, setMobile] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [step, setStep] = useState<"mobile" | "pin">("mobile");
  const [showSplash, setShowSplash] = useState(true);
  const login = useLogin();

  useEffect(() => {
    if (user) {
      navigate(user.role === "customer" ? "/my-purchases" : "/");
    }
  }, [user, navigate]);

  const handlePinKey = (key: string) => {
    if (key === "⌫") {
      setPin((p) => p.slice(0, -1));
    } else if (key !== "" && pin.length < 4) {
      const next = pin + key;
      setPin(next);
      if (next.length === 4) {
        handleLogin(next);
      }
    }
  };

  const handleLogin = (pinValue: string) => {
    setError("");
    login.mutate(
      { data: { mobile, pin: pinValue } },
      {
        onSuccess: (user: any) => {
          queryClient.invalidateQueries({ queryKey: getGetMeQueryKey() });
          queryClient.invalidateQueries({ queryKey: getListProductsQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() });
          navigate(user.role === "customer" ? "/my-purchases" : "/");
        },
        onError: () => {
          setError(t("wrongCredentials"));
          setPin("");
        },
      }
    );
  };

  const handleMobileKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && mobile.length >= 6) {
      setStep("pin");
    }
  };

  return (
    <>
      <AnimatePresence>
        {showSplash && <WelcomeSplash onDone={() => setShowSplash(false)} />}
      </AnimatePresence>

      <div className="relative z-[1] min-h-screen flex flex-col items-center justify-center px-6 py-8">
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col items-center gap-2 mb-10"
        >
          <div className="w-28 h-28 rounded-2xl shadow-lg border border-primary/30 bg-card flex items-center justify-center p-1">
            <img src={logoUrl} alt="Mavji Laxman Jewellers" className="w-full h-full object-contain rounded-xl" />
          </div>
          <h1 className="text-xl font-bold text-foreground mt-2 text-center">MAVJIBHAI LAXMANBHAI JEWELLERS</h1>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="w-full max-w-sm mlj-card p-6 md:p-8"
        >
          {step === "mobile" ? (
            <div className="flex flex-col gap-5">
              <div>
                <label className="block text-muted-foreground text-sm mb-2 font-medium">{t("mobileNumber")}</label>
                <input
                  data-testid="input-mobile"
                  type="tel"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  onKeyDown={handleMobileKeyDown}
                  placeholder={t("enterMobile")}
                  className="w-full h-14 bg-card border border-border rounded-xl px-4 text-lg text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary transition-colors"
                  maxLength={15}
                  autoFocus
                />
              </div>
              <button
                data-testid="button-continue"
                disabled={mobile.length < 6}
                onClick={() => setStep("pin")}
                className="w-full h-14 bg-primary text-primary-foreground rounded-xl text-lg font-semibold disabled:opacity-40 active:scale-95 transition-all"
              >
                {t("continueBtn")}
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-6">
              <div className="flex flex-col items-center gap-1">
                <p className="text-muted-foreground text-sm">{t("enterPin")}</p>
                <p className="text-foreground font-medium">{mobile}</p>
              </div>

              <div className="flex gap-4">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className={`w-4 h-4 rounded-full border-2 transition-all ${
                      i < pin.length ? "bg-primary border-primary" : "border-muted-foreground"
                    }`}
                  />
                ))}
              </div>

              <AnimatePresence>
                {error && (
                  <motion.p
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="text-destructive text-sm text-center"
                  >
                    {error}
                  </motion.p>
                )}
              </AnimatePresence>

              <div className="grid grid-cols-3 gap-3 w-full">
                {["1","2","3","4","5","6","7","8","9","","0","⌫"].map((key, i) => (
                  <button
                    key={i}
                    data-testid={`pin-key-${key || "empty"}`}
                    onClick={() => handlePinKey(key)}
                    disabled={key === "" || login.isPending}
                    className={`h-16 rounded-2xl text-xl font-semibold transition-all active:scale-90 ${
                      key === ""
                        ? "opacity-0 pointer-events-none"
                        : key === "⌫"
                        ? "bg-secondary text-foreground"
                        : "bg-card border border-border text-foreground hover:border-primary/50 active:bg-primary/20"
                    }`}
                  >
                    {key === "⌫" ? <Delete size={20} className="mx-auto" /> : key}
                  </button>
                ))}
              </div>

              <button
                onClick={() => { setStep("mobile"); setPin(""); setError(""); }}
                className="text-muted-foreground text-sm underline"
              >
                {t("changeNumber")}
              </button>
            </div>
          )}
        </motion.div>
      </div>
    </>
  );
}
