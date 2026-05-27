import { Switch, Route, Router as WouterRouter, useLocation } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AnimatePresence } from "framer-motion";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { LangProvider } from "@/contexts/LangContext";
import { BottomNav } from "@/components/BottomNav";
import { ProtectedRoute } from "@/components/ProtectedRoute";

import LoginPage from "@/pages/login";
import DashboardPage from "@/pages/dashboard";
import ProductsPage from "@/pages/products/index";
import NewProductPage from "@/pages/products/new";
import ProductDetailPage from "@/pages/products/detail";
import SalesPage from "@/pages/sales/index";
import NewSalePage from "@/pages/sales/new";
import SaleDetailPage from "@/pages/sales/detail";
import CustomersPage from "@/pages/customers/index";
import NewCustomerPage from "@/pages/customers/new";
import CustomerDetailPage from "@/pages/customers/detail";
import BroadcastPage from "@/pages/customers/broadcast";
import WorkersPage from "@/pages/workers";
import AttendancePage from "@/pages/attendance";
import MyPurchasesPage from "@/pages/my-purchases";
import ProfilePage from "@/pages/profile";
import BillsPage from "@/pages/bills/index";
import NewBillPage from "@/pages/bills/new";
import BillDetailPage from "@/pages/bills/detail";
import ImportBillsPage from "@/pages/bills/import";
import NewPurchaseBillPage from "@/pages/bills/purchase-new";
import BarcodesPage from "@/pages/barcodes";
import ReportsPage from "@/pages/reports";
import NotFound from "@/pages/not-found";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 30_000 },
  },
});

function AppRoutes() {
  const { user, isLoading } = useAuth();
  const [location] = useLocation();

  if (isLoading) return null;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <AnimatePresence mode="wait">
        <Switch key={location}>
          <Route path="/login" component={LoginPage} />

          <Route path="/">
            <ProtectedRoute roles={["owner", "manager", "worker"]}>
              <DashboardPage />
            </ProtectedRoute>
          </Route>

          <Route path="/products">
            <ProtectedRoute roles={["owner", "manager", "worker"]}>
              <ProductsPage />
            </ProtectedRoute>
          </Route>

          <Route path="/products/new">
            <ProtectedRoute roles={["owner", "manager", "worker"]}>
              <NewProductPage />
            </ProtectedRoute>
          </Route>

          <Route path="/products/:id">
            {(params) => (
              <ProtectedRoute roles={["owner", "manager", "worker"]}>
                <ProductDetailPage id={Number(params.id)} />
              </ProtectedRoute>
            )}
          </Route>

          <Route path="/sales">
            <ProtectedRoute roles={["owner", "manager", "worker"]}>
              <SalesPage />
            </ProtectedRoute>
          </Route>

          <Route path="/sales/new">
            <ProtectedRoute roles={["owner", "manager", "worker"]}>
              <NewSalePage />
            </ProtectedRoute>
          </Route>

          <Route path="/sales/:id">
            {(params) => (
              <ProtectedRoute roles={["owner", "manager", "worker"]}>
                <SaleDetailPage id={Number(params.id)} />
              </ProtectedRoute>
            )}
          </Route>

          <Route path="/customers">
            <ProtectedRoute roles={["owner", "manager", "worker"]}>
              <CustomersPage />
            </ProtectedRoute>
          </Route>

          <Route path="/customers/new">
            <ProtectedRoute roles={["owner", "manager", "worker"]}>
              <NewCustomerPage />
            </ProtectedRoute>
          </Route>

          <Route path="/customers/broadcast">
            <ProtectedRoute roles={["owner", "manager", "worker"]}>
              <BroadcastPage />
            </ProtectedRoute>
          </Route>

          <Route path="/customers/:id">
            {(params) => (
              <ProtectedRoute roles={["owner", "manager", "worker"]}>
                <CustomerDetailPage id={Number(params.id)} />
              </ProtectedRoute>
            )}
          </Route>

          <Route path="/workers">
            <ProtectedRoute roles={["owner"]}>
              <WorkersPage />
            </ProtectedRoute>
          </Route>

          <Route path="/attendance">
            <ProtectedRoute roles={["owner", "manager"]}>
              <AttendancePage />
            </ProtectedRoute>
          </Route>

          <Route path="/my-purchases">
            <ProtectedRoute roles={["customer"]}>
              <MyPurchasesPage />
            </ProtectedRoute>
          </Route>

          <Route path="/profile">
            <ProtectedRoute roles={["owner", "manager", "worker", "customer"]}>
              <ProfilePage />
            </ProtectedRoute>
          </Route>

          <Route path="/bills">
            <ProtectedRoute roles={["owner", "manager", "worker"]}>
              <BillsPage />
            </ProtectedRoute>
          </Route>

          <Route path="/bills/new">
            <ProtectedRoute roles={["owner", "manager", "worker"]}>
              <NewBillPage />
            </ProtectedRoute>
          </Route>

          <Route path="/purchase-bills/new">
            <ProtectedRoute roles={["owner", "manager", "worker"]}>
              <NewPurchaseBillPage />
            </ProtectedRoute>
          </Route>

          <Route path="/bills/import">
            <ProtectedRoute roles={["owner", "manager", "worker"]}>
              <ImportBillsPage />
            </ProtectedRoute>
          </Route>

          <Route path="/bills/:id">
            {(params) => (
              <ProtectedRoute roles={["owner", "manager", "worker"]}>
                <BillDetailPage id={Number(params.id)} />
              </ProtectedRoute>
            )}
          </Route>

          <Route path="/barcodes">
            <ProtectedRoute roles={["owner", "manager", "worker"]}>
              <BarcodesPage />
            </ProtectedRoute>
          </Route>

          <Route path="/reports">
            <ProtectedRoute roles={["owner", "manager"]}>
              <ReportsPage />
            </ProtectedRoute>
          </Route>

          <Route component={NotFound} />
        </Switch>
      </AnimatePresence>
      <BottomNav />
    </div>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <AuthProvider>
            <LangProvider>
              <AppRoutes />
            </LangProvider>
          </AuthProvider>
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
