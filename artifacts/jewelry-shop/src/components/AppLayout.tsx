import { useLocation } from "wouter";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { BottomNav } from "@/components/BottomNav";
import { useAuth } from "@/contexts/AuthContext";
import { MljAmbientBackground } from "@/components/MljAmbientBackground";

/** Mobile bottom-nav spacing: use layoutConstants + index.css utilities on pages with fixed footers or low pb-*. */
interface AppLayoutProps {
  children: React.ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  const { user } = useAuth();
  const [location] = useLocation();
  const showNav = !!user && location !== "/login";

  if (!showNav) {
    return (
      <div className="relative min-h-screen bg-transparent text-foreground">
        <MljAmbientBackground variant="login" />
        <div className="relative z-[1] min-h-screen">{children}</div>
      </div>
    );
  }

  return (
    <SidebarProvider defaultOpen className="h-svh max-h-svh overflow-hidden">
      <MljAmbientBackground variant="app" />
      <AppSidebar />
      <SidebarInset
        data-mlj-scroll-root="app"
        className="relative z-[1] h-svh min-h-0 bg-transparent text-foreground overflow-x-hidden overflow-y-auto"
      >
        <div className="relative min-h-full">{children}</div>
      </SidebarInset>
      <BottomNav />
    </SidebarProvider>
  );
}
