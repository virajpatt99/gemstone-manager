import { useLocation } from "wouter";
import { ChevronRight } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useLang } from "@/contexts/LangContext";
import {
  getStaffMobileSecondaryItems,
  isNavItemActive,
  type NavItemConfig,
} from "@/lib/navConfig";
import type { UserRole } from "@/contexts/AuthContext";

interface NavMoreMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  role: UserRole;
}

export function NavMoreMenu({ open, onOpenChange, role }: NavMoreMenuProps) {
  const [location, navigate] = useLocation();
  const { t } = useLang();
  const items = getStaffMobileSecondaryItems(role);

  const handleSelect = (item: NavItemConfig) => {
    navigate(item.href);
    onOpenChange(false);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="rounded-t-2xl px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-4">
        <SheetHeader className="text-left mb-2">
          <SheetTitle className="text-lg">{t("navMore")}</SheetTitle>
        </SheetHeader>
        <div className="flex flex-col gap-1 max-h-[60vh] overflow-y-auto">
          {items.map((item) => {
            const active = isNavItemActive(item, location);
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item)}
                className={`flex items-center gap-3 w-full px-3 py-3.5 rounded-xl text-left transition-all active:scale-[0.98] ${
                  active
                    ? "bg-primary/15 text-primary border border-primary/30"
                    : "bg-card border border-border text-foreground hover:bg-primary/5"
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    active ? "bg-primary/20" : "bg-secondary"
                  }`}
                >
                  <Icon size={20} className={active ? "text-primary" : "text-muted-foreground"} />
                </div>
                <span className="flex-1 font-semibold text-sm">{t(item.labelKey)}</span>
                <ChevronRight size={16} className="text-muted-foreground shrink-0" />
              </button>
            );
          })}
        </div>
      </SheetContent>
    </Sheet>
  );
}
