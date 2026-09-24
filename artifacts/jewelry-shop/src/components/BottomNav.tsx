import { useState } from "react";
import { useLocation } from "wouter";
import { Menu } from "lucide-react";
import { motion } from "framer-motion";
import { useAuth } from "@/contexts/AuthContext";
import { useLang } from "@/contexts/LangContext";
import { NavMoreMenu } from "@/components/NavMoreMenu";
import {
  getCustomerMobilePrimaryItems,
  getStaffMobilePrimaryItems,
  getStaffMobileSecondaryItems,
  isAnyNavItemActive,
  isNavItemActive,
  usesStaffMobileNav,
} from "@/lib/navConfig";

export function BottomNav() {
  const [location, navigate] = useLocation();
  const { user } = useAuth();
  const { t } = useLang();
  const [moreOpen, setMoreOpen] = useState(false);

  if (!user) return null;

  const customerPrimary = getCustomerMobilePrimaryItems(user.role);
  const staffPrimary = getStaffMobilePrimaryItems(user.role);
  const staffSecondary = getStaffMobileSecondaryItems(user.role);
  const showMore = usesStaffMobileNav(user.role) && staffSecondary.length > 0;
  const moreActive = isAnyNavItemActive(staffSecondary, location);

  const tabs = customerPrimary.length > 0 ? customerPrimary : staffPrimary;

  return (
    <>
      <nav className="fixed bottom-0 left-0 right-0 z-50 border-t border-border bg-card/98 backdrop-blur-sm safe-area-bottom md:hidden">
        <div className="flex items-center px-1 py-1 justify-around">
          {tabs.map((tab) => {
            const isActive = isNavItemActive(tab, location);
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => navigate(tab.href)}
                className="relative flex flex-col items-center justify-center gap-0.5 flex-1 min-w-[44px] max-w-[20%] py-1.5 px-1 rounded-xl transition-all active:scale-95 hover:bg-primary/10"
              >
                {isActive && (
                  <motion.div
                    layoutId="bottom-nav-indicator"
                    className="absolute inset-0 bg-primary/15 rounded-xl"
                    transition={{ type: "spring", stiffness: 500, damping: 35 }}
                  />
                )}
                <Icon
                  size={21}
                  className={isActive ? "text-primary relative z-10" : "text-muted-foreground relative z-10"}
                  strokeWidth={isActive ? 2.5 : 1.8}
                />
                <span
                  className={`text-[10px] font-semibold leading-tight text-center truncate w-full relative z-10 ${
                    isActive ? "text-primary" : "text-muted-foreground"
                  }`}
                >
                  {t(tab.labelKey)}
                </span>
              </button>
            );
          })}

          {showMore && (
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              className="relative flex flex-col items-center justify-center gap-0.5 flex-1 min-w-[44px] max-w-[20%] py-1.5 px-1 rounded-xl transition-all active:scale-95 hover:bg-primary/10"
            >
              {moreActive && (
                <div className="absolute inset-0 bg-primary/15 rounded-xl" />
              )}
              <Menu
                size={21}
                className={moreActive ? "text-primary relative z-10" : "text-muted-foreground relative z-10"}
                strokeWidth={moreActive ? 2.5 : 1.8}
              />
              <span
                className={`text-[10px] font-semibold leading-tight text-center truncate w-full relative z-10 ${
                  moreActive ? "text-primary" : "text-muted-foreground"
                }`}
              >
                {t("navMore")}
              </span>
            </button>
          )}
        </div>
      </nav>

      {showMore && (
        <NavMoreMenu open={moreOpen} onOpenChange={setMoreOpen} role={user.role} />
      )}
    </>
  );
}
