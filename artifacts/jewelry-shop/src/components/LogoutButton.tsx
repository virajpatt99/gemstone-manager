import { useState } from "react";
import { useLocation } from "wouter";
import { LogOut } from "lucide-react";
import { useLogout, getGetMeQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "@/contexts/AuthContext";
import { clearAllSaleBillDraftsForUser } from "@/lib/saleBillDraft";

interface LogoutButtonProps {
  overlay?: boolean;
}

export function LogoutButton({ overlay }: LogoutButtonProps) {
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const logout = useLogout();
  const { user } = useAuth();
  const [showConfirm, setShowConfirm] = useState(false);

  const handleConfirm = () => {
    clearAllSaleBillDraftsForUser(user?.id);
    logout.mutate(undefined, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetMeQueryKey() });
        setShowConfirm(false);
        navigate("/login");
      },
    });
  };

  const buttonClass = overlay
    ? "flex items-center gap-1.5 px-3 h-10 bg-black/40 backdrop-blur-sm rounded-xl active:scale-90 transition-all"
    : "flex items-center gap-1.5 px-3 py-2 rounded-xl bg-secondary active:scale-90 transition-all";

  const iconClass = overlay ? "text-white" : "text-muted-foreground";
  const textClass = overlay ? "text-white text-sm font-medium" : "text-muted-foreground text-sm font-medium";

  return (
    <>
      <button
        onClick={() => setShowConfirm(true)}
        data-testid="button-logout"
        className={buttonClass}
        title="Logout"
      >
        <LogOut size={16} className={iconClass} />
        <span className={textClass}>Logout</span>
      </button>

      <AnimatePresence>
        {showConfirm && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 z-[999] flex items-end"
            onClick={() => setShowConfirm(false)}
          >
            <motion.div
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 28, stiffness: 300 }}
              className="w-full bg-card rounded-t-3xl p-6"
              onClick={e => e.stopPropagation()}
            >
              <div className="w-10 h-10 rounded-full bg-destructive/15 flex items-center justify-center mx-auto mb-4">
                <LogOut size={20} className="text-destructive" />
              </div>
              <p className="text-center text-lg font-bold text-foreground mb-1">Logout?</p>
              <p className="text-center text-sm text-muted-foreground mb-6">
                Are you sure you want to log out?
              </p>
              <button
                onClick={handleConfirm}
                disabled={logout.isPending}
                className="w-full h-13 bg-destructive text-white rounded-2xl font-semibold text-base py-3 active:scale-95 transition-all disabled:opacity-50 mb-3"
              >
                {logout.isPending ? "Logging out…" : "Yes, Logout"}
              </button>
              <button
                onClick={() => setShowConfirm(false)}
                className="w-full h-12 bg-secondary text-foreground rounded-2xl font-medium active:scale-95 transition-all"
              >
                Cancel
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
