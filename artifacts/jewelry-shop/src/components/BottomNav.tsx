import { useLocation } from "wouter";
import { Home, Package, ShoppingBag, Users, Settings, UserCircle, FileText, BarChart2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useLang } from "@/contexts/LangContext";
import { motion } from "framer-motion";

export function BottomNav() {
  const [location, navigate] = useLocation();
  const { user } = useAuth();
  const { t } = useLang();

  if (!user) return null;

  const ownerTabs = [
    { href: "/", icon: Home, label: t("home") },
    { href: "/sales", icon: ShoppingBag, label: t("sales") },
    { href: "/products", icon: Package, label: t("products") },
    { href: "/customers", icon: Users, label: t("customers") },
    { href: "/bills", icon: FileText, label: t("bills") },
    { href: "/reports", icon: BarChart2, label: "Reports" },
    { href: "/workers", icon: Settings, label: t("workers") },
    { href: "/profile", icon: UserCircle, label: t("profile") },
  ];

  const managerTabs = [
    { href: "/", icon: Home, label: t("home") },
    { href: "/sales", icon: ShoppingBag, label: t("sales") },
    { href: "/products", icon: Package, label: t("products") },
    { href: "/customers", icon: Users, label: t("customers") },
    { href: "/bills", icon: FileText, label: t("bills") },
    { href: "/reports", icon: BarChart2, label: "Reports" },
    { href: "/profile", icon: UserCircle, label: t("profile") },
  ];

  const workerTabs = [
    { href: "/", icon: Home, label: t("home") },
    { href: "/sales", icon: ShoppingBag, label: t("sales") },
    { href: "/products", icon: Package, label: t("products") },
    { href: "/customers", icon: Users, label: t("customers") },
    { href: "/bills", icon: FileText, label: t("bills") },
    { href: "/profile", icon: UserCircle, label: t("profile") },
  ];

  const customerTabs = [
    { href: "/my-purchases", icon: ShoppingBag, label: t("purchases") },
    { href: "/profile", icon: UserCircle, label: t("profile") },
  ];

  const tabs =
    user.role === "owner" ? ownerTabs :
    user.role === "manager" ? managerTabs :
    user.role === "customer" ? customerTabs :
    workerTabs;

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 border-t border-border bg-card/98 backdrop-blur-sm safe-area-bottom">
      {/* On desktop (sm+): always spread evenly. On mobile: scroll if 7 tabs, spread if ≤6 */}
      <div
        className="flex items-center px-1 py-1 justify-around sm:justify-around overflow-x-auto sm:overflow-x-visible"
        style={{ scrollbarWidth: "none", msOverflowStyle: "none" } as React.CSSProperties}
      >
        {tabs.map((tab) => {
          const isActive = location === tab.href || (tab.href !== "/" && location.startsWith(tab.href));
          return (
            <button
              key={tab.href}
              onClick={() => navigate(tab.href)}
              className="relative flex flex-col items-center justify-center gap-0.5 flex-1 min-w-[44px] py-1.5 px-1 rounded-xl transition-all active:scale-95 hover:bg-primary/10"
            >
              {isActive && (
                <motion.div
                  layoutId="bottom-nav-indicator"
                  className="absolute inset-0 bg-primary/15 rounded-xl"
                  transition={{ type: "spring", stiffness: 500, damping: 35 }}
                />
              )}
              <tab.icon
                size={21}
                className={isActive ? "text-primary relative z-10" : "text-muted-foreground relative z-10"}
                strokeWidth={isActive ? 2.5 : 1.8}
              />
              <span className={`text-[10px] font-semibold leading-tight text-center truncate w-full relative z-10 ${isActive ? "text-primary" : "text-muted-foreground"}`}>
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
