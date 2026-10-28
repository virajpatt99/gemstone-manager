import type { LucideIcon } from "lucide-react";
import {
  Home,
  Package,
  ShoppingBag,
  Users,
  Settings,
  UserCircle,
  FileText,
  BarChart2,
  Truck,
  Repeat,
  ClipboardList,
  Radio,
} from "lucide-react";
import type { UserRole } from "@/contexts/AuthContext";
import type { Translations } from "@/lib/i18n";

export type NavLabelKey = Extract<
  keyof Translations,
  | "home"
  | "sales"
  | "products"
  | "customers"
  | "exchanges"
  | "purchases"
  | "bills"
  | "reports"
  | "workers"
  | "profile"
  | "customOrders"
  | "whatsappBroadcast"
>;

export interface NavItemConfig {
  id: string;
  href: string;
  labelKey: NavLabelKey;
  icon: LucideIcon;
  /** Roles that may see this item in any navigation surface. */
  roles: UserRole[];
  staffMobilePrimary?: boolean;
  staffMobileSecondary?: boolean;
  customerMobilePrimary?: boolean;
  sidebar?: boolean;
  /** Additional paths that should highlight this item (e.g. bill sub-routes). */
  activePrefixes?: string[];
}

/** Display order is significant for sidebar and More menu. */
export const NAV_ITEMS: NavItemConfig[] = [
  {
    id: "home",
    href: "/",
    labelKey: "home",
    icon: Home,
    roles: ["owner", "manager", "worker"],
    staffMobilePrimary: true,
    sidebar: true,
  },
  {
    id: "sales",
    href: "/sales",
    labelKey: "sales",
    icon: ShoppingBag,
    roles: ["owner", "manager", "worker"],
    staffMobilePrimary: true,
    sidebar: true,
  },
  {
    id: "products",
    href: "/products",
    labelKey: "products",
    icon: Package,
    roles: ["owner", "manager", "worker"],
    staffMobilePrimary: true,
    sidebar: true,
  },
  {
    id: "customers",
    href: "/customers",
    labelKey: "customers",
    icon: Users,
    roles: ["owner", "manager", "worker"],
    staffMobilePrimary: true,
    sidebar: true,
  },
  {
    id: "purchases",
    href: "/purchases",
    labelKey: "purchases",
    icon: Truck,
    roles: ["owner", "manager", "worker"],
    staffMobileSecondary: true,
    sidebar: true,
  },
  {
    id: "custom-orders",
    href: "/custom-orders",
    labelKey: "customOrders",
    icon: ClipboardList,
    roles: ["owner", "manager", "worker"],
    staffMobileSecondary: true,
    sidebar: true,
    activePrefixes: ["/custom-orders"],
  },
  {
    id: "exchanges",
    href: "/exchanges",
    labelKey: "exchanges",
    icon: Repeat,
    roles: ["owner", "manager"],
    staffMobileSecondary: true,
    sidebar: true,
  },
  {
    id: "bills",
    href: "/bills",
    labelKey: "bills",
    icon: FileText,
    roles: ["owner", "manager"],
    staffMobileSecondary: true,
    sidebar: true,
    activePrefixes: ["/purchase-bills"],
  },
  {
    id: "reports",
    href: "/reports",
    labelKey: "reports",
    icon: BarChart2,
    roles: ["owner", "manager"],
    staffMobileSecondary: true,
    sidebar: true,
  },
  {
    id: "whatsapp-broadcast",
    href: "/customers/broadcast",
    labelKey: "whatsappBroadcast",
    icon: Radio,
    roles: ["owner", "manager"],
    staffMobileSecondary: true,
    sidebar: true,
  },
  {
    id: "staff",
    href: "/workers",
    labelKey: "workers",
    icon: Settings,
    roles: ["owner"],
    staffMobileSecondary: true,
    sidebar: true,
  },
  {
    id: "customer-purchases",
    href: "/my-purchases",
    labelKey: "purchases",
    icon: ShoppingBag,
    roles: ["customer"],
    customerMobilePrimary: true,
    sidebar: true,
  },
  {
    id: "profile",
    href: "/profile",
    labelKey: "profile",
    icon: UserCircle,
    roles: ["owner", "manager", "worker", "customer"],
    staffMobileSecondary: true,
    customerMobilePrimary: true,
    sidebar: true,
  },
];

function visibleForRole(item: NavItemConfig, role: UserRole): boolean {
  return item.roles.includes(role);
}

export function getStaffMobilePrimaryItems(role: UserRole): NavItemConfig[] {
  if (role === "customer") return [];
  return NAV_ITEMS.filter((item) => item.staffMobilePrimary && visibleForRole(item, role));
}

export function getStaffMobileSecondaryItems(role: UserRole): NavItemConfig[] {
  if (role === "customer") return [];
  return NAV_ITEMS.filter((item) => item.staffMobileSecondary && visibleForRole(item, role));
}

export function getCustomerMobilePrimaryItems(role: UserRole): NavItemConfig[] {
  if (role !== "customer") return [];
  return NAV_ITEMS.filter((item) => item.customerMobilePrimary && visibleForRole(item, role));
}

export function getSidebarNavItems(role: UserRole): NavItemConfig[] {
  return NAV_ITEMS.filter((item) => item.sidebar && visibleForRole(item, role));
}

export function isNavItemActive(
  item: Pick<NavItemConfig, "href" | "activePrefixes">,
  location: string,
): boolean {
  const path = location.split("?")[0] || location;
  if (item.href === "/") {
    return path === "/";
  }
  if (path === item.href || path.startsWith(`${item.href}/`)) {
    return true;
  }
  return (item.activePrefixes ?? []).some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}

export function isAnyNavItemActive(items: NavItemConfig[], location: string): boolean {
  return items.some((item) => isNavItemActive(item, location));
}

export function usesStaffMobileNav(role: UserRole): boolean {
  return role === "owner" || role === "manager" || role === "worker";
}
