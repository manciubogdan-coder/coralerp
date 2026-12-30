import React from "react";
import { Toaster } from "@/components/ui/toaster";
import ArgusBackgroundWatcher from "@/components/argus/ArgusBackgroundWatcher";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation } from "react-router-dom";
import { SidebarProvider, SidebarInset, SidebarTrigger } from "@/components/ui/sidebar";
import NotificationBell from "@/components/NotificationBell";
import UserMenu from "@/components/UserMenu";
import { Button } from "@/components/ui/button";
import { ScanLine } from "lucide-react";
import { QRScannerDialog } from "@/components/inventory/QRScannerDialog";
import { ThemeProvider } from "@/contexts/ThemeContext";
import ProfilePage from "./pages/ProfilePage";

import DepartmentHub from "./pages/DepartmentHub";
import AdministrativHub from "./pages/AdministrativHub";
const LiveSituationPage = React.lazy(() => import('./pages/LiveSituationPage'));
const CashFlowPage = React.lazy(() => import('./pages/CashFlowPage'));
const ViziunePage = React.lazy(() => import("./pages/ViziunePage"));
const AchizitiiRadarPage = React.lazy(() => import("./pages/AchizitiiRadarPage"));
const ReturnsReportPage = React.lazy(() => import('./pages/ReturnsReportPage'));
const CeoAiPage = React.lazy(() => import('./pages/CeoAiPage'));
import CeoEye from '@/components/CeoEye';
import AchizitiiHub from "./pages/AchizitiiHub";
import PlaceholderPage from "./components/PlaceholderPage";

import ProductsPage from "./pages/dashboard/ProductsPage";
import SuppliersPage from "./pages/dashboard/SuppliersPage";
import ManufacturersPage from "./pages/dashboard/ManufacturersPage";
import CrateTypesPage from "./pages/dashboard/CrateTypesPage";
import InventoryPage from "./pages/dashboard/InventoryPage";
import AnalyticsPage from "./pages/dashboard/AnalyticsPage";
import ProductionStockPage from "./pages/dashboard/ProductionStockPage";
import MentenantaPage from "./pages/MentenantaPage";
import CalitateHub from "./pages/CalitateHub";
import EvidentaAndradaHub from "./pages/EvidentaAndradaHub";
import TractionTrackerHub from "./pages/TractionTrackerHub";
import EvidentaDocumenteHub from "./pages/EvidentaDocumenteHub";
import ReportsCenterPage from "./pages/ReportsCenterPage";
import VanzariHub from "./pages/VanzariHub";
import ChatPage from "./pages/ChatPage";
import TaskuriPage from "./pages/TaskuriPage";
import NotifRulesPage from "./pages/NotifRulesPage";
import ForecastPage from "./pages/dashboard/ForecastPage";
import NomenclatoarePage from "./pages/NomenclatoarePage";
import IncomingGoodsPage from "./pages/IncomingGoodsPage";
import NotFound from "./pages/NotFound";
import AppSidebar from "./components/AppSidebar";
import InventoryOverviewPage from "./pages/InventoryPage";
import ReceptionReportPage from "./pages/ReceptionReportPage";
import LotDetailPage from "./pages/LotDetailPage";
import PickingPage from "./pages/PickingPage";
import OperatorHub from "./pages/OperatorHub";
import AuthPage from "./pages/AuthPage";
import PendingApprovalPage from "./pages/PendingApprovalPage";
import UserManagementPage from "./pages/UserManagementPage";
import AuditLogPage from "./pages/AuditLogPage";
import ActivityTrackingPage from "./pages/ActivityTrackingPage";
import CeoDashboardPage from './pages/CeoDashboardPage';
import ErpMirrorStatusPage from "./pages/ErpMirrorStatusPage";
import ArgusPage from "./pages/ArgusPage";
import { useActivityTracker } from "@/hooks/use-activity-tracker";
import ProtectedRoute from "./components/ProtectedRoute";
import { InventoryTypeProvider, ForceInventoryType } from "@/context/inventory-type";
import { AuthProvider } from "@/contexts/AuthContext";
import { CollaborationAlertsProvider } from "@/contexts/CollaborationAlertsContext";
import { PresenceProvider } from "@/contexts/PresenceContext";
import CollaborationAlertBadges from "@/components/CollaborationAlertBadges";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      refetchOnMount: false,
      staleTime: 5 * 60 * 1000,
    },
  },
});

const AppShell = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [scanOpen, setScanOpen] = React.useState(false);
  useActivityTracker();

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || !e.altKey || e.shiftKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || target?.isContentEditable) return;

      const code = e.code;
      const key = e.key.toLowerCase();

      // Ctrl+Alt+S = scan QR (works from anywhere)
      if (code === "KeyS" || key === "s") {
        e.preventDefault();
        e.stopPropagation();
        setScanOpen(true);
        return;
      }

      let evtName: string | null = null;
      if (code === "KeyB" || key === "b") evtName = "open-transfer-form";
      else if (code === "KeyN" || key === "n") evtName = "open-reception-form";
      if (!evtName) return;

      e.preventDefault();
      e.stopPropagation();

      const path = location.pathname;
      const onWarehouse =
        path.startsWith("/depozit-mp") ||
        path.startsWith("/depozit-ambalaje") ||
        path.startsWith("/etichete");

      if (onWarehouse) {
        window.dispatchEvent(new Event(evtName));
      } else {
        navigate("/depozit-mp");
        setTimeout(() => window.dispatchEvent(new Event(evtName!)), 400);
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    const openScan = () => setScanOpen(true);
    window.addEventListener("open-qr-scanner", openScan);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("open-qr-scanner", openScan);
    };
  }, [navigate, location.pathname]);

  return (
    <SidebarProvider defaultOpen={false}>
      <div className="flex min-h-screen w-full">
        <AppSidebar />
        <SidebarInset className="min-w-0 overflow-x-clip">
          <div className="flex flex-col min-h-screen w-full min-w-0">
            <div className="app-topbar flex items-center justify-between p-2 sm:p-4 border-b">
              <SidebarTrigger className="mr-2 sm:mr-4" />
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setScanOpen(true)}
                  title="Scanează cod QR lot (Ctrl+Alt+S)"
                >
                  <ScanLine className="h-4 w-4 sm:mr-2" />
                  <span className="hidden sm:inline">Scan QR</span>
                </Button>
                <CollaborationAlertBadges />
                <CeoEye />
                <NotificationBell />
                <UserMenu />
              </div>
            </div>
            <main className="app-main flex-1 min-w-0 p-2 sm:p-4">
              <Routes>
                {/* Hub principal */}
                <Route path="/" element={<DepartmentHub />} />

                {/* ========== LOT (scan QR) ========== */}
                <Route path="/lot/:id" element={<LotDetailPage />} />

                {/* ========== PROFIL ========== */}
                <Route path="/profil" element={<ProfilePage />} />
                <Route path="/rapoarte" element={<ReportsCenterPage />} />

                {/* ========== ACHIZIȚII ========== */}
                <Route
                  path="/achizitii"
                  element={
                    <ProtectedRoute requireDepartment="achizitii">
                      <AchizitiiHub />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/achizitii/radar"
                  element={
                    <ProtectedRoute requireDepartment="achizitii">
                      <React.Suspense fallback={null}><AchizitiiRadarPage /></React.Suspense>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/achizitii/comenzi"
                  element={
                    <ProtectedRoute requireDepartment="achizitii">
                      <PlaceholderPage title="Comenzi Furnizori" description="Generare și urmărire comenzi." />
                    </ProtectedRoute>
                  }
                />

                {/* ========== DEPOZIT MATERIE PRIMĂ ========== */}
                <Route
                  path="/depozit-mp"
                  element={
                    <ProtectedRoute requireDepartment="depozit_mp">
                      <ForceInventoryType type="materii-prime">
                        <InventoryPage />
                      </ForceInventoryType>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/depozit-mp/receptie"
                  element={
                    <ProtectedRoute requireDepartment="depozit_mp">
                      <ForceInventoryType type="materii-prime">
                        <ReceptionReportPage />
                      </ForceInventoryType>
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/depozit-mp/nomenclatoare"
                  element={
                    <ProtectedRoute requireDepartment="depozit_mp">
                      <ForceInventoryType type="materii-prime">
                        <NomenclatoarePage />
                      </ForceInventoryType>
                    </ProtectedRoute>
                  }
                />
                <Route path="/depozit-mp/marfa-de-primit" element={<ProtectedRoute requireDepartment="depozit_mp"><ForceInventoryType type="materii-prime"><IncomingGoodsPage /></ForceInventoryType></ProtectedRoute>} />
                <Route path="/depozit-mp/forecast" element={<Navigate to="/achizitii" replace />} />

                {/* ========== DEPOZIT AMBALAJE ========== */}
                <Route
                  path="/depozit-ambalaje"
                  element={
                    <ProtectedRoute requireDepartment="depozit_ambalaje">
                      <ForceInventoryType type="ambalaje">
                        <InventoryPage />
                      </ForceInventoryType>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/depozit-ambalaje/nomenclatoare"
                  element={
                    <ProtectedRoute requireDepartment="depozit_ambalaje">
                      <ForceInventoryType type="ambalaje">
                        <NomenclatoarePage />
                      </ForceInventoryType>
                    </ProtectedRoute>
                  }
                />
                <Route path="/depozit-ambalaje/marfa-de-primit" element={<ProtectedRoute requireDepartment="depozit_ambalaje"><ForceInventoryType type="ambalaje"><IncomingGoodsPage /></ForceInventoryType></ProtectedRoute>} />
                <Route path="/depozit-ambalaje/forecast" element={<Navigate to="/achizitii" replace />} />

                {/* ========== ETICHETE ========== */}
                <Route
                  path="/etichete"
                  element={
                    <ProtectedRoute requireDepartment="etichete">
                      <ForceInventoryType type="etichete">
                        <InventoryPage />
                      </ForceInventoryType>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/etichete/nomenclatoare"
                  element={
                    <ProtectedRoute requireDepartment="etichete">
                      <ForceInventoryType type="etichete">
                        <NomenclatoarePage />
                      </ForceInventoryType>
                    </ProtectedRoute>
                  }
                />
                <Route path="/etichete/marfa-de-primit" element={<ProtectedRoute requireDepartment="etichete"><ForceInventoryType type="etichete"><IncomingGoodsPage /></ForceInventoryType></ProtectedRoute>} />
                <Route path="/etichete/forecast" element={<Navigate to="/achizitii" replace />} />
                <Route
                  path="/productie"
                  element={
                    <ProtectedRoute requireDepartment="productie">
                      <ProductionStockPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="/productie/forecast" element={<Navigate to="/achizitii" replace />} />

                {/* ========== OPERATOR (necesită rolul operator) ========== */}
                <Route
                  path="/operator"
                  element={
                    <ProtectedRoute requireDepartment="operator">
                      <OperatorHub />
                    </ProtectedRoute>
                  }
                />

                {/* ========== PICKING & VÂNZĂRI ========== */}
                <Route
                  path="/picking"
                  element={
                    <ProtectedRoute requireDepartment="picking_vanzari">
                      <PickingPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/vanzari"
                  element={
                    <ProtectedRoute requireDepartment="picking_vanzari">
                      <VanzariHub />
                    </ProtectedRoute>
                  }
                />

                {/* ========== MENTENANȚĂ ========== */}
                <Route
                  path="/mentenanta"
                  element={
                    <ProtectedRoute requireDepartment="mentenanta">
                      <MentenantaPage />
                    </ProtectedRoute>
                  }
                />

                {/* ========== CALITATE (necesită rolul calitate) ========== */}
                <Route
                  path="/calitate"
                  element={
                    <ProtectedRoute requireDepartment="calitate">
                      <CalitateHub />
                    </ProtectedRoute>
                  }
                />

                {/* ========== EVIDENȚĂ ANDRADA ========== */}
                <Route
                  path="/evidenta-andrada"
                  element={
                    <ProtectedRoute>
                      <EvidentaAndradaHub />
                    </ProtectedRoute>
                  }
                />

                {/* ========== TRACTION TRACKER ========== */}
                <Route
                  path="/traction-tracker"
                  element={
                    <ProtectedRoute>
                      <TractionTrackerHub />
                    </ProtectedRoute>
                  }
                />

                {/* ========== EVIDENȚĂ DOCUMENTE ========== */}
                <Route
                  path="/evidenta-documente"
                  element={
                    <ProtectedRoute requireDepartment="calitate">
                      <EvidentaDocumenteHub />
                    </ProtectedRoute>
                  }
                />

                {/* ========== CHAT ========== */}
                <Route
                  path="/chat"
                  element={
                    <ProtectedRoute>
                      <ChatPage />
                    </ProtectedRoute>
                  }
                />

                {/* ========== TASKURI ========== */}
                <Route
                  path="/taskuri"
                  element={
                    <ProtectedRoute>
                      <TaskuriPage />
                    </ProtectedRoute>
                  }
                />

                {/* ========== ADMINISTRATIV ========== */}
                <Route
                  path="/administrativ"
                  element={
                    <ProtectedRoute requireDepartment="administrativ">
                      <AdministrativHub />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/administrativ/cash-flow"
                  element={
                    <ProtectedRoute requireAdmin>
                      <React.Suspense fallback={null}><CashFlowPage /></React.Suspense>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/administrativ/situatie-live"
                  element={
                    <ProtectedRoute requireAdmin>
                      <React.Suspense fallback={null}><LiveSituationPage /></React.Suspense>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/administrativ/viziune"
                  element={
                    <ProtectedRoute requireDepartment="administrativ">
                      <React.Suspense fallback={null}><ViziunePage /></React.Suspense>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/administrativ/radar-achizitii"
                  element={
                    <ProtectedRoute requireDepartment="administrativ">
                      <React.Suspense fallback={null}><AchizitiiRadarPage /></React.Suspense>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/administrativ/ceo-ai"
                  element={
                    <ProtectedRoute>
                      <React.Suspense fallback={null}><CeoAiPage /></React.Suspense>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/administrativ/retururi"
                  element={
                    <ProtectedRoute requireAdmin>
                      <React.Suspense fallback={null}><ReturnsReportPage /></React.Suspense>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/administrativ/users"
                  element={
                    <ProtectedRoute requireAdmin>
                      <UserManagementPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/administrativ/audit"
                  element={
                    <ProtectedRoute requireAdmin>
                      <AuditLogPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/administrativ/activitate"
                  element={
                    <ProtectedRoute requireAdmin>
                      <ActivityTrackingPage />
                    </ProtectedRoute>
                  }
                />
                {["/administrativ/argus", "/administrativ/argus/agenti", "/administrativ/argus/calculator-pret", "/administrativ/argus/skilluri", "/administrativ/argus/chat", "/administrativ/argus/chat/:threadId", "/administrativ/argus/viitor", "/administrativ/argus/viitor/:threadId"].map((p) => (
                  <Route
                    key={p}
                    path={p}
                    element={
                      <ProtectedRoute requireAdmin>
                        <ArgusPage />
                      </ProtectedRoute>
                    }
                  />
                ))}
                <Route
                  path="/administrativ/erp-oglindire"
                  element={
                    <ProtectedRoute requireAdmin>
                      <ErpMirrorStatusPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/administrativ/panou-ceo"
                  element={
                    <ProtectedRoute requireAdmin>
                      <CeoDashboardPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="/administrativ/produse" element={<Navigate to="/depozit-mp/nomenclatoare" replace />} />
                <Route path="/administrativ/furnizori" element={<Navigate to="/depozit-mp/nomenclatoare" replace />} />
                <Route path="/administrativ/producatori" element={<Navigate to="/depozit-mp/nomenclatoare" replace />} />
                <Route path="/administrativ/lazi" element={<Navigate to="/depozit-mp/nomenclatoare" replace />} />
                <Route
                  path="/administrativ/analytics"
                  element={
                    <ProtectedRoute requireDepartment="administrativ">
                      <AnalyticsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/administrativ/notificari-reguli"
                  element={
                    <ProtectedRoute requireAdmin>
                      <NotifRulesPage />
                    </ProtectedRoute>
                  }
                />

                {/* ========== REDIRECT-URI VECHI → NOI ========== */}
                <Route path="/dashboard" element={<Navigate to="/" replace />} />
                <Route path="/dashboard/products" element={<Navigate to="/administrativ/produse" replace />} />
                <Route path="/dashboard/suppliers" element={<Navigate to="/administrativ/furnizori" replace />} />
                <Route path="/dashboard/manufacturers" element={<Navigate to="/administrativ/producatori" replace />} />
                <Route path="/dashboard/crate-types" element={<Navigate to="/administrativ/lazi" replace />} />
                <Route path="/dashboard/inventory" element={<Navigate to="/depozit-mp" replace />} />
                <Route path="/dashboard/analytics" element={<Navigate to="/administrativ/analytics" replace />} />
                <Route path="/dashboard/production-stock" element={<Navigate to="/productie" replace />} />
                <Route path="/dashboard/forecast" element={<Navigate to="/productie/forecast" replace />} />
                <Route path="/dashboard/reception-report" element={<Navigate to="/depozit-mp/receptie" replace />} />
                <Route path="/inventory" element={<InventoryOverviewPage />} />

                <Route path="*" element={<NotFound />} />
              </Routes>
            </main>
          </div>
        </SidebarInset>
      </div>
      <QRScannerDialog open={scanOpen} onOpenChange={setScanOpen} />
    </SidebarProvider>
  );
};

const App = () => {
  return (
    <React.StrictMode>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <BrowserRouter>
            <AuthProvider>
              <ThemeProvider>
                <ArgusBackgroundWatcher />
                <Routes>
                  <Route path="/auth" element={<AuthPage />} />
                  <Route path="/pending-approval" element={<PendingApprovalPage />} />

                  {/* Redirect-uri legacy pentru rute aflate înainte la rădăcină */}
                  <Route path="/users" element={<Navigate to="/administrativ/users" replace />} />
                  <Route path="/audit" element={<Navigate to="/administrativ/audit" replace />} />

                  <Route
                    path="/*"
                    element={
                      <ProtectedRoute>
                        <InventoryTypeProvider>
                          <PresenceProvider>
                            <CollaborationAlertsProvider>
                              <AppShell />
                            </CollaborationAlertsProvider>
                          </PresenceProvider>
                        </InventoryTypeProvider>
                      </ProtectedRoute>
                    }
                  />
                </Routes>
              </ThemeProvider>
            </AuthProvider>
          </BrowserRouter>
        </TooltipProvider>
      </QueryClientProvider>
    </React.StrictMode>
  );
};

export default App;
