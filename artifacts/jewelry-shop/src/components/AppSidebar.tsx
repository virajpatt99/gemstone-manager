import { useLocation } from "wouter";
import logoUrl from "/mlj-logo-transparent.png";
import { LogOut } from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import { useAuth } from "@/contexts/AuthContext";
import { useLang } from "@/contexts/LangContext";
import { getSidebarNavItems, isNavItemActive } from "@/lib/navConfig";
import { useLogout, getGetMeQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { clearAllSaleBillDraftsForUser } from "@/lib/saleBillDraft";

export function AppSidebar() {
  const { user } = useAuth();
  const [location, navigate] = useLocation();
  const { t } = useLang();
  const queryClient = useQueryClient();
  const logout = useLogout();

  if (!user) return null;

  const items = getSidebarNavItems(user.role);
  const profileItem = items.find((item) => item.id === "profile");
  const ProfileIcon = profileItem?.icon;
  const mainItems = items.filter((item) => item.id !== "profile");

  const handleLogout = () => {
    clearAllSaleBillDraftsForUser(user?.id);
    logout.mutate(undefined, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetMeQueryKey() });
        navigate("/login");
      },
    });
  };

  return (
    <Sidebar collapsible="icon" className="mlj-sidebar-surface z-[2] border-r border-sidebar-border">
      <SidebarHeader className="border-b border-sidebar-border p-3">
        <div className="flex items-center gap-2.5 px-1 py-1 group-data-[collapsible=icon]:justify-center">
          <div className="w-12 h-9 rounded-lg overflow-hidden border border-primary/30 shrink-0 bg-sidebar flex items-center justify-center p-0.5">
            <img src={logoUrl} alt="" className="w-full h-full object-contain" />
          </div>
          <div className="min-w-0 group-data-[collapsible=icon]:hidden">
            <p className="text-xs font-semibold text-sidebar-foreground truncate leading-tight mlj-display">
              Mavji Laxman
            </p>
            <p className="text-[10px] text-muted-foreground truncate tracking-wide">Jewellers</p>
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {mainItems.map((item) => {
                const active = isNavItemActive(item, location);
                const Icon = item.icon;
                return (
                  <SidebarMenuItem key={item.id}>
                    <SidebarMenuButton
                      isActive={active}
                      tooltip={t(item.labelKey)}
                      onClick={() => navigate(item.href)}
                      className="h-10"
                    >
                      <Icon />
                      <span>{t(item.labelKey)}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border p-2 shrink-0">
        <SidebarMenu>
          {profileItem && ProfileIcon && (
            <SidebarMenuItem>
              <SidebarMenuButton
                isActive={isNavItemActive(profileItem, location)}
                tooltip={t(profileItem.labelKey)}
                onClick={() => navigate(profileItem.href)}
                className="h-10"
              >
                <ProfileIcon />
                <span>{t(profileItem.labelKey)}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip={t("logout")}
              onClick={handleLogout}
              disabled={logout.isPending}
              className="h-10"
              data-testid="button-logout"
            >
              <LogOut />
              <span>{t("logout")}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
