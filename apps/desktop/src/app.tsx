// apps/desktop/src/app.tsx
import React, { useEffect } from "react";
import { Routes, Route, Navigate, useLocation, useNavigate } from "react-router-dom";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { getToken, initAuthStorageSync } from "@/lib/store/auth";
import { getCompany, logout, logoutOnClose } from "@/lib/api/auth";
import { installPrintStudioPrintBridge } from "@/lib/print-studio-runtime";

// Shell Components
import Sidebar from "@/components/app/sidebar";
import Topbar from "@/components/app/topbar";
import QuickActionsRail from "@/components/app/quick-actions";
import OfflineSyncBanner from "@/components/app/offline-sync-banner";
import CommandPalette from "@/components/app/command-palette";
import UnsavedChangesGuard from "@/components/app/unsaved-changes-guard";
import { ToastContainer } from "@/components/app/toast";
import { cn } from "@/lib/utils";

// Auth Pages
import LoginPage from "@/pages/auth/login";
import RegisterPage from "@/pages/auth/register";
import ForgotPasswordPage from "@/pages/auth/forgot-password";
import ResetPasswordPage from "@/pages/auth/reset-password";
import GoogleCallbackPage from "@/pages/auth/google-callback";

// Main Pages
import DashboardPage from "@/pages/dashboard";
import ComingSoonPage from "@/pages/coming-soon";
import IndexPage from "@/pages/index";

// Sales Module
import SalesListPage from "@/pages/sales/index";
import SalesDetailPage from "@/pages/sales/view";
import SalesCreatePage from "@/pages/sales/create";
import SalesReturnListPage from "@/pages/sales-return/index";
import SalesReturnDetailPage from "@/pages/sales-return/view";
import SalesReturnCreatePage from "@/pages/sales-return/create";

// Customers & Vendors
import CustomersListPage from "@/pages/customers/index";
import CustomersNewPage from "@/pages/customers/new";
import VendorsListPage from "@/pages/vendors/index";
import VendorsNewPage from "@/pages/vendors/new";
import PartyProfilePage from "@/pages/parties/view";
import PartiesPage from "@/pages/parties";

// Items
import ItemsListPage from "@/pages/items/index";
import NewItemPage from "@/pages/items/new";
import ItemDetailPage from "@/pages/items/view";

// Inventory
import InventoryDashboardPage from "@/pages/inventory/index";
import WarehousesPage from "@/pages/inventory/warehouses";
import StockAdjustPage from "@/pages/inventory/adjust";
import StockTransferPage from "@/pages/inventory/transfer";
import AssemblyOrdersPage from "@/pages/inventory/assemblies";
import StockCountsPage from "@/pages/inventory/stock-counts/index";
import CreateStockCountPage from "@/pages/inventory/stock-counts/create";
import ViewStockCountPage from "@/pages/inventory/stock-counts/view";
import GoodsReceiptPage from "@/pages/inventory/goods-receipt";
import DispatchPage from "@/pages/inventory/dispatch";
import ReservationsPage from "@/pages/inventory/reservations";
import ReorderPage from "@/pages/inventory/reorder";
import MovementApprovalsPage from "@/pages/inventory/approvals";
import PeriodClosePage from "@/pages/inventory/period-close";
import BatchLotsPage from "@/pages/inventory/batch-lots";

// Purchase Module
import PurchaseListPage from "@/pages/purchase/index";
import PurchaseDetailPage from "@/pages/purchase/view";
import PurchaseCreatePage from "@/pages/purchase/create";
import PurchaseReturnListPage from "@/pages/purchase-return/index";
import PurchaseReturnDetailPage from "@/pages/purchase-return/view";
import PurchaseReturnCreatePage from "@/pages/purchase-return/create";

// Purchase Orders
import PurchaseOrdersListPage from "@/pages/purchase-orders/index";
import PurchaseOrderDetailPage from "@/pages/purchase-orders/view";
import PurchaseOrderCreatePage from "@/pages/purchase-orders/create";

// Quotations
import QuotationsListPage from "@/pages/quotations/index";
import QuotationDetailPage from "@/pages/quotations/view";
import QuotationCreatePage from "@/pages/quotations/create";

// Sales Orders
import SalesOrdersListPage from "@/pages/sales-orders/index";
import SalesOrderDetailPage from "@/pages/sales-orders/view";
import SalesOrderCreatePage from "@/pages/sales-orders/create";

// Vouchers
import VouchersListPage from "@/pages/vouchers/index";
import VoucherDetailPage from "@/pages/vouchers/view";

// Invoices, Receipts, Payments, Journals
import InvoicesListPage from "@/pages/invoices/index";
import ReceiptsListPage from "@/pages/receipts/index";
import ReceiptCreatePage from "@/pages/receipts/create";
import PaymentsListPage from "@/pages/payments/index";
import PaymentCreatePage from "@/pages/payments/create";
import JournalsListPage from "@/pages/journals/index";
import JournalCreatePage from "@/pages/journals/create";

// Contra
import ContraCreatePage from "@/pages/contras/create";
import ContraListPage from "@/pages/contras";

// Configuration & Settings
import CoaPage from "@/pages/coa";
import CoaGroupDetailPage from "@/pages/coa/group-detail";
import BanksPage from "@/pages/banks";
import UsersPage from "@/pages/users";
import ConfigurationPage from "@/pages/configuration";
import SettingsPage from "@/pages/settings";
import PrintStudioPage from "@/pages/print-studio";

// Reports
import ReportsDashboardPage from "@/pages/reports/index";
import BalanceSheetPage from "@/pages/reports/balance-sheet";
import CashFlowPage from "@/pages/reports/cash-flow";
import CashBankMovementsPage from "@/pages/reports/cash-bank-movements";
import OpeningBalancesPage from "@/pages/reports/opening-balances";
import DayBookPage from "@/pages/reports/day-book";
import VoucherRegisterPage from "@/pages/reports/voucher-register";
import GeneralLedgerPage from "@/pages/reports/general-ledger";
import CashBookPage from "@/pages/reports/cash-book";
import BankBookPage from "@/pages/reports/bank-book";
import TradingAccountPage from "@/pages/reports/trading-account";
import ExpensesDetailsPage from "@/pages/reports/expenses-details";
import LedgerReportPage from "@/pages/reports/ledger";
import OtherReportPage from "@/pages/reports/other";
import PartyAgingReportPage from "@/pages/reports/party-aging";
import PayableSummaryPage from "@/pages/reports/payable-summary";
import ProfitLossPage from "@/pages/reports/pl";
import PurchaseRegisterPage from "@/pages/reports/purchase-register";
import PurchaseReturnRegisterPage from "@/pages/reports/purchase-return-register";
import { DesktopChangesInEquityPage, DesktopForeignCurrencyPage, DesktopPerformanceRatiosPage, DesktopSalesProfitabilityPage } from "@/pages/reports/financial-analysis";
import ReceivableSummaryPage from "@/pages/reports/receivable-summary";
import SalesRegisterPage from "@/pages/reports/sales-register";
import SalesOrderRegisterPage from "@/pages/reports/sales-orders";
import PurchaseOrderRegisterPage from "@/pages/reports/purchase-orders";
import SalesReturnRegisterPage from "@/pages/reports/sales-return-register";
import StockAgingReportPage from "@/pages/reports/stock-aging";
import StockLedgerPage from "@/pages/reports/stock-ledger";
import StockSummaryReportPage from "@/pages/reports/stock-summary";
import StockValuationReportPage from "@/pages/reports/stock-valuation";
import TaxSummaryPage from "@/pages/reports/tax-summary";
import TaxCodeReportPage from "@/pages/reports/tax-codes";
import FixedAssetRegisterPage from "@/pages/reports/fixed-asset-register";
import TrialBalanceReportPage from "@/pages/reports/trial-balance";
import VatPage from "@/pages/reports/vat";
import VatReconciliationPage from "@/pages/reports/vat-reconciliation";
import TdsRegisterPage from "@/pages/reports/tds-register";
import IntegrityPage from "@/pages/integrity";
import AnomaliesPage from "@/pages/anomalies";

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const token = getToken();
  const location = useLocation();

  const publicRoutes = [
    "/login",
    "/register",
    "/forgot-password",
    "/reset-password",
    "/google/callback",
  ];

  if (publicRoutes.includes(location.pathname)) {
    return <>{children}</>;
  }

  if (!token) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children;
}

function AppShell({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const isCreationPage = false;

  useEffect(() => installPrintStudioPrintBridge(), []);
  useEffect(() => initAuthStorageSync(), []);

  useEffect(() => {
    // Vite browser previews and Playwright do not expose Tauri's window bridge.
    // The call can throw synchronously before its promise exists, so guard it here.
    if (!(window as any).__TAURI_INTERNALS__) return;

    let disposed = false;
    let unlisten: (() => void) | undefined;

    void getCurrentWindow()
      .onCloseRequested(() => logoutOnClose())
      .then((stopListening) => {
        if (disposed) {
          stopListening();
        } else {
          unlisten = stopListening;
        }
      })
      .catch(() => undefined);

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;

    let timeoutId: ReturnType<typeof window.setTimeout> | null = null;

    const resetIdleTimer = () => {
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
      }

      if (!getToken()) return;

      timeoutId = window.setTimeout(() => {
        void logout().catch(() => undefined).finally(() => navigate("/login"));
      }, 30 * 60 * 1000);
    };

    const events: Array<keyof WindowEventMap> = [
      "mousemove",
      "mousedown",
      "keydown",
      "touchstart",
      "scroll",
    ];

    events.forEach((eventName) => window.addEventListener(eventName, resetIdleTimer, { passive: true }));
    resetIdleTimer();

    return () => {
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
      }
      events.forEach((eventName) => window.removeEventListener(eventName, resetIdleTimer));
    };
  }, [navigate]);

  useEffect(() => {
    if (!getToken() || location.pathname === "/configuration") return;
    let active = true;
    getCompany()
      .then((company: any) => {
        if (active && company && !company.onboardingCompleted) {
          navigate("/configuration?onboarding=true", { replace: true });
        }
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [location.pathname, navigate]);

  return (
    <div className="min-h-screen bg-background text-foreground flex overflow-hidden">
      {!isCreationPage && (
        <div
          className="hidden md:block flex-shrink-0"
          style={{ width: "var(--sidebar-width, 84px)" }}
        >
          <Sidebar className="fixed inset-y-0 z-20" />
        </div>
      )}

      <div className="flex flex-1 flex-col min-w-0 overflow-hidden relative">
        {!isCreationPage && <Topbar />}
        <OfflineSyncBanner />
        <CommandPalette />
        <UnsavedChangesGuard />
        <ToastContainer />

        <main className={cn(
          "flex-1 scroll-smooth",
          isCreationPage ? "overflow-hidden" : "overflow-y-auto p-4 sm:p-6 lg:p-8 custom-scrollbar"
        )}>
          <div className={cn(
            "mx-auto animate-fade-in flex",
            isCreationPage ? "max-w-none w-full h-full" : "max-w-7xl gap-6"
          )}>
            <div className="min-w-0 flex-1 h-full">{children}</div>
            {!isCreationPage && <QuickActionsRail />}
          </div>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      {/* Auth Routes */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/google/callback" element={<GoogleCallbackPage />} />

      {/* Protected Routes */}
      <Route
        path="/*"
        element={
          <ProtectedRoute>
            <AppShell>
              <Routes>
                <Route path="/" element={<Navigate to="/dashboard" replace />} />
                <Route path="/index" element={<IndexPage />} />
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/coming-soon" element={<ComingSoonPage />} />

                {/* Sales Module */}
                <Route path="/sales" element={<SalesListPage />} />
                <Route path="/sales/view/:id" element={<SalesDetailPage />} />
                <Route path="/sales/create" element={<SalesCreatePage />} />
                <Route path="/sales-return" element={<SalesReturnListPage />} />
                <Route path="/sales-return/view/:id" element={<SalesReturnDetailPage />} />
                <Route path="/sales-return/create" element={<SalesReturnCreatePage />} />

                {/* Customers & Vendors */}
                <Route path="/customers" element={<CustomersListPage />} />
                <Route path="/customers/new" element={<CustomersNewPage />} />
                <Route path="/vendors" element={<VendorsListPage />} />
                <Route path="/vendors/new" element={<VendorsNewPage />} />
                <Route path="/parties" element={<PartiesPage />} />
                <Route path="/parties/:id" element={<PartyProfilePage />} />

                {/* Items */}
                <Route path="/items" element={<ItemsListPage />} />
                <Route path="/items/new" element={<NewItemPage />} />
                <Route path="/items/edit/:editId" element={<NewItemPage />} />
                <Route path="/items/view/:id" element={<ItemDetailPage />} />

                {/* Inventory */}
                <Route path="/inventory" element={<InventoryDashboardPage />} />
                <Route path="/inventory/warehouses" element={<WarehousesPage />} />
                <Route path="/inventory/adjust" element={<StockAdjustPage />} />
                <Route path="/inventory/transfer" element={<StockTransferPage />} />
                <Route path="/inventory/assemblies" element={<AssemblyOrdersPage />} />
                <Route path="/inventory/goods-receipt" element={<GoodsReceiptPage />} />
                <Route path="/inventory/dispatch" element={<DispatchPage />} />
                <Route path="/inventory/reservations" element={<ReservationsPage />} />
                <Route path="/inventory/reorder" element={<ReorderPage />} />
                <Route path="/inventory/approvals" element={<MovementApprovalsPage />} />
                <Route path="/inventory/period-close" element={<PeriodClosePage />} />
                <Route path="/inventory/batch-lots" element={<BatchLotsPage />} />
                <Route path="/inventory/stock-counts" element={<StockCountsPage />} />
                <Route path="/inventory/stock-counts/create" element={<CreateStockCountPage />} />
                <Route path="/inventory/stock-counts/view/:id" element={<ViewStockCountPage />} />

                {/* Purchase Module */}
                <Route path="/purchase" element={<PurchaseListPage />} />
                <Route path="/purchase/view/:id" element={<PurchaseDetailPage />} />
                <Route path="/purchase/create" element={<PurchaseCreatePage />} />
                <Route path="/purchase-return" element={<PurchaseReturnListPage />} />
                <Route path="/purchase-return/view/:id" element={<PurchaseReturnDetailPage />} />
                <Route path="/purchase-return/create" element={<PurchaseReturnCreatePage />} />

                {/* Purchase Orders */}
                <Route path="/purchase-orders" element={<PurchaseOrdersListPage />} />
                <Route path="/purchase-orders/view/:id" element={<PurchaseOrderDetailPage />} />
                <Route path="/purchase-orders/create" element={<PurchaseOrderCreatePage />} />

                {/* Quotations */}
                <Route path="/quotations" element={<QuotationsListPage />} />
                <Route path="/quotations/view/:id" element={<QuotationDetailPage />} />
                <Route path="/quotations/create" element={<QuotationCreatePage />} />

                {/* Sales Orders */}
                <Route path="/sales-orders" element={<SalesOrdersListPage />} />
                <Route path="/sales-orders/view/:id" element={<SalesOrderDetailPage />} />
                <Route path="/sales-orders/create" element={<SalesOrderCreatePage />} />

                {/* Vouchers */}
                <Route path="/vouchers" element={<VouchersListPage />} />
                <Route path="/vouchers/view/:id" element={<VoucherDetailPage />} />

                {/* Invoices, Receipts, Payments, Journals */}
                <Route path="/invoices" element={<InvoicesListPage />} />
                <Route path="/receipts" element={<ReceiptsListPage />} />
                <Route path="/receipts/create" element={<ReceiptCreatePage />} />
                <Route path="/payments" element={<PaymentsListPage />} />
                <Route path="/payments/create" element={<PaymentCreatePage />} />
                <Route path="/journals" element={<JournalsListPage />} />
                <Route path="/journals/create" element={<JournalCreatePage />} />
                <Route path="/contras/create" element={<ContraCreatePage />} />
                <Route path="/contras" element={<ContraListPage />} />

                {/* Configuration & Settings */}
                <Route path="/coa" element={<CoaPage />} />
                <Route path="/coa/:id" element={<CoaGroupDetailPage />} />
                <Route path="/banks" element={<BanksPage />} />
                <Route path="/integrity" element={<IntegrityPage />} />
                <Route path="/anomalies" element={<AnomaliesPage />} />
                <Route path="/users" element={<UsersPage />} />
                <Route path="/configuration" element={<ConfigurationPage />} />
                <Route path="/print-studio" element={<PrintStudioPage />} />
                <Route path="/settings" element={<SettingsPage />} />

                {/* Reports */}
                <Route path="/reports" element={<ReportsDashboardPage />} />
                <Route path="/reports/balance-sheet" element={<BalanceSheetPage />} />
                <Route path="/reports/cash-flow" element={<CashFlowPage />} />
                <Route path="/reports/cash-bank-movements" element={<CashBankMovementsPage />} />
                <Route path="/reports/opening-balances" element={<OpeningBalancesPage />} />
                <Route path="/reports/day-book" element={<DayBookPage />} />
                <Route path="/reports/voucher-registers/:register" element={<VoucherRegisterPage />} />
                <Route path="/reports/general-ledger" element={<GeneralLedgerPage />} />
                <Route path="/reports/cash-book" element={<CashBookPage />} />
                <Route path="/reports/bank-book" element={<BankBookPage />} />
                <Route path="/reports/trading-account" element={<TradingAccountPage />} />
                <Route path="/reports/expenses-details" element={<ExpensesDetailsPage />} />
                <Route path="/reports/ledger" element={<LedgerReportPage />} />
                <Route path="/reports/other" element={<OtherReportPage />} />
                <Route path="/reports/party-aging" element={<PartyAgingReportPage />} />
                <Route path="/reports/payable-summary" element={<PayableSummaryPage />} />
                <Route path="/reports/pl" element={<ProfitLossPage />} />
                <Route path="/reports/purchase-register" element={<PurchaseRegisterPage />} />
                <Route path="/reports/purchase-return-register" element={<PurchaseReturnRegisterPage />} />
                <Route path="/reports/ratios" element={<DesktopPerformanceRatiosPage />} />
                <Route path="/reports/changes-in-equity" element={<DesktopChangesInEquityPage />} />
                <Route path="/reports/sales-profitability" element={<DesktopSalesProfitabilityPage />} />
                <Route path="/reports/foreign-currency" element={<DesktopForeignCurrencyPage />} />
                <Route path="/reports/receivable-summary" element={<ReceivableSummaryPage />} />
                <Route path="/reports/sales-register" element={<SalesRegisterPage />} />
                <Route path="/reports/sales-orders" element={<SalesOrderRegisterPage />} />
                <Route path="/reports/purchase-orders" element={<PurchaseOrderRegisterPage />} />
                <Route path="/reports/sales-return-register" element={<SalesReturnRegisterPage />} />
                <Route path="/reports/stock-aging" element={<StockAgingReportPage />} />
                <Route path="/reports/stock-ledger" element={<StockLedgerPage />} />
                <Route path="/reports/stock-summary" element={<StockSummaryReportPage />} />
                <Route path="/reports/stock-valuation" element={<StockValuationReportPage />} />
                <Route path="/reports/tax-summary" element={<TaxSummaryPage />} />
                <Route path="/reports/tax-codes/:taxCodeId" element={<TaxCodeReportPage />} />
                <Route path="/reports/fixed-asset-register" element={<FixedAssetRegisterPage />} />
                <Route path="/reports/trial-balance" element={<TrialBalanceReportPage />} />
                <Route path="/reports/vat" element={<VatPage />} />
                <Route path="/reports/vat-reconciliation" element={<VatReconciliationPage />} />
                <Route path="/reports/tds-register" element={<TdsRegisterPage />} />

                {/* Fallback */}
                <Route path="*" element={
                  <div className="flex flex-col items-center justify-center p-20 text-center space-y-4">
                    <h1 className="text-4xl font-bold text-muted-foreground/30">404</h1>
                    <p className="text-muted-foreground">The page you are looking for was not found or is still under construction.</p>
                  </div>
                } />
              </Routes>
            </AppShell>
          </ProtectedRoute>
        }
      />
    </Routes>
  );
}
