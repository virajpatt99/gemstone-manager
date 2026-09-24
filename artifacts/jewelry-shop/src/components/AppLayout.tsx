import { useLocation } from "wouter";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { BottomNav } from "@/components/BottomNav";
import { useAuth } from "@/contexts/AuthContext";

/** Mobile bottom-nav spacing: use layoutConstants + index.css utilities on pages with fixed footers or low pb-*. */
interface AppLayoutProps {
  children: React.ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  const { user } = useAuth();
  const [location] = useLocation();
  const showNav = !!user && location !== "/login";

  if (!showNav) {
    return <div className="min-h-screen bg-background text-foreground">{children}</div>;
  }

  return (
    <SidebarProvider defaultOpen>
      <AppSidebar />
      <SidebarInset className="min-h-screen bg-background text-foreground">
        {children}
      </SidebarInset>
      <BottomNav />
    </SidebarProvider>
  );
}
