import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatStatementAsOf, watchBalanceSheet } from "@lekhaly/core";
import {
  ActivityIndicator,
  Alert,
  AppState,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { ReceiptVoucherIcon } from "./components/ReceiptVoucherIcon";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import * as Network from "expo-network";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import * as Notifications from "expo-notifications";
import * as FileSystem from "expo-file-system/legacy";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import NepaliDate from "nepali-date-converter";
import { api, apiMessage, clearSession, money as baseMoney, pingApi, readToken, revokeSession, saveSession, setSessionExpiredHandler, signIn, signInWithTotp, uploadStatementDocument } from "./api";
import {
  buildReportExportRequest, buildReportRequest, parseReportShortcuts, reportDefinitions,
  reportSearchMatches, selectOutstandingRows, supportedReportFormats,
  type ReportCategory, type ReportFormat, type ReportKind, type ReportFilters
} from "./reporting";
import {
  listOfflineSales,
  listPendingSales,
  loadCachedWorkspace,
  loadCachedData,
  loadLastSyncAt,
  loadSaleCatalog,
  saveLastSyncAt,
  saveOfflineSale,
  saveSaleCatalog,
  saveCachedWorkspace,
  saveCachedData,
  clearUserCache,
  type LocalSale,
  type SaleCatalog,
  type AlertPreferences,
  DEFAULT_ALERT_PREFERENCES,
  loadAlertPreferences,
  saveAlertPreferences
} from "./offline-store";
import { syncPendingSales } from "./offline-sync";
import { DEFAULT_PREFERENCES, loadPreferences, localizeDigits, resolveTheme, savePreferences, translate, type AppPreferences } from "./preferences";
import { CalendarDatePicker } from "./components/CalendarDatePicker";
import { BarcodeScannerSheet } from "./components/BarcodeScannerSheet";

type Tab = "Home" | "Sales" | "Stock" | "More";
type Stats = {
  revenue?: number; expenses?: number; revenueTrend?: number; receivables?: number; payables?: number;
  cashAtHand?: number; quickRatio?: number; recentActivity?: any[];
  todaySales?: number; todayCollections?: number; overdueReceivables?: number;
  overdueCustomers?: { id: string; name: string; amount: number }[];
};
type RecordRow = Record<string, any>;
type MobileOpenBalance = {
  id: string;
  voucherNumber: string | null;
  voucherType: string;
  voucherDate: string;
  accountId: string;
  documentCurrency: string;
  balanceSide: "debit" | "credit";
  remainingAmount: number | string;
};
type MobileOpeningDetail = {
  id: string;
  accountId: string;
  referenceNo: string;
  documentDate?: string;
  amount?: number | string;
  allocatedAmount?: number | string;
  dueDate: string;
  remainingAmount: number | string;
  account: { id?: string; code?: string; name?: string; controlPurpose: string | null };
};
type MobileAdvanceAccount = {
  id: string;
  code: string;
  name: string;
  controlPurpose?: string;
  isActive?: boolean;
  isPostable?: boolean;
};
type MobileAdvanceHistoryRow = {
  id: string;
  applicationVoucherId: string;
  targetVoucherId: string;
  amount: number | string;
  openingDetail: { referenceNo: string } | null;
  reversedAt: string | null;
  reversalReason: string | null;
  reversalVoucherId: string | null;
  applicationVoucher: { id: string; voucherNumber: string | null; voucherDate: string; status: string };
  targetVoucher: { id: string; voucherNumber: string | null; voucherType: string };
};
type OrderKind = "quotation" | "sales-order" | "purchase-order";
type TransactionCategory = "sales" | "purchases" | "quotations" | "sales-orders" | "purchase-orders" | "vouchers";
type SaleLine = { item: RecordRow; qty: number; rate: number; taxCodeIds: string[] };
type InvoiceDraftInput = {
  type: "sales" | "sales_return";
  partyId: string;
  date: string;
  dateBs?: string;
  dueDate?: string;
  dueDateBs?: string;
  receivableAccountId: string;
  originalInvoiceId?: string;
  returnReason?: string;
  returnStockMode?: "financial_only" | "physical";
  items: Array<{ itemId: string; description: string; qty: number; rate: number; taxCodeIds?: string[]; originalLineId?: string; warehouseId?: string; serialNumbers?: string[] }>;
  sundries?: Array<{ billSundryId: string; name: string; type: "less"; amount: number }>;
  memo?: string;
  additionalNote?: string;
  paymentMethodId?: string;
  saleTypeId?: string;
};

const LIGHT_COLORS = {
  ink: "#1B1838", navy: "#15122E", blue: "#5B4BDB", blueSoft: "#EFECFF",
  muted: "#7A7794", pale: "#F6F5FB", line: "#E8E6F2", white: "#FFFFFF",
  green: "#16A06E", greenSoft: "#E4F6EE", amber: "#C27A10", amberSoft: "#FFF3DF",
  red: "#D14B5A", purple: "#D6458A",
};
const DARK_COLORS = {
  ink: "#F1F0FA", navy: "#0C0A1B", blue: "#A99BFF", blueSoft: "#2B2450",
  muted: "#B0ADC4", pale: "#11101A", line: "#302D3D", white: "#1D1B28",
  green: "#55D6A5", greenSoft: "#18392E", amber: "#F2B85C", amberSoft: "#3C2D19",
  red: "#FF8791", purple: "#F07EB2",
};
const C: { -readonly [K in keyof typeof LIGHT_COLORS]: string } = { ...LIGHT_COLORS };
let styleVersion = 0;
let styleCache: { version: number; value: ReturnType<typeof createStyles> } | null = null;
let appliedColorScheme: "light" | "dark" = "light";
let useDevanagariDigits = false;
function money(value: number | string | null | undefined) {
  return localizeDigits(baseMoney(value), useDevanagariDigits);
}
function reportAmount(value: number | string | null | undefined, currencyCode = "NPR") {
  const amount = Number(value ?? 0);
  if (!Number.isFinite(amount)) return "—";
  const code = String(currencyCode || "NPR").toUpperCase();
  const symbol = ({ NPR: "रु.", INR: "₹", USD: "$" } as Record<string, string>)[code] || code;
  const formatted = new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 2,
    minimumFractionDigits: 2
  }).format(amount);
  return localizeDigits(`${symbol} ${formatted}`, useDevanagariDigits);
}
function localIsoDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function reportToday() { return localIsoDate(); }
async function listMobileAccounts(type: "asset" | "liability", token: string) {
  const accounts: MobileAdvanceAccount[] = [];
  for (let skip = 0; ; skip += 100) {
    const page = await api<MobileAdvanceAccount[]>(`/accounts?type=${type}&isActive=true&skip=${skip}&take=100`, {}, token);
    accounts.push(...page);
    if (page.length < 100) return accounts;
  }
}
async function listAllQuotations(token: string): Promise<RecordRow[]> {
  const quotations: RecordRow[] = [];
  const take = 200;
  let skip = 0;
  while (true) {
    const result = await api<any>(`/quotations?take=${take}&skip=${skip}`, {}, token);
    const pageRows = Array.isArray(result) ? result : result?.data ?? result?.items;
    if (!Array.isArray(pageRows)) throw new Error("Quotation list response was invalid.");
    quotations.push(...pageRows);
    const total = Number(result?.meta?.total);
    if (pageRows.length === 0 || (Number.isFinite(total) && quotations.length >= total) || pageRows.length < take) return quotations;
    skip += pageRows.length;
  }
}
function bsDateForAd(value: string) {
  return new NepaliDate(new Date(`${value}T12:00:00.000Z`)).format("YYYY-MM-DD", "en");
}
function applyColorScheme(mode: "light" | "dark") {
  if (appliedColorScheme === mode) return;
  appliedColorScheme = mode;
  Object.assign(C, mode === "dark" ? DARK_COLORS : LIGHT_COLORS);
  styleVersion += 1;
}

const TABS: { name: Tab; icon: keyof typeof Ionicons.glyphMap }[] = [
  { name: "Home", icon: "grid-outline" }, { name: "Sales", icon: "receipt-outline" },
  { name: "Stock", icon: "cube-outline" }, { name: "More", icon: "ellipsis-horizontal-circle-outline" },
];
const BIOMETRIC_LOCK_KEY = "lekhaly.mobile-biometric-lock";
const BIOMETRIC_SENTINEL_KEY = "lekhaly.mobile-biometric-sentinel";
Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }) });

export default function App() {
  const systemColorScheme = useColorScheme();
  const [preferences, setPreferences] = useState<AppPreferences>(DEFAULT_PREFERENCES);
  const resolvedTheme = resolveTheme(preferences.theme, systemColorScheme === "dark");
  useDevanagariDigits = preferences.devanagariDigits;
  applyColorScheme(resolvedTheme);
  const [token, setToken] = useState<string | null>(null);
  const [booting, setBooting] = useState(true);
  const [tab, setTab] = useState<Tab>("Home");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [stats, setStats] = useState<Stats | null>(null);
  const [chart, setChart] = useState<RecordRow[]>([]);
  const [invoices, setInvoices] = useState<RecordRow[]>([]);
  const [transactionRows, setTransactionRows] = useState<RecordRow[]>([]);
  const [hasMoreSales, setHasMoreSales] = useState(false);
  const [loadingMoreSales, setLoadingMoreSales] = useState(false);
  const [dashboardCacheAt, setDashboardCacheAt] = useState<string | null>(null);
  const [salesCacheAt, setSalesCacheAt] = useState<string | null>(null);
  const [reportsOpen, setReportsOpen] = useState(false);
  const [reportsUpdatedAt, setReportsUpdatedAt] = useState<string | null>(null);
  const [reportsError, setReportsError] = useState("");
  const [reportsExporting, setReportsExporting] = useState(false);
  const [reportsStepUpRequired, setReportsStepUpRequired] = useState(false);
  const [items, setItems] = useState<RecordRow[]>([]);
  const [warehouses, setWarehouses] = useState<RecordRow[]>([]);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState("");
  const [selectedItemStock, setSelectedItemStock] = useState<RecordRow | null>(null);
  const [company, setCompany] = useState<RecordRow | null>(null);
  const [profile, setProfile] = useState<RecordRow | null>(null);
  const [userPermissions, setUserPermissions] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [actionOpen, setActionOpen] = useState(false);
  const [saleOpen, setSaleOpen] = useState(false);
  const [saleDocumentType, setSaleDocumentType] = useState<InvoiceDraftInput["type"]>("sales");
  const [transactionOpen, setTransactionOpen] = useState(false);
  const [transactionKind, setTransactionKind] = useState<"receipt" | "payment" | "purchase">("receipt");
  const [purchaseReturnOpen, setPurchaseReturnOpen] = useState(false);
  const [orderKind, setOrderKind] = useState<OrderKind>("quotation");
  const [orderOpen, setOrderOpen] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const orderCreateAttempt = useRef<{ fingerprint: string; key: string } | null>(null);
  const orderCreateInFlight = useRef(false);
  const [saleCatalog, setSaleCatalog] = useState<SaleCatalog | null>(null);
  const [partyList, setPartyList] = useState<RecordRow[]>([]);
  const [itemList, setItemList] = useState<RecordRow[]>([]);
  const [savingSale, setSavingSale] = useState(false);
  const [savingTransaction, setSavingTransaction] = useState(false);
  const [saleAttemptId, setSaleAttemptId] = useState(() => Crypto.randomUUID());
  const [saleAttemptedOnline, setSaleAttemptedOnline] = useState(false);
  const [transactionAttemptId, setTransactionAttemptId] = useState(() => Crypto.randomUUID());
  const [transactionAttemptedOnline, setTransactionAttemptedOnline] = useState(false);
  const [stockCountOpen, setStockCountOpen] = useState(false);
  const [savingStockCount, setSavingStockCount] = useState(false);
  const [voucherOpen, setVoucherOpen] = useState(false);
  const [voucherType, setVoucherType] = useState<"journal" | "contra">("journal");
  const [savingVoucher, setSavingVoucher] = useState(false);
  const [inventoryAction, setInventoryAction] = useState<"adjustment" | "transfer" | null>(null);
  const [savingInventoryAction, setSavingInventoryAction] = useState(false);
  const [isOnline, setIsOnline] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [offlineSales, setOfflineSales] = useState<LocalSale[]>([]);
  const [alertPreferences, setAlertPreferences] = useState<AlertPreferences>(DEFAULT_ALERT_PREFERENCES);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [pendingApprovals, setPendingApprovals] = useState<RecordRow[]>([]);
  const [collectionRows, setCollectionRows] = useState<RecordRow[]>([]);
  const [collectionsOpen, setCollectionsOpen] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState("");
  const [selectedRecord, setSelectedRecord] = useState<RecordRow | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<RecordRow | null>(null);
  const [advanceParty, setAdvanceParty] = useState<RecordRow | null>(null);
  const [settlementSource, setSettlementSource] = useState<RecordRow | null>(null);
  const [openingBalanceParty, setOpeningBalanceParty] = useState<RecordRow | null>(null);
  const [partyDirectoryOpen, setPartyDirectoryOpen] = useState(false);
  const [reportInitialPartyId, setReportInitialPartyId] = useState("");
  const [reportInitialKind, setReportInitialKind] = useState<ReportKind | null>(null);
  const [accountingSettings, setAccountingSettings] = useState<"framework" | "classification" | null>(null);
  const [classificationAccountId, setClassificationAccountId] = useState("");
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [ledgerParty, setLedgerParty] = useState<RecordRow | null>(null);
  const [ledgerData, setLedgerData] = useState<RecordRow | null>(null);
  const [partyVouchers, setPartyVouchers] = useState<RecordRow[]>([]);
  const [selectedItem, setSelectedItem] = useState<RecordRow | null>(null);
  const syncLock = useRef(false);
  const purchaseReturnInFlight = useRef(false);
  const purchaseReturnAttempt = useRef<{ fingerprint: string; key: string } | null>(null);
  const previousLowStockIds = useRef<Set<string>>(new Set());
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [companyCode, setCompanyCode] = useState("");
  const [challenge, setChallenge] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [locked, setLocked] = useState(false);
  const [lockMessage, setLockMessage] = useState("");

  const updatePreferences = async (next: AppPreferences) => {
    setPreferences(next);
    try { await savePreferences(next); }
    catch (error) { Alert.alert("Settings could not be saved", apiMessage(error)); }
  };

  useEffect(() => {
    Promise.all([readToken(), loadPreferences().catch(() => DEFAULT_PREFERENCES)]).then(async ([stored, savedPreferences]) => {
      setPreferences(savedPreferences);
      if (!stored) return;
      const shouldLock = await SecureStore.getItemAsync(BIOMETRIC_LOCK_KEY) === "true";
      setBiometricEnabled(shouldLock);
      try {
        const workspace = await loadCachedWorkspace();
        if (workspace) {
          setCompany(workspace.company);
          setProfile(workspace.profile);
          setUserPermissions(workspace.permissions || []);
        }
      } catch (error) {
        setSyncNotice(`Offline workspace could not be restored: ${apiMessage(error)}`);
      }
      if (shouldLock) setLocked(true);
      setToken(stored);
    }).catch((error) => {
      setAuthError(apiMessage(error));
    }).finally(() => setBooting(false));
  }, []);

  const unlockDevice = async () => {
    setLockMessage("");
    try {
      const sentinel = await SecureStore.getItemAsync(BIOMETRIC_SENTINEL_KEY, {
        requireAuthentication: true,
        authenticationPrompt: "Unlock Lekhaly"
      });
      if (sentinel === "enabled") setLocked(false);
      else setLockMessage("App lock could not be verified. Try again or sign out.");
    } catch (error) {
      setLockMessage(apiMessage(error));
    }
  };

  useEffect(() => {
    if (token && biometricEnabled && locked) void unlockDevice();
  }, [biometricEnabled, locked, token]);

  useEffect(() => {
    if (!token || !biometricEnabled) return;
    let backgrounded = false;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") backgrounded = true;
      else if (backgrounded) {
        backgrounded = false;
        setLocked(true);
      }
    });
    return () => subscription.remove();
  }, [biometricEnabled, token]);

  useEffect(() => {
    const current = new Set(items.filter((item) => item.isLowStock).map((item) => String(item.id)));
    const newlyLow = items.filter((item) => item.isLowStock && !previousLowStockIds.current.has(String(item.id)));
    previousLowStockIds.current = current;
    if (!token || !alertPreferences.lowStock || !newlyLow.length) return;
    void (async () => {
      const permission = await Notifications.getPermissionsAsync();
      const granted = permission.granted || (await Notifications.requestPermissionsAsync()).granted;
      if (!granted) return;
      await Notifications.scheduleNotificationAsync({ content: {
        title: newlyLow.length === 1 ? "Low stock alert" : `${newlyLow.length} low stock alerts`,
        body: newlyLow.length === 1 ? `${newlyLow[0].name} is below its reorder level.` : `${newlyLow.slice(0, 3).map((item) => item.name).join(", ")}${newlyLow.length > 3 ? " and more" : ""} need restocking.`,
        data: { screen: "Stock" }
      }, trigger: null });
    })().catch((error) => setSyncNotice(`Stock notification could not be shown: ${apiMessage(error)}`));
  }, [items, token, alertPreferences.lowStock]);

  const toggleBiometricLock = async () => {
    try {
      if (biometricEnabled) {
        const sentinel = await SecureStore.getItemAsync(BIOMETRIC_SENTINEL_KEY, {
          requireAuthentication: true,
          authenticationPrompt: "Disable Lekhaly app lock"
        });
        if (sentinel !== "enabled") return;
        await SecureStore.deleteItemAsync(BIOMETRIC_SENTINEL_KEY);
        await SecureStore.deleteItemAsync(BIOMETRIC_LOCK_KEY);
        setBiometricEnabled(false);
        return;
      }
      await SecureStore.setItemAsync(BIOMETRIC_SENTINEL_KEY, "enabled", {
        requireAuthentication: true,
        authenticationPrompt: "Enable Lekhaly app lock"
      });
      const sentinel = await SecureStore.getItemAsync(BIOMETRIC_SENTINEL_KEY, {
        requireAuthentication: true,
        authenticationPrompt: "Confirm Lekhaly app lock"
      });
      if (sentinel !== "enabled") throw new Error("Biometric authentication could not be confirmed.");
      await SecureStore.setItemAsync(BIOMETRIC_LOCK_KEY, "true");
      setBiometricEnabled(true);
    } catch (error) {
      Alert.alert("Couldn't enable app lock", apiMessage(error));
    }
  };

  useEffect(() => {
    setSessionExpiredHandler(() => {
      setToken(null);
      setLocked(false);
      setStats(null);
      setCompany(null);
      setProfile(null);
      setUserPermissions([]);
      setAuthError("Your session has expired. Sign in again.");
    });
    return () => setSessionExpiredHandler(null);
  }, []);

  const companyId = String(company?.id || profile?.companyId || "");
  const hasPermission = (permission: string) => userPermissions.includes(permission);
  const alertCount =
    (alertPreferences.lowStock ? items.filter((item) => item.isLowStock).length : 0) +
    (alertPreferences.overdue ? stats?.overdueCustomers?.length || 0 : 0) +
    (alertPreferences.approvals ? pendingApprovals.length : 0) +
    (alertPreferences.syncProblems ? offlineSales.filter((record) => record.syncState === "error").length : 0);

  const refreshOfflineSales = useCallback(async (id = companyId) => {
    if (!id) return;
    const [savedSales, savedSyncAt, cachedCatalog] = await Promise.all([
      listOfflineSales(id),
      loadLastSyncAt(id),
      loadSaleCatalog(id)
    ]);
    setOfflineSales(savedSales);
    setLastSyncAt(savedSyncAt);
    if (cachedCatalog) {
      setSaleCatalog(cachedCatalog);
      setPartyList(cachedCatalog.parties);
      setItemList(cachedCatalog.items);
    }
  }, [companyId]);

  const refreshSaleCatalog = useCallback(async (authToken: string, id: string) => {
    const [partiesResult, goodsResult, accountsResult, taxesResult, methodsResult, typesResult, purchaseTypesResult, sundriesResult] = await Promise.allSettled([
      api<any>("/parties?isActive=true&includeBalance=true&take=1000", {}, authToken),
      api<any>("/items?isActive=true&take=1000", {}, authToken),
      api<any>("/accounts?take=1000", {}, authToken),
      api<any>("/taxes?isActive=true&take=1000", {}, authToken),
      api<any>("/payment-methods?isActive=true&take=100", {}, authToken),
      api<any>("/sale-types?isActive=true&take=100", {}, authToken),
      api<any>("/purchase-types?isActive=true&take=100", {}, authToken),
      api<any>("/bill-sundries?isActive=true&take=100", {}, authToken)
    ]);
    const cached = await loadSaleCatalog(id);
    const rows = <T,>(result: PromiseSettledResult<any>, fallback: T[]): T[] => {
      if (result.status !== "fulfilled") return fallback;
      const value = result.value;
      return Array.isArray(value) ? value : value?.items || value?.data || fallback;
    };
    const catalog: SaleCatalog = {
      parties: rows(partiesResult, cached?.parties || []),
      items: rows(goodsResult, cached?.items || []),
      accounts: rows(accountsResult, cached?.accounts || []),
      taxes: rows(taxesResult, cached?.taxes || []),
      paymentMethods: rows(methodsResult, cached?.paymentMethods || []),
      saleTypes: rows(typesResult, cached?.saleTypes || []),
      purchaseTypes: rows(purchaseTypesResult, cached?.purchaseTypes || []),
      billSundries: rows(sundriesResult, cached?.billSundries || [])
    };
    const failed = [partiesResult, goodsResult, accountsResult, taxesResult, methodsResult, typesResult, purchaseTypesResult, sundriesResult]
      .filter((result) => result.status === "rejected");
    if (failed.length === 8 && !cached) {
      throw new Error("Sale options could not be loaded or cached. Connect to the internet and try again.");
    }
    await saveSaleCatalog(id, catalog);
    setSaleCatalog(catalog);
    setPartyList(catalog.parties);
    setItemList(catalog.items);
    if (failed.length) setSyncNotice("Some sale options could not refresh; cached values are being used.");
  }, []);

  const checkConnection = useCallback(async () => {
    try {
      const state = await Network.getNetworkStateAsync();
      if (!state.isConnected || state.isInternetReachable === false) {
        setIsOnline(false);
        return false;
      }
      await pingApi();
      setIsOnline(true);
      return true;
    } catch {
      setIsOnline(false);
      return false;
    }
  }, []);

  const syncNow = useCallback(async (silent = false) => {
    if (!token || !companyId || syncLock.current) return;
    syncLock.current = true;
    setSyncing(true);
    try {
      const hasPendingSales = (await listPendingSales(companyId)).some((record) => record.kind === "sales");
      const result = await syncPendingSales(companyId, token);
      await refreshOfflineSales(companyId);
      if (result.failed === 0 && result.pending === 0) {
        const syncedAt = new Date().toISOString();
        await saveLastSyncAt(companyId, syncedAt);
        setLastSyncAt(syncedAt);
        setSyncNotice(result.synced ? `${result.synced} offline record${result.synced === 1 ? "" : "s"} synced and posted.` : "Everything is synced.");
      } else {
        setSyncNotice(`${result.failed} offline record${result.failed === 1 ? "" : "s"} need attention. Open More to review and retry.`);
      }
      if (result.synced && hasPendingSales && userPermissions.includes("voucher.preview")) {
        try {
          const invoicesResult = await api<any>("/invoices?type=sales&take=30", {}, token);
          const refreshedInvoices: RecordRow[] = (Array.isArray(invoicesResult) ? invoicesResult : invoicesResult?.items || [])
            .map((invoice: RecordRow) => ({ ...invoice, category: "sales" as TransactionCategory }));
          setInvoices(refreshedInvoices);
          setTransactionRows((current) => [
            ...current.filter((record) => record.category !== "sales"),
            ...refreshedInvoices
          ]);
        } catch (error) {
          setSyncNotice(`Sales posted, but the invoice list could not refresh: ${apiMessage(error)}`);
        }
      }
      if (!silent && result.failed) {
        Alert.alert("Some records could not sync", `${result.failed} offline record${result.failed === 1 ? "" : "s"} need attention. Open More to review each error.`);
      }
    } catch (error) {
      const message = apiMessage(error);
      setSyncNotice(`Sync failed: ${message}`);
      if (!silent) Alert.alert("Sync failed", message);
    } finally {
      syncLock.current = false;
      setSyncing(false);
    }
  }, [companyId, refreshOfflineSales, token, userPermissions]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    const check = async () => {
      if (!active) return;
      await checkConnection();
    };
    void check();
    const networkSubscription = Network.addNetworkStateListener((state) => {
      if (state.isConnected && state.isInternetReachable !== false) void check();
      else setIsOnline(false);
    });
    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void check();
    });
    const interval = setInterval(check, 20000);
    return () => {
      active = false;
      networkSubscription.remove();
      appStateSubscription.remove();
      clearInterval(interval);
    };
  }, [checkConnection, token]);

  useEffect(() => {
    if (!companyId) return;
    void refreshOfflineSales(companyId).catch((error) => setSyncNotice(apiMessage(error)));
    void loadAlertPreferences(companyId).then(setAlertPreferences).catch((error) => setSyncNotice(apiMessage(error)));
    void Promise.all([
      loadCachedData<{ stats: Stats; chart: RecordRow[] }>(companyId, "dashboard"),
      loadCachedData<RecordRow[]>(companyId, "sales")
    ]).then(([dashboardCache, salesCache]) => {
      if (dashboardCache) {
        setStats({
          recentActivity: recentWithinDays(dashboardCache.data.stats.recentActivity || [], 3)
        });
        setChart([]);
        setDashboardCacheAt(dashboardCache.updatedAt);
      }
      if (salesCache) {
        const recentSales = recentWithinDays(salesCache.data, 3);
        setInvoices(recentSales.map((invoice) => ({ ...invoice, isCachedRecord: true })));
        setSalesCacheAt(salesCache.updatedAt);
      }
    }).catch((error) => setSyncNotice(apiMessage(error)));
  }, [companyId, refreshOfflineSales]);

  useEffect(() => {
    if (!isOnline || !token || !companyId) return;
    void refreshSaleCatalog(token, companyId).catch((error) => setSyncNotice(apiMessage(error)));
  }, [companyId, isOnline, refreshSaleCatalog, token]);

  useEffect(() => {
    if (isOnline && token && companyId) void syncNow(true);
  }, [companyId, isOnline, syncNow, token]);

  const loadData = useCallback(async (authToken: string, showSpinner = true) => {
    if (showSpinner) setLoading(true);
    try {
      const [dash, trend, business, user, authUser] = await Promise.all([
        api<Stats>("/reports/dashboard/stats?calendar=BS", {}, authToken),
        api<RecordRow[]>("/reports/dashboard/charts", {}, authToken),
        api<RecordRow>("/auth/company", {}, authToken),
        api<RecordRow>("/auth/profile", {}, authToken),
        api<{ perms?: string[] }>("/auth/me", {}, authToken),
      ]);
      setStats(dash);
      setChart(Array.isArray(trend) ? trend : []);
      const refreshedAt = new Date().toISOString();
      setDashboardCacheAt(refreshedAt);
      if (companyId) {
        setLastSyncAt(refreshedAt);
        try {
          await Promise.all([
            saveCachedData(companyId, "dashboard", {
              stats: { recentActivity: recentWithinDays(dash.recentActivity || [], 3) },
              chart: []
            }, refreshedAt),
            saveLastSyncAt(companyId, refreshedAt)
          ]);
        } catch (error) {
          setSyncNotice(`Latest dashboard data loaded but could not be cached: ${apiMessage(error)}`);
        }
      }
      setCompany(business);
      setProfile(user);
      const permissions = Array.isArray(authUser.perms) ? authUser.perms : [];
      setUserPermissions(permissions);
      try {
        await saveCachedWorkspace({ company: business, profile: user, permissions });
      } catch (error) {
        setSyncNotice(`Workspace cache failed: ${apiMessage(error)}`);
      }
      if (permissions.includes("masters.read")) {
        try {
          const [itemResult, stockReport] = await Promise.all([
            api<any>("/items?isActive=true&take=1000", {}, authToken),
            api<any>("/inventory/report", {}, authToken)
          ]);
          const itemRows: RecordRow[] = Array.isArray(itemResult) ? itemResult : itemResult?.items || [];
          const stockRows: RecordRow[] = Array.isArray(stockReport) ? stockReport : stockReport?.items || [];
          const stockById = new Map(stockRows.map((row) => [row.id, row]));
          setItems(itemRows.map((row) => ({ ...row, ...(stockById.get(row.id) || {}) })));
        } catch (error) {
          setSyncNotice(`Stock alerts could not refresh: ${apiMessage(error)}`);
        }
      } else {
        setItems([]);
      }
      if (permissions.includes("masters.read")) {
        try {
          const approvals = await api<any>("/inventory/movement-approvals?status=pending&take=100", {}, authToken);
          setPendingApprovals(Array.isArray(approvals) ? approvals : approvals?.items || []);
        } catch (error) {
          setSyncNotice(`Pending approvals could not refresh: ${apiMessage(error)}`);
        }
      } else {
        setPendingApprovals([]);
      }
    } catch (error) {
      if ((error as any)?.status === 401) {
        await clearSession();
        setToken(null);
        setAuthError("Your session has expired. Sign in again.");
      } else {
        Alert.alert("Couldn't refresh", apiMessage(error));
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [companyId]);

  const loadInvoices = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const local = companyId ? await listOfflineSales(companyId) : [];
      setOfflineSales(local);
      const localRows = local.filter((sale) => sale.kind === "sales" && sale.syncState !== "synced").map((sale) => ({
        id: sale.id,
        localId: sale.id,
        category: "sales" as TransactionCategory,
        localNumber: sale.localNumber,
        invoiceNumber: sale.invoiceNumber,
        status: "proforma",
        syncState: sale.syncState,
        syncError: sale.syncError,
        partyId: sale.payload.partyId,
        party: { name: saleCatalog?.parties.find((party) => party.id === sale.payload.partyId)?.name || "Customer" },
        date: sale.payload.date,
        grandTotal: sale.payload.items.reduce((sum: number, line: RecordRow) => sum + Number(line.qty) * Number(line.rate), 0),
        payload: sale.payload,
        isLocalProforma: true
      }));
      if (!isOnline) {
        const cached = companyId ? await loadCachedData<RecordRow[]>(companyId, "sales") : null;
        const recentSales = cached ? recentWithinDays(cached.data, 3).map((invoice) => ({ ...invoice, isCachedRecord: true })) : [];
        setSalesCacheAt(cached?.updatedAt || null);
        setHasMoreSales(false);
        setInvoices([...localRows, ...recentSales]);
        setTransactionRows([...localRows, ...recentSales.map((row) => ({ ...row, category: "sales" as TransactionCategory }))]);
        return;
      }

      const [invoiceResult, purchaseResult, voucherResult, quotationResult, salesOrderResult, purchaseOrderResult] = await Promise.allSettled([
        api<any>("/invoices?type=sales&take=200&skip=0", {}, token),
        api<any>("/vouchers?voucherType=purchase&take=100", {}, token),
        api<any>("/vouchers?take=100", {}, token),
        listAllQuotations(token),
        api<any>("/sales-orders?take=100", {}, token),
        api<any>("/purchase-orders?take=100", {}, token)
      ]);
      if (invoiceResult.status === "rejected") throw invoiceResult.reason;
      const rows = (value: any): RecordRow[] => Array.isArray(value) ? value : value?.data || value?.items || [];
      const serverInvoices = rows(invoiceResult.value).map((row) => ({ ...row, category: "sales" as TransactionCategory }));
      setHasMoreSales(serverInvoices.length === 200);
      setInvoices([...localRows, ...serverInvoices]);
      const purchases = purchaseResult.status === "fulfilled"
        ? rows(purchaseResult.value).map((row) => ({ ...row, category: "purchases" as TransactionCategory }))
        : [];
      const voucherRecords = voucherResult.status === "fulfilled"
        ? rows(voucherResult.value)
          .filter((row) => !["purchase", "sales_invoice"].includes(String(row.voucherType || "").toLowerCase()))
          .map((row) => ({ ...row, category: "vouchers" as TransactionCategory }))
        : [];
      const quotations = quotationResult.status === "fulfilled"
        ? rows(quotationResult.value).map((row) => ({ ...row, category: "quotations" as TransactionCategory }))
        : [];
      const salesOrders = salesOrderResult.status === "fulfilled"
        ? rows(salesOrderResult.value).map((row) => ({ ...row, category: "sales-orders" as TransactionCategory }))
        : [];
      const purchaseOrders = purchaseOrderResult.status === "fulfilled"
        ? rows(purchaseOrderResult.value).map((row) => ({ ...row, category: "purchase-orders" as TransactionCategory }))
        : [];
      const allRows: RecordRow[] = [
        ...localRows,
        ...serverInvoices,
        ...purchases,
        ...voucherRecords,
        ...quotations,
        ...salesOrders,
        ...purchaseOrders
      ];
      setTransactionRows(allRows.sort((a, b) => {
        const dateValue = (row: RecordRow) => row.date || row.voucherDate || row.orderDate || row.quotationDate || row.createdAt || 0;
        return new Date(dateValue(b)).getTime() - new Date(dateValue(a)).getTime();
      }));
      const auxiliaryFailures = [purchaseResult, voucherResult, quotationResult, salesOrderResult, purchaseOrderResult]
        .filter((result) => result.status === "rejected").length;
      if (auxiliaryFailures) setSyncNotice(`${auxiliaryFailures} transaction list${auxiliaryFailures === 1 ? "" : "s"} could not refresh. Check your role access or connection.`);
      const refreshedAt = new Date().toISOString();
      if (companyId) {
        setSalesCacheAt(refreshedAt);
        try {
          await Promise.all([
            saveCachedData(companyId, "sales", recentWithinDays(serverInvoices, 3), refreshedAt),
            saveLastSyncAt(companyId, refreshedAt)
          ]);
          setLastSyncAt(refreshedAt);
        } catch (error) {
          setSyncNotice(`Sales refreshed but could not be cached: ${apiMessage(error)}`);
        }
      }
    } catch (error) {
      Alert.alert("Sales unavailable", apiMessage(error));
    }
    finally { setLoading(false); setRefreshing(false); }
  }, [companyId, isOnline, saleCatalog, token]);

  const loadMoreSales = async () => {
    if (!token || !isOnline || loadingMoreSales || !hasMoreSales) return;
    setLoadingMoreSales(true);
    try {
      const skip = invoices.filter((invoice) => !invoice.isLocalProforma).length;
      const result = await api<any>(`/invoices?type=sales&take=200&skip=${skip}`, {}, token);
      const rows: RecordRow[] = (Array.isArray(result) ? result : result?.items || [])
        .map((row: RecordRow) => ({ ...row, category: "sales" as TransactionCategory }));
      setInvoices((current) => {
        const existingIds = new Set(current.map((invoice) => invoice.id));
        return [...current, ...rows.filter((invoice) => !existingIds.has(invoice.id))];
      });
      setTransactionRows((current) => {
        const existingIds = new Set(current.filter((row) => row.category === "sales").map((row) => row.id));
        return [...current, ...rows.filter((row) => !existingIds.has(row.id))];
      });
      setHasMoreSales(rows.length === 200);
      if (companyId) {
        const refreshedAt = new Date().toISOString();
        const merged = [...invoices.filter((invoice) => !invoice.isLocalProforma), ...rows];
        setSalesCacheAt(refreshedAt);
        try {
          await saveCachedData(companyId, "sales", recentWithinDays(merged, 3), refreshedAt);
        } catch (error) {
          setSyncNotice(`More sales loaded but could not be cached: ${apiMessage(error)}`);
        }
      }
    } catch (error) {
      Alert.alert("Couldn't load more sales", apiMessage(error));
    } finally {
      setLoadingMoreSales(false);
    }
  };

  const openReports = async () => {
    if (!hasPermission("reports.view")) {
      Alert.alert("Permission required", "Your role does not allow viewing reports.");
      return;
    }
    setReportsOpen(true);
    setReportsUpdatedAt(null);
    setReportsError("");
    setReportsStepUpRequired(false);
  };

  const createParty = async (payload: {
    id?: string;
    type: "customer" | "supplier" | "both";
    name: string;
    phone?: string;
    email?: string;
    address?: string;
    panNumber?: string;
    vatNumber?: string;
    creditDays?: number;
    creditLimit?: number;
    receivableAccountId?: string;
    payableAccountId?: string;
  }) => {
    if (!token || !isOnline) throw new Error("Connect to the internet to add a customer or vendor.");
    if (!hasPermission("masters.write")) throw new Error("Your role does not allow adding customers or suppliers.");
    const { id, ...body } = payload;
    const created = await api<RecordRow>(id ? `/parties/${encodeURIComponent(id)}` : "/parties", {
      method: id ? "PUT" : "POST",
      body: JSON.stringify(body),
    }, token);
    const refreshed = await api<any>("/parties?isActive=true&includeBalance=true&take=1000", {}, token);
    setPartyList(Array.isArray(refreshed) ? refreshed : refreshed?.items || []);
    Alert.alert(id ? "Party updated" : "Party added", `${created.name || payload.name} is ready to use.`);
    return !id && Array.isArray(created.duplicateWarnings) ? created.duplicateWarnings : [];
  };

  const previewReport = async (report: ReportKind, from?: string, to?: string, filters?: ReportFilters) => {
    if (!token) throw new Error("Sign in again to load report data.");
    const pagedReports: ReportKind[] = [
      "cash-flow", "day-book", "general-ledger", "cash-book", "bank-book",
      "sales-register", "purchase-register", "sales-return-register", "purchase-return-register",
      "sales-order-register", "purchase-order-register",
      "stock-summary", "stock-ledger"
    ];
    const request = buildReportRequest(report, preferences.calendar, {
      ...filters,
      from,
      to,
      warehouseId: filters?.warehouseId ?? selectedWarehouseId,
      ...(pagedReports.includes(report) ? { page: filters?.page ?? 1, pageSize: 50 } : {})
    });
    const query = new URLSearchParams(request.query);
    const result = await api<any>(`${request.path}${query.size ? `?${query.toString()}` : ""}`, {}, token);
    return report === "tds-register" ? { rows: Array.isArray(result) ? result : result?.rows ?? [] } as RecordRow : result;
  };

  const exportReport = async (
    report: ReportKind,
    stepUpCode: string,
    from?: string,
    to?: string,
    filters?: ReportFilters,
    format: ReportFormat = "pdf",
    action: "export" | "share" | "preview" = "export"
  ) => {
    if (!hasPermission("export.pdf")) {
      setReportsError("Your role does not allow report exports.");
      return;
    }
    const request = buildReportExportRequest(report, preferences.calendar, {
      ...filters,
      from,
      to,
      warehouseId: filters?.warehouseId ?? selectedWarehouseId
    }, format);
    if (!request) {
      setReportsError(`${reportTitle(report)} does not currently have a supported ${format.toUpperCase()} export. Use the server report preview instead.`);
      return;
    }
    if (!isOnline || !token) {
      setReportsError("Connect to the internet to export the latest report.");
      return;
    }
    setReportsExporting(true);
    setReportsError("");
    try {
      const reportToken = stepUpCode.trim()
        ? (await api<{ stepUpToken: string }>("/auth/step-up", {
            method: "POST",
            body: JSON.stringify({ code: stepUpCode.trim() })
          }, token)).stepUpToken
        : token;
      const params = new URLSearchParams(request.query);
      const exportPath = `${request.path}${params.size ? `?${params.toString()}` : ""}`;
      const result = await api<RecordRow>(exportPath, {
        method: "POST",
        ...(Object.keys(request.body).length ? { body: JSON.stringify(request.body) } : {})
      }, reportToken);
      let fileUri: string;
      let fileName = result.fileName || `${report}.${format}`;
      let contentType = result.contentType || (format === "pdf" ? "application/pdf"
        : format === "csv" ? "text/csv; charset=utf-8"
          : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      if (typeof result.contentBase64 === "string") {
        if (!FileSystem.cacheDirectory) throw new Error("The device does not provide a temporary folder for this export.");
        const extension = format;
        if (!fileName.toLocaleLowerCase().endsWith(`.${extension}`)) fileName = `${report}-${Date.now()}.${extension}`;
        fileUri = `${FileSystem.cacheDirectory}${fileName}`;
        await FileSystem.writeAsStringAsync(fileUri, result.contentBase64, { encoding: FileSystem.EncodingType.Base64 });
      } else if (report === "stock-summary" && format === "pdf") {
        const stockRows = Array.isArray(result) ? result : Array.isArray(result.rows) ? result.rows : result.items;
        if (!Array.isArray(stockRows)) throw new Error("The server did not return a complete stock summary for export.");
        const html = buildStockReportHtml(
          company?.name || "Lekhaly", stockRows,
          filters?.warehouseId ? warehouses.find((row) => row.id === filters.warehouseId)?.name : undefined
        );
        fileUri = (await Print.printToFileAsync({ html })).uri;
        contentType = "application/pdf";
        if (!fileName.toLocaleLowerCase().endsWith(".pdf")) fileName = `${report}-${Date.now()}.pdf`;
      } else {
        throw new Error("The server did not return a downloadable report file.");
      }

      if (action === "preview") {
        if (format !== "pdf") throw new Error("Only PDF reports can be previewed.");
        await Print.printAsync({ uri: fileUri });
      } else if (action === "share" || Platform.OS !== "android") {
        if (!await Sharing.isAvailableAsync()) throw new Error("Sharing is not available on this device.");
        await Sharing.shareAsync(fileUri, { mimeType: contentType, dialogTitle: `${reportTitle(report)} ${format.toUpperCase()}` });
      } else {
        const access = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
        if (!access.granted) throw new Error("Choose a folder to save the report.");
        const destination = await FileSystem.StorageAccessFramework.createFileAsync(access.directoryUri, fileName, contentType);
        const encoded = await FileSystem.readAsStringAsync(fileUri, { encoding: FileSystem.EncodingType.Base64 });
        await FileSystem.writeAsStringAsync(destination, encoded, { encoding: FileSystem.EncodingType.Base64 });
      }
      setReportsUpdatedAt(result.generatedAt || new Date().toISOString());
      setReportsStepUpRequired(false);
      setReportsError("");
      const successTitle = action === "preview" ? "PDF preview ready"
        : action === "share" ? "Report ready to share" : "Report exported";
      Alert.alert(successTitle, `${fileName} was generated from current server data.`);
    } catch (error) {
      const message = apiMessage(error);
      if (/step-up required/i.test(message)) {
        setReportsStepUpRequired(true);
        setReportsError("Verify with your authenticator code to continue this sensitive export.");
      } else {
        setReportsError(`Report export failed: ${message}`);
      }
    } finally {
      setReportsExporting(false);
    }
  };


  const loadItems = useCallback(async (search = "") => {
    if (!token) return;
    setLoading(true);
    try {
      const [result, stockReport, warehouseResult] = await Promise.all([
        api<any>(`/items?isActive=true&take=30${search.trim() ? `&q=${encodeURIComponent(search.trim())}` : ""}`, {}, token),
        api<any>(`/inventory/report${selectedWarehouseId ? `?warehouseId=${encodeURIComponent(selectedWarehouseId)}` : ""}`, {}, token),
        api<any>("/warehouses?isActive=true", {}, token),
      ]);
      const itemRows: RecordRow[] = Array.isArray(result) ? result : result?.items || [];
      const stockRows: RecordRow[] = Array.isArray(stockReport) ? stockReport : stockReport?.items || [];
      const stockById = new Map(stockRows.map((row) => [row.id, row]));
      setItems(itemRows.map((row) => ({ ...row, ...(stockById.get(row.id) || {}) })));
      const warehouseRows: RecordRow[] = Array.isArray(warehouseResult) ? warehouseResult : warehouseResult?.items || [];
      setWarehouses(warehouseRows);
      if (selectedWarehouseId && !warehouseRows.some((warehouse) => warehouse.id === selectedWarehouseId)) {
        setSelectedWarehouseId("");
      }
    } catch (error) { Alert.alert("Inventory unavailable", apiMessage(error)); }
    finally { setLoading(false); setRefreshing(false); }
  }, [selectedWarehouseId, token]);

  const openItem = async (item: RecordRow) => {
    setSelectedItem(item);
    setSelectedItemStock(null);
    if (!token || !isOnline || !hasPermission("masters.read")) return;
    try {
      const query = selectedWarehouseId ? `?warehouseId=${encodeURIComponent(selectedWarehouseId)}` : "";
      const stock = await api<RecordRow>(`/items/${item.id}/stock${query}`, {}, token);
      setSelectedItemStock(stock);
    } catch (error) {
      Alert.alert("Warehouse stock unavailable", apiMessage(error));
    }
  };

  const updateAlertPreference = async (key: keyof AlertPreferences, enabled: boolean) => {
    const next = { ...alertPreferences, [key]: enabled };
    setAlertPreferences(next);
    if (!companyId) return;
    try {
      await saveAlertPreferences(companyId, next);
    } catch (error) {
      Alert.alert("Couldn't save alert preferences", apiMessage(error));
    }
  };

  const createStockCount = async (body: RecordRow) => {
    if (!token || !isOnline) {
      Alert.alert("Connect to create a stock count", "Stock counts require a live connection so current system quantities can be checked.");
      return;
    }
    if (!hasPermission("masters.write")) {
      Alert.alert("Permission required", "Your role does not allow creating or completing stock counts.");
      return;
    }
    setSavingStockCount(true);
    try {
      const count = await api<RecordRow>("/inventory/stock-counts", {
        method: "POST",
        body: JSON.stringify(body)
      }, token);
      if (!count?.id) throw new Error("The server did not return the stock count ID.");
      await api(`/inventory/stock-counts/${count.id}/complete`, {
        method: "POST",
        body: JSON.stringify({ adjustmentAccountId: body.adjustmentAccountId })
      }, token);
      setStockCountOpen(false);
      await loadItems();
      Alert.alert("Stock count completed", "The system stock quantities have been reconciled with your count.");
    } catch (error) {
      Alert.alert("Couldn't complete stock count", apiMessage(error));
    } finally {
      setSavingStockCount(false);
    }
  };

  const openVoucher = async (kind: "journal" | "contra") => {
    if (!hasPermission("voucher.draft.create")) {
      Alert.alert("Permission required", "Your role does not allow creating transaction drafts.");
      return;
    }
    if (!isOnline || !token) {
      Alert.alert("Connection required", "Journal and contra vouchers require an internet connection.");
      return;
    }
    setActionOpen(false);
    setVoucherType(kind);
    setVoucherOpen(true);
    if (!companyId) return;
    try {
      const cached = await loadSaleCatalog(companyId);
      if (cached) setSaleCatalog(cached);
      await refreshSaleCatalog(token, companyId);
    } catch (error) { Alert.alert("Voucher options unavailable", apiMessage(error)); }
  };

  const saveGeneralVoucher = async (payload: RecordRow) => {
    if (!token || !hasPermission("voucher.draft.create")) return;
    setSavingVoucher(true);
    const id = Crypto.randomUUID();
    try {
      const draft = await api<RecordRow>("/vouchers/draft", {
        method: "POST", headers: { "Idempotency-Key": id }, body: JSON.stringify(payload),
      }, token);
      setVoucherOpen(false);
      await loadInvoices();
      Alert.alert("Draft saved", `${draft.voucherNumber || "Voucher draft"} is ready to review and post.`);
    } catch (error) { Alert.alert("Couldn't save voucher", apiMessage(error)); }
    finally { setSavingVoucher(false); }
  };

  const saveInventoryAction = async (endpoint: "adjustment" | "transfer", payload: RecordRow) => {
    if (!token || !hasPermission("masters.write")) {
      Alert.alert("Permission required", "Your role does not allow inventory changes.");
      return;
    }
    if (!isOnline) {
      Alert.alert("Connection required", "Stock adjustments and transfers require an internet connection.");
      return;
    }
    setSavingInventoryAction(true);
    try {
      await api(`/inventory/${endpoint}`, { method: "POST", body: JSON.stringify(payload) }, token);
      setInventoryAction(null);
      await loadItems();
      Alert.alert(endpoint === "adjustment" ? "Stock adjusted" : "Stock transferred", "The inventory movement was recorded.");
    } catch (error) { Alert.alert("Inventory movement failed", apiMessage(error)); }
    finally { setSavingInventoryAction(false); }
  };

  useEffect(() => {
    if (!token) return;
    if ((tab === "Home" || tab === "More") && isOnline) void loadData(token, tab === "Home");
    if (tab === "Sales") void loadInvoices();
    if (tab === "Stock" && isOnline) void loadItems();
  }, [token, tab, isOnline, loadData, loadInvoices, loadItems]);

  const refresh = useCallback(() => {
    if (!token) return;
    setRefreshing(true);
    if ((tab === "Home" || tab === "More") && isOnline) void loadData(token, false);
    else if ((tab === "Home" || tab === "More") && !isOnline) {
      setRefreshing(false);
      Alert.alert("You're offline", "Connect to refresh current dashboard and report data.");
    }
    else if (tab === "Sales") void loadInvoices();
    else if (isOnline) void loadItems();
    else {
      setRefreshing(false);
      Alert.alert("You're offline", "Connect to refresh current inventory and warehouse stock.");
    }
  }, [isOnline, loadData, loadInvoices, loadItems, tab, token]);

  const handleSignIn = async () => {
    setAuthError(""); setAuthBusy(true);
    try {
      const result = challenge
        ? await signInWithTotp(challenge, totpCode)
        : await signIn(loginEmail.trim(), loginPassword, companyCode.trim() || undefined);
      if (result?.requiresTotp) { setChallenge(result.challengeToken); return; }
      if (!result?.accessToken || !result?.refreshToken) throw new Error("The server returned an incomplete session.");
      await saveSession(result.accessToken, result.refreshToken);
      setToken(result.accessToken); setLocked(biometricEnabled); setChallenge(""); setTotpCode(""); setAuthError("");
    } catch (error) { setAuthError(apiMessage(error)); }
    finally { setAuthBusy(false); }
  };

  const openSale = async (documentType: InvoiceDraftInput["type"] = "sales") => {
    if (!hasPermission("voucher.draft.create")) {
      Alert.alert("Permission required", "Your role does not allow creating sales drafts.");
      return;
    }
    if (documentType === "sales" && !isOnline && !hasPermission("voucher.post")) {
      Alert.alert("Permission required", "Offline sales sync posts the proforma to the books. Your role does not allow posting invoices.");
      return;
    }
    if (documentType === "sales_return" && (!isOnline || !token)) {
      Alert.alert("Connection required", "Sales returns require an internet connection.");
      return;
    }
    setSaleDocumentType(documentType);
    setSaleAttemptId(Crypto.randomUUID());
    setSaleAttemptedOnline(false);
    setActionOpen(false); setSaleOpen(true);
    if (!companyId || documentType === "sales_return") return;
    try {
      const cached = await loadSaleCatalog(companyId);
      if (cached) {
        setSaleCatalog(cached);
        setPartyList(cached.parties);
        setItemList(cached.items);
      }
      if (isOnline && token) await refreshSaleCatalog(token, companyId);
      else if (!cached) throw new Error("Connect to the internet once to cache customers, items, prices, and taxes for offline sales.");
    } catch (error) {
      Alert.alert("Sale options unavailable", apiMessage(error));
    }
  };

  const openOrder = async (kind: OrderKind) => {
    if (!hasPermission("voucher.draft.create")) {
      Alert.alert("Permission required", "Your role does not allow creating transaction drafts.");
      return;
    }
    if (!isOnline || !token) {
      Alert.alert("Connection required", "Quotations and orders are created online. Sales invoices and receipts can still be saved offline.");
      return;
    }
    setActionOpen(false);
    setOrderKind(kind);
    setOrderOpen(true);
    if (!companyId) return;
    try {
      const cached = await loadSaleCatalog(companyId);
      if (cached) {
        setSaleCatalog(cached);
        setPartyList(cached.parties);
        setItemList(cached.items);
      }
      await refreshSaleCatalog(token, companyId);
    } catch (error) {
      Alert.alert("Transaction options unavailable", apiMessage(error));
    }
  };

  const createOrder = async (payload: RecordRow) => {
    if (!token || !isOnline) {
      Alert.alert("Connection required", "Connect to the internet before saving this document.");
      return;
    }
    if (orderCreateInFlight.current) return;
    orderCreateInFlight.current = true;
    setSavingOrder(true);
    const endpoint = orderKind === "quotation" ? "/quotations" :
      orderKind === "sales-order" ? "/sales-orders" : "/purchase-orders";
    try {
      const fingerprint = JSON.stringify(payload);
      if (orderCreateAttempt.current?.fingerprint !== fingerprint) {
        orderCreateAttempt.current = { fingerprint, key: Crypto.randomUUID() };
      }
      const saved = await api<RecordRow>(endpoint, {
        method: "POST",
        headers: { "Idempotency-Key": orderCreateAttempt.current.key },
        body: JSON.stringify(payload)
      }, token);
      orderCreateAttempt.current = null;
      setOrderOpen(false);
      await loadInvoices();
      Alert.alert(`${orderTitle(orderKind)} saved`, `Created ${saved.quotationNo || saved.orderNo || "draft"}.`);
    } catch (error) {
      const message = apiMessage(error);
      const conflict = /conflict|409/i.test(message)
        ? "The idempotency key was reused for changed order data. Start a new operation."
        : message;
      Alert.alert(`Couldn't save ${orderTitle(orderKind).toLowerCase()}`, `${conflict} If the connection dropped, keep this operation and retry only after refreshing the list.`);
    } finally {
      orderCreateInFlight.current = false;
      setSavingOrder(false);
    }
  };

  const createSaleDraft = async (draft: InvoiceDraftInput) => {
    if (!companyId) return;
    setSavingSale(true);
    const id = saleAttemptId;
    let savedReturnDraft: RecordRow | null = null;
    try {
      if (!isOnline || !token) {
        if (draft.type !== "sales") {
          Alert.alert("Connection required", "Sales returns require an internet connection.");
          return;
        }
        if (saleAttemptedOnline) {
          Alert.alert("Check the saved draft first", "A previous online save could not be confirmed. Reconnect and refresh Sales before trying again.");
          return;
        }
        await saveOfflineSale({
          id,
          companyId,
          kind: "sales",
          localNumber: `PRF-LOCAL-${id.slice(0, 8).toUpperCase()}`,
          payload: draft,
          createdAt: new Date().toISOString()
        });
        await refreshOfflineSales(companyId);
        setSaleOpen(false);
        Alert.alert("Proforma saved on this device", "This sale will be posted and assigned an invoice number when it syncs with the server.");
        setTab("Sales");
        return;
      }

      setSaleAttemptedOnline(true);
      const savedDraft = await api<RecordRow>("/invoices/draft", {
        method: "POST",
        headers: { "Idempotency-Key": id },
        body: JSON.stringify(draft)
      }, token);
      if (draft.type === "sales_return") savedReturnDraft = savedDraft;
      if (draft.type === "sales_return" && hasPermission("voucher.post")) {
        const posted = await api<RecordRow>(`/invoices/${savedDraft.id}/post`, { method: "POST" }, token);
        setSaleOpen(false);
        await loadInvoices();
        Alert.alert("Sales return posted", `The server confirmed credit note ${posted.invoiceNo || posted.invoiceNumber || ""}.`);
        setTab("Sales");
        return;
      }
      setSaleOpen(false);
      await loadInvoices();
      Alert.alert("Draft saved", draft.type === "sales_return" ? "Your sales return is ready to review and post." : "Your sales invoice is ready to review and post.");
      setTab("Sales");
    } catch (error) {
      if (savedReturnDraft) {
        setSaleOpen(false);
        await loadInvoices();
        Alert.alert("Sales return draft saved", `Posting did not complete: ${apiMessage(error)}. Reopen the draft to retry.`);
        return;
      }
      const status = error instanceof Error && "status" in error
        ? (error as Error & { status?: number }).status
        : undefined;
      if (status && status < 500) {
        setSaleAttemptId(Crypto.randomUUID());
        setSaleAttemptedOnline(false);
      }
      Alert.alert(
        status ? "Couldn't save draft" : "Draft save not confirmed",
        status ? apiMessage(error) : "The server may have saved this draft. Reconnect and refresh Sales before retrying to avoid a duplicate."
      );
    }
    finally { setSavingSale(false); }
  };

  const openTransaction = (kind: "receipt" | "payment" | "purchase") => {
    if (!hasPermission("voucher.draft.create")) {
      Alert.alert("Permission required", "Your role does not allow creating transaction drafts.");
      return;
    }
    if (!isOnline && !hasPermission("voucher.post")) {
      Alert.alert("Permission required", "Offline transactions sync by posting to the books. Your role does not allow posting vouchers.");
      return;
    }
    if (kind === "purchase" && (!isOnline || !token)) {
      Alert.alert("Connection required", "Purchase bills require an internet connection.");
      return;
    }
    setActionOpen(false);
    setTransactionAttemptId(Crypto.randomUUID());
    setTransactionAttemptedOnline(false);
    setTransactionKind(kind);
    setTransactionOpen(true);
  };

  const openPurchaseReturn = () => {
    if (!hasPermission("voucher.draft.create")) {
      Alert.alert("Permission required", "Your role does not allow creating return drafts.");
      return;
    }
    if (!isOnline || !token) {
      Alert.alert("Connection required", "Purchase returns require an internet connection.");
      return;
    }
    setActionOpen(false);
    setPurchaseReturnOpen(true);
  };

  const savePurchaseReturn = async (payload: RecordRow) => {
    if (purchaseReturnInFlight.current) return;
    if (!token || !isOnline) {
      Alert.alert("Connection required", "Connect to the internet before saving a purchase return.");
      return;
    }
    if (!hasPermission("voucher.draft.create")) {
      Alert.alert("Permission required", "Your role does not allow creating return drafts.");
      return;
    }
    const fingerprint = JSON.stringify(payload);
    const currentAttempt = purchaseReturnAttempt.current;
    const attempt = currentAttempt?.fingerprint === fingerprint
      ? currentAttempt
      : { fingerprint, key: Crypto.randomUUID() };
    purchaseReturnAttempt.current = attempt;
    purchaseReturnInFlight.current = true;
    setSavingTransaction(true);
    const key = attempt.key;
    let saved: RecordRow | null = null;
    try {
      saved = await api<RecordRow>("/vouchers/draft", {
        method: "POST", headers: { "Idempotency-Key": key }, body: JSON.stringify(payload)
      }, token);
      if (!saved?.id) throw new Error("The server did not return the saved draft ID. Retry this same return before starting another.");
      if (hasPermission("voucher.post")) {
        const posted = await api<RecordRow>(`/vouchers/${saved.id}/post`, {
          method: "POST", headers: { "Idempotency-Key": `${key}-post` }
        }, token);
        purchaseReturnAttempt.current = null;
        setPurchaseReturnOpen(false);
        await loadInvoices();
        Alert.alert("Purchase return posted", `The server confirmed ${posted.voucherNumber || "the return"}.`);
      } else {
        purchaseReturnAttempt.current = null;
        setPurchaseReturnOpen(false);
        setSelectedRecord({ ...saved, isVoucherDraft: true, kind: "purchase_return", items: saved.lines || payload.lines, idempotencyKey: key });
        await loadInvoices();
        Alert.alert("Purchase return draft saved", "Your role can create the draft but cannot post it.");
      }
    } catch (error) {
      if (saved?.id) {
        purchaseReturnAttempt.current = null;
        setPurchaseReturnOpen(false);
        setSelectedRecord({ ...saved, isVoucherDraft: true, kind: "purchase_return", items: saved.lines || payload.lines, idempotencyKey: key });
        await loadInvoices();
        Alert.alert("Purchase return draft saved", `Posting did not complete: ${apiMessage(error)}. Open the draft and retry.`);
      } else {
        const status = error instanceof Error && "status" in error
          ? (error as Error & { status?: number }).status
          : undefined;
        if (status && status < 500) purchaseReturnAttempt.current = null;
        Alert.alert(
          status ? "Couldn't save purchase return" : "Purchase return save not confirmed",
          status
            ? apiMessage(error)
            : `${apiMessage(error)} Retry the same return to safely reuse its request key.`
        );
      }
    } finally {
      setSavingTransaction(false);
      purchaseReturnInFlight.current = false;
    }
  };

  const saveTransaction = async (payload: RecordRow) => {
    if (!companyId) return;
    if (!hasPermission("voucher.draft.create")) {
      Alert.alert("Permission required", "Your role does not allow creating transaction drafts.");
      return;
    }
    setSavingTransaction(true);
    const id = transactionAttemptId;
    const label = transactionKind === "receipt" ? "Receipt" : transactionKind === "purchase" ? "Purchase bill" : "Payment";
    let savedDraft: RecordRow | null = null;
    try {
      if (!isOnline || !token) {
        if (transactionKind === "purchase") {
          Alert.alert("Connection required", "Purchase bills require an internet connection.");
          return;
        }
        if (transactionAttemptedOnline) {
          Alert.alert("Check the saved draft first", "A previous online save could not be confirmed. Reconnect and review the transaction before trying again.");
          return;
        }
        await saveOfflineSale({
          id,
          companyId,
          kind: transactionKind,
          localNumber: `${transactionKind === "receipt" ? "RCT" : "PAY"}-LOCAL-${id.slice(0, 8).toUpperCase()}`,
          payload,
          createdAt: new Date().toISOString()
        });
        await refreshOfflineSales(companyId);
        setTransactionOpen(false);
        Alert.alert(`${label} saved offline`, "This proforma will post when it syncs with the server.");
        return;
      }

      setTransactionAttemptedOnline(true);
      const draft = await api<RecordRow>("/vouchers/draft", {
        method: "POST",
        headers: { "Idempotency-Key": id },
        body: JSON.stringify(payload)
      }, token);
      if (!draft?.id) throw new Error("The server did not return the saved draft ID.");
      savedDraft = draft;
      if (!hasPermission("voucher.post")) {
        setTransactionOpen(false);
        setSelectedRecord({
          ...draft, isVoucherDraft: true, kind: transactionKind, items: draft.lines || payload.lines,
          idempotencyKey: id
        });
        await loadInvoices();
        Alert.alert(`${label} draft saved`, "Your role can create the draft but cannot post it. Ask an administrator to post it.");
        return;
      }
      const posted = await api<RecordRow>(`/vouchers/${draft.id}/post`, {
        method: "POST",
        headers: { "Idempotency-Key": `${id}-post` }
      }, token);
      setTransactionOpen(false);
      await refreshOfflineSales(companyId);
      await loadInvoices();
      Alert.alert(`${label} posted`, `The server confirmed ${posted.voucherNumber || "the transaction"}.`);
    } catch (error) {
      if (savedDraft?.id) {
        setTransactionOpen(false);
        setSelectedRecord({
          ...savedDraft, isVoucherDraft: true, kind: transactionKind, items: savedDraft.lines || payload.lines,
          idempotencyKey: id
        });
        await loadInvoices();
        Alert.alert(`${label} draft saved`, `Posting did not complete: ${apiMessage(error)}. Open the draft and retry.`);
        return;
      }
      const status = error instanceof Error && "status" in error
        ? (error as Error & { status?: number }).status
        : undefined;
      if (status && status < 500) {
        setTransactionAttemptId(Crypto.randomUUID());
        setTransactionAttemptedOnline(false);
      }
      Alert.alert(
        status ? `Couldn't save ${label.toLowerCase()}` : `${label} save not confirmed`,
        status ? apiMessage(error) : "The server may have saved a draft. Reconnect and review it before retrying to avoid a duplicate."
      );
    } finally {
      setSavingTransaction(false);
    }
  };

  const openInvoice = async (row: RecordRow) => {
    setSelectedRecord(row);
    if (row.isLocalProforma || !token || !isOnline) return;
    try {
      const invoice = await api<RecordRow>(`/invoices/${row.id}`, {}, token);
      setSelectedRecord({ ...invoice, transactionCategory: "sales" });
    } catch (error) {
      Alert.alert("Invoice details unavailable", apiMessage(error));
    }
  };

  const openTransactionRecord = async (row: RecordRow) => {
    if (row.isLocalProforma) {
      const local = offlineSales.find((record) => record.id === row.id);
      if (local) openPendingRecord(local);
      else setSelectedRecord(row);
      return;
    }
    if (row.category === "sales") {
      await openInvoice(row);
      return;
    }
    const routes: Partial<Record<TransactionCategory, string>> = {
      purchases: "/vouchers",
      vouchers: "/vouchers",
      quotations: "/quotations",
      "sales-orders": "/sales-orders",
      "purchase-orders": "/purchase-orders"
    };
    const route = routes[row.category as TransactionCategory];
    setSelectedRecord({ ...row, transactionCategory: row.category });
    if (!route || !token || !isOnline) return;
    try {
      const detail = await api<RecordRow>(`${route}/${row.id}`, {}, token);
      setSelectedRecord({
        ...detail,
        kind: detail.voucherType === "receipt" ? "receipt" : detail.voucherType === "payment" ? "payment" : undefined,
        transactionCategory: row.category
      });
    } catch (error) {
      Alert.alert("Transaction details unavailable", apiMessage(error));
    }
  };

  const openCustomer = async (customer: RecordRow) => {
    const party = { ...partyList.find((entry) => entry.id === customer.id), ...customer };
    setSelectedCustomer(party);
    setPartyVouchers([]);
    if (!token || !isOnline) return;
    const [invoiceResult, voucherResult] = await Promise.allSettled([
      api<any>("/invoices?type=sales&take=100", {}, token),
      api<any>(`/vouchers?partyId=${encodeURIComponent(customer.id)}&take=100`, {}, token)
    ]);
    if (invoiceResult.status === "fulfilled") {
      const rows = Array.isArray(invoiceResult.value) ? invoiceResult.value : invoiceResult.value?.items || [];
      setInvoices(rows);
    } else {
      Alert.alert("Customer invoices unavailable", apiMessage(invoiceResult.reason));
    }
    if (voucherResult.status === "fulfilled") {
      const rows = Array.isArray(voucherResult.value) ? voucherResult.value : voucherResult.value?.items || [];
      setPartyVouchers(rows);
    } else {
      Alert.alert("Party transactions unavailable", apiMessage(voucherResult.reason));
    }
  };

  const openPartyAdvanceApplications = (party: RecordRow) => {
    if (!token || !isOnline) {
      Alert.alert("Connection required", "Advance applications use current server balances and cannot be created offline.");
      return;
    }
    if (!hasPermission("voucher.preview")) {
      Alert.alert("Permission required", "Your role needs voucher.preview permission to load eligible invoices and application history.");
      return;
    }
    setSelectedCustomer(null);
    setAdvanceParty(party);
  };

  const openSettlementAllocation = (source: RecordRow) => {
    if (!hasPermission("voucher.preview") || !hasPermission("voucher.post")) {
      Alert.alert("Permission required", "Your role needs voucher preview and posting permissions to allocate settlements.");
      return;
    }
    if (!isOnline || !token) {
      Alert.alert("Connection required", "Settlement allocation requires a live connection to verify outstanding balances.");
      return;
    }
    setSelectedCustomer(null);
    setSettlementSource(source);
  };

  const openPartyOpeningBalance = (party: RecordRow) => {
    if (!hasPermission("masters.write")) {
      Alert.alert("Permission required", "Your role does not allow creating or managing party opening balances.");
      return;
    }
    if (!token || !isOnline) {
      Alert.alert("Connection required", "Connect to the internet to manage party opening balances.");
      return;
    }
    setSelectedCustomer(null);
    setOpeningBalanceParty(party);
  };

  const refreshAdvanceParty = useCallback((updated: RecordRow) => {
    setAdvanceParty(updated);
    setPartyList((current) => current.map((party) => party.id === updated.id ? { ...party, ...updated } : party));
  }, []);

  const refreshOpeningBalanceParty = useCallback((updated: RecordRow) => {
    setOpeningBalanceParty(updated);
    setPartyList((current) => current.map((party) => party.id === updated.id ? { ...party, ...updated } : party));
  }, []);

  const openPartyLedger = async (party: RecordRow) => {
    if (!hasPermission("reports.view")) { Alert.alert("Permission required", "Your role does not allow viewing ledgers."); return; }
    if (!token || !isOnline) { Alert.alert("Connection required", "Connect to load the latest party ledger."); return; }
    setLedgerParty(party); setLedgerData(null); setLedgerOpen(true);
    try { setLedgerData(await api<RecordRow>(`/reports/ledger?partyId=${encodeURIComponent(party.id)}`, {}, token)); }
    catch (error) { Alert.alert("Ledger unavailable", apiMessage(error)); }
  };

  const openTodayCollections = async () => {
    if (!hasPermission("voucher.preview")) {
      Alert.alert("Permission required", "Your role does not allow viewing receipt records.");
      return;
    }
    if (!token || !isOnline) {
      Alert.alert("Connect to view collections", "The dashboard total is available, but receipt details need an internet connection.");
      return;
    }
    const from = new Date();
    from.setHours(0, 0, 0, 0);
    const to = new Date();
    to.setHours(23, 59, 59, 999);
    try {
      const result = await api<any>(`/vouchers?status=posted&voucherType=receipt&from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}&take=100`, {}, token);
      setCollectionRows(Array.isArray(result) ? result : result?.items || []);
      setCollectionsOpen(true);
    } catch (error) {
      Alert.alert("Collections unavailable", apiMessage(error));
    }
  };

  const postInvoice = async () => {
    if (!selectedRecord?.id || !token || !isOnline) return;
    if (!hasPermission("voucher.post")) {
      Alert.alert("Permission required", "Your role does not allow posting invoices.");
      return;
    }
    try {
      if (selectedRecord.isVoucherDraft) {
        const postedVoucher = await api<RecordRow>(`/vouchers/${selectedRecord.id}/post`, {
          method: "POST",
          headers: { "Idempotency-Key": `${selectedRecord.idempotencyKey || selectedRecord.id}-post` }
        }, token);
        setSelectedRecord({ ...postedVoucher, isVoucherDraft: false, kind: selectedRecord.kind, items: selectedRecord.items });
        Alert.alert("Voucher posted", `The server confirmed ${postedVoucher.voucherNumber || "the transaction"}.`);
        return;
      }
      const posted = await api<RecordRow>(`/invoices/${selectedRecord.id}/post`, { method: "POST" }, token);
      setSelectedRecord(posted);
      await loadInvoices();
      Alert.alert("Invoice posted", `The server confirmed invoice ${posted.invoiceNo || posted.invoiceNumber || ""}.`);
    } catch (error) {
      Alert.alert(`Couldn't post ${selectedRecord.isVoucherDraft ? "voucher" : "invoice"}`, apiMessage(error));
    }
  };

  const orderConversionInFlight = useRef(false);
  const [convertingOrderId, setConvertingOrderId] = useState<string | null>(null);

  const maintainTransaction = async (record = selectedRecord) => {
    if (!record?.id || !token || !isOnline) {
      Alert.alert("Connection required", "Connect to the internet to update this document.");
      return;
    }
    const category = (record.transactionCategory || record.category) as TransactionCategory | undefined;
    const invoiceCategory = category === "sales-orders" ? "sales" : category === "purchase-orders" ? "purchases" : null;
    if (invoiceCategory && record.invoice?.id) {
      await openTransactionRecord({ ...record.invoice, category: invoiceCategory });
      return;
    }
    if (!hasPermission("voucher.draft.create")) {
      Alert.alert("Permission required", "Your role does not allow converting transaction documents.");
      return;
    }
    const route = category === "quotations" ? `/quotations/${record.id}/convert-to-sales-order`
      : category === "sales-orders" ? `/sales-orders/${record.id}/convert-to-invoice`
        : category === "purchase-orders" ? `/purchase-orders/${record.id}/convert-to-purchase`
          : null;
    if (!route || orderConversionInFlight.current) return;
    orderConversionInFlight.current = true;
    if (invoiceCategory) setConvertingOrderId(record.id);
    try {
      const result = await api<RecordRow>(route, { method: "POST" }, token);
      if (invoiceCategory) {
        await openTransactionRecord({ ...result, category: invoiceCategory });
        await loadInvoices();
        return;
      }
      await loadInvoices();
      setSelectedRecord(null);
      const reference = result.quotationNo || result.orderNo || result.voucherNumber || result.invoiceNo;
      Alert.alert("Document converted", reference ? `Created ${reference}.` : "The server created the next document.");
    } catch (error) {
      Alert.alert("Couldn't convert document", apiMessage(error));
    } finally {
      orderConversionInFlight.current = false;
      setConvertingOrderId(null);
    }
  };

  const openPendingRecord = (record: LocalSale) => {
    const party = partyList.find((entry) => entry.id === record.payload.partyId);
    setSelectedRecord({
      ...record,
      localId: record.id,
      isLocalProforma: true,
      status: "proforma",
      partyId: record.payload.partyId,
      party,
      date: record.payload.date || record.payload.voucherDate,
      localNumber: record.localNumber
    });
  };

  const shareInvoice = async () => {
    if (!selectedRecord) return;
    try {
      const localSales = selectedRecord.isLocalProforma && selectedRecord.kind === "sales";
      const lines = selectedRecord.isLocalProforma
        ? localSales ? selectedRecord.payload.items : selectedRecord.payload.lines || []
        : selectedRecord.items || [];
      const lineRows = lines.map((line: RecordRow) => {
        const label = line.itemName || line.item?.name || line.description || "Item";
        const qty = Number(line.qty || 0);
        const rate = Number(line.rate || 0);
        const lineAmount = qty ? qty * rate : Number(line.debit || line.credit || 0);
        return `<tr><td>${escapeHtml(label)}</td><td>${qty || "—"}</td><td>${qty ? escapeHtml(money(rate)) : "—"}</td><td>${escapeHtml(money(lineAmount))}</td></tr>`;
      }).join("");
      const number = selectedRecord.voucherNumber || selectedRecord.invoiceNo || selectedRecord.invoiceNumber || selectedRecord.localNumber || "Draft (not numbered)";
      const partyName = selectedRecord.party?.name || saleCatalog?.parties.find((party) => party.id === selectedRecord.partyId)?.name || "Cash transaction";
      const total = selectedRecord.grandTotal ?? selectedRecord.total ?? (localSales
        ? selectedRecord.payload.items.reduce((sum: number, line: RecordRow) => sum + Number(line.qty) * Number(line.rate), 0)
        : (selectedRecord.payload?.lines || selectedRecord.items || []).reduce((sum: number, line: RecordRow) => sum + Number(line.debit || 0), 0));
      const documentType = selectedRecord.transactionCategory === "quotations" ? "quotation"
        : selectedRecord.transactionCategory === "sales-orders" ? "sales order"
          : selectedRecord.transactionCategory === "purchase-orders" ? "purchase order"
            : selectedRecord.transactionCategory === "purchases" ? "purchase bill"
              : selectedRecord.kind === "receipt" ? "receipt" : selectedRecord.kind === "payment" ? "payment" : "sales invoice";
      let printSettings: any = null;
      if (token && isOnline) {
        try { printSettings = await api<any>("/print-studio", {}, token); } catch { printSettings = null; }
      }
      const studioDocType = selectedRecord.kind === "receipt" ? "Receipt Entry" : selectedRecord.kind === "payment" ? "Payment Entry / Voucher" : "Sales Invoice";
      const studioTemplate = printSettings?.templates?.find((item: any) => item.id === printSettings?.assignments?.[studioDocType])
        || printSettings?.templates?.find((item: any) => item.default)
        || null;
      const visibleFields = new Set<string>(studioTemplate?.fields || ["Company name", "Address", "Phone", "PAN / VAT", "Document title", "Document number", "Customer / vendor details", "Items", "Grand total"]);
      const visibleColumns = new Set<string>(studioTemplate?.columns || ["Item name", "Quantity", "Rate", "Amount"]);
      const columnCss = [!visibleColumns.has("Item name") && "th:nth-child(1),td:nth-child(1){display:none}", !visibleColumns.has("Quantity") && "th:nth-child(2),td:nth-child(2){display:none}", !visibleColumns.has("Rate") && "th:nth-child(3),td:nth-child(3){display:none}", !visibleColumns.has("Amount") && "th:nth-child(4),td:nth-child(4){display:none}"].filter(Boolean).join("");
      const paper = studioTemplate?.paper || "A4";
      const thermal = studioTemplate?.layout === "Thermal" || String(paper).startsWith("Thermal");
      const companyHeader = [
        visibleFields.has("Company name") ? `<h1>${escapeHtml(company?.name || "Lekhaly")}</h1>` : "",
        visibleFields.has("Address") && company?.address ? `<p>${escapeHtml(company.address)}</p>` : "",
        visibleFields.has("Phone") && company?.phone ? `<p>${escapeHtml(company.phone)}</p>` : "",
        visibleFields.has("PAN / VAT") && (company?.panVatNumber || company?.panNumber || company?.vatNumber) ? `<p>PAN / VAT: ${escapeHtml(company.panVatNumber || company.panNumber || company.vatNumber)}</p>` : ""
      ].join("");
      const pageSize = paper === "Thermal 58 mm" ? "58mm auto" : paper === "Thermal 80 mm" ? "80mm auto" : paper === "A5" ? "148mm 210mm" : paper === "A3" ? "297mm 420mm" : "210mm 297mm";
      const file = await Print.printToFileAsync({
        html: `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>@page{size:${pageSize};margin:${thermal ? "2mm" : "10mm"}}body{font-family:Arial,sans-serif;padding:${thermal ? "3mm" : "20px"};color:#1B1838;font-size:${thermal ? "11px" : "13px"};max-width:${thermal ? (paper.includes("58") ? "58mm" : "80mm") : "none"};margin:0 auto}.company{border-bottom:1px solid #cbd5e1;padding-bottom:10px;margin-bottom:16px}.company h1{font-size:18px;margin:0 0 5px}.company p{margin:2px 0;color:#526176;font-size:10px}table{width:100%;border-collapse:collapse}th,td{border-bottom:1px solid #dbe2ea;padding:7px 4px;font-size:10px}th{background:#f1f5f9}${columnCss}h2{text-align:right;font-size:15px}</style></head><body>${companyHeader ? `<header class="company">${companyHeader}</header>` : ""}${visibleFields.has("Document title") ? `<h1>Lekhaly ${selectedRecord.isLocalProforma ? "proforma " : ""}${escapeHtml(documentType)}</h1>` : ""}${visibleFields.has("Document number") ? `<p><strong>${escapeHtml(number)}</strong></p>` : ""}${visibleFields.has("Customer / vendor details") ? `<p>Party: ${escapeHtml(partyName)}</p>` : ""}<table><thead><tr><th align="left">Description</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead><tbody>${lineRows}</tbody></table>${visibleFields.has("Grand total") ? `<h2>Total: ${escapeHtml(money(total))}</h2>` : ""}${visibleFields.has("Status") ? `<p>Status: ${escapeHtml(invoiceState(selectedRecord))}</p>` : ""}</body></html>`
      });
      if (!await Sharing.isAvailableAsync()) throw new Error("Sharing is not available on this device.");
      await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", dialogTitle: "Share sales document" });
    } catch (error) {
      Alert.alert("Couldn't share document", apiMessage(error));
    }
  };

  const doLogout = () => Alert.alert("Sign out?", "Your account will be removed from this device.", [
    { text: "Cancel", style: "cancel" },
    { text: "Sign out", style: "destructive", onPress: async () => {
      let revokeError = "";
      try {
        await revokeSession();
      } catch (error) {
        revokeError = apiMessage(error);
      }
      try {
        await clearSession();
      } catch (error) {
        Alert.alert("Couldn't clear this device session", apiMessage(error));
        return;
      }
      setToken(null);
      setLocked(false);
      setBiometricEnabled(false);
      setUserPermissions([]);
      setStats(null);
      setCompany(null);
      setProfile(null);
      setAccountingSettings(null);
      setClassificationAccountId("");
      setTab("Home");
      try {
        await clearUserCache();
      } catch (error) {
        Alert.alert("Workspace cache not cleared", apiMessage(error));
      }
      try {
        await SecureStore.deleteItemAsync(BIOMETRIC_LOCK_KEY);
        await SecureStore.deleteItemAsync(BIOMETRIC_SENTINEL_KEY);
      } catch (error) {
        Alert.alert("App lock setting not cleared", apiMessage(error));
      }
      if (revokeError) {
        Alert.alert("Signed out on this device", `The server session could not be revoked: ${revokeError}`);
      }
    } },
  ]);

  if (booting) return <View style={s.boot}><StatusBar style={resolvedTheme === "dark" ? "light" : "dark"} /><ActivityIndicator color={C.blue} size="large" /></View>;
  if (token && locked) return <DeviceLockScreen message={lockMessage} onUnlock={() => void unlockDevice()} onSignOut={doLogout} />;
  if (!token) return <SignInScreen email={loginEmail} setEmail={setLoginEmail} password={loginPassword} setPassword={setLoginPassword}
    companyCode={companyCode} setCompanyCode={setCompanyCode} challenge={challenge} code={totpCode} setCode={setTotpCode}
    error={authError} busy={authBusy} onSubmit={handleSignIn} />;

  return (
    <SafeAreaView style={s.app}>
      <StatusBar style={resolvedTheme === "dark" ? "light" : "dark"} />
      <View style={s.topbar}>
        <View style={s.topbarLeading}>
          <Pressable accessibilityRole="button" accessibilityLabel="Open navigation menu" style={s.menuButton} onPress={() => setDrawerOpen(true)}>
            <Ionicons name="menu-outline" size={22} color={C.ink} />
          </Pressable>
          <View style={s.brandLockup}>
            <View style={s.logoMark}><Ionicons name="receipt-outline" size={19} color={C.white} /></View>
            <View><Text style={s.wordmark}>Lekhaly</Text><Text style={s.companyName} numberOfLines={1}>{company?.name || "Your business"}</Text></View>
          </View>
        </View>
        <Pressable accessibilityLabel="Notifications" style={s.bellButton} onPress={() => setAlertsOpen(true)}>
          <Ionicons name="notifications-outline" size={21} color={C.ink} />
          {alertCount > 0 && <View style={s.notificationDot} />}
        </Pressable>
      </View>
      <SyncStatusBar online={isOnline} pending={offlineSales.filter((sale) => sale.syncState !== "synced").length}
        lastSyncAt={lastSyncAt} syncing={syncing} notice={syncNotice} onSync={() => void syncNow(false)} />
      <ScrollView style={s.scroll} contentContainerStyle={s.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.blue} />}>
        {tab === "Home" && <Dashboard stats={stats} chart={chart} profile={profile} loading={loading} offline={!isOnline}
          calendar={preferences.calendar} devanagariDigits={preferences.devanagariDigits}
          lastUpdatedAt={dashboardCacheAt || lastSyncAt} lowStockItems={items.filter((item) => item.isLowStock)}
          onCreate={openSale} onMoreActions={() => setActionOpen(true)} onParties={() => { if (hasPermission("masters.read")) setPartyDirectoryOpen(true); else Alert.alert("Permission required", "Your role does not allow viewing parties."); }} onViewSales={() => setTab("Sales")} onViewReports={() => void openReports()} onViewStock={() => setTab("Stock")}
          onReceipt={() => openTransaction("receipt")} onPayment={() => openTransaction("payment")}
          onPurchase={() => openTransaction("purchase")} onQuotation={() => void openOrder("quotation")}
          onSalesOrder={() => void openOrder("sales-order")} onPurchaseOrder={() => void openOrder("purchase-order")}
          onSalesReturn={() => void openSale("sales_return")} onJournal={() => void openVoucher("journal")} onContra={() => void openVoucher("contra")}
          onViewCollections={() => void openTodayCollections()}
          onViewCustomer={openCustomer} onViewItem={setSelectedItem}
          onViewActivity={(row) => {
            if (row.invoiceId && isOnline) void openInvoice({ id: row.invoiceId, invoiceNo: row.invoiceNumber });
            else if (row.partyId) void openCustomer({ id: row.partyId, name: row.partyName });
            else setTab("Sales");
          }} />}
        {tab === "Sales" && <SalesScreen records={transactionRows} stats={stats} loading={loading} online={isOnline} cachedAt={salesCacheAt}
          hasMore={hasMoreSales} loadingMore={loadingMoreSales} onLoadMore={() => void loadMoreSales()}
          onCreate={openSale} onRefresh={refresh}
          onOpenRecord={openTransactionRecord} onSync={() => void syncNow(false)}
          onOrderInvoice={(record) => void maintainTransaction(record)} convertingOrderId={convertingOrderId}
          canCreateDraft={hasPermission("voucher.draft.create")}
          onCreateTransaction={() => setActionOpen(true)} />}
        {tab === "Stock" && <StockScreen items={items} warehouses={warehouses} selectedWarehouseId={selectedWarehouseId}
          canCount={hasPermission("masters.write")} loading={loading} onWarehouseChange={setSelectedWarehouseId}
          onSearch={(query) => void loadItems(query)}
          onExportReport={() => { setReportInitialKind("stock-summary"); setReportInitialPartyId(""); setReportsOpen(true); setReportsError(""); setReportsStepUpRequired(false); }}
          onCreateCount={() => {
            if (!hasPermission("masters.write")) {
              Alert.alert("Permission required", "Your role does not allow creating stock counts.");
              return;
            }
            setStockCountOpen(true);
          }} onOpenItem={(item) => void openItem(item)} />}
        {tab === "More" && accountingSettings && hasPermission("masters.read") && <AccountingSettingsPage
          mode={accountingSettings} token={token} online={isOnline} canWrite={hasPermission("masters.write")}
          initialAccountId={classificationAccountId} onClose={() => setAccountingSettings(null)} />}
        {tab === "More" && !accountingSettings && <MoreScreen company={company} profile={profile} biometricEnabled={biometricEnabled}
          preferences={preferences} onPreferencesChange={updatePreferences}
          onAccountingSettings={hasPermission("masters.read") ? () => setAccountingSettings("framework") : undefined}
          onChartOfAccounts={hasPermission("masters.read") ? () => {
            setClassificationAccountId("");
            setAccountingSettings("classification");
          } : undefined}
          onToggleBiometric={() => void toggleBiometricLock()} pendingRecords={offlineSales.filter((record) => record.syncState !== "synced")}
          syncedRecords={offlineSales.filter((record) => record.syncState === "synced").slice(0, 5)}
          onOpenPending={openPendingRecord} onLogout={doLogout} onCreate={() => setActionOpen(true)} onReports={() => void openReports()}
          onParties={() => {
            if (!hasPermission("masters.read")) {
              Alert.alert("Permission required", "Your role does not allow viewing customer or supplier records.");
              return;
            }
            setPartyDirectoryOpen(true);
          }} />}
      </ScrollView>
      <NavigationDrawer visible={drawerOpen} tab={tab} company={company} profile={profile} online={isOnline}
        pending={offlineSales.filter((sale) => sale.syncState !== "synced").length}
        onClose={() => setDrawerOpen(false)}
        onNavigate={(nextTab) => { setAccountingSettings(null); setTab(nextTab); setDrawerOpen(false); }}
        onReports={() => { setDrawerOpen(false); void openReports(); }}
        onParties={() => {
          setDrawerOpen(false);
          if (!hasPermission("masters.read")) {
            Alert.alert("Permission required", "Your role does not allow viewing customer or supplier records.");
            return;
          }
          setPartyDirectoryOpen(true);
        }}
        onAlerts={() => { setDrawerOpen(false); setAlertsOpen(true); }}
        onLogout={() => { setDrawerOpen(false); doLogout(); }} />
      <ActionSheet visible={actionOpen} onClose={() => setActionOpen(false)} onSale={openSale}
        onSalesReturn={() => void openSale("sales_return")}
        onPurchaseReturn={openPurchaseReturn}
        onPurchase={() => openTransaction("purchase")} onReceipt={() => openTransaction("receipt")}
        onPayment={() => openTransaction("payment")} onQuotation={() => void openOrder("quotation")}
        onSalesOrder={() => void openOrder("sales-order")} onPurchaseOrder={() => void openOrder("purchase-order")}
        onJournal={() => void openVoucher("journal")} onContra={() => void openVoucher("contra")}
        onStockAdjustment={() => { setActionOpen(false); setInventoryAction("adjustment"); }}
        onStockTransfer={() => { setActionOpen(false); setInventoryAction("transfer"); }} />
      {saleDocumentType === "sales_return" && saleOpen && token
        ? <SalesReturnSheet token={token} saving={savingSale} calendar={preferences.calendar} language={preferences.language}
          devanagariDigits={preferences.devanagariDigits} warehouses={warehouses} onClose={() => setSaleOpen(false)} onSave={createSaleDraft} />
        : <SaleSheet visible={saleOpen} documentType="sales" calendar={preferences.calendar} language={preferences.language} devanagariDigits={preferences.devanagariDigits} palette={{ ...C }}
          onClose={() => setSaleOpen(false)} catalog={saleCatalog} parties={partyList} items={itemList} company={company} online={isOnline} saving={savingSale} onSave={createSaleDraft} />}
      {purchaseReturnOpen && token && <PurchaseReturnSheet token={token} saving={savingTransaction}
        calendar={preferences.calendar} language={preferences.language} devanagariDigits={preferences.devanagariDigits}
        warehouses={warehouses}
        onClose={() => setPurchaseReturnOpen(false)} onSave={savePurchaseReturn} />}
      <TransactionSheet visible={transactionOpen} onClose={() => setTransactionOpen(false)} kind={transactionKind}
        calendar={preferences.calendar} language={preferences.language} devanagariDigits={preferences.devanagariDigits} palette={{ ...C }} catalog={saleCatalog} parties={partyList} online={isOnline} saving={savingTransaction}
        company={company} canPost={hasPermission("voucher.post")} onSave={saveTransaction} />
      <OrderDraftSheet visible={orderOpen} kind={orderKind} onClose={() => setOrderOpen(false)}
        calendar={preferences.calendar} language={preferences.language} devanagariDigits={preferences.devanagariDigits} palette={{ ...C }}
        parties={partyList} items={itemList} saving={savingOrder} onSave={createOrder} />
      <StockCountSheet visible={stockCountOpen} onClose={() => setStockCountOpen(false)} items={items}
        calendar={preferences.calendar} language={preferences.language} devanagariDigits={preferences.devanagariDigits} palette={{ ...C }}
        warehouses={warehouses} accounts={saleCatalog?.accounts || []} saving={savingStockCount}
        onSave={createStockCount} />
      <GeneralVoucherSheet visible={voucherOpen} kind={voucherType} onClose={() => setVoucherOpen(false)}
        calendar={preferences.calendar} language={preferences.language} devanagariDigits={preferences.devanagariDigits} palette={{ ...C }} accounts={saleCatalog?.accounts || []} saving={savingVoucher} onSave={saveGeneralVoucher} />
      {inventoryAction && <InventoryMovementSheet visible kind={inventoryAction} onClose={() => setInventoryAction(null)}
        calendar={preferences.calendar} language={preferences.language} devanagariDigits={preferences.devanagariDigits} palette={{ ...C }} items={items} warehouses={warehouses} accounts={saleCatalog?.accounts || []} saving={savingInventoryAction}
        onSave={(payload) => void saveInventoryAction(inventoryAction, payload)} />}
      {selectedRecord && <InvoiceDetailsSheet record={selectedRecord} online={isOnline} onClose={() => setSelectedRecord(null)}
        onPost={postInvoice} onShare={() => void shareInvoice()} onRetry={() => void syncNow(false)}
        onAction={() => void maintainTransaction()} actionLabel={transactionActionLabel(selectedRecord)} />}
      {selectedCustomer && <CustomerActivitySheet customer={selectedCustomer}
        invoices={invoices.filter((invoice) => invoice.partyId === selectedCustomer.id || invoice.party?.id === selectedCustomer.id)}
        vouchers={partyVouchers}
        onClose={() => setSelectedCustomer(null)} onOpenInvoice={openInvoice}
        onLedger={() => { const party = selectedCustomer; setSelectedCustomer(null); void openPartyLedger(party); }}
        onAdvanceApplications={() => openPartyAdvanceApplications(selectedCustomer)}
        onAllocateSettlement={openSettlementAllocation}
        onOpeningBalance={() => openPartyOpeningBalance(selectedCustomer)}
        canManageOpeningBalance={hasPermission("masters.write")} canAllocateSettlements={hasPermission("voucher.preview") && hasPermission("voucher.post")} />}
      {settlementSource && token && <SettlementAllocationSheet source={settlementSource} token={token}
        baseCurrency={String(company?.baseCurrency || company?.currency || "").toUpperCase()}
        onClose={() => setSettlementSource(null)} />}
      {advanceParty && token && <AdvanceApplicationsSheet party={advanceParty} token={token}
        online={isOnline} canPost={hasPermission("voucher.post")} canPreview={hasPermission("voucher.preview")}
        baseCurrency={String(company?.baseCurrency || company?.currency || "").toUpperCase()}
        onClose={() => setAdvanceParty(null)}
        onPartyRefresh={refreshAdvanceParty} />}
      {openingBalanceParty && token && <PartyOpeningBalanceSheet party={openingBalanceParty} token={token}
        baseCurrency={String(company?.baseCurrency || company?.currency || "").toUpperCase()}
        online={isOnline} canWrite={hasPermission("masters.write")} canPreview={hasPermission("voucher.preview")}
        accounts={saleCatalog?.accounts || []} calendar={preferences.calendar} language={preferences.language}
        devanagariDigits={preferences.devanagariDigits} onClose={() => setOpeningBalanceParty(null)}
        onPartyRefresh={refreshOpeningBalanceParty} />}
      {ledgerOpen && ledgerParty && <PartyLedgerSheet party={ledgerParty} data={ledgerData} onClose={() => setLedgerOpen(false)} onExport={() => { setLedgerOpen(false); setReportInitialPartyId(ledgerParty.id); setReportsOpen(true); setReportsError(""); }} />}
      {partyDirectoryOpen && <PartyDirectorySheet parties={partyList} accounts={saleCatalog?.accounts || []} online={isOnline} canCreate={hasPermission("masters.write")} onCreate={createParty} onClose={() => setPartyDirectoryOpen(false)}
        onSelect={(party) => { setPartyDirectoryOpen(false); void openCustomer(party); }} onLedger={(party) => { setPartyDirectoryOpen(false); void openPartyLedger(party); }} />}
      {alertsOpen && <AlertCenterSheet preferences={alertPreferences} lowStockItems={items.filter((item) => item.isLowStock)}
        overdueCustomers={stats?.overdueCustomers || []} approvals={pendingApprovals}
        pendingRecords={offlineSales.filter((record) => record.syncState !== "synced")}
        onToggle={updateAlertPreference} onClose={() => setAlertsOpen(false)} onOpenItem={(item) => { setAlertsOpen(false); void openItem(item); }}
        onOpenParty={(party) => { setAlertsOpen(false); void openCustomer(party); }}
        onOpenPending={(record) => { setAlertsOpen(false); openPendingRecord(record); }} />}
      {collectionsOpen && <CollectionsSheet rows={collectionRows} onClose={() => setCollectionsOpen(false)}
        onOpenParty={(party) => { setCollectionsOpen(false); void openCustomer(party); }} />}
      {reportsOpen && <ReportsSheet token={token} visible={!accountingSettings} calendar={preferences.calendar} language={preferences.language} devanagariDigits={preferences.devanagariDigits} palette={{ ...C }} online={isOnline} canExport={hasPermission("export.pdf")} canViewInventory={hasPermission("masters.read")}
        parties={partyList} accounts={saleCatalog?.accounts || []} items={items} warehouses={warehouses}
        exporting={reportsExporting} stepUpRequired={reportsStepUpRequired} error={reportsError}
        updatedAt={reportsUpdatedAt} initialPartyId={reportInitialPartyId} initialReport={reportInitialKind} onClose={() => { setReportsOpen(false); setReportInitialPartyId(""); setReportInitialKind(null); }}
        onOpenVoucher={(id) => { setReportsOpen(false); void openTransactionRecord({ id, category: "vouchers" }); }}
        onChartOfAccounts={hasPermission("masters.read") ? (id) => {
          setClassificationAccountId(id);
          setTab("More");
          setAccountingSettings("classification");
        } : undefined}
        onPreview={previewReport}
        onExport={(report, code, from, to, filters, format, action) => void exportReport(report, code, from, to, filters, format, action)} />}
      {selectedItem && <ItemDetailsSheet item={selectedItem} stock={selectedItemStock}
        warehouseName={warehouses.find((warehouse) => warehouse.id === selectedWarehouseId)?.name}
        onClose={() => { setSelectedItem(null); setSelectedItemStock(null); }} />}
    </SafeAreaView>
  );
}

function SignInScreen(props: {
  email: string; setEmail: (v: string) => void; password: string; setPassword: (v: string) => void;
  companyCode: string; setCompanyCode: (v: string) => void; challenge: string; code: string; setCode: (v: string) => void;
  error: string; busy: boolean; onSubmit: () => void;
}) {
  return <SafeAreaView style={{ flex: 1 }}><KeyboardAvoidingView style={s.signInPage} behavior={Platform.OS === "ios" ? "padding" : undefined}>
    <StatusBar style={appliedColorScheme === "dark" ? "light" : "dark"} />
    <View style={s.signInBrand}><View style={s.logoMarkLarge}><Ionicons name="receipt-outline" size={27} color={C.white} /></View><Text style={s.signInWordmark}>Lekhaly</Text><Text style={s.signInTagline}>A clearer view of your business.</Text></View>
    <View style={s.signInCard}>
      <Text style={s.eyebrow}>{props.challenge ? "SECURE SIGN IN" : "WELCOME BACK"}</Text>
      <Text style={s.signInTitle}>{props.challenge ? "Verify it’s you" : "Sign in to Lekhaly"}</Text>
      <Text style={s.signInCopy}>{props.challenge ? "Enter the 6-digit code from your authenticator app." : "Your business, wherever work takes you."}</Text>
      {!props.challenge ? <>
        <Field label="Email address" value={props.email} onChangeText={props.setEmail} placeholder="you@company.com" keyboardType="email-address" autoCapitalize="none" />
        <Field label="Password" value={props.password} onChangeText={props.setPassword} placeholder="Enter your password" secureTextEntry />
        <Field label="COMPANY CODE · OPTIONAL" value={props.companyCode} onChangeText={props.setCompanyCode} placeholder="Use if you have more than one company" autoCapitalize="none" />
      </> : <Field label="AUTHENTICATOR CODE" value={props.code} onChangeText={props.setCode} placeholder="000000" keyboardType="number-pad" />}
      {!!props.error && <Text style={s.errorText}>{props.error}</Text>}
      <PrimaryButton label={props.challenge ? "Verify & continue" : "Sign in"} onPress={props.onSubmit} busy={props.busy} />
      <Text style={s.secureNote}><Ionicons name="shield-checkmark-outline" size={14} color={C.green} />  Your session is encrypted and stored securely</Text>
    </View>
    <Text style={s.signInFooter}>NEPAL'S BUSINESS ACCOUNTING PLATFORM</Text>
  </KeyboardAvoidingView></SafeAreaView>;
}

function Dashboard({ stats, chart, profile, loading, offline, lastUpdatedAt, lowStockItems, onCreate, onMoreActions, onParties, onViewSales, onViewReports, onViewStock, onReceipt, onPayment, onPurchase, onQuotation, onSalesOrder, onPurchaseOrder, onSalesReturn, onJournal, onContra, onViewCollections, onViewCustomer, onViewItem, onViewActivity, calendar, devanagariDigits }: {
  stats: Stats | null; chart: RecordRow[]; profile: RecordRow | null; loading: boolean; offline: boolean; lastUpdatedAt: string | null;
  calendar: AppPreferences["calendar"]; devanagariDigits: boolean;
  lowStockItems: RecordRow[];
  onCreate: () => void; onMoreActions: () => void; onParties: () => void; onViewSales: () => void; onViewReports: () => void; onViewStock: () => void;
  onReceipt: () => void; onPayment: () => void; onPurchase: () => void; onQuotation: () => void;
  onSalesOrder: () => void; onPurchaseOrder: () => void; onSalesReturn: () => void; onJournal: () => void; onContra: () => void;
  onViewCollections: () => void;
  onViewCustomer: (customer: RecordRow) => void; onViewItem: (item: RecordRow) => void;
  onViewActivity: (row: RecordRow) => void;
}) {
  const first = (profile?.name || "there").trim().split(/\s+/)[0];
  const today = useMemo(() => calendar === "BS"
    ? new NepaliDate().format("ddd DD, MMMM YYYY", "en")
    : new Date().toLocaleDateString("en-NP", { weekday: "short", day: "numeric", month: "long", year: "numeric" }), [calendar]);
  const displayToday = localizeDigits(today, devanagariDigits);
  const greeting = new Date().getHours() < 12 ? "Good morning" : new Date().getHours() < 17 ? "Good afternoon" : "Good evening";
  const bars = chart.length ? chart.slice(-6) : [];
  const max = Math.max(1, ...bars.map((b) => Number(b.revenue || 0)), ...bars.map((b) => Number(b.expense || 0)));
  if (offline) {
    const recent = recentWithinDays(stats?.recentActivity || [], 3);
    return <>
      <View style={s.greetingRow}><View><Text style={s.greeting}>{greeting}, {first} <Text style={s.wave}>✦</Text></Text><Text style={s.today}>{displayToday} <Text style={s.calendarMark}>· {calendar} calendar</Text></Text></View></View>
      <View style={s.offlineNotice}>
        <Ionicons name="cloud-offline-outline" size={18} color={C.amber} />
        <View style={{ flex: 1 }}><Text style={s.offlineNoticeTitle}>Offline · limited cached activity</Text><Text style={s.offlineNoticeText}>Showing activity from the last 3 days. Connect to fetch full history and current figures. Reports require a connection.</Text>
          <Text style={s.offlineNoticeText}>Last data refresh: {lastUpdatedAt ? new Date(lastUpdatedAt).toLocaleString() : "No cached refresh"}</Text></View>
      </View>
      <View style={s.sectionHeading}><Text style={s.sectionTitle}>Recent activity · last 3 days</Text></View>
      <View style={s.activityCard}>{recent.length ? recent.map((row, i) => <ActivityRow key={row.id || i} row={row} last={i === recent.length - 1} onPress={() => onViewActivity(row)} />) :
        <View style={s.emptySmall}><Text style={s.emptyTitle}>No recent activity cached</Text><Text style={s.emptyCopy}>Connect to load current business activity. Pending offline proformas remain available under More.</Text></View>}</View>
      <View style={s.sectionHeading}><Text style={s.sectionTitle}>This month</Text><Text style={s.caption}>Last synced totals</Text></View>
      <View style={s.metricGrid}><Metric icon="trending-up-outline" label="Revenue" amount={stats?.revenue} tint={C.blueSoft} color={C.blue} /><Metric icon="wallet-outline" label="Expenses" amount={stats?.expenses} tint={C.amberSoft} color={C.amber} /></View>
      <View style={s.sectionHeading}><Text style={s.sectionTitle}>Quick actions</Text></View>
      <View style={s.quickGrid}><QuickAction icon="add" label="Sales invoice" tone="blue" onPress={onCreate} /><QuickAction icon="receipt-voucher" label="Receipt" tone="green" onPress={onReceipt} /><QuickAction icon="arrow-up" label="Payment" tone="amber" onPress={onPayment} /><QuickAction icon="apps-outline" label="More actions" tone="purple" onPress={onMoreActions} /></View>
      <View style={s.sectionHeading}><Text style={s.sectionTitle}>Reports</Text></View>
      <Pressable style={s.primaryWide} onPress={onViewReports}><Ionicons name="bar-chart-outline" size={18} color={C.white} /><Text style={s.primaryWideText}>Check report availability</Text></Pressable>
      <View style={s.bottomNote}><Ionicons name="lock-closed-outline" size={13} color="#8A96A9" /><Text style={s.bottomNoteText}>Cached activity may be out of date</Text></View>
    </>;
  }
  return <>
    <View style={s.greetingRow}><View><Text style={s.greeting}>{greeting}, {first} <Text style={s.wave}>✦</Text></Text><Text style={s.today}>{displayToday} <Text style={s.calendarMark}>· {calendar} calendar</Text></Text></View>
      <Pressable style={s.datePill} onPress={() => Alert.alert("Fiscal calendar", "Your dashboard uses the Bikram Sambat calendar.")}><Ionicons name="calendar-outline" size={14} color={C.blue} /><Text style={s.datePillText}>This month</Text><Ionicons name="chevron-down" size={13} color={C.muted} /></Pressable></View>

    <LinearGradient colors={["#1E1650", "#3B2FA8", "#6B5CF0"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.heroCard}>
      <View style={s.heroGlow} /><View style={s.heroLabelRow}><View style={s.heroLabel}><View style={s.heroLiveDot} /><Text style={s.heroLabelText}>TOTAL REVENUE</Text></View><Ionicons name="ellipsis-horizontal" size={22} color="rgba(255,255,255,.74)" /></View>
      <Text style={s.heroValue}>{loading && !stats ? "········" : money(stats?.revenue)}</Text>
      <View style={s.heroTrendRow}><View style={s.heroTrend}><Ionicons name="trending-up" size={14} color="#9FF0C8" /><Text style={s.heroTrendText}>{Number(stats?.revenueTrend || 0) >= 0 ? "+" : ""}{Number(stats?.revenueTrend || 0).toFixed(1)}%</Text></View><Text style={s.heroCompare}>versus last month</Text></View>
      <View style={s.heroDivider} /><View style={s.heroFoot}><Text style={s.heroFootLabel}>Total expenses</Text><Text style={{ color: C.white, fontSize: fs(13), fontWeight: "700" }}>{loading && !stats ? "····" : money(stats?.expenses)}</Text></View>
    </LinearGradient>

    <View style={s.sectionHeading}><Text style={s.sectionTitle}>Today</Text><Text style={s.caption}>Live business activity</Text></View>
    <View style={s.metricGrid}>
      <Metric icon="receipt-outline" label="Today's sales" amount={stats?.todaySales} tint={C.blueSoft} color={C.blue} onPress={onViewSales} />
      <Metric icon="cash-outline" label="Collections" amount={stats?.todayCollections} tint={C.greenSoft} color={C.green} onPress={onViewCollections} />
      <Metric icon="alert-circle-outline" label="Overdue receivables" amount={stats?.overdueReceivables} tint={C.amberSoft} color={C.amber}
        onPress={() => stats?.overdueCustomers?.[0] && onViewCustomer(stats.overdueCustomers[0])} />
      <Metric icon="cube-outline" label="Low stock alerts" amount={lowStockItems.length} isCount tint="#FDEBF3" color={C.purple} onPress={onViewStock} />
    </View>
    {!!stats?.overdueCustomers?.length && <View style={s.alertList}>
      {stats.overdueCustomers.slice(0, 3).map((customer) => <Pressable key={customer.id} style={s.alertRow} onPress={() => onViewCustomer(customer)}>
        <View style={s.alertMark}><Ionicons name="person-outline" size={15} color={C.amber} /></View>
        <Text style={s.alertName} numberOfLines={1}>{customer.name}</Text>
        <Text style={s.alertAmount}>{money(customer.amount)}</Text>
        <Ionicons name="chevron-forward" size={14} color={C.muted} />
      </Pressable>)}
    </View>}
    {!!lowStockItems.length && <View style={s.alertList}>
      <View style={s.alertHeading}><Text style={s.alertHeadingText}>Needs restocking</Text><Pressable onPress={onViewStock}><Text style={s.linkText}>See all</Text></Pressable></View>
      {lowStockItems.slice(0, 3).map((item) => <Pressable key={item.id} style={s.alertRow} onPress={() => onViewItem(item)}>
        <View style={s.alertMark}><Ionicons name="cube-outline" size={15} color={C.amber} /></View>
        <Text style={s.alertName} numberOfLines={1}>{item.name}</Text>
        <Text style={s.alertAmount}>{Number(item.closingQty ?? 0).toLocaleString()} {item.unit || ""}</Text>
        <Ionicons name="chevron-forward" size={14} color={C.muted} />
      </Pressable>)}
    </View>}

    <View style={s.sectionHeading}><Text style={s.sectionTitle}>Your money, at a glance</Text><Pressable onPress={onViewReports}><Text style={s.linkText}>View reports <Ionicons name="arrow-forward" size={13} color={C.blue} /></Text></Pressable></View>
    <View style={s.metricGrid}>
      <Metric icon="arrow-down-circle-outline" label="Receivables" amount={stats?.receivables} tint={C.blueSoft} color={C.blue} />
      <Metric icon="arrow-up-circle-outline" label="Payables" amount={stats?.payables} tint={C.amberSoft} color={C.amber} />
      <Metric icon="wallet-outline" label="Cash at hand" amount={stats?.cashAtHand} tint={C.greenSoft} color={C.green} />
      <Metric icon="pulse-outline" label="Quick ratio" amount={stats?.quickRatio} isRatio tint="#FDEBF3" color={C.purple} />
    </View>

    <View style={s.sectionHeading}><Text style={s.sectionTitle}>Quick actions</Text><Text style={s.caption}>A little less admin</Text></View>
    <View style={s.quickGrid}>
      <QuickAction icon="add" label="Sales invoice" tone="blue" onPress={onCreate} />
      <QuickAction icon="cart-outline" label="Purchase invoice" tone="amber" onPress={onPurchase} />
      <QuickAction icon="document-text-outline" label="Quotation" tone="purple" onPress={onQuotation} />
      <QuickAction icon="list-outline" label="Sales order" tone="blue" onPress={onSalesOrder} />
      <QuickAction icon="file-tray-outline" label="Purchase order" tone="amber" onPress={onPurchaseOrder} />
      <QuickAction icon="return-down-back-outline" label="Sales return" tone="purple" onPress={onSalesReturn} />
      <QuickAction icon="arrow-down" label="Receive money" tone="green" onPress={onReceipt} />
      <QuickAction icon="arrow-up" label="Record expense or payment" tone="amber" onPress={onPayment} />
      <QuickAction icon="book-outline" label="Journal voucher" tone="blue" onPress={onJournal} />
      <QuickAction icon="swap-horizontal-outline" label="Contra voucher" tone="green" onPress={onContra} />
      <QuickAction icon="people-outline" label="Customers & vendors" tone="purple" onPress={onParties} />
      <QuickAction icon="apps-outline" label="More actions" tone="blue" onPress={onMoreActions} />
    </View>

    <View style={s.sectionHeading}><View><Text style={s.sectionTitle}>Cash flow</Text><Text style={s.caption}>Revenue and expenses · last 6 months</Text></View><Pressable style={s.chartMenu}><Ionicons name="ellipsis-horizontal" size={18} color={C.muted} /></Pressable></View>
    <View style={s.chartCard}><View style={s.chartTop}><Text style={s.chartTotal}>{bars.length ? money(bars.reduce((sum, b) => sum + Number(b.revenue || 0), 0)) : "—"}</Text><View style={s.chartLegend}><View style={s.legendItem}><View style={[s.legendDot, { backgroundColor: C.blue }]} /><Text style={s.legendLabel}>Revenue</Text></View><View style={s.legendItem}><View style={[s.legendDot, { backgroundColor: "#C9C3E8" }]} /><Text style={s.legendLabel}>Expenses</Text></View></View></View>
      {bars.length ? <View style={s.chartBars}>{bars.map((b, i) => {
        const revenue = Number(b.revenue || 0);
        const expense = Number(b.expense || 0);
        const h = Math.max(4, 82 * revenue / max);
        const eh = Math.max(4, 82 * expense / max);
        return <View key={`${b.name}-${i}`} style={s.chartColumn}><View style={s.barPair}><View style={[s.chartBar, { height: eh, backgroundColor: "#E1DDF3" }]} /><View style={[s.chartBar, { height: h, backgroundColor: i === bars.length - 1 ? C.blue : "#9C90EE" }]} /></View><Text style={s.chartMonth}>{b.name}</Text></View>;
      })}</View> : <View style={s.chartEmpty}><Ionicons name="bar-chart-outline" size={20} color="#B4BFCE" /><Text style={s.caption}>Chart data will appear as transactions are posted</Text></View>}
    </View>

    <View style={s.sectionHeading}><Text style={s.sectionTitle}>Recent activity</Text><Pressable onPress={onViewSales}><Text style={s.linkText}>See all <Ionicons name="arrow-forward" size={13} color={C.blue} /></Text></Pressable></View>
    <View style={s.activityCard}>{(stats?.recentActivity || []).slice(0, 4).map((row, i) => <ActivityRow key={row.id || i} row={row} last={i === Math.min((stats?.recentActivity?.length || 1), 4) - 1} onPress={() => onViewActivity(row)} />)}
      {!loading && !stats?.recentActivity?.length && <View style={s.emptySmall}><View style={s.emptyIcon}><Ionicons name="receipt-outline" size={19} color={C.muted} /></View><Text style={s.emptyTitle}>Nothing here yet</Text><Text style={s.emptyCopy}>Your latest sales and payments will show up here.</Text></View>}
      {loading && !stats && <View style={s.loadingRow}><ActivityIndicator color={C.blue} /><Text style={s.caption}>Loading your business numbers…</Text></View>}
    </View>
    <View style={s.bottomNote}><Ionicons name="lock-closed-outline" size={13} color="#8A96A9" /><Text style={s.bottomNoteText}>Your financial data stays private to your company</Text></View>
  </>;
}

function Metric({ icon, label, amount, tint, color, isRatio, isCount, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; amount?: number; tint: string; color: string; isRatio?: boolean; isCount?: boolean; onPress?: () => void }) {
  const value = isRatio ? Number(amount || 0).toFixed(1) : isCount ? Number(amount || 0).toLocaleString() : money(amount);
  const content = <><View style={[s.metricIcon, { backgroundColor: tint }]}><Ionicons name={icon} size={17} color={color} /></View><Text style={s.metricLabel}>{label}</Text><Text style={s.metricValue}>{value}</Text><View style={s.metricAccent} /></>;
  return onPress
    ? <Pressable accessibilityRole="button" onPress={onPress} style={s.metricCard}>{content}</Pressable>
    : <View style={s.metricCard}>{content}</View>;
}

function QuickAction({ icon, label, tone, onPress }: { icon: keyof typeof Ionicons.glyphMap | "receipt-voucher"; label: string; tone: "blue" | "green" | "amber" | "purple"; onPress: () => void }) {
  const colors = { blue: [C.blueSoft, C.blue], green: [C.greenSoft, C.green], amber: [C.amberSoft, C.amber], purple: ["#FDEBF3", C.purple] } as const;
  return <Pressable onPress={onPress} style={({ pressed }) => [s.quickAction, pressed && s.pressed]}><View style={[s.quickIcon, { backgroundColor: colors[tone][0]}]}>{icon === "receipt-voucher" ? <ReceiptVoucherIcon size={20} color={colors[tone][1]} /> : <Ionicons name={icon} size={20} color={colors[tone][1]} />}</View><Text style={s.quickLabel}>{label}</Text><Ionicons name="chevron-forward" size={15} color="#A4AEBD" /></Pressable>;
}

function ActivityRow({ row, last, onPress }: { row: RecordRow; last: boolean; onPress: () => void }) {
  const type = String(row.type || "transaction").replaceAll("_", " ");
  const iconColor = C.blue;
  const isPayment = String(row.type).includes("payment");
  const isReceipt = String(row.type).includes("receipt");
  return <Pressable accessibilityRole="button" onPress={onPress} style={[s.activityRow, last && s.activityLast]}><View style={s.activityIcon}>{isReceipt ? <ReceiptVoucherIcon size={17} color={iconColor} /> : <Ionicons name={isPayment ? "arrow-up" : "receipt-outline"} size={17} color={iconColor} />}</View><View style={s.activityInfo}><Text style={s.activityTitle} numberOfLines={1}>{type.charAt(0).toUpperCase() + type.slice(1)} · {row.number || "Draft"}</Text><Text style={s.activitySubtitle} numberOfLines={1}>{row.partyName || "Walk-in customer"}</Text></View><View style={s.activityAmount}><Text style={s.activityValue}>{money(row.amount)}</Text><Text style={[s.activityStatus, row.status === "posted" && { color: C.green }]}>{row.status || "Posted"}</Text></View></Pressable>;
}

function recentWithinDays<T extends RecordRow>(rows: T[], days: number, now = Date.now()): T[] {
  const cutoff = now - days * 24 * 60 * 60 * 1000;
  return rows.filter((row) => {
    const rawDate = row.date || row.voucherDate || row.createdAt || row.postedAt;
    const timestamp = rawDate ? new Date(rawDate).getTime() : Number.NaN;
    return Number.isFinite(timestamp) && timestamp >= cutoff && timestamp <= now;
  });
}

function SalesScreen({ records, stats, loading, online, cachedAt, hasMore, loadingMore, onLoadMore, onCreate, onRefresh, onOpenRecord, onSync, onCreateTransaction, onOrderInvoice, convertingOrderId, canCreateDraft }: {
  records: RecordRow[]; stats: Stats | null; loading: boolean; online: boolean; cachedAt: string | null;
  hasMore: boolean; loadingMore: boolean; onLoadMore: () => void; onCreate: () => void; onRefresh: () => void;
  onOpenRecord: (record: RecordRow) => void; onSync: () => void; onCreateTransaction: () => void;
  onOrderInvoice: (record: RecordRow) => void; convertingOrderId: string | null; canCreateDraft: boolean;
}) {
  const [filter, setFilter] = useState("All");
  const [query, setQuery] = useState("");
  const filters = [
    { key: "All", label: "All" },
    { key: "sales", label: "Sales" },
    { key: "purchases", label: "Purchases" },
    { key: "quotations", label: "Quotes" },
    { key: "sales-orders", label: "Sales orders" },
    { key: "purchase-orders", label: "Purchase orders" },
    { key: "vouchers", label: "Vouchers" }
  ];
  const filtered = records.filter((row) => {
    const matchesType = filter === "All" || row.category === filter;
    const matchesQuery = `${transactionNumber(row)} ${row.party?.name || row.partyName || ""} ${row.memo || ""}`
      .toLowerCase().includes(query.trim().toLowerCase());
    return matchesType && matchesQuery;
  });
  const retryCount = records.filter((row) => row.isLocalProforma && row.syncState === "error").length;
  const draftCount = records.filter((row) => ["draft", "proforma"].includes(String(row.status || "").toLowerCase())).length;
  return <>
    <View style={s.pageHeading}><View style={s.transactionHeadingRow}><View><Text style={s.pageTitle}>Transactions</Text><Text style={s.pageSubtitle}>Sales, purchases, orders and vouchers</Text></View><Pressable accessibilityRole="button" onPress={onRefresh} style={s.transactionRefresh}><Ionicons name="refresh-outline" size={17} color={C.blue} /></Pressable></View></View>
    {!online && <View style={s.offlineNotice}><Ionicons name="cloud-offline-outline" size={18} color={C.amber} /><View style={{ flex: 1 }}><Text style={s.offlineNoticeTitle}>Offline · recent sales only</Text><Text style={s.offlineNoticeText}>Showing sales cached from the last 3 days and your pending proformas. Connect to load purchases, orders, vouchers and full history. Cached at: {cachedAt ? new Date(cachedAt).toLocaleString() : "No cached sales"}</Text></View></View>}
    <View style={s.transactionSummary}>
      <View style={s.transactionSummaryCard}><Text style={s.transactionSummaryLabel}>THIS MONTH</Text><Text style={s.transactionSummaryValue}>{online ? money(stats?.revenue) : "—"}</Text><Text style={s.transactionSummaryHint}>Sales revenue</Text></View>
      <View style={[s.transactionSummaryCard, s.transactionSummaryCardAlt]}><Text style={s.transactionSummaryLabel}>DOCUMENTS</Text><Text style={s.transactionSummaryValue}>{records.length}</Text><Text style={s.transactionSummaryHint}>{draftCount} drafts to review</Text></View>
    </View>
    <Pressable style={s.transactionCreateButton} onPress={onCreateTransaction}><View style={s.transactionCreateIcon}><Ionicons name="add" size={20} color={C.white} /></View><View style={s.transactionCreateCopy}><Text style={s.transactionCreateTitle}>New transaction</Text><Text style={s.transactionCreateHint}>Invoice, purchase, quote, order, receipt or payment</Text></View><Ionicons name="chevron-forward" size={17} color={C.white} /></Pressable>
    <TextInput value={query} onChangeText={setQuery} style={s.transactionSearch} placeholder="Search number, party or memo" placeholderTextColor="#A7B0BF" />
    <View style={s.sectionHeading}><Text style={s.sectionTitle}>Documents</Text><Text style={s.caption}>{filtered.length} shown</Text></View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filterRow}>{filters.map((value) => <Pressable onPress={() => setFilter(value.key)} key={value.key} style={[s.filterChip, filter === value.key && s.filterChipActive]}><Text style={[s.filterText, filter === value.key && s.filterTextActive]}>{value.label}</Text></Pressable>)}</ScrollView>
    {retryCount > 0 && <Pressable style={s.retryBanner} onPress={onSync}><Ionicons name="alert-circle-outline" size={17} color={C.red} /><Text style={s.retryText}>{retryCount} proforma{retryCount === 1 ? "" : "s"} need retry</Text><Text style={s.retryAction}>Sync now</Text></Pressable>}
    <View style={s.listCard}>
      {loading ? <LoadingBlock label="Loading transactions…" /> : filtered.length ? filtered.map((row, i) => {
        const label = orderInvoiceActionLabel(row);
        const showInvoiceAction = label && (row.invoice || canCreateDraft);
        return <View key={`${row.category}-${row.id || i}`}>
          <TransactionRow row={row} last={i === filtered.length - 1 || Boolean(showInvoiceAction)} onPress={() => onOpenRecord(row)} />
          {showInvoiceAction ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${label} for ${transactionNumber(row)}`}
              disabled={!online || convertingOrderId !== null}
              onPress={() => onOrderInvoice(row)}
              style={[s.refreshLink, (!online || convertingOrderId !== null) && { opacity: 0.55 }]}
            >
              <Ionicons name="receipt-outline" size={15} color={C.blue} />
              <Text style={s.refreshLinkText}>{convertingOrderId === row.id ? "Creating invoice…" : label}</Text>
            </Pressable>
          ) : null}
        </View>;
      }) : <EmptyBlock icon="receipt-outline" title="No documents to show" copy="Create a transaction or switch to another category." />}
    </View>
    {hasMore && <Pressable onPress={onLoadMore} disabled={loadingMore} style={s.refreshLink}>{loadingMore ? <ActivityIndicator size="small" color={C.blue} /> : <Ionicons name="chevron-down-outline" size={15} color={C.blue} />}<Text style={s.refreshLinkText}>{loadingMore ? "Loading…" : "Load more sales history"}</Text></Pressable>}
    <Pressable onPress={onCreate} style={s.refreshLink}><Ionicons name="add-circle-outline" size={15} color={C.blue} /><Text style={s.refreshLinkText}>Create sales invoice</Text></Pressable>
  </>;
}

function transactionNumber(row: RecordRow) {
  return row.localNumber || row.invoiceNo || row.invoiceNumber || row.voucherNumber ||
    row.quotationNo || row.orderNo || row.referenceNo || "Draft";
}

function transactionLabel(category: TransactionCategory, voucherType?: string) {
  if (category === "sales") return "Sales invoice";
  if (category === "purchases") return "Purchase bill";
  if (category === "quotations") return "Quotation";
  if (category === "sales-orders") return "Sales order";
  if (category === "purchase-orders") return "Purchase order";
  return String(voucherType || "Voucher").replaceAll("_", " ");
}

function TransactionRow({ row, last, onPress }: { row: RecordRow; last: boolean; onPress: () => void }) {
  const category = (row.category || "sales") as TransactionCategory;
  const label = transactionLabel(category, row.voucherType);
  const state = category === "sales" ? invoiceState(row) : String(row.status || "Draft");
  const date = row.dateBs || row.orderDateBs || row.quotationDateBs ||
    row.date || row.orderDate || row.quotationDate || row.voucherDate || row.createdAt;
  const total = row.grandTotal ?? row.total ?? row.amount ??
    row.items?.reduce((sum: number, item: RecordRow) => sum + Number(item.qty || 0) * Number(item.rate || 0), 0) ??
    row.lines?.reduce((sum: number, line: RecordRow) => sum + Number(line.debit || 0), 0);
  const isReceipt = category === "vouchers" && row.voucherType === "receipt";
  const icon: keyof typeof Ionicons.glyphMap = category === "quotations" ? "document-text-outline"
    : category.includes("orders") ? "cart-outline"
      : category === "purchases" ? "bag-outline"
        : category === "vouchers" ? "swap-horizontal-outline" : "receipt-outline";
  const party = row.party?.name || row.partyName || "No party";
  return <Pressable onPress={onPress} style={[s.invoiceRow, last && s.activityLast]}>
    <View style={[s.invoiceIcon, { backgroundColor: row.isLocalProforma ? C.amberSoft : C.blueSoft }]}>{isReceipt ? <ReceiptVoucherIcon size={18} color={row.isLocalProforma ? C.amber : C.blue} /> : <Ionicons name={icon} size={18} color={row.isLocalProforma ? C.amber : C.blue} />}</View>
    <View style={s.invoiceInfo}><Text style={s.activityTitle} numberOfLines={1}>{transactionNumber(row)}</Text><Text style={s.activitySubtitle} numberOfLines={1}>{label} · {party}</Text><Text style={s.transactionRowDate}>{date ? String(date).slice(0, 10) : "Date not set"}</Text></View>
    <View style={s.activityAmount}><Text style={s.activityValue}>{money(total)}</Text><Text style={[s.statusBadge, ["posted", "paid", "accepted", "fulfilled", "open"].includes(state.toLowerCase()) ? s.statusPosted : s.statusDraft]}>{state}</Text></View>
  </Pressable>;
}

function invoiceState(row: RecordRow) {
  if (row.isLocalProforma || row.status === "proforma") return "Proforma";
  if (["paid"].includes(String(row.status || "").toLowerCase()) ||
    String(row.paymentStatus || "").toLowerCase() === "paid") return "Paid";
  return String(row.status || "draft").toLowerCase() === "posted" ? "Posted" : "Draft";
}

function orderInvoiceActionLabel(record: RecordRow) {
  const category = record.transactionCategory || record.category;
  if (category !== "sales-orders" && category !== "purchase-orders") return "";
  if (record.invoice) return "Open invoice";
  if (record.status === "cancelled") return "";
  return category === "sales-orders" ? "Create sales invoice" : "Create purchase invoice";
}

function transactionActionLabel(record: RecordRow) {
  if (record.transactionCategory === "quotations") return "Create sales order";
  return orderInvoiceActionLabel(record);
}

function InvoiceRow({ row, last, onPress }: { row: RecordRow; last: boolean; onPress: () => void }) {
  const state = invoiceState(row);
  const draft = state === "Draft" || state === "Proforma";
  return <Pressable onPress={onPress} style={[s.invoiceRow, last && s.activityLast]}><View style={[s.invoiceIcon, { backgroundColor: draft ? C.amberSoft : C.blueSoft }]}><Ionicons name="document-text-outline" size={18} color={draft ? C.amber : C.blue} /></View><View style={s.invoiceInfo}><Text style={s.activityTitle} numberOfLines={1}>{row.localNumber || row.invoiceNumber || row.invoiceNo || "Sales invoice"}</Text><Text style={s.activitySubtitle}>{row.party?.name || row.partyName || "Customer"} · {row.dateBs || String(row.date || "").slice(0, 10)}</Text>{row.syncError ? <Text style={s.syncErrorText} numberOfLines={2}>{row.syncError}</Text> : null}</View><View style={s.activityAmount}><Text style={s.activityValue}>{money(row.grandTotal ?? row.total ?? row.amount)}</Text><Text style={[s.statusBadge, draft ? s.statusDraft : s.statusPosted]}>{state}</Text></View></Pressable>;
}

function StockScreen({ items, warehouses, selectedWarehouseId, canCount, loading, onWarehouseChange, onSearch, onCreateCount, onOpenItem, onExportReport }: {
  items: RecordRow[]; warehouses: RecordRow[]; selectedWarehouseId: string; canCount: boolean; loading: boolean;
  onWarehouseChange: (id: string) => void; onSearch: (query: string) => void;
  onCreateCount: () => void; onOpenItem: (item: RecordRow) => void; onExportReport: () => void;
}) {
  const [query, setQuery] = useState("");
  const visibleItems = items.filter((item) => `${item.name} ${item.sku || ""} ${item.hsCode || ""}`
    .toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <View style={s.pageHeading}><Text style={s.pageTitle}>Inventory</Text><Text style={s.pageSubtitle}>A clear view of the products you carry</Text></View>
    <View style={s.inventoryStatRow}><View style={s.inventoryStat}><Text style={s.inventoryStatLabel}>PRODUCTS</Text><Text style={s.inventoryStatValue}>{items.length}</Text><Text style={s.inventoryStatSub}>Active items</Text></View><View style={s.inventoryDivider} /><View style={s.inventoryStat}><Text style={s.inventoryStatLabel}>LOW STOCK</Text><Text style={[s.inventoryStatValue, { color: C.amber }]}>{items.filter((item) => Boolean(item.isLowStock)).length}</Text><Text style={s.inventoryStatSub}>Need a look</Text></View></View>
    <Pressable onPress={onExportReport} style={[s.secondaryAction, { marginTop: 11, minHeight: 44, flex: 0 }]}><Ionicons name="download-outline" size={17} color={C.blue} /><Text style={s.secondaryActionText}>Export stock report PDF</Text></Pressable>
    <TextInput value={query} onChangeText={setQuery} onSubmitEditing={() => onSearch(query)} returnKeyType="search"
      style={s.searchInput} placeholder="Search items by name, SKU or HS code" placeholderTextColor="#A7B0BF" />
    {!!warehouses.length && <><Text style={[s.formSection, { marginTop: 16 }]}>STOCK BY WAREHOUSE</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.choiceRail}>
      <Pressable onPress={() => onWarehouseChange("")} style={[s.choiceChip, !selectedWarehouseId && s.choiceChipActive]}><Text style={[s.choiceText, !selectedWarehouseId && s.choiceTextActive]}>All locations</Text></Pressable>
      {warehouses.map((warehouse) => <Pressable key={warehouse.id} onPress={() => onWarehouseChange(warehouse.id)} style={[s.choiceChip, selectedWarehouseId === warehouse.id && s.choiceChipActive]}><Text style={[s.choiceText, selectedWarehouseId === warehouse.id && s.choiceTextActive]}>{warehouse.name}</Text></Pressable>)}
    </ScrollView></>}
    {canCount && <Pressable style={[s.primaryWide, { marginTop: 13 }]} onPress={onCreateCount}><Ionicons name="clipboard-outline" size={18} color={C.white} /><Text style={s.primaryWideText}>Record stock count</Text></Pressable>}
    <View style={s.sectionHeading}><Text style={s.sectionTitle}>Products</Text><Text style={s.caption}>{items.length} items</Text></View>
    <View style={s.listCard}>{loading ? <LoadingBlock label="Loading inventory…" /> : visibleItems.length ? visibleItems.map((item, i) => <ItemRow key={item.id || i} item={item} last={i === visibleItems.length - 1} onPress={() => onOpenItem(item)} />) : <EmptyBlock icon="cube-outline" title="No matching items" copy="Try a different search or refresh inventory." />}</View>
  </>;
}

function StockCountSheet({ visible, onClose, items, warehouses, accounts, saving, onSave, calendar, language, devanagariDigits, palette }: {
  visible: boolean; onClose: () => void; items: RecordRow[]; warehouses: RecordRow[]; accounts: RecordRow[];
  calendar: AppPreferences["calendar"]; language: AppPreferences["language"]; devanagariDigits: boolean; palette: typeof C;
  saving: boolean; onSave: (body: RecordRow) => void;
}) {
  const [query, setQuery] = useState("");
  const [date, setDate] = useState(localIsoDate());
  const [selected, setSelected] = useState<Record<string, { qty: string; batchNo: string; lotNo: string }>>({});
  const [warehouseId, setWarehouseId] = useState("");
  const [adjustmentAccountId, setAdjustmentAccountId] = useState("");
  const stockItems = items.filter((item) => item.type !== "services" && item.trackInventory !== false);
  const filtered = stockItems.filter((item) => `${item.name} ${item.sku || ""}`.toLowerCase().includes(query.trim().toLowerCase()));
  const adjustmentAccounts = accounts.filter((account) =>
    (account.type === "expense" || account.type === "income") && account.isActive !== false && account.isPostable !== false
  );

  useEffect(() => {
    if (visible) return;
    setQuery("");
    setDate(localIsoDate());
    setSelected({});
    setWarehouseId("");
    setAdjustmentAccountId("");
  }, [visible]);

  const toggleItem = (itemId: string) => {
    setSelected((current) => {
      if (itemId in current) {
        const next = { ...current };
        delete next[itemId];
        return next;
      }
      return { ...current, [itemId]: { qty: "", batchNo: "", lotNo: "" } };
    });
  };

  const submit = () => {
    const lines = Object.entries(selected).map(([itemId, value]) => {
      const item = stockItems.find((entry) => entry.id === itemId);
      return {
        itemId,
        countedQty: Number(value.qty),
        ...(value.batchNo.trim() ? { batchNo: value.batchNo.trim() } : {}),
        ...(value.lotNo.trim() ? { lotNo: value.lotNo.trim() } : {}),
        needsBatch: Boolean(item?.tracksBatch),
        needsLot: Boolean(item?.tracksLot),
        batchValue: value.batchNo,
        lotValue: value.lotNo
      };
    });
    if (!lines.length || lines.some((line) =>
      !valueIsCount(line.countedQty) ||
      (line.needsBatch && !line.batchValue.trim()) ||
      (line.needsLot && !line.lotValue.trim())
    )) {
      Alert.alert("Complete the count lines", "Enter a valid count of zero or more, plus any required batch or lot number.");
      return;
    }
    if (!adjustmentAccountId) {
      Alert.alert("Adjustment account required", "Choose an income or expense account for any stock variance.");
      return;
    }
    onSave({
      reference: `MOBILE-${Date.now()}`,
      countDate: new Date(`${date}T12:00:00.000Z`).toISOString(),
      countDateBs: bsDateForAd(date),
      ...(warehouseId ? { warehouseId } : {}),
      lines: lines.map(({ needsBatch: _needsBatch, needsLot: _needsLot, batchValue: _batchValue, lotValue: _lotValue, ...line }) => line),
      adjustmentAccountId
    });
  };

  return <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}>
    <View style={s.formModal}><KeyboardAvoidingView style={s.formKeyboard} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={s.formSheet}><View style={s.sheetHandle} />
        <View style={s.sheetHeading}><View><Text style={s.sheetTitle}>Record stock count</Text><Text style={s.sheetSubtitle}>Count stock physically, then reconcile the selected items.</Text></View><Pressable onPress={onClose} style={s.closeButton}><Ionicons name="close" size={19} color={C.muted} /></Pressable></View>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.formScroll}>
          <CalendarDatePicker value={date} calendar={calendar} language={language} devanagariDigits={devanagariDigits} palette={palette} onChange={setDate} label="Count date" />
          {!!warehouses.length && <><Text style={s.formSection}>WAREHOUSE</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.choiceRail}>
            <Pressable onPress={() => setWarehouseId("")} style={[s.choiceChip, !warehouseId && s.choiceChipActive]}><Text style={[s.choiceText, !warehouseId && s.choiceTextActive]}>All locations</Text></Pressable>
            {warehouses.map((warehouse) => <Pressable key={warehouse.id} onPress={() => setWarehouseId(warehouse.id)} style={[s.choiceChip, warehouseId === warehouse.id && s.choiceChipActive]}><Text style={[s.choiceText, warehouseId === warehouse.id && s.choiceTextActive]}>{warehouse.name}</Text></Pressable>)}
          </ScrollView></>}
          <Text style={[s.formSection, { marginTop: 15 }]}>ITEMS TO COUNT</Text>
          <TextInput value={query} onChangeText={setQuery} style={s.searchInput} placeholder="Search item name or SKU" placeholderTextColor="#A7B0BF" />
          {filtered.slice(0, 60).map((item) => {
            const checked = item.id in selected;
            return <View key={item.id} style={s.itemChoice}>
              <Pressable onPress={() => toggleItem(item.id)} style={s.itemChoiceMark}><Ionicons name={checked ? "checkbox" : "square-outline"} size={19} color={checked ? C.blue : C.muted} /></Pressable>
              <Pressable onPress={() => toggleItem(item.id)} style={s.itemChoiceCopy}><Text style={s.itemChoiceName} numberOfLines={1}>{item.name}</Text><Text style={s.itemChoicePrice}>{item.sku || item.unit || "Item"}</Text></Pressable>
              {checked && <View style={{ flexDirection: "row", gap: 5 }}>
                <TextInput value={selected[item.id].qty} onChangeText={(value) => setSelected((current) => ({ ...current, [item.id]: { ...current[item.id], qty: value } }))}
                  keyboardType="decimal-pad" placeholder="Count" placeholderTextColor="#A7B0BF" style={[s.smallInput, { width: 72 }]} />
                {item.tracksBatch && <TextInput value={selected[item.id].batchNo} onChangeText={(value) => setSelected((current) => ({ ...current, [item.id]: { ...current[item.id], batchNo: value } }))}
                  placeholder="Batch" placeholderTextColor="#A7B0BF" style={[s.smallInput, { width: 72 }]} />}
                {item.tracksLot && <TextInput value={selected[item.id].lotNo} onChangeText={(value) => setSelected((current) => ({ ...current, [item.id]: { ...current[item.id], lotNo: value } }))}
                  placeholder="Lot" placeholderTextColor="#A7B0BF" style={[s.smallInput, { width: 72 }]} />}
              </View>}
            </View>;
          })}
          <Text style={[s.formSection, { marginTop: 16 }]}>VARIANCE ACCOUNT</Text>
          {adjustmentAccounts.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.choiceRail}>
            {adjustmentAccounts.map((account) => <Pressable key={account.id} onPress={() => setAdjustmentAccountId(account.id)} style={[s.choiceChip, adjustmentAccountId === account.id && s.choiceChipActive]}><Text style={[s.choiceText, adjustmentAccountId === account.id && s.choiceTextActive]}>{account.name}</Text></Pressable>)}
          </ScrollView> : <Text style={s.emptyFieldHint}>No active income or expense accounts are cached.</Text>}
        </ScrollView>
        <PrimaryButton label="Complete stock count" onPress={submit} busy={saving}
          disabled={!Object.keys(selected).length || !adjustmentAccountId || Object.entries(selected).some(([itemId, value]) => {
            const item = stockItems.find((entry) => entry.id === itemId);
            return value.qty === "" || (item?.tracksBatch && !value.batchNo.trim()) || (item?.tracksLot && !value.lotNo.trim());
          })} />
      </View>
    </KeyboardAvoidingView></View>
  </Modal>;
}

function valueIsCount(value: number) {
  return Number.isFinite(value) && value >= 0;
}

function ItemRow({ item, last, onPress }: { item: RecordRow; last: boolean; onPress: () => void }) {
  const stock = Number(item.closingQty ?? 0);
  const low = Boolean(item.isLowStock);
  return <Pressable onPress={onPress} style={[s.invoiceRow, last && s.activityLast]}><View style={s.productIcon}><Ionicons name="cube-outline" size={18} color={C.blue} /></View><View style={s.invoiceInfo}><Text style={s.activityTitle} numberOfLines={1}>{item.name}</Text><Text style={s.activitySubtitle}>{item.sku || item.unit || "Product"}</Text></View><View style={s.activityAmount}><Text style={s.activityValue}>{stock.toLocaleString()} <Text style={s.stockUnit}>{item.unit || "units"}</Text></Text><Text style={[s.activityStatus, low && { color: C.amber }]}>{low ? "Low stock" : "In stock"}</Text></View></Pressable>;
}

function MoreScreen({ company, profile, biometricEnabled, onToggleBiometric, pendingRecords, syncedRecords, onOpenPending, onLogout, onCreate, onParties, onReports, onAccountingSettings, onChartOfAccounts, preferences, onPreferencesChange }: {
  company: RecordRow | null; profile: RecordRow | null; pendingRecords: LocalSale[];
  syncedRecords: LocalSale[];
  preferences: AppPreferences; onPreferencesChange: (preferences: AppPreferences) => void;
  biometricEnabled: boolean; onToggleBiometric: () => void;
  onAccountingSettings?: () => void; onChartOfAccounts?: () => void;
  onOpenPending: (record: LocalSale) => void; onLogout: () => void; onCreate: () => void; onParties: () => void; onReports: () => void;
}) {
  const [statementId,setStatementId]=useState("");
  const [uploading,setUploading]=useState(false);
  const [uploadResult,setUploadResult]=useState("");
  const pickAndUpload = async (source: "document"|"camera") => {
    if (!statementId.trim()) { Alert.alert("Statement ID required","Enter the bank statement ID before selecting a file."); return; }
    setUploading(true); setUploadResult("");
    try {
      let file: {uri:string;name:string;type:string}|null=null;
      if (source==="camera") {
        const permission=await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) throw new Error("Camera permission was not granted");
        const picked=await ImagePicker.launchCameraAsync({mediaTypes:["images"],quality:0.85});
        if (!picked.canceled && picked.assets[0]) file={uri:picked.assets[0].uri,name:"statement.jpg",type:"image/jpeg"};
      } else {
        const picked=await DocumentPicker.getDocumentAsync({type:["text/csv","application/vnd.ms-excel","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","application/pdf","image/jpeg","image/png"],copyToCacheDirectory:true});
        if (!picked.canceled) file={uri:picked.assets[0].uri,name:picked.assets[0].name,type:picked.assets[0].mimeType||"application/octet-stream"};
      }
      if (!file) return;
      const result=await uploadStatementDocument(statementId.trim(),file);
      setUploadResult(`${result.imported||0} transaction(s) imported${result.errors?.length?`, ${result.errors.length} row issue(s)`:""}`);
      Alert.alert("Statement processed",`${result.imported||0} transaction(s) imported`);
    } catch(error) {
      const message=apiMessage(error); setUploadResult(message); Alert.alert("Upload failed",message);
    } finally { setUploading(false); }
  };
  const options: { icon: keyof typeof Ionicons.glyphMap; title: string; detail: string; action: () => void }[] = [
    { icon: "bar-chart-outline", title: "Reports", detail: "Fetch current performance and financial data", action: onReports },
    ...(onAccountingSettings ? [{ icon: "settings-outline" as const, title: "Company Accounting Settings", detail: "Reporting framework", action: onAccountingSettings }] : []),
    ...(onChartOfAccounts ? [{ icon: "list-outline" as const, title: "Advanced Maturity Overrides", detail: "Current, quick-ratio, or non-current presentation", action: onChartOfAccounts }] : []),
    { icon: "people-outline", title: "Customers & suppliers", detail: "Balances, invoices, receipts and payments", action: onParties },
    { icon: "add-circle-outline", title: "New transaction", detail: "Create a sales invoice draft", action: onCreate },
    { icon: "help-circle-outline", title: "Help & support", detail: "Get help with your account", action: () => Alert.alert("Lekhaly support", "Ask your company administrator for help getting started.") },
  ];
  return <>
    <View style={s.pageHeading}><Text style={s.pageTitle}>More</Text><Text style={s.pageSubtitle}>Your workspace and account</Text></View>
    <View style={s.profileCard}><View style={s.avatar}><Text style={s.avatarText}>{String(profile?.name || "L").split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase()}</Text></View><View style={s.profileInfo}><Text style={s.profileName}>{profile?.name || "Your profile"}</Text><Text style={s.profileEmail}>{profile?.email || "Signed in to Lekhaly"}</Text></View><Ionicons name="chevron-forward" size={17} color="#A4AEBD" /></View>
    <View style={s.companyCard}><View style={s.companyIcon}><Ionicons name="business-outline" size={18} color={C.blue} /></View><View><Text style={s.companyCaption}>CURRENT COMPANY</Text><Text style={s.companyValue}>{company?.name || "Your company"}</Text></View><View style={s.companyCheck}><Ionicons name="checkmark" size={13} color={C.green} /></View></View>
    <View style={s.sectionHeading}><Text style={s.sectionTitle}>{translate(preferences.language, "settings")}</Text></View>
    <View style={s.preferencesCard}>
      <PreferenceGroup label={translate(preferences.language, "theme")} values={[
        { value: "system", label: translate(preferences.language, "system") },
        { value: "light", label: translate(preferences.language, "light") },
        { value: "dark", label: translate(preferences.language, "dark") },
      ]} selected={preferences.theme} onSelect={(theme) => onPreferencesChange({ ...preferences, theme: theme as AppPreferences["theme"] })} />
      <PreferenceGroup label={translate(preferences.language, "language")} values={[
        { value: "en", label: translate(preferences.language, "english") },
        { value: "ne", label: translate(preferences.language, "nepali") },
      ]} selected={preferences.language} onSelect={(language) => onPreferencesChange({ ...preferences, language: language as AppPreferences["language"] })} />
      <PreferenceGroup label={translate(preferences.language, "calendar")} values={[
        { value: "BS", label: translate(preferences.language, "bs") },
        { value: "AD", label: translate(preferences.language, "ad") },
      ]} selected={preferences.calendar} onSelect={(calendar) => onPreferencesChange({ ...preferences, calendar: calendar as AppPreferences["calendar"] })} />
      <Pressable accessibilityRole="switch" accessibilityState={{ checked: preferences.devanagariDigits }} style={s.preferenceSwitch} onPress={() => onPreferencesChange({ ...preferences, devanagariDigits: !preferences.devanagariDigits })}>
        <View style={s.preferenceSwitchCopy}><Text style={s.moreTitle}>{translate(preferences.language, "digits")}</Text><Text style={s.moreSubtitle}>{translate(preferences.language, "digitsHint")}</Text></View>
        <Ionicons name={preferences.devanagariDigits ? "checkmark-circle" : "ellipse-outline"} size={21} color={preferences.devanagariDigits ? C.green : C.muted} />
      </Pressable>
    </View>
    {!!(pendingRecords.length || syncedRecords.length) && <>
      <View style={s.sectionHeading}><Text style={s.sectionTitle}>Offline records</Text><Text style={s.caption}>{pendingRecords.length} waiting · {syncedRecords.length} synced</Text></View>
      <View style={s.listCard}>{pendingRecords.map((record, index) => <Pressable key={record.id} onPress={() => onOpenPending(record)} style={[s.invoiceRow, index === pendingRecords.length - 1 && !syncedRecords.length && s.activityLast]}>
        <View style={[s.invoiceIcon, { backgroundColor: record.syncState === "error" ? C.amberSoft : C.blueSoft }]}>{record.kind === "receipt" ? <ReceiptVoucherIcon size={18} color={record.syncState === "error" ? C.amber : C.blue} /> : <Ionicons name="receipt-outline" size={18} color={record.syncState === "error" ? C.amber : C.blue} />}</View>
        <View style={s.invoiceInfo}><Text style={s.activityTitle}>{record.localNumber}</Text><Text style={s.activitySubtitle}>{record.kind === "sales" ? "Sales proforma" : record.kind === "receipt" ? "Receipt proforma" : "Payment proforma"} · {record.syncState}</Text>{record.syncError ? <Text style={s.syncErrorText} numberOfLines={2}>{record.syncError}</Text> : null}</View>
        <Ionicons name="chevron-forward" size={15} color={C.muted} />
      </Pressable>)}{syncedRecords.map((record, index) => <View key={record.id} style={[s.invoiceRow, index === syncedRecords.length - 1 && s.activityLast]}>
        <View style={[s.invoiceIcon, { backgroundColor: C.greenSoft }]}><Ionicons name="checkmark-circle-outline" size={18} color={C.green} /></View>
        <View style={s.invoiceInfo}><Text style={s.activityTitle}>{record.localNumber}</Text><Text style={s.activitySubtitle}>{record.kind === "sales" ? "Invoice" : record.kind === "receipt" ? "Receipt" : "Payment"} · synced · {record.invoiceNumber || "Server confirmed"}</Text></View>
      </View>)}</View>
    </>}
    <View style={[s.companyCard,{marginTop:12,marginBottom:12,alignItems:"flex-start"}]}>
      <View style={{flex:1,gap:8}}>
        <Text style={s.companyCaption}>BANK STATEMENT DOCUMENT</Text>
        <TextInput value={statementId} onChangeText={setStatementId} placeholder="Statement ID" placeholderTextColor={C.muted} style={[s.input,{marginTop:4}]} />
        <View style={{flexDirection:"row",gap:8}}>
          <Pressable disabled={uploading} onPress={()=>pickAndUpload("document")} style={s.primaryButtonSmall}><Text style={s.primaryButtonText}>{uploading?"Uploading...":"Choose CSV/XLS/PDF/JPG"}</Text></Pressable>
          <Pressable disabled={uploading} onPress={()=>pickAndUpload("camera")} style={s.secondaryButtonSmall}><Text style={s.secondaryButtonText}>Camera</Text></Pressable>
        </View>
        {!!uploadResult && <Text style={s.activitySubtitle}>{uploadResult}</Text>}
      </View>
    </View>
    <View style={s.moreList}>{options.map((item, i) => <Pressable key={item.title} style={[s.moreRow, i === options.length - 1 && s.activityLast]} onPress={item.action}><View style={s.moreIcon}><Ionicons name={item.icon} size={19} color={C.blue} /></View><View style={s.moreCopy}><Text style={s.moreTitle}>{item.title}</Text><Text style={s.moreSubtitle}>{item.detail}</Text></View><Ionicons name="chevron-forward" size={16} color="#A4AEBD" /></Pressable>)}</View>
    <View style={[s.moreList, { marginTop: 12 }]}><Pressable style={s.moreRow} onPress={onToggleBiometric}>
      <View style={s.moreIcon}><Ionicons name="finger-print-outline" size={19} color={C.blue} /></View>
      <View style={s.moreCopy}><Text style={s.moreTitle}>Biometric app lock</Text><Text style={s.moreSubtitle}>{biometricEnabled ? "Unlock required when returning to the app" : "Protect this device with Face ID or biometrics"}</Text></View>
      <Ionicons name={biometricEnabled ? "checkmark-circle" : "ellipse-outline"} size={19} color={biometricEnabled ? C.green : "#A4AEBD"} />
    </Pressable></View>
    <Pressable onPress={onLogout} style={s.signOutButton}><Ionicons name="log-out-outline" size={18} color={C.red} /><Text style={s.signOutText}>Sign out</Text></Pressable>
    <Text style={s.versionLabel}>LEKHALY MOBILE · VERSION 0.1.0</Text>
  </>;
}

const mobileReportingFrameworks = [
  { value: "nfrs", label: "NFRS" },
  { value: "nfrs_sme", label: "NFRS for SMEs" },
  { value: "nas_me", label: "NAS for Micro Entities" },
  { value: "nas_npo", label: "NAS for Not-for-Profit Organizations" }
];

const mobileClassifications = [
  { value: "", label: "Clear override and inherit from group" },
  { value: "current", label: "Current" },
  { value: "current_quick", label: "Current · Include in quick ratio" },
  { value: "non_current", label: "Non-current" }
];

type ClassificationAccount = {
  id: string; code: string; name: string; type: "asset" | "liability"; isGroup: boolean; isActive: boolean;
  balanceSheetClass: string | null; inheritedClassification: string | null; classification: string | null; source: "explicit" | "group" | null;
};

function AccountingSettingsPage({ mode, token, online, canWrite, initialAccountId, onClose }: {
  mode: "framework" | "classification"; token: string; online: boolean; canWrite: boolean;
  initialAccountId: string; onClose: () => void;
}) {
  const frameworkMode = mode === "framework";
  const [framework, setFramework] = useState("");
  const [accounts, setAccounts] = useState<ClassificationAccount[]>([]);
  const [selectedId, setSelectedId] = useState(initialAccountId);
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(25);
  const [draft, setDraft] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const selected = accounts.find((account) => account.id === selectedId);
  const matching = accounts.filter((account) => `${account.code} ${account.name}`.toLowerCase().includes(search.trim().toLowerCase()));
  const value = draft ?? (frameworkMode ? framework : selected?.balanceSheetClass ?? "");
  const choices = frameworkMode ? mobileReportingFrameworks
    : mobileClassifications.filter((option) => selected?.type === "asset" || option.value !== "current_quick");
  const readAccounts = useCallback(() => api<{ accounts: ClassificationAccount[] }>("/accounts/balance-sheet-classifications", {}, token), [token]);

  useEffect(() => {
    if (!online) return;
    let active = true;
    setReady(false);
    setError("");
    const load = async () => {
      try {
        if (frameworkMode) {
          const company = await api<{ reportingFramework: string | null }>("/auth/company", {}, token);
          if (active) setFramework(company.reportingFramework ?? "");
        } else {
          const result = await readAccounts();
          if (active) setAccounts(result.accounts);
        }
        if (active) setReady(true);
      } catch (reason) {
        if (active) setError(apiMessage(reason));
      }
    };
    void load();
    return () => { active = false; };
  }, [frameworkMode, token, online, attempt, readAccounts]);

  const save = async () => {
    if (!online || !canWrite || !ready || saving) return;
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      if (frameworkMode) {
        const result = await api<{ reportingFramework: string }>("/auth/company/reporting-framework", {
          method: "PATCH", body: JSON.stringify({ framework: value })
        }, token);
        setFramework(result.reportingFramework);
      } else if (selected) {
        await api(`/accounts/${encodeURIComponent(selected.id)}`, {
          method: "PUT", body: JSON.stringify({ balanceSheetClass: value || null })
        }, token);
        setAccounts((await readAccounts()).accounts);
      }
      setDraft(null);
      setSaved(true);
    } catch (reason) {
      setError(apiMessage(reason));
    } finally {
      setSaving(false);
    }
  };

  const effective = selected?.classification && mobileClassifications.find((option) => option.value === selected.classification)?.label;
  const source = selected?.source === "group" ? "inherited from a group" : "set directly";

  return <>
    <Pressable accessibilityRole="button" onPress={onClose} disabled={saving} style={s.refreshLink}>
      <Ionicons name="arrow-back" size={16} color={C.blue} /><Text style={s.refreshLinkText}>Back</Text>
    </Pressable>
    <View style={s.pageHeading}>
      <Text style={s.pageTitle}>{frameworkMode ? "Company Accounting Settings" : "Advanced Maturity Overrides"}</Text>
      <Text style={s.pageSubtitle}>{frameworkMode ? "Reporting framework" : "Advanced Balance Sheet maturity overrides"}</Text>
    </View>
    <View style={[s.preferencesCard, { paddingVertical: 12, gap: 8 }]}>
        {!online && <Text style={s.activitySubtitle}>Connect to load and change accounting settings.</Text>}
        {online && !ready && !error && <ActivityIndicator color={C.blue} />}
        {!!error && <><Text accessibilityRole="alert" style={s.errorText}>{error}</Text>
          <Pressable onPress={() => setAttempt((current) => current + 1)} style={s.refreshLink}><Text style={s.refreshLinkText}>Reload settings</Text></Pressable></>}
        {ready && online && <>
          {!frameworkMode && <>
            <Text style={s.activitySubtitle}>This changes only current, quick-ratio, or non-current presentation. Financial Type and workflow account roles are separate. Use an override only when the group hierarchy does not fit.</Text>
            {selected && <View style={[s.totalPreview, { alignItems: "flex-start", flexDirection: "column", justifyContent: "center" }]}>
              <Text style={s.itemChoiceName}>{selected.code} {selected.name}{selected.isGroup ? " (group)" : ""}</Text>
              <Text style={s.activitySubtitle}>Inherited from group: {selected.inheritedClassification ? mobileClassifications.find((option) => option.value === selected.inheritedClassification)?.label : "Not configured"}</Text>
              <Text style={s.activitySubtitle}>Override on this {selected.isGroup ? "group" : "account"}: {selected.balanceSheetClass ? mobileClassifications.find((option) => option.value === selected.balanceSheetClass)?.label : "None"}</Text>
              <Text style={s.activitySubtitle}>Effective classification: {effective ? `${effective} (${source})` : "Unclassified"}</Text>
            </View>}
          </>}
          {canWrite && (frameworkMode || selected) && <>
            <PreferenceGroup label={frameworkMode ? "Reporting framework" : "Override maturity classification"}
              values={choices} selected={value} onSelect={(next) => { if (!saving) { setDraft(next); setSaved(false); } }} />
            <Pressable accessibilityRole="button" style={[s.primaryWide, (saving || draft === null) && { opacity: 0.5 }]} onPress={() => void save()}
              disabled={saving || draft === null}><Text style={s.primaryWideText}>{saving ? "Saving…" : frameworkMode ? "Save framework" : "Save override"}</Text></Pressable>
          </>}
          {frameworkMode && !canWrite && <Text style={s.activitySubtitle}>{mobileReportingFrameworks.find((option) => option.value === framework)?.label ?? "Not configured"}</Text>}
          {saved && <Text accessibilityLiveRegion="polite" style={s.activitySubtitle}>{frameworkMode ? "Reporting framework saved." : "Maturity override saved."}</Text>}
          {!frameworkMode && <>
            <TextInput accessibilityLabel="Search accounts and groups" value={search} editable={!saving}
              onChangeText={(next) => { setSearch(next); setLimit(25); }} placeholder="Search by code or name" placeholderTextColor={C.muted} style={s.searchInput} />
            {matching.slice(0, limit).map((account) => <Pressable key={account.id} accessibilityRole="button"
              accessibilityState={{ selected: account.id === selectedId }} disabled={saving} style={s.documentLine}
              onPress={() => { setSelectedId(account.id); setDraft(null); setSaved(false); }}>
              <Text style={[s.itemChoiceName, { flex: 1 }]}>{account.code} {account.name}{account.isGroup ? " (group)" : ""}{!account.isActive ? " (inactive)" : ""}</Text>
              {account.id === selectedId && <Ionicons name="checkmark" size={18} color={C.blue} />}
            </Pressable>)}
            {!matching.length && <Text style={s.activitySubtitle}>No matching asset or liability accounts.</Text>}
            {matching.length > limit && <Pressable onPress={() => setLimit((current) => current + 25)} style={s.refreshLink}><Text style={s.refreshLinkText}>Load more accounts</Text></Pressable>}
          </>}
        </>}
    </View>
  </>;
}

function BalanceSheetClassificationNotice({ data, onChartOfAccounts }: {
  data: RecordRow; onChartOfAccounts?: (accountId: string) => void;
}) {
  const count = (data.classification?.unclassifiedAssetAccounts ?? 0) + (data.classification?.unclassifiedLiabilityAccounts ?? 0);
  const exceptions = data.rows?.filter((row: RecordRow) => row.accountId && !row.isGroup && row.type !== "equity" && !row.classification && Number(row.balance) !== 0) ?? [];
  return <>
    <Text style={s.activitySubtitle}>Reporting framework · {data.reportingFramework ?? "Not configured"}</Text>
    {count > 0 && <View style={s.offlineNotice}>
      <Ionicons name="warning-outline" color={C.amber} size={17} />
      <View style={{ flex: 1 }}>
        <Text style={s.offlineNoticeText}>{count} {count === 1 ? "account has" : "accounts have"} a nonzero balance without a maturity classification. Its group hierarchy has no current/non-current classification, so liquidity calculations may be incomplete.</Text>
        {onChartOfAccounts && exceptions.map((row: RecordRow) => <Pressable key={row.accountId} accessibilityRole="link" onPress={() => onChartOfAccounts(row.accountId!)} style={s.documentLine}>
          <Text style={[s.linkText, { flex: 1 }]}>{row.accountCode ? `${row.accountCode} · ` : ""}{row.name}</Text>
          <Text style={s.linkText}>Review override</Text>
        </Pressable>)}
      </View>
    </View>}
  </>;
}

function UnpostedVouchersNotice({ integrity, onOpenVoucher }: {
  integrity?: RecordRow; onOpenVoucher: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const count = integrity?.pendingVoucherCount ?? 0;
  if (!count) return null;
  const vouchers: RecordRow[] = integrity?.pendingVouchers ?? [];
  const label = `${count} unposted ${count === 1 ? "voucher" : "vouchers"} excluded`;

  return <View style={[s.offlineNotice, { flexDirection: "column", alignItems: "stretch" }]}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded((current) => !current)}
      style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Ionicons name="warning-outline" color={C.amber} size={17} />
      <Text style={s.activityTitle}>{label}</Text>
    </Pressable>
    {expanded && <View>
      <Text style={s.activitySubtitle}>Posted balances exclude drafts and vouchers awaiting posting.</Text>
      {vouchers.map((voucher) => <Pressable key={voucher.id} accessibilityRole="button" style={s.documentLine} onPress={() => onOpenVoucher(voucher.id)}>
        <Text style={[s.itemChoiceName, { flex: 1 }]}>{voucher.voucherNumber || voucher.voucherType?.replace(/_/g, " ")} · {voucher.status === "draft" ? "Draft" : "Awaiting posting"}</Text>
        <Ionicons name="chevron-forward" size={15} color={C.muted} />
      </Pressable>)}
    </View>}
  </View>;
}

function PreferenceGroup({ label, values, selected, onSelect }: {
  label: string; values: { value: string; label: string }[]; selected: string; onSelect: (value: string) => void;
}) {
  return <View style={s.preferenceGroup}>
    <Text style={s.companyCaption}>{label}</Text>
    <View style={s.preferenceChoices}>{values.map((option) => <Pressable key={option.value}
      accessibilityRole="button" accessibilityState={{ selected: selected === option.value }}
      onPress={() => onSelect(option.value)} style={[s.preferenceChoice, selected === option.value && s.preferenceChoiceActive]}>
      <Text style={[s.preferenceChoiceText, selected === option.value && s.preferenceChoiceTextActive]}>{option.label}</Text>
    </Pressable>)}</View>
  </View>;
}

function NavigationDrawer({ visible, tab, company, profile, online, pending, onClose, onNavigate, onReports, onParties, onAlerts, onLogout }: {
  visible: boolean; tab: Tab; company: RecordRow | null; profile: RecordRow | null; online: boolean; pending: number;
  onClose: () => void; onNavigate: (tab: Tab) => void; onReports: () => void; onParties: () => void; onAlerts: () => void; onLogout: () => void;
}) {
  const tools: { title: string; icon: keyof typeof Ionicons.glyphMap; action: () => void }[] = [
    { title: "Reports", icon: "bar-chart-outline", action: onReports },
    { title: "Customers & suppliers", icon: "people-outline", action: onParties },
    { title: "Alerts", icon: "notifications-outline", action: onAlerts }
  ];
  return <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
    <View style={s.drawerOverlay}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close navigation" style={s.drawerBackdrop} onPress={onClose} />
      <SafeAreaView style={s.drawerPanel}>
        <View style={s.drawerHeader}>
          <View style={s.drawerBrand}>
            <View style={s.drawerLogo}><Ionicons name="receipt-outline" size={21} color={C.white} /></View>
            <View style={s.drawerBrandCopy}><Text style={s.drawerBrandName}>Lekhaly</Text><Text style={s.drawerBrandSubtitle}>Accounting workspace</Text></View>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Close navigation" onPress={onClose} style={s.closeButton}><Ionicons name="close" size={19} color={C.muted} /></Pressable>
        </View>
        <View style={s.drawerCompany}>
          <View style={s.drawerCompanyIcon}><Ionicons name="business-outline" size={17} color={C.blue} /></View>
          <View style={s.drawerCompanyCopy}><Text style={s.drawerCompanyLabel}>CURRENT COMPANY</Text><Text numberOfLines={1} style={s.drawerCompanyName}>{company?.name || "Your business"}</Text></View>
        </View>
        <View style={s.drawerConnection}>
          <View style={[s.connectionDot, { backgroundColor: online ? C.green : C.amber }]} />
          <Text style={s.drawerConnectionText}>{online ? "Online" : "Offline"}</Text>
          {pending > 0 && <Text style={s.drawerPending}>{pending} pending</Text>}
        </View>
        <ScrollView style={s.drawerNavigation} showsVerticalScrollIndicator={false}>
          <Text style={s.drawerSectionLabel}>WORKSPACE</Text>
          {TABS.map(({ name, icon }) => {
            const active = name === tab;
            return <Pressable key={name} onPress={() => onNavigate(name)} style={[s.drawerNavRow, active && s.drawerNavRowActive]}>
              <Ionicons name={icon} size={19} color={active ? C.blue : C.muted} />
              <Text style={[s.drawerNavText, active && s.drawerNavTextActive]}>{name === "Sales" ? "Transactions" : name === "Stock" ? "Inventory" : name}</Text>
              {active && <View style={s.drawerActiveMark} />}
            </Pressable>;
          })}
          <Text style={[s.drawerSectionLabel, { marginTop: 19 }]}>TOOLS</Text>
          {tools.map((tool) => <Pressable key={tool.title} onPress={tool.action} style={s.drawerNavRow}>
            <Ionicons name={tool.icon} size={19} color={C.muted} />
            <Text style={s.drawerNavText}>{tool.title}</Text>
            {tool.title === "Alerts" && <Ionicons name="chevron-forward" size={15} color="#A4AEBD" />}
          </Pressable>)}
        </ScrollView>
        <View style={s.drawerFooter}>
          <View style={s.drawerProfile}>
            <View style={s.drawerAvatar}><Text style={s.drawerAvatarText}>{String(profile?.name || "L").split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase()}</Text></View>
            <View style={s.drawerProfileCopy}><Text numberOfLines={1} style={s.drawerProfileName}>{profile?.name || "Your profile"}</Text><Text numberOfLines={1} style={s.drawerProfileEmail}>{profile?.email || "Signed in to Lekhaly"}</Text></View>
          </View>
          <Pressable onPress={onLogout} style={s.drawerSignOut}><Ionicons name="log-out-outline" size={18} color={C.red} /><Text style={s.drawerSignOutText}>Sign out</Text></Pressable>
        </View>
      </SafeAreaView>
    </View>
  </Modal>;
}

function DeviceLockScreen({ message, onUnlock, onSignOut }: { message: string; onUnlock: () => void; onSignOut: () => void }) {
  return <SafeAreaView style={s.lockScreen}><StatusBar style={appliedColorScheme === "dark" ? "light" : "dark"} /><View style={s.logoMarkLarge}><Ionicons name="receipt-outline" size={27} color={C.white} /></View>
    <Text style={s.signInTitle}>Lekhaly is locked</Text><Text style={s.signInCopy}>Verify your identity to view business information.</Text>
    {!!message && <Text style={s.errorText}>{message}</Text>}<PrimaryButton label="Unlock with biometrics" onPress={onUnlock} />
    <Pressable onPress={onSignOut} style={s.signOutButton}><Ionicons name="log-out-outline" size={18} color={C.red} /><Text style={s.signOutText}>Sign out instead</Text></Pressable>
  </SafeAreaView>;
}

function PartyDirectorySheet({ parties, accounts, online, canCreate, onCreate, onLedger, onClose, onSelect }: {
  parties: RecordRow[]; accounts: RecordRow[]; online: boolean; canCreate: boolean;
  onCreate: (payload: {
    id?: string;
    type: "customer" | "supplier" | "both";
    name: string;
    phone?: string;
    email?: string;
    address?: string;
    panNumber?: string;
    vatNumber?: string;
    creditDays?: number;
    creditLimit?: number;
    receivableAccountId?: string;
    payableAccountId?: string;
  }) => Promise<RecordRow[]>;
  onLedger: (party: RecordRow) => void; onClose: () => void; onSelect: (party: RecordRow) => void;
}) {
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [kind, setKind] = useState<"customer" | "supplier" | "both">("customer");
  const [name, setName] = useState(""); const [phone, setPhone] = useState(""); const [email, setEmail] = useState(""); const [address, setAddress] = useState("");
  const [panNumber, setPanNumber] = useState(""); const [vatNumber, setVatNumber] = useState("");
  const [creditDays, setCreditDays] = useState(""); const [creditLimit, setCreditLimit] = useState("");
  const [receivableAccountId, setReceivableAccountId] = useState(""); const [payableAccountId, setPayableAccountId] = useState("");
  const [saving, setSaving] = useState(false);
  const [createdDuplicateWarnings, setCreatedDuplicateWarnings] = useState<RecordRow[] | null>(null);
  const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
  const duplicateMatches = useMemo(() => {
    const normalizedName = normalize(name.trim());
    const normalizedPan = normalize(panNumber);
    const normalizedVat = normalize(vatNumber);
    if (!normalizedName && !normalizedPan && !normalizedVat) return [] as RecordRow[];
    return parties.filter((party) => {
      if (party.id === editingId) return false;
      const reasons = [
        normalizedName && normalize(party.name || "") === normalizedName,
        normalizedPan && normalize(party.panNumber || party.pan || "") === normalizedPan,
        normalizedVat && normalize(party.vatNumber || "") === normalizedVat,
      ];
      return reasons.some(Boolean);
    }).slice(0, 5);
  }, [name, panNumber, vatNumber, parties, editingId]);
  const receivableAccounts = accounts.filter((account) => account.controlPurpose === "trade_receivable" && account.isPostable !== false);
  const payableAccounts = accounts.filter((account) => account.controlPurpose === "trade_payable" && account.isPostable !== false);
  const resetForm = () => {
    setCreating(false); setEditingId(""); setKind("customer"); setName(""); setPhone(""); setEmail(""); setAddress("");
    setPanNumber(""); setVatNumber(""); setCreditDays(""); setCreditLimit(""); setReceivableAccountId(""); setPayableAccountId("");
    setCreatedDuplicateWarnings(null);
  };
  const editParty = (party: RecordRow) => {
    setCreating(true); setEditingId(party.id); setKind(party.type || "customer");
    setName(party.name || ""); setPhone(party.phone || party.mobile || ""); setEmail(party.email || "");
    setAddress(party.address || ""); setPanNumber(party.panNumber || party.pan || "");
    setVatNumber(party.vatNumber || ""); setCreditDays(party.creditDays != null ? String(party.creditDays) : "");
    setCreditLimit(party.creditLimit != null ? String(party.creditLimit) : "");
    setReceivableAccountId(party.receivableAccountId || "");
    setPayableAccountId(party.payableAccountId || "");
  };
  const filtered = parties.filter((party) => `${party.name} ${party.email || ""} ${party.phone || ""}`
    .toLowerCase().includes(query.trim().toLowerCase()));
  return <Modal transparent visible animationType="slide" onRequestClose={onClose}>
    <View style={s.formModal}><View style={s.detailsSheet}><View style={s.sheetHandle} />
      <View style={s.sheetHeading}><View><Text style={s.sheetTitle}>Customers & suppliers</Text><Text style={s.sheetSubtitle}>Open a party to review activity and balances.</Text></View><Pressable onPress={onClose} style={s.closeButton}><Ionicons name="close" size={19} color={C.muted} /></Pressable></View>
      {!creating && canCreate && <Pressable style={[s.secondaryAction, { marginBottom: 10, minHeight: 44, flex: 0 }]} onPress={() => setCreating(true)} disabled={!online}><Ionicons name="person-add-outline" size={17} color={C.blue} /><Text style={s.secondaryActionText}>Add customer or vendor</Text></Pressable>}
      {creating && <View style={s.preferencesCard}>
        <Text style={s.formSection}>{editingId ? "EDIT PARTY" : "NEW PARTY"}</Text>
        <View style={s.choiceRail}>{(["customer", "supplier", "both"] as const).map((value) => <Pressable key={value} onPress={() => setKind(value)} style={[s.choiceChip, kind === value && s.choiceChipActive]}><Text style={[s.choiceText, kind === value && s.choiceTextActive]}>{value === "customer" ? "Customer" : value === "supplier" ? "Vendor" : "Both"}</Text></Pressable>)}</View>
        <TextInput value={name} onChangeText={setName} style={s.searchInput} placeholder="Name *" placeholderTextColor={C.muted} />
        {(createdDuplicateWarnings ?? duplicateMatches).length > 0 && <View accessibilityRole="alert" style={{ borderWidth: 1, borderColor: C.amber, borderRadius: 10, padding: 10, marginBottom: 8 }}><Text style={[s.fieldLabel, { color: C.amber }]}>{createdDuplicateWarnings ? "SERVER-IDENTIFIED POSSIBLE DUPLICATES" : "POSSIBLE DUPLICATE · ADVISORY"}</Text>{(createdDuplicateWarnings ?? duplicateMatches).map((party) => <Text key={party.id} style={s.activitySubtitle}>{party.name} · {Array.isArray(party.reasons) ? party.reasons.join(", ") : "review the existing party"}</Text>)}{createdDuplicateWarnings && <Text style={s.activitySubtitle}>The party was created; this warning does not block creation or merge records.</Text>}</View>}
        <TextInput value={phone} onChangeText={setPhone} style={s.searchInput} placeholder="Phone" keyboardType="phone-pad" placeholderTextColor={C.muted} />
        <TextInput value={email} onChangeText={setEmail} style={s.searchInput} placeholder="Email" keyboardType="email-address" autoCapitalize="none" placeholderTextColor={C.muted} />
        <TextInput value={address} onChangeText={setAddress} style={s.searchInput} placeholder="Address" placeholderTextColor={C.muted} />
        <TextInput value={panNumber} onChangeText={setPanNumber} style={s.searchInput} placeholder="PAN number" placeholderTextColor={C.muted} />
        <TextInput value={vatNumber} onChangeText={setVatNumber} style={s.searchInput} placeholder="VAT number" placeholderTextColor={C.muted} />
        <TextInput value={creditDays} onChangeText={setCreditDays} style={s.searchInput} placeholder="Credit days" keyboardType="number-pad" placeholderTextColor={C.muted} />
        <TextInput value={creditLimit} onChangeText={setCreditLimit} style={s.searchInput} placeholder="Credit limit" keyboardType="decimal-pad" placeholderTextColor={C.muted} />
        {(kind === "customer" || kind === "both") && <View style={{ marginBottom: 8 }}><Text style={s.fieldLabel}>TRADE RECEIVABLE ACCOUNT</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.choiceRail}>
          <Pressable onPress={() => setReceivableAccountId("")} style={[s.choiceChip, !receivableAccountId && s.choiceChipActive]}><Text style={[s.choiceText, !receivableAccountId && s.choiceTextActive]}>Company default</Text></Pressable>
          {receivableAccounts.map((account) => <Pressable key={account.id} onPress={() => setReceivableAccountId(account.id)} style={[s.choiceChip, receivableAccountId === account.id && s.choiceChipActive]}><Text style={[s.choiceText, receivableAccountId === account.id && s.choiceTextActive]}>{account.code ? `${account.code} ` : ""}{account.name}</Text></Pressable>)}
        </ScrollView></View>}
        {(kind === "supplier" || kind === "both") && <View style={{ marginBottom: 8 }}><Text style={s.fieldLabel}>TRADE PAYABLE ACCOUNT</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.choiceRail}>
          <Pressable onPress={() => setPayableAccountId("")} style={[s.choiceChip, !payableAccountId && s.choiceChipActive]}><Text style={[s.choiceText, !payableAccountId && s.choiceTextActive]}>Company default</Text></Pressable>
          {payableAccounts.map((account) => <Pressable key={account.id} onPress={() => setPayableAccountId(account.id)} style={[s.choiceChip, payableAccountId === account.id && s.choiceChipActive]}><Text style={[s.choiceText, payableAccountId === account.id && s.choiceTextActive]}>{account.code ? `${account.code} ` : ""}{account.name}</Text></Pressable>)}
        </ScrollView></View>}
        <View style={{ flexDirection: "row", gap: 8 }}><Pressable style={[s.secondaryAction, { flex: 1, minHeight: 44 }]} onPress={resetForm}><Text style={s.secondaryActionText}>Cancel</Text></Pressable><Pressable style={[s.primaryWide, { flex: 1, minHeight: 44, marginTop: 0 }]} disabled={saving || (!createdDuplicateWarnings && !name.trim()) || !online} onPress={() => {
          if (createdDuplicateWarnings) { resetForm(); return; }
          setSaving(true);
          void onCreate({
            id: editingId || undefined, type: kind, name: name.trim(), phone: phone.trim() || undefined, email: email.trim() || undefined, address: address.trim() || undefined,
            panNumber: panNumber.trim() || undefined, vatNumber: vatNumber.trim() || undefined,
            creditDays: creditDays.trim() ? Number(creditDays) : undefined, creditLimit: creditLimit.trim() ? Number(creditLimit) : undefined,
            receivableAccountId: receivableAccountId || undefined, payableAccountId: payableAccountId || undefined,
          }).then((warnings) => {
            if (editingId || warnings.length === 0) resetForm();
            else setCreatedDuplicateWarnings(warnings);
          }).catch((error) => Alert.alert(editingId ? "Could not update party" : "Could not add party", apiMessage(error))).finally(() => setSaving(false));
        }}><Text style={s.primaryWideText}>{saving ? "Saving…" : createdDuplicateWarnings ? "Done" : editingId ? "Save changes" : "Save"}</Text></Pressable></View>
      </View>}
      <TextInput value={query} onChangeText={setQuery} style={s.searchInput} placeholder="Search parties" placeholderTextColor="#A7B0BF" />
      <ScrollView showsVerticalScrollIndicator={false}>
        {filtered.length ? filtered.map((party) => <View key={party.id} style={[s.documentLine, { gap: 8 }]}><Pressable onPress={() => onSelect(party)} style={{ flex: 1, flexDirection: "row", alignItems: "center" }}>
          <View style={s.documentLineCopy}><Text style={s.itemChoiceName}>{party.name}</Text><Text style={s.activitySubtitle}>{party.type === "supplier" ? "Supplier" : party.type === "both" ? "Customer & supplier" : "Customer"}</Text></View>
          <Text style={s.activityValue}>{money(Math.abs(Number(party.closingBalance || 0)))}</Text>
        </Pressable>{canCreate && <Pressable accessibilityLabel={`Edit ${party.name}`} onPress={() => editParty(party)} style={s.closeButton}><Ionicons name="create-outline" size={18} color={C.blue} /></Pressable>}<Pressable accessibilityLabel={`Open ${party.name} ledger`} onPress={() => onLedger(party)} style={s.closeButton}><Ionicons name="book-outline" size={18} color={C.blue} /></Pressable></View>) : <Text style={s.emptyFieldHint}>No matching parties. Connect to refresh cached party data.</Text>}
      </ScrollView>
    </View></View>
  </Modal>;
}

function PartyLedgerSheet({ party, data, onClose, onExport }: { party: RecordRow; data: RecordRow | null; onClose: () => void; onExport: () => void }) {
  return <Modal transparent visible animationType="slide" onRequestClose={onClose}><View style={s.formModal}><View style={s.detailsSheet}><View style={s.sheetHandle} />
    <View style={s.sheetHeading}><View><Text style={s.sheetTitle}>{party.name} ledger</Text><Text style={s.sheetSubtitle}>Posted general-ledger entries for this party</Text></View><Pressable onPress={onClose} style={s.closeButton}><Ionicons name="close" size={19} color={C.muted} /></Pressable></View>
    {!data ? <LoadingBlock label="Loading ledger…" /> : <><View style={s.customerBalance}><Text style={s.totalLabel}>OPENING BALANCE</Text><Text style={s.totalAmount}>{money(data.openingBalance)}</Text></View>
      <ScrollView style={{ maxHeight: 400 }} showsVerticalScrollIndicator={false}>{(data.rows || []).length ? data.rows.map((row: RecordRow, index: number) => <View key={`${row.voucherId}-${index}`} style={s.documentLine}><View style={s.documentLineCopy}><Text style={s.itemChoiceName}>{row.ref || row.voucherType || "Ledger entry"}</Text><Text style={s.activitySubtitle}>{String(row.dateBs || row.date || "").slice(0, 10)} · {row.memo || row.partyName || ""}</Text></View><View style={{ alignItems: "flex-end" }}><Text style={s.activityValue}>{money(row.debit)} / {money(row.credit)}</Text><Text style={s.activitySubtitle}>Balance {money(row.balance)}</Text></View></View>) : <EmptyBlock icon="book-outline" title="No ledger entries" copy="No posted activity was found for this party." />}</ScrollView>
      <View style={s.documentLine}><Text style={s.activitySubtitle}>Closing balance</Text><Text style={s.activityValue}>{money(data.balance)}</Text></View>
      <Pressable onPress={onExport} style={[s.primaryWide, { marginTop: 12 }]}><Ionicons name="document-text-outline" size={17} color={C.white} /><Text style={s.primaryWideText}>Export or share PDF</Text></Pressable>
    </>}
  </View></View></Modal>;
}

function CollectionsSheet({ rows, onClose, onOpenParty }: {
  rows: RecordRow[]; onClose: () => void; onOpenParty: (party: RecordRow) => void;
}) {
  return <Modal transparent visible animationType="slide" onRequestClose={onClose}>
    <View style={s.formModal}><View style={s.detailsSheet}><View style={s.sheetHandle} />
      <View style={s.sheetHeading}><View><Text style={s.sheetTitle}>Today's collections</Text><Text style={s.sheetSubtitle}>{rows.length} posted receipts</Text></View><Pressable onPress={onClose} style={s.closeButton}><Ionicons name="close" size={19} color={C.muted} /></Pressable></View>
      <ScrollView showsVerticalScrollIndicator={false}>
        {rows.length ? rows.map((row, index) => {
          const amount = row.amount ?? row.totalDebit ?? row.lines?.reduce((sum: number, line: RecordRow) => sum + Number(line.debit || 0), 0);
          return <Pressable key={row.id || index} onPress={() => row.partyId && onOpenParty({ id: row.partyId, name: row.party?.name || row.partyName || "Customer" })} style={s.documentLine}>
            <View style={s.documentLineCopy}><Text style={s.itemChoiceName}>{row.party?.name || row.partyName || "Customer receipt"}</Text><Text style={s.activitySubtitle}>{row.voucherNumber || "Receipt"} · {String(row.voucherDate || "").slice(0, 10)}</Text></View>
            <Text style={s.activityValue}>{money(amount)}</Text>
          </Pressable>;
        }) : <EmptyBlock icon="cash-outline" title="No receipts yet today" copy="Posted customer receipts will appear here." />}
      </ScrollView>
    </View></View>
  </Modal>;
}

function ReportsSheet({ token, visible, calendar, language, devanagariDigits, palette, online, canExport, canViewInventory, exporting, stepUpRequired, error, updatedAt, initialPartyId, initialReport, parties, accounts, items, warehouses, onClose, onOpenVoucher, onChartOfAccounts, onPreview, onExport }: {
  calendar: AppPreferences["calendar"]; language: AppPreferences["language"]; devanagariDigits: boolean; palette: typeof C;
  token: string; visible: boolean; online: boolean; canExport: boolean; canViewInventory: boolean; exporting: boolean; stepUpRequired: boolean; error: string;
  updatedAt: string | null; initialPartyId: string; initialReport: ReportKind | null; parties: RecordRow[]; accounts: RecordRow[];
  items: RecordRow[]; warehouses: RecordRow[]; onClose: () => void; onOpenVoucher: (id: string) => void;
  onChartOfAccounts?: (accountId: string) => void;
  onPreview: (report: ReportKind, from?: string, to?: string, filters?: ReportFilters) => Promise<RecordRow>;
  onExport: (report: ReportKind, stepUpCode: string, from?: string, to?: string, filters?: ReportFilters, format?: ReportFormat, action?: "export" | "share" | "preview") => void;
}) {
  const [report, setReport] = useState<ReportKind>("profit-loss");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [stepUpCode, setStepUpCode] = useState("");
  const [validationError, setValidationError] = useState("");
  const [rangePreset, setRangePreset] = useState("Custom");
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewData, setPreviewData] = useState<RecordRow | null>(null);
  const previewRequest = useRef(0);
  const [previewError, setPreviewError] = useState("");
  const [previewSearch, setPreviewSearch] = useState("");
  const [reportQuery, setReportQuery] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [previewLimit, setPreviewLimit] = useState(20);
  const [partyId, setPartyId] = useState("");
  const [accountId, setAccountId] = useState("");
  const [itemId, setItemId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [reportSearch, setReportSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"All" | "Favorites" | "Recent" | ReportCategory>("All");
  const [favorites, setFavorites] = useState<ReportKind[]>([]);
  const [recent, setRecent] = useState<ReportKind[]>([]);
  const [fiscalPeriod, setFiscalPeriod] = useState<"current" | "previous">("current");
  const [fiscalSessionId, setFiscalSessionId] = useState("");
  const [voucherTypeFilter, setVoucherTypeFilter] = useState("");
  const [voucherStatusFilter, setVoucherStatusFilter] = useState("");
  const [minimumAmount, setMinimumAmount] = useState("");
  const [maximumAmount, setMaximumAmount] = useState("");
  const [bankSortBy, setBankSortBy] = useState<"" | "narration" | "entry" | "voucher">("");
  const [bankSortDirection, setBankSortDirection] = useState<"asc" | "desc">("asc");
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [tdsBankAccountId, setTdsBankAccountId] = useState("");
  const [tdsReference, setTdsReference] = useState("");
  const [tdsAmounts, setTdsAmounts] = useState<Record<string, string>>({});
  const [tdsActionBusy, setTdsActionBusy] = useState("");
  const [tdsRules, setTdsRules] = useState<RecordRow[]>([]);
  const [tdsRulesOpen, setTdsRulesOpen] = useState(false);
  const [tdsRemittances, setTdsRemittances] = useState<RecordRow[]>([]);
  const [tdsHistoryOpen, setTdsHistoryOpen] = useState(false);
  const [tdsRuleCode, setTdsRuleCode] = useState("");
  const [tdsRuleName, setTdsRuleName] = useState("");
  const [tdsRuleRate, setTdsRuleRate] = useState("");
  const [tdsRuleThreshold, setTdsRuleThreshold] = useState("0");
  const [tdsRuleDirection, setTdsRuleDirection] = useState<"withheld_by_company" | "withheld_from_company" | "">("");
  const [tdsRuleAppliesTo, setTdsRuleAppliesTo] = useState<"payment" | "receipt" | "both" | "">("");
  const [tdsRuleCalculationBase, setTdsRuleCalculationBase] = useState<"net_before_vat" | "gross" | "">("");
  const [tdsRuleLegalReference, setTdsRuleLegalReference] = useState("");
  const [tdsRuleAccountId, setTdsRuleAccountId] = useState("");
  const [tdsRuleEffectiveFrom, setTdsRuleEffectiveFrom] = useState(localIsoDate());

  useEffect(() => {
    void SecureStore.getItemAsync("lekhaly.mobile.report-shortcuts")
      .then((value) => {
        const shortcuts = parseReportShortcuts(value);
        setFavorites(shortcuts.favorites);
        setRecent(shortcuts.recent);
      })
      .catch((failure) => setPreviewError(`Could not load report shortcuts: ${apiMessage(failure)}`));
  }, []);

  const saveShortcuts = (nextFavorites: ReportKind[], nextRecent: ReportKind[]) => {
    setFavorites(nextFavorites);
    setRecent(nextRecent);
    void SecureStore.setItemAsync("lekhaly.mobile.report-shortcuts", JSON.stringify({
      favorites: nextFavorites, recent: nextRecent
    })).catch((failure) => setPreviewError(`Could not save report shortcuts: ${apiMessage(failure)}`));
  };

  const selectReport = (kind: ReportKind) => {
    ++previewRequest.current;
    setReport(kind);
    setPreviewBusy(false);
    setPreviewData(null);
    setPreviewError("");
    setReportQuery("");
    setAppliedSearch("");
    setPreviewSearch("");
    setFrom("");
    setTo(["party-aging", "customer-outstanding", "supplier-outstanding"].includes(kind) ? reportToday() : "");
    setRangePreset(kind === "trading-account" || kind === "bank-book" || ["receipt-register", "payment-register", "contra-register", "journal-register", "reversal-register", "voided-vouchers", "unposted-vouchers"].includes(kind) ? "This fiscal year" : "Custom");
    setPartyId("");
    setAccountId("");
    setItemId("");
    setWarehouseId("");
    setFiscalPeriod("current");
    setFiscalSessionId(""); setVoucherTypeFilter(""); setVoucherStatusFilter(""); setBankSortBy(""); setBankSortDirection("asc");
    setMinimumAmount(""); setMaximumAmount("");
    setCollapsedSections({});
    const nextRecent = [kind, ...recent.filter((entry) => entry !== kind)].slice(0, 8);
    saveShortcuts(favorites, nextRecent);
  };

  const toggleFavorite = (kind: ReportKind) => {
    const next = favorites.includes(kind) ? favorites.filter((entry) => entry !== kind) : [...favorites, kind];
    saveShortcuts(next, recent);
  };

  useEffect(() => { if (initialReport) selectReport(initialReport); }, [initialReport]);
  useEffect(() => { if (initialPartyId) { setReport("ledger"); setPartyId(initialPartyId); } }, [initialPartyId]);
  const currencyCode = previewData?.metadata?.currency || previewData?.currency || "NPR";
  const voucherRegisterReports = ["receipt-register", "payment-register", "contra-register", "journal-register", "reversal-register", "voided-vouchers", "unposted-vouchers"];
  const serverSearch = report === "day-book" || voucherRegisterReports.includes(report) || report === "general-ledger" || report === "cash-book" || report === "bank-book";
  const bankAccountOptions: RecordRow[] = report === "bank-book" && Array.isArray(previewData?.bankAccounts)
    ? previewData.bankAccounts : accounts.filter((account) => account.controlPurpose === "bank");
  const previewRows = useMemo<Array<{
    section: string; name: string; value: string; recordId?: string; reversalOfId?: string; reversalId?: string;
  }>>(() => {
    if (!previewData) return [];
    if (report === "stock-summary") return (previewData.rows || []).map((row: RecordRow) => ({
      section: row.item?.groupName || "Stock",
      name: row.item?.name || row.name || row.item?.sku || row.sku || "Inventory item",
      value: `${Number(row.closingQty ?? 0).toLocaleString()} ${row.item?.unit || row.unit || "units"}`
    }));
    if (report === "stock-valuation") return (previewData.rows || []).map((row: RecordRow) => ({
      section: row.group || "Stock valuation",
      name: `${row.name || "Inventory item"}${row.sku ? ` · ${row.sku}` : ""}`,
      value: `${Number(row.totalQty ?? 0).toLocaleString()} ${row.unit || "units"} · ${reportAmount(row.totalValue, currencyCode)}`
    }));
    if (report === "vat") return (previewData.rows || []).map((row: RecordRow) => ({
      section: `${row.type || "Tax"} · ${String(row.treatment || "unclassified").replace("_", " ")}${row.supplyCategory ? ` · ${row.supplyCategory}` : ""}`,
      name: `${String(row.date || "").slice(0, 10)} ${row.documentNumber || row.voucherNumber || row.voucherId || row.partyName || row.partyId || ""}`.trim(),
      value: `Taxable ${reportAmount(row.taxableAmount, currencyCode)} · VAT ${reportAmount(row.vatAmount, currencyCode)}${row.vatExplanation ? ` · ${row.vatExplanation}` : ""}`
    }));
    if (report === "vat-summary") return [
      { section: "VAT summary", name: "Sales VAT", value: reportAmount(previewData.totalSalesVat, currencyCode) },
      { section: "VAT summary", name: "Purchase VAT", value: reportAmount(previewData.totalPurchaseVat, currencyCode) },
      { section: "VAT summary", name: "Net VAT", value: reportAmount(previewData.netVat, currencyCode) }
    ];
    if (report === "tds-register") return (previewData.rows || []).map((row: RecordRow) => ({
      section: `${row.rule?.code || "TDS"} · ${row.party?.name || "No party"}`,
      name: `${String(row.dateBs || row.date || "").slice(0, 10)} ${row.voucherNumber || row.voucherType || "Voucher"}`,
      value: `Base ${reportAmount(row.base, currencyCode)} · TDS ${reportAmount(row.amount, currencyCode)}`,
      recordId: row.voucherId
    }));
    if (report === "tds-reconciliation") return (previewData.rows || []).map((row: RecordRow) => ({
      section: row.account?.code || "TDS account",
      name: row.account?.name || "Mapped account",
      value: `Register ${reportAmount(row.registerMovement, currencyCode)} · Ledger ${reportAmount(row.ledgerMovement, currencyCode)} · Difference ${reportAmount(row.difference, currencyCode)}`
    }));
    if (report === "cash-flow") return (previewData.rows || []).map((row: RecordRow) => ({
      section: [row.accountingDate, row.exception].filter(Boolean).join(" · "),
      name: row.voucherNumber || "Voucher",
      value: reportAmount(row.netCash, currencyCode),
      recordId: row.voucherId
    }));
    if (report === "trading-account") {
      const labels = {
        grossSales: "Gross sales", salesReturns: "Less: Sales returns",
        salesAdjustments: "Less: Sales discounts and adjustments",
        netSales: "Net sales", costOfSales: "Cost of sales", grossProfit: "Gross profit", grossMarginPercent: "Gross margin"
      } as const;
      const periods = [{ section: "Current period", data: previewData }];
      if (previewData.comparison) periods.push({ section: "Comparison period", data: previewData.comparison });
      const detailRows = (rows: RecordRow[] = [], period = "Current period") => rows.map((row) => ({
        section: `${period} · ${labels[row.group as keyof typeof labels] || "Trading activity"}`,
        name: `${row.accountCode} ${row.name}`,
        value: reportAmount(row.amount, currencyCode)
      }));
      return [
        ...periods.flatMap(({ section, data }) => Object.entries(labels).map(([key, name]) => ({
          section, name, value: key === "grossMarginPercent"
            ? data.totals[key] === null ? "—" : `${data.totals[key]}%`
            : reportAmount(data.totals[key], currencyCode)
        }))),
        ...detailRows(previewData.rows),
        ...detailRows(previewData.comparison?.rows, "Comparative period")
      ];
    }
    if (report === "trial-balance") return (previewData.rows || []).map((row: RecordRow) => {
      const amounts = row.isGroup ? row.subtotal : row;
      return {
        section: row.isGroup ? "Group subtotal" : "Account",
        name: `${row.accountCode || ""} ${row.accountName || ""}`.trim(),
        value: `Opening D ${reportAmount(amounts.openingDebit, currencyCode)} · C ${reportAmount(amounts.openingCredit, currencyCode)}\nMovement D ${reportAmount(amounts.movementDebit, currencyCode)} · C ${reportAmount(amounts.movementCredit, currencyCode)}\nClosing D ${reportAmount(amounts.closingDebit, currencyCode)} · C ${reportAmount(amounts.closingCredit, currencyCode)}`
      };
    });
    if (report === "profit-loss") return profitLossPreviewRows(previewData);
    if (report === "customer-outstanding" || report === "supplier-outstanding" || report === "party-aging") return selectOutstandingRows(previewData.rows || [], report).flatMap((row: RecordRow) => {
      const buckets = [
        ["Current", "current"],
        ["1-30", "1_30"],
        ["31-60", "31_60"],
        ["61-90", "61_90"],
        ["Over 90", "over_90"],
        ["Undated", "undated"],
      ] as const;
      const sides = report === "customer-outstanding" ? ["receivable"] as const
        : report === "supplier-outstanding" ? ["payable"] as const
          : ["receivable", "payable"] as const;
      return [
        ...sides.flatMap((side) =>
          buckets.map(([label, key]) => ({
            section: `${row.partyName || "Party"} · ${side === "receivable" ? "Receivable" : "Payable"}`,
            name: label,
            value: reportAmount(row[side]?.totals?.[key], currencyCode)
          }))
        ),
        ...sides.flatMap((side) => [
          { section: `${row.partyName || "Party"} · ${side}`, name: "Unaged opening", value: reportAmount(row[side]?.unagedOpeningBalance, currencyCode) },
          { section: `${row.partyName || "Party"} · ${side}`, name: "Gross outstanding", value: reportAmount(row[side]?.grossOutstanding ?? row[side]?.controlBalance, currencyCode) },
          { section: `${row.partyName || "Party"} · ${side}`, name: "Overdue", value: reportAmount(row[side]?.overdue, currencyCode) },
          { section: `${row.partyName || "Party"} · ${side}`, name: "Unapplied credits", value: reportAmount(row[side]?.unappliedCreditTotal, currencyCode) },
          { section: `${row.partyName || "Party"} · ${side}`,
            name: side === "receivable" ? "Customer advances" : "Supplier advances",
            value: reportAmount(side === "receivable" ? row.customerAdvanceBalance : row.supplierAdvanceBalance, currencyCode) }
        ])
      ];
    });
    if (report === "day-book" || voucherRegisterReports.includes(report)) return [
      ...(previewData.totals ? [
        { section: reportTitle(report), name: "Debit", value: reportAmount(previewData.totals.debit, currencyCode) },
        { section: reportTitle(report), name: "Credit", value: reportAmount(previewData.totals.credit, currencyCode) }
      ] : []),
      ...(previewData.rows || []).map((row: RecordRow) => ({
        section: `${row.accountingDate || ""} · ${row.voucherType || "Voucher"} · ${row.status || ""}`.trim(),
        name: `${row.voucherNumber || "Voucher"}${row.partyName ? ` · ${row.partyName}` : ""}`,
        value: `D ${reportAmount(row.debit, currencyCode)} · C ${reportAmount(row.credit, currencyCode)}`,
        recordId: row.id, reversalOfId: row.reversalOfVoucherId, reversalId: row.reversalVoucherId
      }))
    ];
    if (report === "general-ledger" || report === "cash-book" || report === "bank-book") {
      const reportTitle = report === "general-ledger" ? "General Ledger" : report === "cash-book" ? "Cash Book" : "Bank Book";
      if (report === "bank-book" && Array.isArray(previewData.accountSummaries)) return previewData.accountSummaries.flatMap((account: RecordRow) => [
        { section: `${account.code} · ${account.name}`, name: `Opening · ${reportAmount(account.openingBalance, currencyCode)}`, value: `Debit ${reportAmount(account.debit, currencyCode)} · Credit ${reportAmount(account.credit, currencyCode)}` },
        ...(previewData.rows || []).filter((row: RecordRow) => row.account?.id === account.id).map((row: RecordRow) => ({
          section: `${account.code} · ${account.name}`,
          name: `${row.source?.accountingDate || ""} · ${row.source?.voucherNumber || "Voucher"}${row.party?.name ? ` · ${row.party.name}` : ""}`,
          value: `D ${reportAmount(row.debit, currencyCode)} · C ${reportAmount(row.credit, currencyCode)} · Balance ${reportAmount(row.runningBalance, currencyCode)}`,
          recordId: row.source?.id, reversalOfId: row.source?.reversalOfVoucherId, reversalId: row.source?.reversalVoucherId
        })),
        { section: `${account.code} · ${account.name}`, name: `Closing · ${reportAmount(account.closingBalance, currencyCode)}`, value: "" }
      ]);
      return [
        { section: reportTitle, name: "Opening balance", value: reportAmount(previewData.totals?.openingBalance, currencyCode) },
        { section: reportTitle, name: "Debit", value: reportAmount(previewData.totals?.debit, currencyCode) },
        { section: reportTitle, name: "Credit", value: reportAmount(previewData.totals?.credit, currencyCode) },
        ...(previewData.rows || []).map((row: RecordRow) => ({
          section: `${row.source?.accountingDate || ""} · ${row.source?.voucherType || "Voucher"} · ${row.source?.status || ""}`.trim(),
          name: `${row.source?.voucherNumber || "Voucher"}${row.party?.name ? ` · ${row.party.name}` : ""}${row.account?.name ? ` · ${row.account.code || ""} ${row.account.name}` : ""}`.trim(),
          value: `D ${reportAmount(row.debit, currencyCode)} · C ${reportAmount(row.credit, currencyCode)} · Balance ${reportAmount(row.runningBalance, currencyCode)}`,
          recordId: row.source?.id, reversalOfId: row.source?.reversalOfVoucherId,
          reversalId: row.source?.reversalVoucherId
        })),
        { section: reportTitle, name: "Closing balance", value: reportAmount(previewData.totals?.closingBalance, currencyCode) }
      ];
    }
    if (report === "sales-register" || report === "sales-return-register") return (previewData.rows || []).map((row: RecordRow) => ({
      section: `${row.accountingDate || ""} · ${row.kind || ""} · ${row.status || ""}`.trim(),
      name: `${row.voucherNumber || row.invoiceNumber || "Sales document"}${row.party?.name ? ` · ${row.party.name}` : ""}`,
      value: `Net ${reportAmount(row.netSales, row.currency || currencyCode)} · VAT ${reportAmount(row.tax, row.currency || currencyCode)} · Total ${reportAmount(row.billed, row.currency || currencyCode)}`,
      recordId: row.voucherId
    }));
    if (report === "purchase-register" || report === "purchase-return-register") return (previewData.rows || []).map((row: RecordRow) => ({
      section: `${row.accountingDate || ""} · ${row.kind || ""} · ${row.status || ""}`.trim(),
      name: `${row.voucherNumber || row.vendorInvoiceNo || "Purchase document"}${row.party?.name ? ` · ${row.party.name}` : ""}`,
      value: `Purchase cost ${reportAmount(row.purchases, currencyCode)} · VAT recoverable ${reportAmount(row.recoverableVat, currencyCode)} · VAT non-recoverable ${reportAmount(row.nonRecoverableVat, currencyCode)} · Document total ${reportAmount(row.documentTotal, currencyCode)}`,
      recordId: row.voucherId
    }));
    if (report === "sales-order-register" || report === "purchase-order-register") return [
      ...(previewData.totals ? [{ section: reportTitle(report), name: "Order totals", value: `${Number(previewData.totals.orders || 0).toLocaleString()} orders · ${reportAmount(previewData.totals.orderValue, currencyCode)}` }] : []),
      ...(previewData.rows || []).map((row: RecordRow) => ({
        section: `${row.date || ""} · ${row.status || ""}`.trim(),
        name: `${row.orderNumber || "Order"}${row.party?.name ? ` · ${row.party.name}` : ""}`,
        value: `Total ${reportAmount(row.total, currencyCode)} · ${row.items?.map((item: RecordRow) => `${item.name}: ${item.fulfilled}/${item.ordered}${item.unit ? ` ${item.unit}` : ""}`).join(" · ") || "No item details"}`,
        recordId: row.id
      }))
    ];
    if (report === "stock-ledger") return (previewData.rows || []).map((row: RecordRow) => ({
      section: `${row.accountingDate || ""} · ${row.sourceDocumentType || "Movement"} · ${row.warehouse?.name || "All warehouses"}`,
      name: `${row.item?.name || "Inventory item"}${row.item?.sku ? ` · ${row.item.sku}` : ""}`,
      value: `In ${Number(row.qtyIn || 0).toLocaleString()} · Out ${Number(row.qtyOut || 0).toLocaleString()} · Recorded amount ${reportAmount(row.amount, currencyCode)}`,
      recordId: undefined
    }));
    if (report === "ledger") return [
      { section: "Opening balance", name: "Opening balance", value: reportAmount(previewData.openingBalance, currencyCode) },
      ...(previewData.rows || []).map((row: RecordRow) => ({ section: row.ref || "Ledger entry", name: `${row.date ? new Date(row.date).toLocaleDateString() : ""} ${row.partyName || ""} ${row.memo || ""}`.trim(), value: `D ${reportAmount(row.debit, currencyCode)} · C ${reportAmount(row.credit, currencyCode)} · Balance ${reportAmount(row.balance, currencyCode)}`, recordId: row.voucherId })),
      { section: "Closing balance", name: "Closing balance", value: reportAmount(previewData.balance, currencyCode) }
    ];
    const sectionNames: Record<string, string> = { assets: "Assets", liabilities: "Liabilities", equity: "Equity" };
    return (previewData.rows || []).map((row: RecordRow) => ({
      section: sectionNames[row.section] || "Balance sheet",
      name: [row.accountCode, row.name].filter(Boolean).join(" "),
      value: money(row.isGroup ? row.subtotal : row.balance)
    }));
  }, [currencyCode, previewData, report]);
  const filteredPreviewRows = serverSearch ? previewRows : previewRows.filter((row) =>
    `${row.section} ${row.name}`.toLowerCase().includes(previewSearch.toLowerCase()));
  const previewSections = filteredPreviewRows.reduce<Array<{ title: string; rows: typeof filteredPreviewRows }>>((sections, row) => {
    const title = row.section || "Report details";
    const existing = sections.find((section) => section.title === title);
    if (existing) existing.rows.push(row);
    else sections.push({ title, rows: [row] });
    return sections;
  }, []);
  const reportOptions = reportDefinitions;
  const categoryOptions: Array<"All" | "Favorites" | "Recent" | ReportCategory> = [
    "All", "Favorites", "Recent", "Financial statements", "Accounting books",
    "Sales reports", "Purchase reports", "Voucher registers", "Transaction registers", "Party reports", "Inventory reports", "Tax reports", "Additional reports"
  ];
  const visibleReportOptions = reportOptions.filter((option) =>
    (categoryFilter === "All" || (categoryFilter === "Favorites" ? favorites.includes(option.key)
      : categoryFilter === "Recent" ? recent.includes(option.key) : option.category === categoryFilter)) &&
    reportSearchMatches(option.title, option.detail, reportSearch)
  ).sort((left, right) => categoryFilter === "Recent"
    ? recent.indexOf(left.key) - recent.indexOf(right.key)
    : left.title.localeCompare(right.title));
  const inventoryReport = report === "stock-valuation";
  const pointInTimeReport = ["party-aging", "customer-outstanding", "supplier-outstanding", "balance-sheet"].includes(report);
  const canPreviewSelected = !inventoryReport || canViewInventory;
  const exportFormats = supportedReportFormats(report, calendar);
  const canExportSelected = canExport && exportFormats.length > 0;
  const canChooseParty = ["ledger", "general-ledger", "cash-book", "bank-book", "sales-register", "sales-return-register", "purchase-register", "purchase-return-register", "sales-order-register", "purchase-order-register", ...voucherRegisterReports].includes(report);
  const canChooseAccount = ["ledger", "general-ledger", "cash-book", "bank-book"].includes(report);
  const canChooseItem = ["stock-summary", "stock-ledger"].includes(report);
  const canChooseStockScope = ["stock-summary", "stock-ledger", "stock-valuation"].includes(report);
  const summaryCards: Array<{ label: string; value: string }> = [];
  if (previewData) {
    if (report === "trading-account") {
      for (const [key, label] of [["netSales", "Net sales"], ["costOfSales", "Cost of sales"], ["grossProfit", "Gross profit"]] as const) {
        summaryCards.push({ label, value: reportAmount(previewData.totals?.[key], currencyCode) });
      }
    } else if (report === "profit-loss") {
      for (const [key, label] of [["totalRevenue", "Revenue"], ["grossProfit", "Gross profit"], ["operatingProfit", "Operating profit"], ["netProfit", "Net profit"]] as const) {
        if (previewData[key] !== undefined) summaryCards.push({ label, value: reportAmount(previewData[key], currencyCode) });
      }
    } else if (report === "balance-sheet") {
      for (const [key, label] of [["assets", "Assets"], ["liabilities", "Liabilities"], ["equityIncludingProfit", "Equity"], ["balanceDifference", "Difference"]] as const) {
        summaryCards.push({ label, value: reportAmount(previewData.totals?.[key], currencyCode) });
      }
    } else if (report === "trial-balance") {
      for (const [key, label] of [["closingDebit", "Closing debit"], ["closingCredit", "Closing credit"]] as const) {
        const totalKey = key === "closingDebit" ? "closingDebit" : "closingCredit";
        summaryCards.push({ label, value: reportAmount(previewData.totals?.[totalKey], currencyCode) });
      }
      summaryCards.push({ label: "Reconciled", value: previewData.balanced ? "Yes" : "No" });
    } else if (report === "cash-flow") {
      summaryCards.push(
        { label: "Opening cash", value: reportAmount(previewData.openingCash, currencyCode) },
        { label: "Net movement", value: reportAmount(previewData.netMovement, currencyCode) },
        { label: "Closing cash", value: reportAmount(previewData.closingCash, currencyCode) },
        { label: "Reconciliation difference", value: reportAmount(previewData.reconciliationDifference, currencyCode) }
      );
    } else if (report === "general-ledger" || report === "cash-book" || report === "bank-book") {
      for (const [key, label] of [["openingBalance", "Opening"], ["debit", "Period debit"], ["credit", "Period credit"], ["closingBalance", "Closing"]] as const) {
        summaryCards.push({ label, value: reportAmount(previewData.totals?.[key], currencyCode) });
      }
      if (previewData.matchedTotals) {
        summaryCards.push(
          { label: "Matched debit", value: reportAmount(previewData.matchedTotals.debit, currencyCode) },
          { label: "Matched credit", value: reportAmount(previewData.matchedTotals.credit, currencyCode) }
        );
      }
    } else if (report === "day-book" || voucherRegisterReports.includes(report)) {
      if (previewData.totals) summaryCards.push(
        { label: "Debit", value: reportAmount(previewData.totals.debit, currencyCode) },
        { label: "Credit", value: reportAmount(previewData.totals.credit, currencyCode) }
      );
    } else if (report === "sales-register" || report === "sales-return-register") {
      for (const currencyTotals of previewData.totalsByCurrency || []) {
        summaryCards.push(
          { label: `Net sales · ${currencyTotals.currency}`, value: reportAmount(currencyTotals.netSales, currencyTotals.currency) },
          { label: `VAT · ${currencyTotals.currency}`, value: reportAmount(currencyTotals.tax, currencyTotals.currency) },
          { label: `Gross profit · ${currencyTotals.currency}`, value: currencyTotals.grossProfit == null ? "Unavailable from source data" : reportAmount(currencyTotals.grossProfit, currencyTotals.currency) }
        );
      }
    } else if (report === "purchase-register" || report === "purchase-return-register") {
      for (const [key, label] of [["purchases", "Purchases"], ["returns", "Returns"], ["recoverableVat", "Recoverable VAT"], ["nonRecoverableVat", "Non-recoverable VAT"], ["netItemCost", "Net item cost"]] as const) {
        summaryCards.push({ label, value: reportAmount(previewData.totals?.[key], currencyCode) });
      }
    } else if (report === "customer-outstanding" || report === "supplier-outstanding" || report === "party-aging") {
      if (report !== "supplier-outstanding") summaryCards.push({ label: "Gross receivables", value: reportAmount(previewData.receivable?.grossOutstanding, currencyCode) });
      if (report !== "customer-outstanding") summaryCards.push({ label: "Gross payables", value: reportAmount(previewData.payable?.grossOutstanding, currencyCode) });
      summaryCards.push(
        { label: "Customer advances", value: reportAmount(previewData.advances?.customer, currencyCode) },
        { label: "Supplier advances", value: reportAmount(previewData.advances?.supplier, currencyCode) }
      );
    } else if (report === "vat-summary") {
      summaryCards.push(
        { label: "Sales VAT", value: reportAmount(previewData.totalSalesVat, currencyCode) },
        { label: "Purchase VAT", value: reportAmount(previewData.totalPurchaseVat, currencyCode) },
        { label: "Net VAT", value: reportAmount(previewData.netVat, currencyCode) }
      );
    } else if (report === "tds-register") {
      const rows = Array.isArray(previewData.rows) ? previewData.rows : [];
      const total = rows.reduce((sum: number, row: RecordRow) => sum + Number(row.amount ?? 0), 0);
      summaryCards.push(
        { label: "Withholding entries", value: String(rows.length) },
        { label: "TDS recorded", value: reportAmount(total, currencyCode) }
      );
    } else if (report === "tds-reconciliation") {
      summaryCards.push({ label: "Reconciliation", value: previewData.reconciled ? "Matched" : "Review differences" });
    } else if (report === "stock-summary" && previewData.totals) {
      summaryCards.push(
        { label: "Closing quantity", value: String(previewData.totals.closingQty ?? 0) },
        { label: "Quantity in", value: String(previewData.totals.qtyIn ?? 0) },
        { label: "Quantity out", value: String(previewData.totals.qtyOut ?? 0) }
      );
    } else if (report === "stock-valuation" && previewData.totals) {
      summaryCards.push(
        { label: "Opening value", value: reportAmount(previewData.totals.openingValue, currencyCode) },
        { label: "Closing quantity", value: String(previewData.totals.closingQty ?? 0) },
        { label: "Closing value", value: reportAmount(previewData.totals.closingValue, currencyCode) }
      );
    } else if (report === "stock-ledger" && previewData.totals) {
      summaryCards.push(
        { label: "Quantity in", value: String(previewData.totals.qtyIn) },
        { label: "Quantity out", value: String(previewData.totals.qtyOut) }
      );
    }
  }
  const setRangePresetDates = (preset: string) => {
    setRangePreset(preset);
    setPreviewData(null);
    const dateString = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const today = new Date();
    let start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    let end = new Date(start);
    if (preset === "This week") start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    else if (preset === "This month") start = new Date(today.getFullYear(), today.getMonth(), 1);
    else if (preset === "Last month") { start = new Date(today.getFullYear(), today.getMonth() - 1, 1); end = new Date(today.getFullYear(), today.getMonth(), 0); }
    else if (preset === "This quarter") start = new Date(today.getFullYear(), Math.floor(today.getMonth() / 3) * 3, 1);
    else if (preset === "This fiscal year") {
      if (report === "trading-account") setFiscalPeriod("current");
      setFrom(""); setTo(""); return;
    }
    setFrom(dateString(start)); setTo(dateString(end));
  };
  const submit = (format: ReportFormat, action: "export" | "share" | "preview" = "export") => {
    const validDate = (value: string) => {
      if (!value) return true;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
      const date = new Date(`${value}T00:00:00.000Z`);
      return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
    };
    if (!validDate(from) || !validDate(to)) {
      setValidationError("Enter dates in YYYY-MM-DD format.");
      return;
    }
    if (report === "trading-account" && rangePreset === "Custom" && !from && !to) {
      setValidationError("Enter at least one date for the custom period.");
      return;
    }
    if (from && to && from > to) {
      setValidationError("The start date must be before the end date.");
      return;
    }
    setValidationError("");
    if (report === "ledger" && !partyId && !accountId) { setValidationError("Choose a party or account for the ledger."); return; }
    onExport(report, stepUpCode, pointInTimeReport ? undefined : from || undefined, to || undefined, {
      partyId: partyId || undefined, accountId: accountId || undefined, itemId: itemId || undefined,
      warehouseId: warehouseId || undefined, fiscalPeriod, fiscalSessionId: fiscalSessionId || undefined, voucherType: voucherTypeFilter || undefined,
      status: voucherStatusFilter || undefined,
      minAmount: minimumAmount || undefined, maxAmount: maximumAmount || undefined,
      sortBy: bankSortBy || undefined, sortDirection: bankSortBy ? bankSortDirection : undefined,
      q: serverSearch ? (previewData ? appliedSearch : reportQuery.trim()) || undefined : undefined
    }, format, action);
  };
  const showPreview = async (page = 1, search = reportQuery.trim(), signal?: AbortSignal) => {
    const request = ++previewRequest.current;
    if (!signal) {
      setValidationError(""); setPreviewError(""); setPreviewBusy(true); setPreviewData(null); setPreviewLimit(20);
    }
    if (report === "trading-account" && rangePreset === "Custom" && !from && !to) {
      setValidationError("Enter at least one date for the custom period.");
      setPreviewBusy(false);
      return false;
    }
    if (report === "ledger" && !partyId && !accountId) { setValidationError("Choose a party or account for the ledger."); setPreviewBusy(false); return false; }
    try {
      const data = await onPreview(report, pointInTimeReport ? undefined : from || undefined, to || undefined, {
        partyId: partyId || undefined, accountId: accountId || undefined, itemId: itemId || undefined,
        warehouseId: warehouseId || undefined, fiscalPeriod, fiscalSessionId: fiscalSessionId || undefined, voucherType: voucherTypeFilter || undefined,
        status: voucherStatusFilter || undefined,
        minAmount: minimumAmount || undefined, maxAmount: maximumAmount || undefined,
        sortBy: bankSortBy || undefined, sortDirection: bankSortBy ? bankSortDirection : undefined, page, pageSize: 50,
        q: serverSearch ? search || undefined : undefined
      });
      if (signal?.aborted || request !== previewRequest.current) return false;
      setPreviewData(data);
      setAppliedSearch(search);
      return true;
    } catch (previewFailure) {
      if (!signal && request === previewRequest.current) setPreviewError(apiMessage(previewFailure));
      return false;
    } finally {
      if (request === previewRequest.current) setPreviewBusy(false);
    }
  };
  const createMobileTdsRemittance = async (row: RecordRow) => {
    const amount = Number(tdsAmounts[row.id] ?? row.amount);
    if (!tdsBankAccountId || !Number.isFinite(amount) || amount <= 0) {
      setPreviewError("Choose a bank account and enter a positive remittance amount.");
      return;
    }
    const reference = tdsReference.trim() || `MOB-TDS-${Date.now()}`;
    setTdsActionBusy(row.id);
    setPreviewError("");
    try {
      await api("/taxes/withholding/remittances", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        reference, remittanceDate: localIsoDate(), bankAccountId: tdsBankAccountId,
        allocations: [{ withholdingVoucherLineId: row.id, amount }]
      }) }, token);
      setTdsReference("");
      await showPreview(1, appliedSearch);
    } catch (failure) {
      setPreviewError(`TDS remittance failed: ${apiMessage(failure)}`);
    } finally {
      setTdsActionBusy("");
    }
  };
  const loadMobileTdsRules = async () => {
    setTdsActionBusy("rules");
    try {
      const result = await api<RecordRow[]>("/taxes/withholding-rules", {}, token);
      setTdsRules(Array.isArray(result) ? result : []);
      setTdsRulesOpen(true);
    } catch (failure) {
      setPreviewError(`Could not load TDS rules: ${apiMessage(failure)}`);
    } finally {
      setTdsActionBusy("");
    }
  };
  const loadMobileTdsRemittances = async () => {
    setTdsActionBusy("history");
    try {
      const result = await api<RecordRow[]>("/taxes/withholding/remittances", {}, token);
      setTdsRemittances(Array.isArray(result) ? result : []);
      setTdsHistoryOpen(true);
    } catch (failure) {
      setPreviewError(`Could not load remittance history: ${apiMessage(failure)}`);
    } finally {
      setTdsActionBusy("");
    }
  };
  const reverseMobileTdsRemittance = async (id: string) => {
    setTdsActionBusy(id);
    try {
      await api(`/taxes/withholding/remittances/${id}/reverse`, { method: "POST" }, token);
      await loadMobileTdsRemittances();
    } catch (failure) {
      setPreviewError(`Could not reverse TDS remittance: ${apiMessage(failure)}`);
    } finally {
      setTdsActionBusy("");
    }
  };
  const createMobileTdsRule = async () => {
    const rate = Number(tdsRuleRate);
    const threshold = Number(tdsRuleThreshold);
    if (!tdsRuleCode.trim() || !tdsRuleName.trim() || !Number.isFinite(rate) || rate <= 0 || !Number.isFinite(threshold) || threshold < 0 || !tdsRuleAccountId || !tdsRuleDirection || !tdsRuleAppliesTo || !tdsRuleCalculationBase) {
      setPreviewError("Enter the rule details, applicability, calculation basis, direction and mapped account.");
      return;
    }
    setTdsActionBusy("save-rule");
    try {
      await api("/taxes/withholding-rules", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        code: tdsRuleCode, name: tdsRuleName, appliesTo: tdsRuleAppliesTo, direction: tdsRuleDirection, calculationBase: tdsRuleCalculationBase,
        triggerEvent: "payment", legalReference: tdsRuleLegalReference.trim() || null, applicableCategories: [], rate, threshold, effectiveFrom: tdsRuleEffectiveFrom,
        ...(tdsRuleDirection === "withheld_by_company" ? { payableAccountId: tdsRuleAccountId } : { receivableAccountId: tdsRuleAccountId })
      }) }, token);
      setTdsRuleCode(""); setTdsRuleName(""); setTdsRuleRate(""); setTdsRuleThreshold("0"); setTdsRuleAccountId(""); setTdsRuleLegalReference("");
      await loadMobileTdsRules();
    } catch (failure) {
      setPreviewError(`Could not save TDS rule: ${apiMessage(failure)}`);
    } finally {
      setTdsActionBusy("");
    }
  };
  const livePreview = useRef(showPreview);
  useEffect(() => { livePreview.current = showPreview; });
  const watchPreview = report === "balance-sheet" && visible && online && Boolean(previewData);
  useEffect(() => {
    if (!watchPreview) return;
    let controller: AbortController | undefined;
    const update = (state: typeof AppState.currentState) => {
      controller?.abort();
      if (state !== "active") return;
      const { signal } = controller = new AbortController();
      void watchBalanceSheet(
        (since, requestSignal) => api<{ revision: string }>(`/reports/balance-sheet/updates${since === undefined ? "" : `?since=${encodeURIComponent(since)}`}`, { signal: requestSignal }, token),
        () => livePreview.current(1, "", signal),
        signal
      );
    };
    update(AppState.currentState);
    const subscription = AppState.addEventListener("change", update);
    return () => { subscription.remove(); controller?.abort(); };
  }, [token, watchPreview]);
  return <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}>
    <View style={s.formModal}><View style={s.detailsSheet}><View style={s.sheetHandle} />
      <View style={s.sheetHeading}><View><Text style={s.sheetTitle}>Reports</Text><Text style={s.sheetSubtitle}>Browse, preview and export company reports</Text></View><Pressable onPress={onClose} style={s.closeButton}><Ionicons name="close" size={19} color={C.muted} /></Pressable></View>
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {!online && <View style={s.offlineNotice}><Ionicons name="cloud-offline-outline" size={18} color={C.amber} /><View style={{ flex: 1 }}><Text style={s.offlineNoticeTitle}>Reports need an internet connection</Text><Text style={s.offlineNoticeText}>Offline report data is not used. Reconnect to fetch current figures and export.</Text></View></View>}
        {!canExport && <View style={s.offlineNotice}><Ionicons name="lock-closed-outline" size={17} color={C.amber} /><View style={{ flex: 1 }}><Text style={s.offlineNoticeTitle}>Export permission required</Text><Text style={s.offlineNoticeText}>Ask your company administrator to grant PDF export access.</Text></View></View>}
        <Text style={s.formSection}>REPORT CENTER · {visibleReportOptions.length} REPORTS</Text>
        <TextInput value={reportSearch} onChangeText={setReportSearch} placeholder="Search reports" placeholderTextColor={C.muted} style={s.searchInput} accessibilityLabel="Search reports" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[s.choiceRail, { marginVertical: 9 }]}>
          {categoryOptions.map((category) => <Pressable key={category} accessibilityRole="button" accessibilityState={{ selected: categoryFilter === category }} onPress={() => setCategoryFilter(category)} style={[s.choiceChip, categoryFilter === category && s.choiceChipActive]}>
            <Text style={[s.choiceText, categoryFilter === category && s.choiceTextActive]}>{category}</Text>
          </Pressable>)}
        </ScrollView>
        <View style={s.reportOptionList}>{visibleReportOptions.map((option) => <View key={option.key} style={[s.reportOption, report === option.key && s.reportOptionActive]}>
          <Pressable accessibilityRole="button" accessibilityState={{ selected: report === option.key }} onPress={() => selectReport(option.key)} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 }}>
            <View style={[s.reportOptionIcon, report === option.key && s.reportOptionIconActive]}><Ionicons name={report === option.key ? "checkmark" : "document-text-outline"} size={16} color={report === option.key ? C.white : C.blue} /></View>
            <View style={s.moreCopy}><Text style={s.moreTitle}>{option.title}</Text><Text style={s.moreSubtitle}>{option.detail}</Text></View>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`${favorites.includes(option.key) ? "Remove" : "Add"} ${option.title} ${favorites.includes(option.key) ? "from" : "to"} favorites`} onPress={() => toggleFavorite(option.key)} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name={favorites.includes(option.key) ? "star" : "star-outline"} size={18} color={favorites.includes(option.key) ? C.amber : C.muted} />
          </Pressable>
        </View>)}
        {!visibleReportOptions.length && <View style={s.emptySmall}><Text style={s.emptyTitle}>No matching reports</Text><Text style={s.emptyCopy}>Try another category or search term.</Text></View>}</View>
        {canChooseParty && <View style={{ marginTop: 12 }}>
          <Text style={s.fieldLabel}>PARTY FILTER</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.choiceRail}>
            <Pressable onPress={() => setPartyId("")} style={[s.choiceChip, !partyId && s.choiceChipActive]}><Text style={[s.choiceText, !partyId && s.choiceTextActive]}>All parties</Text></Pressable>
            {parties.map((party) => <Pressable key={party.id} onPress={() => setPartyId(party.id)} style={[s.choiceChip, partyId === party.id && s.choiceChipActive]}><Text style={[s.choiceText, partyId === party.id && s.choiceTextActive]}>{party.name}</Text></Pressable>)}
          </ScrollView>
        </View>}
        {voucherRegisterReports.includes(report) && <View style={{ marginTop: 12 }}>
          <Text style={s.fieldLabel}>STATUS FILTER</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.choiceRail}>
            {[{ value: "", label: "All statuses" }, ...(report === "unposted-vouchers" ? [{ value: "draft", label: "Draft" }, { value: "pending_post", label: "Pending post" }] : report === "voided-vouchers" ? [{ value: "void", label: "Voided" }] : [{ value: "posted", label: "Posted" }, { value: "void", label: "Voided" }])].map((item) => <Pressable key={item.value || "all-statuses"} onPress={() => setVoucherStatusFilter(item.value)} style={[s.choiceChip, voucherStatusFilter === item.value && s.choiceChipActive]}><Text style={[s.choiceText, voucherStatusFilter === item.value && s.choiceTextActive]}>{item.label}</Text></Pressable>)}
          </ScrollView>
        </View>}
        {["sales-register", "sales-return-register", "purchase-register", "purchase-return-register", "sales-order-register", "purchase-order-register", ...voucherRegisterReports].includes(report) && <View style={{ marginTop: 12 }}>
          <Text style={s.fieldLabel}>AMOUNT RANGE</Text>
          <View style={{ flexDirection: "row", gap: 9 }}>
            <TextInput accessibilityLabel="Minimum amount" value={minimumAmount} onChangeText={setMinimumAmount} placeholder="Minimum · any" placeholderTextColor={C.muted} keyboardType="decimal-pad" style={[s.searchInput, { flex: 1 }]} />
            <TextInput accessibilityLabel="Maximum amount" value={maximumAmount} onChangeText={setMaximumAmount} placeholder="Maximum · any" placeholderTextColor={C.muted} keyboardType="decimal-pad" style={[s.searchInput, { flex: 1 }]} />
          </View>
        </View>}
        {canChooseAccount && <View style={{ marginTop: 12 }}>
          <Text style={s.fieldLabel}>ACCOUNT FILTER</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.choiceRail}>
            <Pressable onPress={() => setAccountId("")} style={[s.choiceChip, !accountId && s.choiceChipActive]}><Text style={[s.choiceText, !accountId && s.choiceTextActive]}>{report === "bank-book" ? "All bank accounts" : "All accounts"}</Text></Pressable>
            {(report === "bank-book" ? bankAccountOptions : accounts).map((account) => <Pressable key={account.id} onPress={() => setAccountId(account.id)} style={[s.choiceChip, accountId === account.id && s.choiceChipActive]}><Text style={[s.choiceText, accountId === account.id && s.choiceTextActive]}>{account.code ? `${account.code} ` : ""}{account.name}</Text></Pressable>)}
          </ScrollView>
           {report === "bank-book" && <View style={[s.saleLineCard, { marginTop: 12 }]}><Text style={s.fieldLabel}>VOUCHER TYPE</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.choiceRail}><Pressable onPress={() => setVoucherTypeFilter("")} style={[s.choiceChip, !voucherTypeFilter && s.choiceChipActive]}><Text style={[s.choiceText, !voucherTypeFilter && s.choiceTextActive]}>All types</Text></Pressable>{["receipt", "payment", "contra", "journal", "opening", "reversal"].map((type) => <Pressable key={type} onPress={() => setVoucherTypeFilter(type)} style={[s.choiceChip, voucherTypeFilter === type && s.choiceChipActive]}><Text style={[s.choiceText, voucherTypeFilter === type && s.choiceTextActive]}>{type.replace(/_/g, " ")}</Text></Pressable>)}</ScrollView><Text style={[s.fieldLabel, { marginTop: 10 }]}>SORT BY</Text><View style={s.choiceRail}>{(["", "narration", "entry", "voucher"] as const).map((sort) => <Pressable key={sort || "date"} onPress={() => setBankSortBy(sort)} style={[s.choiceChip, bankSortBy === sort && s.choiceChipActive]}><Text style={[s.choiceText, bankSortBy === sort && s.choiceTextActive]}>{sort ? ({ narration: "Narration", entry: "Entry number", voucher: "Voucher number" } as const)[sort] : "Date"}</Text></Pressable>)}<Pressable onPress={() => setBankSortDirection((value) => value === "asc" ? "desc" : "asc")} style={s.choiceChip}><Text style={s.choiceText}>{bankSortDirection === "asc" ? "Ascending" : "Descending"}</Text></Pressable></View></View>}
        </View>}
        {canChooseStockScope && <View style={{ marginTop: 12 }}>
          {canChooseItem && <><Text style={s.fieldLabel}>ITEM FILTER</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.choiceRail}>
            <Pressable onPress={() => setItemId("")} style={[s.choiceChip, !itemId && s.choiceChipActive]}><Text style={[s.choiceText, !itemId && s.choiceTextActive]}>All items</Text></Pressable>
            {items.map((item) => <Pressable key={item.id} onPress={() => setItemId(item.id)} style={[s.choiceChip, itemId === item.id && s.choiceChipActive]}><Text style={[s.choiceText, itemId === item.id && s.choiceTextActive]}>{item.name}</Text></Pressable>)}
          </ScrollView></>}
          <Text style={[s.fieldLabel, { marginTop: 10 }]}>WAREHOUSE FILTER</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.choiceRail}>
            <Pressable onPress={() => setWarehouseId("")} style={[s.choiceChip, !warehouseId && s.choiceChipActive]}><Text style={[s.choiceText, !warehouseId && s.choiceTextActive]}>All warehouses</Text></Pressable>
            {warehouses.map((warehouse) => <Pressable key={warehouse.id} onPress={() => setWarehouseId(warehouse.id)} style={[s.choiceChip, warehouseId === warehouse.id && s.choiceChipActive]}><Text style={[s.choiceText, warehouseId === warehouse.id && s.choiceTextActive]}>{warehouse.name}</Text></Pressable>)}
          </ScrollView>
        </View>}
        {pointInTimeReport ? <View style={{ marginTop: 17 }}>
          <Text style={s.formSection}>AS OF DATE</Text>
          <CalendarDatePicker value={to || previewData?.asOf?.slice(0, 10) || localIsoDate()} calendar={calendar} language={language} devanagariDigits={devanagariDigits} palette={palette} label="As of date" onChange={(value) => { ++previewRequest.current; setPreviewBusy(false); setTo(value); setPreviewData(null); }} />
        </View> : report !== "stock-valuation" && <>
          <Text style={[s.formSection, { marginTop: 17 }]}>DATE RANGE · OPTIONAL</Text>
          {(report === "trading-account" || report === "profit-loss") && <View>
            <Text style={s.fieldLabel}>FISCAL YEAR</Text>
            <View style={s.choiceRail}>
              {(["current", "previous"] as const).map((period) => <Pressable key={period} accessibilityRole="button" accessibilityState={{ selected: fiscalPeriod === period }} onPress={() => { setFiscalPeriod(period); setFrom(""); setTo(""); setRangePreset(period === "current" ? "This fiscal year" : "Previous fiscal year"); setPreviewData(null); }} style={[s.choiceChip, fiscalPeriod === period && s.choiceChipActive]}>
                <Text style={[s.choiceText, fiscalPeriod === period && s.choiceTextActive]}>{period === "current" ? "Current year" : "Previous year"}</Text>
              </Pressable>)}
            </View>
          </View>}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[s.choiceRail, { marginBottom: 10 }]}>{["Today", "This week", "This month", "Last month", "This quarter", "This fiscal year", "Custom"].map((preset) => <Pressable key={preset} onPress={() => preset === "Custom" ? setRangePreset(preset) : setRangePresetDates(preset)} style={[s.choiceChip, rangePreset === preset && s.choiceChipActive]}><Text style={[s.choiceText, rangePreset === preset && s.choiceTextActive]}>{preset}</Text></Pressable>)}</ScrollView>
          <View style={{ flexDirection: "row", gap: 9 }}>
            <View style={{ flex: 1 }}><CalendarDatePicker value={from} calendar={calendar} language={language} devanagariDigits={devanagariDigits} palette={palette} label="From" onChange={(value) => { setFrom(value); setRangePreset("Custom"); setPreviewData(null); }} /></View>
            <View style={{ flex: 1 }}><CalendarDatePicker value={to} calendar={calendar} language={language} devanagariDigits={devanagariDigits} palette={palette} label="To" onChange={(value) => { setTo(value); setRangePreset("Custom"); setPreviewData(null); }} /></View>
          </View>
           {report === "bank-book" && (previewData?.fiscalSessions?.length ?? 0) > 0 && <View style={{ marginTop: 10 }}><Text style={s.fieldLabel}>FISCAL YEAR</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.choiceRail}><Pressable onPress={() => { setFiscalSessionId(""); setFrom(""); setTo(""); setPreviewData(null); }} style={[s.choiceChip, !fiscalSessionId && s.choiceChipActive]}><Text style={[s.choiceText, !fiscalSessionId && s.choiceTextActive]}>Current fiscal year</Text></Pressable>{previewData?.fiscalSessions?.map((session: RecordRow) => <Pressable key={session.id} onPress={() => { setFiscalSessionId(session.id); setFrom(""); setTo(""); setPreviewData(null); }} style={[s.choiceChip, fiscalSessionId === session.id && s.choiceChipActive]}><Text style={[s.choiceText, fiscalSessionId === session.id && s.choiceTextActive]}>{session.name}</Text></Pressable>)}</ScrollView></View>}
        </>}
        <View style={s.offlineNotice}><Ionicons name="document-text-outline" size={17} color={C.blue} /><View style={{ flex: 1 }}><Text style={s.offlineNoticeTitle}>Server report data</Text><Text style={s.offlineNoticeText}>Preview and supported exports use current results from your company APIs.</Text></View></View>
        {inventoryReport && !canViewInventory && <Text style={[s.errorText, { marginTop: 8 }]}>Inventory reports require masters.read permission.</Text>}
        {serverSearch && <TextInput accessibilityLabel="Search report" value={reportQuery} onChangeText={setReportQuery}
          placeholder="Search vouchers, accounts or parties" placeholderTextColor={C.muted} maxLength={200}
          onSubmitEditing={() => { if (online && !previewBusy) void showPreview(); }} style={s.searchInput} />}
        <Pressable onPress={() => void showPreview()} disabled={!online || previewBusy || !canPreviewSelected} style={[s.secondaryAction, { marginTop: 10, minHeight: 44, flex: 0 }, (!online || previewBusy || !canPreviewSelected) && { opacity: 0.5 }]}>{previewBusy ? <ActivityIndicator size="small" color={C.blue} /> : <Ionicons name="eye-outline" size={17} color={C.blue} />}<Text style={s.secondaryActionText}>{previewBusy ? "Loading preview..." : "Preview report"}</Text></Pressable>
        {!!previewError && <View style={{ marginTop: 8 }}><Text style={s.errorText}>{previewError}</Text><Pressable accessibilityRole="button" onPress={() => void showPreview()} style={s.refreshLink}><Ionicons name="refresh-outline" size={16} color={C.blue} /><Text style={s.refreshLinkText}>Retry preview</Text></Pressable></View>}
        {previewData && <View style={{ marginTop: 14 }}>
          {report === "stock-valuation" && previewData.meta?.valuationSource === "disabled" && <Text style={[s.activitySubtitle, { color: C.amber }]}>Inventory tracking is disabled by company settings; the server returned no valuation rows.</Text>}
          {report !== "balance-sheet" && pointInTimeReport && (previewData.asOf || previewData.metadata?.asOf) && <Text style={s.activitySubtitle}>As of {String(previewData.asOf || previewData.metadata.asOf).slice(0, 10)} · server-reported balances</Text>}
          {report === "bank-book" && <View style={{ alignItems: "center", gap: 3, marginBottom: 12 }}><Text accessibilityRole="header" style={[s.sheetTitle, { textAlign: "center" }]}>{previewData.metadata?.companyName || previewData.companyName || "Company"}</Text><Text style={[s.activityTitle, { textAlign: "center" }]}>Bank Book</Text><Text style={[s.activitySubtitle, { textAlign: "center" }]}>{previewData.metadata?.from ? formatStatementAsOf(previewData.metadata.from, language, calendar === "BS" ? NepaliDate.fromAD : undefined, devanagariDigits) : "Open"} – {previewData.metadata?.to ? formatStatementAsOf(previewData.metadata.to, language, calendar === "BS" ? NepaliDate.fromAD : undefined, devanagariDigits) : "Current"} · Amounts in {currencyCode === "NPR" ? "रु." : currencyCode === "INR" ? "₹" : currencyCode === "USD" ? "$" : currencyCode}</Text></View>}
          {report === "trading-account" && <View style={{ alignItems: "center", gap: 3, marginBottom: 12 }}>
            <Text accessibilityRole="header" style={[s.sheetTitle, { textAlign: "center" }]}>Trading Account</Text>
            <Text style={[s.activityTitle, { textAlign: "center" }]}>{previewData.companyName || "Lekhaly"}</Text>
            {!!previewData.period && <Text style={[s.activitySubtitle, { textAlign: "center" }]}>
              {previewData.period.from ? formatStatementAsOf(
                previewData.period.from, language, calendar === "BS" ? NepaliDate.fromAD : undefined, devanagariDigits
              ) : "Start"} – {previewData.period.to ? formatStatementAsOf(
                previewData.period.to, language, calendar === "BS" ? NepaliDate.fromAD : undefined, devanagariDigits
              ) : "End"}
            </Text>}
            <Text style={[s.activitySubtitle, { textAlign: "center" }]}>
              Reporting framework · {previewData.reportingFramework || "Not configured"} · Amounts in {currencyCode}
            </Text>
            <Text style={[s.activitySubtitle, { textAlign: "center" }]}>
              Management schedule from posted ledgers; not a standalone NFRS financial statement.
            </Text>
          </View>}
          {report === "balance-sheet" && previewData.totals && <View>
            <View style={{ alignItems: "center", gap: 3, marginBottom: 12 }}>
              <Text accessibilityRole="header" style={[s.sheetTitle, { textAlign: "center" }]}>{language === "ne" ? "वासलात" : "Balance Sheet"}</Text>
              <Text style={[s.activityTitle, { textAlign: "center" }]}>{previewData.company?.name}</Text>
              {!!previewData.asOf && <Text style={[s.activitySubtitle, { textAlign: "center" }]}>{formatStatementAsOf(
                previewData.asOf, language, calendar === "BS" ? NepaliDate.fromAD : undefined, devanagariDigits
              )}</Text>}
            </View>
            <BalanceSheetClassificationNotice data={previewData} onChartOfAccounts={onChartOfAccounts} />
            <UnpostedVouchersNotice integrity={previewData.integrity} onOpenVoucher={onOpenVoucher} />
            <Text style={s.activitySubtitle}>Assets {money(previewData.totals.assets)} · Liabilities {money(previewData.totals.liabilities)} · Equity including profit {money(previewData.totals.equityIncludingProfit)}</Text>
            <Text style={s.activitySubtitle}>Balance difference {money(previewData.totals.balanceDifference)} · {previewData.totals.balanced ? "Balanced" : "Out of balance"}</Text>
          </View>}
          {report === "cash-flow" && previewData.totals && <View>
            <Text style={s.activitySubtitle}>Opening cash {money(previewData.openingCash)} · Closing cash {money(previewData.closingCash)}</Text>
            <Text style={s.activitySubtitle}>Operating {money(previewData.totals.operating)} · Investing {money(previewData.totals.investing)} · Financing {money(previewData.totals.financing)}</Text>
            <Text style={s.activitySubtitle}>Unclassified {money(previewData.totals.unclassified)} · Opening adjustments {money(previewData.totals.openingAdjustment)}</Text>
            <Text style={s.activitySubtitle}>Reconciliation difference {money(previewData.reconciliationDifference)} · {previewData.exceptionCount} classification exceptions</Text>
          </View>}
          {!!summaryCards.length && <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
            {summaryCards.map((card) => <View key={card.label} style={[s.totalPreview, { width: "48%", minHeight: 66, marginTop: 0, paddingVertical: 9 }]}>
              <Text style={s.totalLabel}>{card.label.toLocaleUpperCase()}</Text><Text style={[s.totalAmount, { fontSize: 15 }]}>{card.value}</Text>
            </View>)}
          </View>}
          {report === "tds-reconciliation" && <View style={{ marginBottom: 12, padding: 12, borderRadius: 12, backgroundColor: C.pale, gap: 8 }}>
            <Text style={s.itemChoiceName}>TDS to GL reconciliation</Text>
            <Text style={s.activitySubtitle}>{previewData.reconciled ? "Mapped TDS accounts reconcile for this period." : "Differences are listed by mapped account below."}</Text>
            {(previewData.rows || []).map((row: RecordRow) => <View key={row.account.id} style={s.documentLine}>
              <View style={s.documentLineCopy}><Text style={s.itemChoiceName}>{row.account.code} · {row.account.name}</Text><Text style={s.activitySubtitle}>Register {reportAmount(row.registerMovement, currencyCode)} · Ledger {reportAmount(row.ledgerMovement, currencyCode)}</Text></View>
              <Text style={s.activityValue}>{reportAmount(row.difference, currencyCode)}</Text>
            </View>)}
          </View>}
          {report === "tds-register" && <View style={{ marginBottom: 12, padding: 12, borderRadius: 12, backgroundColor: C.pale, gap: 8 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <View style={s.documentLineCopy}><Text style={s.itemChoiceName}>TDS configuration</Text><Text style={s.activitySubtitle}>Rates and account mappings entered by your company</Text></View>
              <Pressable onPress={() => void loadMobileTdsRules()} disabled={!online || tdsActionBusy === "rules"} style={s.secondaryButtonSmall}>
                {tdsActionBusy === "rules" ? <ActivityIndicator size="small" color={C.blue} /> : <Text style={s.secondaryActionText}>{tdsRulesOpen ? "Reload" : "Open"}</Text>}
              </Pressable>
            </View>
            {tdsRulesOpen && <>
              {tdsRules.map((rule) => <View key={rule.id} style={s.documentLine}><View style={s.documentLineCopy}><Text style={s.itemChoiceName}>{rule.code} · {rule.name}</Text><Text style={s.activitySubtitle}>{rule.direction === "withheld_by_company" ? "Payable" : "Receivable"} · {rule.rate}% · {rule.isActive ? "Active" : "Disabled"}</Text></View></View>)}
              <Text style={s.formSection}>ADD RULE</Text>
              <TextInput value={tdsRuleCode} onChangeText={setTdsRuleCode} placeholder="Rule code" placeholderTextColor={C.muted} style={s.searchInput} />
              <TextInput value={tdsRuleName} onChangeText={setTdsRuleName} placeholder="Rule name" placeholderTextColor={C.muted} style={s.searchInput} />
              <View style={{ flexDirection: "row", gap: 8 }}>
                <TextInput keyboardType="decimal-pad" value={tdsRuleRate} onChangeText={setTdsRuleRate} placeholder="Rate %" placeholderTextColor={C.muted} style={[s.searchInput, { flex: 1 }]} />
                <TextInput keyboardType="decimal-pad" value={tdsRuleThreshold} onChangeText={setTdsRuleThreshold} placeholder="Threshold" placeholderTextColor={C.muted} style={[s.searchInput, { flex: 1 }]} />
              </View>
              <Text style={s.fieldLabel}>APPLIES TO</Text>
              <View style={s.choiceRail}>{(["payment", "receipt", "both"] as const).map((appliesTo) => <Pressable key={appliesTo} onPress={() => setTdsRuleAppliesTo(appliesTo)} style={[s.choiceChip, tdsRuleAppliesTo === appliesTo && s.choiceChipActive]}><Text style={[s.choiceText, tdsRuleAppliesTo === appliesTo && s.choiceTextActive]}>{appliesTo === "both" ? "Both" : appliesTo}</Text></Pressable>)}</View>
              <Text style={s.fieldLabel}>CALCULATION BASIS</Text>
              <View style={s.choiceRail}>{(["net_before_vat", "gross"] as const).map((base) => <Pressable key={base} onPress={() => setTdsRuleCalculationBase(base)} style={[s.choiceChip, tdsRuleCalculationBase === base && s.choiceChipActive]}><Text style={[s.choiceText, tdsRuleCalculationBase === base && s.choiceTextActive]}>{base === "gross" ? "Gross" : "Net before VAT"}</Text></Pressable>)}</View>
              <View style={s.choiceRail}>{(["withheld_by_company", "withheld_from_company"] as const).map((direction) => <Pressable key={direction} onPress={() => { setTdsRuleDirection(direction); setTdsRuleAccountId(""); }} style={[s.choiceChip, tdsRuleDirection === direction && s.choiceChipActive]}><Text style={[s.choiceText, tdsRuleDirection === direction && s.choiceTextActive]}>{direction === "withheld_by_company" ? "TDS payable" : "TDS receivable"}</Text></Pressable>)}</View>
              <Text style={s.fieldLabel}>{tdsRuleDirection === "withheld_by_company" ? "PAYABLE LIABILITY ACCOUNT" : "RECEIVABLE ASSET ACCOUNT"}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.choiceRail}>{accounts.filter((account) => account.type === (tdsRuleDirection === "withheld_by_company" ? "liability" : "asset") && account.isActive !== false && account.isPostable !== false).map((account) => <Pressable key={account.id} onPress={() => setTdsRuleAccountId(account.id)} style={[s.choiceChip, tdsRuleAccountId === account.id && s.choiceChipActive]}><Text style={[s.choiceText, tdsRuleAccountId === account.id && s.choiceChipActive && s.choiceTextActive]}>{account.code} · {account.name}</Text></Pressable>)}</ScrollView>
              <TextInput value={tdsRuleLegalReference} onChangeText={setTdsRuleLegalReference} placeholder="Legal reference (optional)" placeholderTextColor={C.muted} style={s.searchInput} />
              <CalendarDatePicker value={tdsRuleEffectiveFrom} calendar={calendar} language={language} devanagariDigits={devanagariDigits} palette={palette} label="Effective from" onChange={setTdsRuleEffectiveFrom} />
              <Text style={s.activitySubtitle}>This mobile form creates a payment-event rule. Credit-event timing remains unavailable until your approved policy is configured.</Text>
              <Pressable onPress={() => void createMobileTdsRule()} disabled={!online || tdsActionBusy === "save-rule"} style={[s.primaryWide, (!online || tdsActionBusy === "save-rule") && { opacity: 0.5 }]}>{tdsActionBusy === "save-rule" ? <ActivityIndicator color={C.white} /> : <Text style={s.primaryWideText}>Save TDS rule</Text>}</Pressable>
            </>}
          </View>}
          {report === "tds-register" && <View style={{ marginBottom: 12, padding: 12, borderRadius: 12, backgroundColor: C.pale, gap: 8 }}>
            <Text style={s.itemChoiceName}>TDS remittance</Text>
            <Text style={s.activitySubtitle}>Pay outstanding company-withheld TDS from a registered bank account. Partial amounts are allowed.</Text>
            <Pressable onPress={() => void loadMobileTdsRemittances()} disabled={!online || tdsActionBusy === "history"} style={s.secondaryAction}>
              {tdsActionBusy === "history" ? <ActivityIndicator size="small" color={C.blue} /> : <Ionicons name="time-outline" size={16} color={C.blue} />}<Text style={s.secondaryActionText}>{tdsHistoryOpen ? "Refresh remittance history" : "View remittance history"}</Text>
            </Pressable>
            {tdsHistoryOpen && tdsRemittances.map((entry) => <View key={entry.id} style={s.documentLine}>
              <View style={s.documentLineCopy}><Text style={s.itemChoiceName}>{entry.reference} · {reportAmount(entry.amount, currencyCode)}</Text><Text style={s.activitySubtitle}>{String(entry.remittanceDateBs || entry.remittanceDate || "").slice(0, 10)} · {entry.status}</Text></View>
              {entry.status === "posted" && <Pressable onPress={() => void reverseMobileTdsRemittance(entry.id)} disabled={!online || Boolean(tdsActionBusy)} style={s.secondaryButtonSmall}>{tdsActionBusy === entry.id ? <ActivityIndicator size="small" color={C.red} /> : <Text style={[s.secondaryActionText, { color: C.red }]}>Reverse</Text>}</Pressable>}
            </View>)}
            <View style={s.choiceRail}>{accounts.filter((account) => account.controlPurpose === "bank" && account.isActive !== false && account.isPostable !== false).map((account) =>
              <Pressable key={account.id} onPress={() => setTdsBankAccountId(account.id)} style={[s.choiceChip, tdsBankAccountId === account.id && s.choiceChipActive]}>
                <Text style={[s.choiceText, tdsBankAccountId === account.id && s.choiceTextActive]}>{account.code ? `${account.code} · ` : ""}{account.name}</Text>
              </Pressable>)}
            </View>
            <TextInput value={tdsReference} onChangeText={setTdsReference} placeholder="Bank or remittance reference (optional)" placeholderTextColor={C.muted} style={s.searchInput} />
            {(previewData.rows || []).filter((row: RecordRow) => row.direction === "withheld_by_company" && row.voucherType === "payment" && Number(row.outstandingAmount) > 0).map((row: RecordRow) => <View key={row.id} style={[s.documentLine, { alignItems: "center" }]}>
              <View style={s.documentLineCopy}><Text style={s.itemChoiceName}>{row.voucherNumber} · {row.party?.name || "Supplier"}</Text><Text style={s.activitySubtitle}>Outstanding {reportAmount(row.outstandingAmount, currencyCode)}</Text></View>
              <TextInput keyboardType="decimal-pad" accessibilityLabel={`Remittance amount for ${row.voucherNumber}`} value={tdsAmounts[row.id] ?? String(row.outstandingAmount)} onChangeText={(value) => setTdsAmounts((current) => ({ ...current, [row.id]: value }))} style={[s.searchInput, { width: 88, minHeight: 40, paddingHorizontal: 8 }]} />
              <Pressable accessibilityRole="button" onPress={() => void createMobileTdsRemittance(row)} disabled={!online || !tdsBankAccountId || Boolean(tdsActionBusy)} style={[s.secondaryButtonSmall, { minHeight: 40 }, (!online || !tdsBankAccountId || Boolean(tdsActionBusy)) && { opacity: 0.5 }]}>
                {tdsActionBusy === row.id ? <ActivityIndicator size="small" color={C.blue} /> : <Text style={s.secondaryActionText}>Pay</Text>}
              </Pressable>
            </View>)}
            {!accounts.some((account) => account.controlPurpose === "bank" && account.isActive !== false && account.isPostable !== false) && <Text style={s.activitySubtitle}>No active bank ledger is available. Configure a bank account first.</Text>}
          </View>}
          <Text style={s.formSection}>REPORT PREVIEW · {serverSearch ? previewData.pagination?.total ?? 0 : filteredPreviewRows.length} ROWS</Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {!serverSearch && <TextInput value={previewSearch} onChangeText={(value) => { setPreviewSearch(value); setPreviewLimit(20); }} placeholder="Search loaded rows" placeholderTextColor={C.muted} style={[s.searchInput, { flex: 1 }]} accessibilityLabel="Search loaded report rows" />}
            <Pressable accessibilityRole="button" accessibilityLabel="Refresh report" onPress={() => void showPreview(previewData?.pagination?.page || 1, appliedSearch)} disabled={previewBusy || !online} style={[s.secondaryButtonSmall, (previewBusy || !online) && { opacity: 0.5 }]}>
              {previewBusy ? <ActivityIndicator size="small" color={C.blue} /> : <Ionicons name="refresh-outline" size={18} color={C.blue} />}
            </Pressable>
          </View>
          <View style={s.reportOptionList}>{previewSections.flatMap((section) => {
            const collapsed = collapsedSections[section.title] ?? false;
            const rows = section.rows.slice(0, previewLimit);
            return [
              <Pressable key={`section-${section.title}`} accessibilityRole="button" accessibilityState={{ expanded: !collapsed }} onPress={() => setCollapsedSections((current) => ({ ...current, [section.title]: !collapsed }))} style={[s.documentLine, { minHeight: 48 }]}>
                <View style={s.documentLineCopy}><Text style={s.itemChoiceName}>{section.title}</Text><Text style={s.activitySubtitle}>{section.rows.length} entries</Text></View><Ionicons name={collapsed ? "chevron-down" : "chevron-up"} size={17} color={C.muted} />
              </Pressable>,
              ...(!collapsed ? rows.map((row, index) => {
                const content = <><View style={s.documentLineCopy}><Text style={s.itemChoiceName}>{row.name || "—"}</Text></View><Text style={s.activityValue}>{row.value}</Text></>;
                return row.recordId
                  ? <View key={`${section.title}-${row.name}-${index}`}>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Open voucher ${row.name}`} onPress={() => onOpenVoucher(row.recordId!)} style={s.documentLine}>{content}<Ionicons name="chevron-forward" size={15} color={C.muted} /></Pressable>
                    {!!row.reversalOfId && <Pressable accessibilityRole="button" onPress={() => onOpenVoucher(row.reversalOfId!)} style={[s.refreshLink, { marginLeft: 12 }]}><Text style={s.refreshLinkText}>Original voucher</Text></Pressable>}
                    {!!row.reversalId && <Pressable accessibilityRole="button" onPress={() => onOpenVoucher(row.reversalId!)} style={[s.refreshLink, { marginLeft: 12 }]}><Text style={s.refreshLinkText}>Reversing voucher</Text></Pressable>}
                  </View>
                  : <View key={`${section.title}-${row.name}-${index}`} style={s.documentLine}>{content}</View>;
              }) : [])
            ];
          })}</View>
          {!filteredPreviewRows.length && <View style={s.emptySmall}><Text style={s.emptyTitle}>No report rows</Text><Text style={s.emptyCopy}>{previewSearch ? "No rows match this search." : "The server returned no data for these filters."}</Text></View>}
          {filteredPreviewRows.length > previewLimit && <Pressable style={s.refreshLink} onPress={() => setPreviewLimit((limit) => limit + 20)}><Text style={s.refreshLinkText}>Load more rows</Text></Pressable>}
          {previewData.pagination && <View style={[s.choiceRail, { marginTop: 8 }]}>
            {previewData.pagination.page > 1 && <Pressable accessibilityRole="button" style={[s.choiceChip, { minHeight: 44 }]} onPress={() => void showPreview(previewData.pagination.page - 1, appliedSearch)}><Text style={s.choiceText}>Previous page</Text></Pressable>}
            <Text style={[s.activitySubtitle, { alignSelf: "center" }]}>{previewData.pagination.page} · {previewData.pagination.total} total</Text>
            {previewData.pagination.page * previewData.pagination.pageSize < previewData.pagination.total && <Pressable accessibilityRole="button" style={[s.choiceChip, { minHeight: 44 }]} onPress={() => void showPreview(previewData.pagination.page + 1, appliedSearch)}><Text style={s.choiceText}>Next page</Text></Pressable>}
          </View>}
        </View>}
        {stepUpRequired && <View style={{ marginTop: 14 }}><Text style={s.fieldLabel}>AUTHENTICATOR CODE</Text><TextInput value={stepUpCode} onChangeText={setStepUpCode} placeholder="Enter your 6-digit code" placeholderTextColor="#A7B0BF" style={s.input} keyboardType="number-pad" maxLength={10} /></View>}
        {!!validationError && <Text style={[s.errorText, { marginTop: 8 }]}>{validationError}</Text>}
        {!!error && <Text style={[s.errorText, { marginTop: 8 }]}>{error}</Text>}
        {updatedAt && <Text style={[s.caption, { marginTop: 12 }]}>Last exported {new Date(updatedAt).toLocaleString()}</Text>}
        <Text style={s.reportFootnote}>Exports are recorded to your company audit log with your user account.</Text>
        {exportFormats.length > 1 && <View style={{ marginTop: 12 }}>
          <Text style={s.fieldLabel}>OTHER SERVER EXPORT FORMATS</Text>
          <View style={s.choiceRail}>
            {exportFormats.filter((format) => format !== "pdf").map((format) => <Pressable key={format} accessibilityRole="button" onPress={() => submit(format, "share")} disabled={!online || !canExportSelected || exporting || (stepUpRequired && !stepUpCode.trim())} style={[s.choiceChip, (!online || !canExportSelected || exporting) && { opacity: 0.5 }]}>
              <Ionicons name={format === "csv" ? "document-outline" : "grid-outline"} size={15} color={C.blue} /><Text style={[s.choiceText, s.choiceTextActive]}>Share {format.toUpperCase()}</Text>
            </Pressable>)}
          </View>
        </View>}
        <View style={{ flexDirection: "row", gap: 9, marginTop: 16 }}>
          <Pressable onPress={() => submit("pdf", "export")} disabled={!online || !canExportSelected || exporting || (stepUpRequired && !stepUpCode.trim())} style={[s.reportExportButton, { flex: 1 }, (!online || !canExportSelected || exporting || (stepUpRequired && !stepUpCode.trim())) && { opacity: 0.5 }]}>
            {exporting ? <ActivityIndicator size="small" color={C.white} /> : <Ionicons name="download-outline" size={17} color={C.white} />}<Text style={s.reportExportButtonText}>{exporting ? "Preparing PDF..." : "Export PDF"}</Text>
          </Pressable>
          <Pressable onPress={() => submit("pdf", "share")} disabled={!online || !canExportSelected || exporting || (stepUpRequired && !stepUpCode.trim())} style={[s.secondaryAction, { flex: 1, marginTop: 0, minHeight: 48, opacity: (!online || !canExportSelected || exporting || (stepUpRequired && !stepUpCode.trim())) ? 0.5 : 1 }]}><Ionicons name="share-outline" size={17} color={C.blue} /><Text style={s.secondaryActionText}>Share PDF</Text></Pressable>
        </View>
        {exportFormats.includes("pdf") && <Pressable onPress={() => submit("pdf", "preview")} disabled={!online || !canExportSelected || exporting || (stepUpRequired && !stepUpCode.trim())} style={[s.refreshLink, { marginTop: 10, minHeight: 44 }, (!online || !canExportSelected || exporting) && { opacity: 0.5 }]}>
          <Ionicons name="eye-outline" size={17} color={C.blue} /><Text style={s.refreshLinkText}>Preview PDF</Text>
        </Pressable>}
      </ScrollView>
    </View></View>
  </Modal>;
}

function AlertCenterSheet({ preferences, lowStockItems, overdueCustomers, approvals, pendingRecords, onToggle, onClose, onOpenItem, onOpenParty, onOpenPending }: {
  preferences: AlertPreferences; lowStockItems: RecordRow[]; overdueCustomers: RecordRow[]; approvals: RecordRow[]; pendingRecords: LocalSale[];
  onToggle: (key: keyof AlertPreferences, enabled: boolean) => void; onClose: () => void;
  onOpenItem: (item: RecordRow) => void; onOpenParty: (party: RecordRow) => void; onOpenPending: (record: LocalSale) => void;
}) {
  const hasActiveAlerts =
    (preferences.lowStock && lowStockItems.length > 0) ||
    (preferences.overdue && overdueCustomers.length > 0) ||
    (preferences.approvals && approvals.length > 0) ||
    (preferences.syncProblems && pendingRecords.some((record) => record.syncState === "error"));
  const categories: { key: keyof AlertPreferences; title: string; detail: string }[] = [
    { key: "lowStock", title: "Low stock", detail: "Items at or below reorder levels" },
    { key: "overdue", title: "Overdue balances", detail: "Customers with overdue receivables" },
    { key: "approvals", title: "Pending approvals", detail: "Inventory movements awaiting review" },
    { key: "syncProblems", title: "Sync problems", detail: "Offline records that need a retry" }
  ];
  return <Modal transparent visible animationType="slide" onRequestClose={onClose}>
    <View style={s.formModal}><View style={s.detailsSheet}><View style={s.sheetHandle} />
      <View style={s.sheetHeading}><View><Text style={s.sheetTitle}>Alerts</Text><Text style={s.sheetSubtitle}>Choose which business alerts to show on this device.</Text></View><Pressable onPress={onClose} style={s.closeButton}><Ionicons name="close" size={19} color={C.muted} /></Pressable></View>
      <View style={s.moreList}>{categories.map((category, index) => <Pressable key={category.key} onPress={() => onToggle(category.key, !preferences[category.key])} style={[s.moreRow, index === categories.length - 1 && s.activityLast]}>
        <View style={s.moreIcon}><Ionicons name="notifications-outline" size={18} color={C.blue} /></View><View style={s.moreCopy}><Text style={s.moreTitle}>{category.title}</Text><Text style={s.moreSubtitle}>{category.detail}</Text></View>
        <View style={[s.connectionDot, { width: 22, height: 22, borderRadius: 12, backgroundColor: preferences[category.key] ? C.green : "#B9C1CD", justifyContent: "center", alignItems: "center" }]}><Ionicons name={preferences[category.key] ? "checkmark" : "close"} size={14} color={C.white} /></View>
      </Pressable>)}</View>
      <ScrollView style={{ marginTop: 16 }} showsVerticalScrollIndicator={false}>
        {preferences.lowStock && lowStockItems.slice(0, 4).map((item) => <Pressable key={`stock-${item.id}`} onPress={() => onOpenItem(item)} style={s.documentLine}>
          <View style={s.documentLineCopy}><Text style={s.itemChoiceName}>Low stock · {item.name}</Text><Text style={s.activitySubtitle}>{Number(item.closingQty ?? 0).toLocaleString()} {item.unit || "units"} remaining</Text></View><Ionicons name="chevron-forward" size={15} color={C.muted} />
        </Pressable>)}
        {preferences.overdue && overdueCustomers.slice(0, 4).map((party) => <Pressable key={`overdue-${party.id}`} onPress={() => onOpenParty(party)} style={s.documentLine}>
          <View style={s.documentLineCopy}><Text style={s.itemChoiceName}>Overdue · {party.name}</Text><Text style={s.activitySubtitle}>{money(party.amount)}</Text></View><Ionicons name="chevron-forward" size={15} color={C.muted} />
        </Pressable>)}
        {preferences.approvals && approvals.slice(0, 4).map((approval, index) => <View key={`approval-${approval.id || index}`} style={s.documentLine}>
          <View style={s.documentLineCopy}><Text style={s.itemChoiceName}>Approval needed · {approval.movementType || "Inventory movement"}</Text><Text style={s.activitySubtitle}>{approval.requestedAt ? new Date(approval.requestedAt).toLocaleDateString() : "Pending review"}</Text></View>
        </View>)}
        {preferences.syncProblems && pendingRecords.filter((record) => record.syncState === "error").slice(0, 5).map((record) => <Pressable key={`sync-${record.id}`} onPress={() => onOpenPending(record)} style={s.documentLine}>
          <View style={s.documentLineCopy}><Text style={s.itemChoiceName}>Sync needs retry · {record.localNumber}</Text><Text style={s.activitySubtitle} numberOfLines={2}>{record.syncError || "Tap to review and retry."}</Text></View><Ionicons name="chevron-forward" size={15} color={C.muted} />
        </Pressable>)}
        {!hasActiveAlerts &&
          <View style={s.emptySmall}><Text style={s.emptyTitle}>No active alerts</Text><Text style={s.emptyCopy}>New business alerts will appear here.</Text></View>}
      </ScrollView>
    </View></View>
  </Modal>;
}

function ActionSheet({ visible, onClose, onSale, onSalesReturn, onPurchaseReturn, onPurchase, onReceipt, onPayment, onQuotation, onSalesOrder, onPurchaseOrder, onJournal, onContra, onStockAdjustment, onStockTransfer }: {
  visible: boolean; onClose: () => void; onSale: () => void; onPurchase: () => void;
  onReceipt: () => void; onPayment: () => void; onQuotation: () => void;
  onSalesOrder: () => void; onPurchaseOrder: () => void;
  onJournal: () => void; onContra: () => void; onStockAdjustment: () => void; onStockTransfer: () => void;
  onSalesReturn: () => void; onPurchaseReturn: () => void;
}) {
  const actions = [
    { title: "Sales invoice", note: "Bill a customer", icon: "receipt-outline" as const, color: C.blue, tint: C.blueSoft, press: onSale },
    { title: "Sales return", note: "Credit a customer for returned goods", icon: "return-down-back-outline" as const, color: C.purple, tint: C.blueSoft, press: onSalesReturn },
    { title: "Purchase return", note: "Record a supplier credit for returned goods", icon: "return-up-forward-outline" as const, color: C.amber, tint: C.amberSoft, press: onPurchaseReturn },
    { title: "Purchase bill", note: "Record a supplier bill", icon: "bag-add-outline" as const, color: C.amber, tint: C.amberSoft, press: onPurchase },
    { title: "Quotation", note: "Prepare a customer quote", icon: "document-text-outline" as const, color: C.purple, tint: "#FDEBF3", press: onQuotation },
    { title: "Sales order", note: "Track a customer order", icon: "cart-outline" as const, color: C.green, tint: C.greenSoft, press: onSalesOrder },
    { title: "Purchase order", note: "Order items from a supplier", icon: "cube-outline" as const, color: C.amber, tint: C.amberSoft, press: onPurchaseOrder },
    { title: "Receive money", note: "Record a customer receipt", icon: "receipt-voucher" as const, color: C.green, tint: C.greenSoft, press: onReceipt },
    { title: "Payment or expense", note: "Pay a vendor or record an expense", icon: "card-outline" as const, color: C.blue, tint: C.blueSoft, press: onPayment },
    { title: "Journal voucher", note: "Record a balanced accounting entry", icon: "book-outline" as const, color: C.blue, tint: C.blueSoft, press: onJournal },
    { title: "Contra voucher", note: "Move funds between cash and bank accounts", icon: "swap-horizontal-outline" as const, color: C.green, tint: C.greenSoft, press: onContra },
    { title: "Stock adjustment", note: "Correct item quantity on hand", icon: "construct-outline" as const, color: C.amber, tint: C.amberSoft, press: onStockAdjustment },
    { title: "Stock transfer", note: "Move stock between warehouses", icon: "move-outline" as const, color: C.purple, tint: C.blueSoft, press: onStockTransfer },
  ];
  return <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}><Pressable style={s.modalScrim} onPress={onClose}><Pressable style={s.actionSheet} onPress={(event) => event.stopPropagation()}><View style={s.sheetHandle} /><View style={s.sheetHeading}><View><Text style={s.sheetTitle}>New transaction</Text><Text style={s.sheetSubtitle}>Choose a document or money movement.</Text></View><Pressable onPress={onClose} style={s.closeButton}><Ionicons name="close" size={19} color={C.muted} /></Pressable></View><ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 16 }}>{actions.map((action) => <Pressable key={action.title} style={s.actionRow} onPress={action.press}><View style={[s.actionIcon, { backgroundColor: action.tint }]}>{action.icon === "receipt-voucher" ? <ReceiptVoucherIcon size={21} color={action.color} /> : <Ionicons name={action.icon} size={21} color={action.color} />}</View><View style={s.actionCopy}><Text style={s.actionTitle}>{action.title}</Text><Text style={s.actionNote}>{action.note}</Text></View><Ionicons name="chevron-forward" size={16} color="#A4AEBD" /></Pressable>)}</ScrollView></Pressable></Pressable></Modal>;
}

function orderTitle(kind: OrderKind) {
  if (kind === "quotation") return "Quotation";
  if (kind === "sales-order") return "Sales order";
  return "Purchase order";
}

function OrderDraftSheet({ visible, kind, calendar, language, devanagariDigits, palette, onClose, parties, items, saving, onSave }: {
  visible: boolean; kind: OrderKind; onClose: () => void; parties: RecordRow[]; items: RecordRow[];
  calendar: AppPreferences["calendar"]; language: AppPreferences["language"]; devanagariDigits: boolean; palette: typeof C;
  saving: boolean; onSave: (payload: RecordRow) => void;
}) {
  const [partyId, setPartyId] = useState("");
  const [date, setDate] = useState(localIsoDate());
  const [dueDate, setDueDate] = useState("");
  const [search, setSearch] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [memo, setMemo] = useState("");
  const [lines, setLines] = useState<Array<{ item: RecordRow; qty: number; rate: number }>>([]);
  const supplierFlow = kind === "purchase-order";
  const eligibleParties = parties.filter((party) => supplierFlow
    ? party.type === "supplier" || party.type === "both"
    : party.type === "customer" || party.type === "both");
  const filteredItems = items.filter((item) => `${item.name} ${item.sku || ""} ${item.code || ""} ${item.barcode || ""}`
    .toLowerCase().includes(search.trim().toLowerCase()));
  const total = lines.reduce((sum, line) => sum + line.qty * line.rate, 0);

  useEffect(() => {
    if (visible) return;
    setPartyId("");
    setDate(localIsoDate());
    setDueDate("");
    setSearch("");
    setMemo("");
    setLines([]);
  }, [visible, kind]);

  const addItem = (item: RecordRow) => setLines((current) => {
    const found = current.find((line) => line.item.id === item.id);
    return found
      ? current.map((line) => line.item.id === item.id ? { ...line, qty: line.qty + 1 } : line)
      : [...current, { item, qty: 1, rate: Number(supplierFlow ? item.purchasePrice ?? item.costPrice ?? item.salesPrice : item.salesPrice) || 0 }];
  });
  const updateLine = (index: number, patch: Partial<{ qty: number; rate: number }>) =>
    setLines((current) => current.map((line, i) => i === index ? { ...line, ...patch } : line));
  const submit = () => {
    if (!partyId || !lines.length) return;
    if (kind !== "quotation" && dueDate && dueDate < date) {
      Alert.alert("Check due date", "The due date cannot be before the order date.");
      return;
    }
    if (lines.some((line) => !Number.isFinite(line.qty) || line.qty <= 0 || !Number.isFinite(line.rate) || line.rate < 0)) {
      Alert.alert("Check item quantities", "Each item needs a positive quantity and a valid price.");
      return;
    }
    const dateKey = kind === "quotation" ? "quotationDate" : "orderDate";
    onSave({
      partyId,
      [dateKey]: new Date(`${date}T12:00:00.000Z`).toISOString(),
      [`${dateKey}Bs`]: bsDateForAd(date),
      ...(kind !== "quotation" && dueDate ? { dueDate: new Date(`${dueDate}T12:00:00.000Z`).toISOString(), dueDateBs: bsDateForAd(dueDate) } : {}),
      ...(memo.trim() ? { memo: memo.trim() } : {}),
      items: lines.map((line) => {
        const taxCodeId = line.item.taxCodeId || line.item.taxCodeIds?.[0];
        return {
          itemId: line.item.id,
          description: line.item.name,
          qty: line.qty,
          rate: line.rate,
          ...(taxCodeId ? { taxCodeId } : {})
        };
      })
    });
  };
  const partyLabel = supplierFlow ? "SUPPLIER" : "CUSTOMER";
  return <><Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}>
    <View style={s.formModal}><KeyboardAvoidingView style={s.formKeyboard} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={s.formSheet}><View style={s.sheetHandle} />
        <View style={s.sheetHeading}><View><Text style={s.sheetTitle}>New {orderTitle(kind).toLowerCase()}</Text><Text style={s.sheetSubtitle}>Choose a {supplierFlow ? "supplier" : "customer"} and add items.</Text></View><Pressable onPress={onClose} style={s.closeButton}><Ionicons name="close" size={19} color={C.muted} /></Pressable></View>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.formScroll}>
          <CalendarDatePicker value={date} calendar={calendar} language={language} devanagariDigits={devanagariDigits} palette={palette} label={`${orderTitle(kind)} date`} onChange={setDate} />
          {kind !== "quotation" && <>
            <Pressable style={[s.choiceChip, { alignSelf: "flex-start", marginTop: 8 }]} onPress={() => setDueDate((value) => value ? "" : localIsoDate())}><Text style={s.choiceText}>{dueDate ? "Clear due date" : "Set due date (optional)"}</Text></Pressable>
            {!!dueDate && <CalendarDatePicker value={dueDate} calendar={calendar} language={language} devanagariDigits={devanagariDigits} palette={palette} onChange={setDueDate} label="Due date" />}
          </>}
          <Text style={s.formSection}>{partyLabel}</Text>
          {eligibleParties.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.choiceRail}>
            {eligibleParties.map((party) => <Pressable key={party.id} onPress={() => setPartyId(party.id)} style={[s.choiceChip, partyId === party.id && s.choiceChipActive]}><Text numberOfLines={1} style={[s.choiceText, partyId === party.id && s.choiceTextActive]}>{party.name}</Text></Pressable>)}
          </ScrollView> : <Text style={s.emptyFieldHint}>No {supplierFlow ? "suppliers" : "customers"} are loaded. Refresh while online and try again.</Text>}
          <Text style={[s.formSection, { marginTop: 16 }]}>ITEMS · {lines.length} SELECTED</Text>
          <View style={{ flexDirection: "row", gap: 8 }}><TextInput value={search} onChangeText={setSearch} style={[s.searchInput, { flex: 1 }]} placeholder="Search item, SKU or barcode" placeholderTextColor="#A7B0BF" /><Pressable style={s.secondaryButtonSmall} accessibilityLabel="Scan barcode" onPress={() => setScannerOpen(true)}><Ionicons name="barcode-outline" size={20} color={C.blue} /></Pressable></View>
          <View style={s.itemChoices}>{filteredItems.slice(0, 40).map((item) => <Pressable key={item.id} onPress={() => addItem(item)} style={s.itemChoice}>
            <View style={s.itemChoiceMark}><Ionicons name="add" size={17} color={C.blue} /></View><View style={s.itemChoiceCopy}><Text style={s.itemChoiceName} numberOfLines={1}>{item.name}</Text><Text style={s.itemChoicePrice}>{money(supplierFlow ? item.purchasePrice ?? item.costPrice ?? item.salesPrice : item.salesPrice)} · Tap to add</Text></View>
          </Pressable>)}</View>
          {lines.map((line, index) => <View key={line.item.id} style={s.orderLine}>
            <View style={s.orderLineHeading}><Text style={s.itemChoiceName} numberOfLines={1}>{line.item.name}</Text><Pressable onPress={() => setLines((current) => current.filter((_, i) => i !== index))}><Ionicons name="close-circle-outline" size={19} color={C.red} /></Pressable></View>
            <View style={s.orderLineInputs}><TextInput value={String(line.qty)} onChangeText={(value) => updateLine(index, { qty: Number(value) || 0 })} keyboardType="decimal-pad" style={s.smallInput} placeholder="Qty" /><TextInput value={String(line.rate)} onChangeText={(value) => updateLine(index, { rate: Number(value) || 0 })} keyboardType="decimal-pad" style={[s.smallInput, { flex: 1 }]} placeholder="Rate" /><Text style={s.orderLineTotal}>{money(line.qty * line.rate)}</Text></View>
          </View>)}
          <Field label="NOTE" value={memo} onChangeText={setMemo} placeholder="Optional note" />
          <View style={s.totalPreview}><Text style={s.totalLabel}>ESTIMATED TOTAL</Text><Text style={s.totalAmount}>{money(total)}</Text></View>
        </ScrollView>
        <PrimaryButton label={`Save ${orderTitle(kind).toLowerCase()}`} onPress={submit} busy={saving} disabled={!partyId || !lines.length} />
      </View>
    </KeyboardAvoidingView></View>
  </Modal><BarcodeScannerSheet visible={scannerOpen} onClose={() => setScannerOpen(false)} palette={palette} onScan={(barcode) => {
    const matched = items.find((item) => [item.barcode, item.sku, item.code].some((value) => String(value || "").toLowerCase() === barcode.toLowerCase()));
    if (matched) addItem(matched); else { setSearch(barcode); Alert.alert("Barcode not matched", "No cached item matches this barcode. Search the catalog after reconnecting."); }
  }} /></>;
}

type VoucherDraftLine = { accountId: string; amount: string; side: "debit" | "credit"; description: string };

function GeneralVoucherSheet({ visible, kind, calendar, language, devanagariDigits, palette, onClose, accounts, saving, onSave }: {
  visible: boolean; kind: "journal" | "contra"; calendar: AppPreferences["calendar"]; language: AppPreferences["language"]; devanagariDigits: boolean; palette: typeof C; onClose: () => void; accounts: RecordRow[];
  saving: boolean; onSave: (payload: RecordRow) => void;
}) {
  const [date, setDate] = useState(localIsoDate());
  const [memo, setMemo] = useState("");
  const [referenceNo, setReferenceNo] = useState("");
  const [search, setSearch] = useState("");
  const [lines, setLines] = useState<VoucherDraftLine[]>([
    { accountId: "", amount: "", side: "debit", description: "" },
    { accountId: "", amount: "", side: "credit", description: "" },
  ]);
  useEffect(() => {
    if (visible) return;
    setDate(localIsoDate()); setMemo(""); setReferenceNo(""); setSearch("");
    setLines([{ accountId: "", amount: "", side: "debit", description: "" }, { accountId: "", amount: "", side: "credit", description: "" }]);
  }, [visible, kind]);
  const debit = lines.reduce((sum, line) => sum + (line.side === "debit" ? Number(line.amount || 0) : 0), 0);
  const credit = lines.reduce((sum, line) => sum + (line.side === "credit" ? Number(line.amount || 0) : 0), 0);
  const filteredAccounts = accounts.filter((account) => `${account.name} ${account.code || ""}`.toLowerCase().includes(search.toLowerCase()));
  const updateLine = (index: number, patch: Partial<VoucherDraftLine>) => setLines((current) => current.map((line, i) => i === index ? { ...line, ...patch } : line));
  const submit = () => {
    const validLines = lines.filter((line) => line.accountId && Number(line.amount) > 0);
    if (!date || validLines.length < 2 || debit <= 0 || Math.abs(debit - credit) > 0.005) {
      Alert.alert("Voucher is not balanced", "Choose accounts and enter equal debit and credit totals before saving."); return;
    }
    if (kind === "contra" && new Set(validLines.map((line) => line.accountId)).size < 2) {
      Alert.alert("Choose two accounts", "A contra voucher must move funds between different accounts."); return;
    }
    onSave({ voucherType: kind, voucherDate: new Date(`${date}T12:00:00.000Z`).toISOString(), voucherDateBs: bsDateForAd(date), memo: memo.trim() || undefined, referenceNo: referenceNo.trim() || undefined,
      lines: validLines.map((line) => ({ accountId: line.accountId, description: line.description || undefined,
        debit: line.side === "debit" ? Number(line.amount) : 0, credit: line.side === "credit" ? Number(line.amount) : 0 })) });
  };
  return <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}><View style={s.formModal}><KeyboardAvoidingView style={s.formKeyboard} behavior={Platform.OS === "ios" ? "padding" : undefined}><View style={s.formSheet}><View style={s.sheetHandle} /><View style={s.sheetHeading}><View><Text style={s.sheetTitle}>{kind === "journal" ? "Journal voucher" : "Contra voucher"}</Text><Text style={s.sheetSubtitle}>Draft a balanced accounting entry</Text></View><Pressable onPress={onClose} style={s.closeButton}><Ionicons name="close" size={19} color={C.muted} /></Pressable></View><ScrollView contentContainerStyle={s.formScroll} keyboardShouldPersistTaps="handled">
    <Text style={s.formSection}>DOCUMENT DETAILS</Text><CalendarDatePicker value={date} calendar={calendar} language={language} devanagariDigits={devanagariDigits} palette={palette} onChange={setDate} label="Voucher date" /><Field label="Reference number" value={referenceNo} onChangeText={setReferenceNo} placeholder="Optional reference" /><Field label="Memo" value={memo} onChangeText={setMemo} placeholder="Purpose of this entry" />
    <Text style={[s.formSection, { marginTop: 14 }]}>ACCOUNT LINES</Text>
    {lines.map((line, index) => <View key={index} style={s.saleLineCard}><View style={s.saleLineHeading}><Text style={s.itemChoiceName}>Line {index + 1}</Text>{lines.length > 2 && <Pressable onPress={() => setLines((current) => current.filter((_, i) => i !== index))}><Ionicons name="trash-outline" size={17} color={C.red} /></Pressable>}</View>
      <TextInput style={s.searchInput} value={search} onChangeText={setSearch} placeholder="Search accounts" placeholderTextColor={C.muted} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.choiceRail}>{filteredAccounts.slice(0, 12).map((account) => <Pressable key={account.id} style={[s.choiceChip, line.accountId === account.id && s.choiceChipActive]} onPress={() => updateLine(index, { accountId: account.id })}><Text style={[s.choiceText, line.accountId === account.id && s.choiceTextActive]} numberOfLines={1}>{account.code ? `${account.code} · ` : ""}{account.name}</Text></Pressable>)}</ScrollView>
      <View style={s.orderLineInputs}><View style={s.saleLineField}><Text style={s.qtyLabel}>SIDE</Text><View style={s.choiceRail}><Pressable style={[s.choiceChip, line.side === "debit" && s.choiceChipActive]} onPress={() => updateLine(index, { side: "debit" })}><Text style={[s.choiceText, line.side === "debit" && s.choiceTextActive]}>Debit</Text></Pressable><Pressable style={[s.choiceChip, line.side === "credit" && s.choiceChipActive]} onPress={() => updateLine(index, { side: "credit" })}><Text style={[s.choiceText, line.side === "credit" && s.choiceTextActive]}>Credit</Text></Pressable></View></View><View style={s.saleLineField}><Text style={s.qtyLabel}>AMOUNT</Text><TextInput value={line.amount} onChangeText={(value) => updateLine(index, { amount: value })} keyboardType="decimal-pad" style={s.smallInput} placeholder="0.00" placeholderTextColor={C.muted} /></View></View>
    </View>)}
    <Pressable style={s.refreshLink} onPress={() => setLines((current) => [...current, { accountId: "", amount: "", side: current.length % 2 ? "debit" : "credit", description: "" }])}><Ionicons name="add-circle-outline" size={17} color={C.blue} /><Text style={s.refreshLinkText}>Add account line</Text></Pressable>
    <View style={s.totalPreview}><View><Text style={s.totalLabel}>DEBITS · CREDITS</Text><Text style={s.totalCaption}>{debit.toFixed(2)} · {credit.toFixed(2)}</Text></View><Text style={[s.totalAmount, { color: Math.abs(debit - credit) < 0.005 && debit > 0 ? C.green : C.amber }]}>{debit > 0 && Math.abs(debit - credit) < 0.005 ? "Balanced" : "Unbalanced"}</Text></View>
    <Pressable disabled={saving} style={[s.primaryButton, saving && s.primaryDisabled]} onPress={submit}><Text style={s.primaryButtonText}>{saving ? "Saving..." : "Save draft"}</Text></Pressable>
  </ScrollView></View></KeyboardAvoidingView></View></Modal>;
}

function InventoryMovementSheet({ visible, kind, calendar, language, devanagariDigits, palette, onClose, items, warehouses, accounts, saving, onSave }: {
  visible: boolean; kind: "adjustment" | "transfer"; calendar: AppPreferences["calendar"]; language: AppPreferences["language"]; devanagariDigits: boolean; palette: typeof C; onClose: () => void; items: RecordRow[]; warehouses: RecordRow[]; accounts: RecordRow[];
  saving: boolean; onSave: (payload: RecordRow) => void;
}) {
  const [date, setDate] = useState(localIsoDate()); const [itemId, setItemId] = useState(""); const [qty, setQty] = useState(""); const [rate, setRate] = useState("");
  const [warehouseId, setWarehouseId] = useState(""); const [toWarehouseId, setToWarehouseId] = useState("");
  const [accountId, setAccountId] = useState(""); const [memo, setMemo] = useState(""); const [search, setSearch] = useState("");
  useEffect(() => { if (!visible) { setDate(localIsoDate()); setItemId(""); setQty(""); setRate(""); setWarehouseId(""); setToWarehouseId(""); setAccountId(""); setMemo(""); setSearch(""); } }, [visible, kind]);
  const filtered = items.filter((item) => `${item.name} ${item.sku || ""} ${item.code || ""}`.toLowerCase().includes(search.toLowerCase()));
  const submit = () => {
    const amount = Number(qty); const item = items.find((row) => row.id === itemId);
    if (!item || !Number.isFinite(amount) || amount === 0 || (kind === "transfer" && amount < 0)) { Alert.alert("Check the movement", "Select an item and enter a valid non-zero quantity."); return; }
    if (kind === "transfer" && (!warehouseId || !toWarehouseId || warehouseId === toWarehouseId)) { Alert.alert("Choose warehouses", "Select different source and destination warehouses."); return; }
    if (kind === "adjustment") onSave({ itemId, date: new Date(`${date}T12:00:00.000Z`).toISOString(), dateBs: bsDateForAd(date), qty: amount, rate: Number(rate || 0) || undefined, accountId: accountId || undefined, warehouseId: warehouseId || undefined, memo: memo.trim() || undefined });
    else onSave({ itemId, date: new Date(`${date}T12:00:00.000Z`).toISOString(), dateBs: bsDateForAd(date), qty: amount, rate: Number(rate || 0) || undefined, fromWarehouseId: warehouseId, toWarehouseId, memo: memo.trim() || undefined });
  };
  const choose = (rows: RecordRow[], selected: string, setter: (id: string) => void) => <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.choiceRail}>{rows.slice(0, 16).map((row) => <Pressable key={row.id} style={[s.choiceChip, selected === row.id && s.choiceChipActive]} onPress={() => setter(row.id)}><Text style={[s.choiceText, selected === row.id && s.choiceTextActive]} numberOfLines={1}>{row.name || row.code}</Text></Pressable>)}</ScrollView>;
  return <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}><View style={s.formModal}><KeyboardAvoidingView style={s.formKeyboard} behavior={Platform.OS === "ios" ? "padding" : undefined}><View style={s.formSheet}><View style={s.sheetHandle} /><View style={s.sheetHeading}><View><Text style={s.sheetTitle}>{kind === "adjustment" ? "Stock adjustment" : "Stock transfer"}</Text><Text style={s.sheetSubtitle}>Record an inventory movement</Text></View><Pressable onPress={onClose} style={s.closeButton}><Ionicons name="close" size={19} color={C.muted} /></Pressable></View><ScrollView contentContainerStyle={s.formScroll} keyboardShouldPersistTaps="handled">
    <CalendarDatePicker value={date} calendar={calendar} language={language} devanagariDigits={devanagariDigits} palette={palette} onChange={setDate} label="Movement date" /><Text style={[s.formSection, { marginTop: 14 }]}>ITEM</Text><TextInput style={s.searchInput} value={search} onChangeText={setSearch} placeholder="Search item or SKU" placeholderTextColor={C.muted} />{choose(filtered, itemId, setItemId)}
    <Field label={kind === "adjustment" ? "Quantity change (+/-)" : "Quantity to transfer"} value={qty} onChangeText={setQty} placeholder="0" keyboardType="decimal-pad" /><Field label="Unit cost (optional)" value={rate} onChangeText={setRate} placeholder="0.00" keyboardType="decimal-pad" />
    <Text style={s.formSection}>{kind === "adjustment" ? "WAREHOUSE" : "SOURCE WAREHOUSE"}</Text>{choose(warehouses, warehouseId, setWarehouseId)}
    {kind === "transfer" && <><Text style={s.formSection}>DESTINATION WAREHOUSE</Text>{choose(warehouses, toWarehouseId, setToWarehouseId)}</>}
    {kind === "adjustment" && <><Text style={s.formSection}>ADJUSTMENT ACCOUNT (OPTIONAL)</Text>{choose(accounts, accountId, setAccountId)}</>}
    <Field label="Memo" value={memo} onChangeText={setMemo} placeholder="Reason for movement" />
    <Pressable disabled={saving} style={[s.primaryButton, saving && s.primaryDisabled]} onPress={submit}><Text style={s.primaryButtonText}>{saving ? "Saving..." : kind === "adjustment" ? "Record adjustment" : "Transfer stock"}</Text></Pressable>
  </ScrollView></View></KeyboardAvoidingView></View></Modal>;
}

function SalesReturnSheet({ token, saving, calendar, language, devanagariDigits, warehouses, onClose, onSave }: {
  token: string;
  saving: boolean;
  calendar: AppPreferences["calendar"];
  language: AppPreferences["language"];
  devanagariDigits: boolean;
  warehouses: RecordRow[];
  onClose: () => void;
  onSave: (draft: InvoiceDraftInput) => void;
}) {
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<RecordRow[]>([]);
  const [invoice, setInvoice] = useState<RecordRow | null>(null);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [warehouseIds, setWarehouseIds] = useState<Record<string, string>>({});
  const [selectedSerials, setSelectedSerials] = useState<Record<string, string[]>>({});
  const [mode, setMode] = useState<"financial_only" | "physical">("financial_only");
  const [reason, setReason] = useState("");
  const [date, setDate] = useState(localIsoDate());
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      void api<{ items: RecordRow[] }>(
        `/invoices?type=sales&status=posted&take=30&q=${encodeURIComponent(query.trim())}`, {}, token
      ).then((data) => {
        if (active) setOptions(data.items ?? []);
      }).catch((err) => { if (active) setError(apiMessage(err)); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [token, query]);

  async function select(originalId: string) {
    setLoading(true);
    setError("");
    setInvoice(null);
    setQuantities({}); setWarehouseIds({}); setSelectedSerials({});
    try {
      setInvoice(await api<RecordRow>(`/invoices/${originalId}`, {}, token));
    } catch (err) {
      setError(apiMessage(err));
    } finally {
      setLoading(false);
    }
  }

  function save() {
    if (!invoice || saving || !date) return;
    setError("");
    if (!reason.trim() || /^other[\s.:,-]*$/i.test(reason.trim())) {
      setError("Enter a reason for this return.");
      return;
    }
    const items: InvoiceDraftInput["items"] = [];
    for (const line of invoice.items as RecordRow[]) {
      const entered = quantities[line.id];
      if (!entered || Number(entered) === 0) continue;
      const qty = Number(entered);
      if (!Number.isFinite(qty) || qty < 0 || qty > Number(line.returnableQty ?? line.qty)) {
        setError(`Check the available quantity for ${line.description || line.itemName || "the selected item"}.`);
        return;
      }
      const tracked = mode === "physical" && line.item?.type !== "services" && line.item?.trackInventory !== false;
      const warehouseId = warehouseIds[line.id] || line.warehouseId || "";
      if (tracked && warehouses.length > 0 && !warehouseId) {
        setError(`Choose the warehouse for ${line.description || line.itemName || "the selected item"}.`); return;
      }
      const serialNumbers = selectedSerials[line.id] || [];
      if (tracked && line.item?.isSerialized && (!Number.isInteger(qty) || serialNumbers.length !== qty)) {
        setError(`Select exactly ${qty} available serial numbers for ${line.description || line.itemName || "the selected item"}.`); return;
      }
      items.push({ originalLineId: line.id, itemId: line.itemId, description: line.description ?? "", qty, rate: Number(line.rate),
        ...(tracked ? { warehouseId: warehouseId || undefined, serialNumbers } : {}) });
    }
    if (!items.length) {
      setError("Enter a quantity on at least one original invoice line.");
      return;
    }
    void onSave({
      type: "sales_return", partyId: invoice.partyId, receivableAccountId: invoice.receivableAccountId,
      originalInvoiceId: invoice.id, returnReason: reason, returnStockMode: mode, date, items
    });
  }

  return <Modal transparent visible animationType="slide" onRequestClose={onClose}>
    <View style={s.formModal}><KeyboardAvoidingView style={s.formKeyboard} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={s.formSheet}>
        <View style={s.sheetHandle} />
        <View style={s.sheetHeading}><View><Text style={s.sheetTitle}>Sales return</Text>
          <Text style={s.sheetSubtitle}>{mode === "physical" ? "Return eligible goods to saleable inventory." : "Create a financial credit against a posted invoice."}</Text></View>
          <Pressable accessibilityLabel="Close sales return" onPress={onClose} style={s.closeButton}><Ionicons name="close" size={19} color={C.muted} /></Pressable>
        </View>
        <ScrollView contentContainerStyle={s.formScroll} keyboardShouldPersistTaps="handled">
          <Text style={s.formSection}>RETURN TREATMENT</Text>
          <View style={s.choiceRail}>{([["financial_only", "Value Adjustment"], ["physical", "Stock Return"]] as const).map(([value, label]) => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ selected: mode === value }} onPress={() => setMode(value)} style={[s.choiceChip, mode === value && s.choiceChipActive]}><Text style={[s.choiceText, mode === value && s.choiceTextActive]}>{label}</Text></Pressable>)}</View>
          <CalendarDatePicker value={date} calendar={calendar} language={language} devanagariDigits={devanagariDigits}
            palette={{ ...C }} onChange={setDate} label="Return date" />
          <Field label="Original invoice" value={query} onChangeText={setQuery} placeholder="Search by invoice number" />
          {loading && <ActivityIndicator color={C.blue} />}
          <View style={s.itemChoices}>{options.map((option) => <Pressable key={option.id} style={s.itemChoice} disabled={loading || saving}
            onPress={() => void select(option.id)}>
            <Ionicons name={invoice?.id === option.id ? "checkmark-circle" : "document-text-outline"} size={18} color={C.blue} />
            <View style={s.itemChoiceCopy}><Text style={s.itemChoiceName}>{option.invoiceNo || "Invoice"}</Text>
              <Text style={s.itemChoicePrice}>{option.party?.name}</Text></View>
            <Text style={s.itemChoicePrice}>{money(option.total)}</Text>
          </Pressable>)}</View>
          {invoice && <>
            <Text style={s.formSection}>{invoice.invoiceNumber} · {invoice.party?.name}</Text>
            {(invoice.items as RecordRow[]).filter((line) => line.itemId).map((line) => <View key={line.id} style={s.saleLineCard}>
              <Text style={s.itemChoiceName}>{line.description || line.itemName}</Text>
              <Text style={s.itemChoicePrice}>{line.returnableQty ?? line.qty} available · {money(line.rate)} per unit</Text>
              <Field label="Return quantity" value={quantities[line.id] ?? ""} keyboardType="decimal-pad" placeholder="0"
                onChangeText={(qty) => setQuantities((previous) => ({ ...previous, [line.id]: qty }))} />
              {mode === "physical" && line.item?.type !== "services" && line.item?.trackInventory !== false && <>
                {warehouses.length > 0 && <>
                <Text style={s.formSection}>RETURN WAREHOUSE</Text>
                <View style={s.choiceRail}>{warehouses.map((warehouse) => <Pressable key={warehouse.id} accessibilityRole="radio" accessibilityState={{ selected: (warehouseIds[line.id] || line.warehouseId) === warehouse.id }} onPress={() => setWarehouseIds((previous) => ({ ...previous, [line.id]: warehouse.id }))} style={[s.choiceChip, (warehouseIds[line.id] || line.warehouseId) === warehouse.id && s.choiceChipActive]}><Text style={[s.choiceText, (warehouseIds[line.id] || line.warehouseId) === warehouse.id && s.choiceTextActive]}>{warehouse.name}</Text></Pressable>)}</View>
                </>}
                {(line.batchNo || line.lotNo || line.expiryDateBs || line.expiryDate) && <Text style={s.itemChoicePrice}>{[line.batchNo && `Batch ${line.batchNo}`, line.lotNo && `Lot ${line.lotNo}`, (line.expiryDateBs || line.expiryDate) && `Expiry ${line.expiryDateBs || String(line.expiryDate).slice(0, 10)}`].filter(Boolean).join(" · ")}</Text>}
                {line.item?.isSerialized && <>
                  <Text style={s.formSection}>SELECT SERIAL NUMBERS TO RETURN</Text>
                  <View style={s.choiceRail}>{(line.returnableSerialNumbers || []).map((serial: string) => {
                    const selected = (selectedSerials[line.id] || []).includes(serial);
                    return <Pressable key={serial} accessibilityRole="checkbox" accessibilityState={{ checked: selected }} onPress={() => setSelectedSerials((previous) => {
                      const current = previous[line.id] || [];
                      return { ...previous, [line.id]: selected ? current.filter((value) => value !== serial) : [...current, serial] };
                    })} style={[s.choiceChip, selected && s.choiceChipActive]}><Text style={[s.choiceText, selected && s.choiceTextActive]}>{serial}</Text></Pressable>;
                  })}</View>
                </>}
              </>}
            </View>)}
            <Field label="Return reason" value={reason} onChangeText={setReason} placeholder="Reason for the adjustment" />
          </>}
          {!!error && <Text accessibilityRole="alert" style={{ color: C.red }}>{error}</Text>}
          <Pressable accessibilityRole="button" style={s.primaryButton} disabled={!invoice || loading || saving} onPress={save}>
            <Text style={{ color: "#fff", fontWeight: "700" }}>{saving ? "Saving…" : mode === "physical" ? "Save Stock Return" : "Save Value Adjustment"}</Text>
          </Pressable>
        </ScrollView>
      </View>
    </KeyboardAvoidingView></View>
  </Modal>;
}

function PurchaseReturnSheet({ token, saving, calendar, language, devanagariDigits, warehouses, onClose, onSave }: {
  token: string;
  saving: boolean;
  calendar: AppPreferences["calendar"];
  language: AppPreferences["language"];
  devanagariDigits: boolean;
  warehouses: RecordRow[];
  onClose: () => void;
  onSave: (payload: RecordRow) => void;
}) {
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<RecordRow[]>([]);
  const [purchase, setPurchase] = useState<RecordRow | null>(null);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [warehouseIds, setWarehouseIds] = useState<Record<string, string>>({});
  const [selectedSerials, setSelectedSerials] = useState<Record<string, string[]>>({});
  const [mode, setMode] = useState<"financial_only" | "physical">("financial_only");
  const [reason, setReason] = useState("");
  const [creditNo, setCreditNo] = useState("");
  const [creditDate, setCreditDate] = useState(localIsoDate());
  const [date, setDate] = useState(localIsoDate());
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      void api<{ items?: RecordRow[]; data?: RecordRow[] }>(
        `/vouchers?voucherType=purchase&status=posted&take=30&q=${encodeURIComponent(query.trim())}`, {}, token
      ).then((data) => { if (active) setOptions(data.data ?? data.items ?? []); })
        .catch((err) => { if (active) setError(apiMessage(err)); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [token, query]);

  const requiresCreditNote = Boolean(purchase && (purchase.lines as RecordRow[]).some((line) =>
    Number(quantities[line.id] || 0) > 0 && Number(line.taxAmount) > 0
  ));

  async function select(id: string) {
    setLoading(true); setError(""); setPurchase(null); setQuantities({}); setWarehouseIds({}); setSelectedSerials({});
    try { setPurchase(await api<RecordRow>(`/vouchers/${id}`, {}, token)); }
    catch (err) { setError(apiMessage(err)); }
    finally { setLoading(false); }
  }

  function save() {
    if (!purchase || saving || !date) return;
    setError("");
    if (!reason.trim() || /^other[\s.:,-]*$/i.test(reason.trim())) {
      setError("Enter a reason for this return."); return;
    }
    const lines: RecordRow[] = [];
    for (const line of purchase.lines as RecordRow[]) {
      const entered = quantities[line.id];
      if (!entered || Number(entered) === 0) continue;
      const qty = Number(entered);
      if (!Number.isFinite(qty) || qty <= 0 || qty > Number(line.returnableQty ?? line.qty)) {
        setError(`Check the available quantity for ${line.description || line.item?.name || "the selected item"}.`); return;
      }
      const tracked = mode === "physical" && line.item?.type !== "services" && line.item?.trackInventory !== false;
      const warehouseId = warehouseIds[line.id] || line.warehouseId || "";
      if (tracked && warehouses.length > 0 && !warehouseId) {
        setError(`Choose the warehouse for ${line.description || line.item?.name || "the selected item"}.`); return;
      }
      const serialNumbers = selectedSerials[line.id] || [];
      if (tracked && line.item?.isSerialized && (!Number.isInteger(qty) || serialNumbers.length !== qty)) {
        setError(`Select exactly ${qty} available serial numbers for ${line.description || line.item?.name || "the selected item"}.`); return;
      }
      lines.push({ originalLineId: line.id, itemId: line.itemId, qty,
        ...(tracked ? { warehouseId: warehouseId || undefined, serialNumbers } : {}) });
    }
    if (!lines.length) { setError("Enter a quantity on at least one original purchase line."); return; }
    if (requiresCreditNote && !creditNo.trim()) {
      setError("Enter the supplier credit note number and date for the VAT adjustment."); return;
    }
    onSave({
      voucherType: "purchase_return", partyId: purchase.partyId, originalPurchaseId: purchase.id,
      returnReason: reason.trim(), returnStockMode: mode, voucherDate: new Date(`${date}T12:00:00.000Z`).toISOString(),
      voucherDateBs: bsDateForAd(date), lines,
      ...(requiresCreditNote ? { supplierCreditNoteNo: creditNo.trim(), supplierCreditNoteDate: new Date(`${creditDate}T12:00:00.000Z`).toISOString() } : {})
    });
  }

  return <Modal transparent visible animationType="slide" onRequestClose={onClose}>
    <View style={s.formModal}><KeyboardAvoidingView style={s.formKeyboard} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={s.formSheet}><View style={s.sheetHandle} />
        <View style={s.sheetHeading}><View><Text style={s.sheetTitle}>Purchase return</Text><Text style={s.sheetSubtitle}>{mode === "physical" ? "Return eligible goods to the supplier from current stock." : "Create a financial supplier credit against a posted purchase."}</Text></View>
          <Pressable accessibilityLabel="Close purchase return" onPress={onClose} style={s.closeButton}><Ionicons name="close" size={19} color={C.muted} /></Pressable></View>
        <ScrollView contentContainerStyle={s.formScroll} keyboardShouldPersistTaps="handled">
          <Text style={s.formSection}>RETURN TREATMENT</Text>
          <View style={s.choiceRail}>
            {([["financial_only", "Value Adjustment"], ["physical", "Stock Return"]] as const).map(([value, label]) => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ selected: mode === value }} onPress={() => setMode(value)} style={[s.choiceChip, mode === value && s.choiceChipActive]}><Text style={[s.choiceText, mode === value && s.choiceTextActive]}>{label}</Text></Pressable>)}
          </View>
          <CalendarDatePicker value={date} calendar={calendar} language={language} devanagariDigits={devanagariDigits} palette={{ ...C }} onChange={setDate} label="Return date" />
          <Field label="Original purchase" value={query} onChangeText={setQuery} placeholder="Search by purchase number, supplier, or memo" />
          {loading && <ActivityIndicator color={C.blue} />}
          <View style={s.itemChoices}>{options.map((option) => <Pressable key={option.id} style={s.itemChoice} disabled={loading || saving} onPress={() => void select(option.id)}>
            <Ionicons name={purchase?.id === option.id ? "checkmark-circle" : "document-text-outline"} size={18} color={C.blue} />
            <View style={s.itemChoiceCopy}><Text style={s.itemChoiceName}>{option.voucherNumber || option.vendorInvoiceNo || "Purchase"}</Text><Text style={s.itemChoicePrice}>{option.party?.name}</Text></View>
            <Text style={s.itemChoicePrice}>{money(option.total || option.grandTotal)}</Text>
          </Pressable>)}</View>
          {purchase && <>
            <Text style={s.formSection}>{purchase.voucherNumber} · {purchase.party?.name}</Text>
            {(purchase.lines as RecordRow[]).filter((line) => line.itemId && Number(line.qty) > 0).map((line) => <View key={line.id} style={s.saleLineCard}>
              <Text style={s.itemChoiceName}>{line.description || line.item?.name || "Item"}</Text>
              <Text style={s.itemChoicePrice}>{line.returnableQty ?? line.qty} available</Text>
              <Field label="Return quantity" value={quantities[line.id] ?? ""} keyboardType="decimal-pad" placeholder="0" onChangeText={(qty) => setQuantities((previous) => ({ ...previous, [line.id]: qty }))} />
              {mode === "physical" && line.item?.type !== "services" && line.item?.trackInventory !== false && <>
                {warehouses.length > 0 && <>
                <Text style={s.formSection}>RETURN WAREHOUSE</Text>
                <View style={s.choiceRail}>{warehouses.map((warehouse) => <Pressable key={warehouse.id} accessibilityRole="radio" accessibilityState={{ selected: (warehouseIds[line.id] || line.warehouseId) === warehouse.id }} onPress={() => setWarehouseIds((previous) => ({ ...previous, [line.id]: warehouse.id }))} style={[s.choiceChip, (warehouseIds[line.id] || line.warehouseId) === warehouse.id && s.choiceChipActive]}><Text style={[s.choiceText, (warehouseIds[line.id] || line.warehouseId) === warehouse.id && s.choiceTextActive]}>{warehouse.name}</Text></Pressable>)}</View>
                </>}
                {(line.batchNo || line.lotNo || line.expiryDateBs || line.expiryDate) && <Text style={s.itemChoicePrice}>{[line.batchNo && `Batch ${line.batchNo}`, line.lotNo && `Lot ${line.lotNo}`, (line.expiryDateBs || line.expiryDate) && `Expiry ${line.expiryDateBs || String(line.expiryDate).slice(0, 10)}`].filter(Boolean).join(" · ")}</Text>}
                {line.item?.isSerialized && <>
                  <Text style={s.formSection}>SELECT SERIAL NUMBERS TO RETURN</Text>
                  <View style={s.choiceRail}>{(line.returnableSerialNumbers || []).map((serial: string) => {
                    const selected = (selectedSerials[line.id] || []).includes(serial);
                    return <Pressable key={serial} accessibilityRole="checkbox" accessibilityState={{ checked: selected }} onPress={() => setSelectedSerials((previous) => {
                      const current = previous[line.id] || [];
                      return { ...previous, [line.id]: selected ? current.filter((value) => value !== serial) : [...current, serial] };
                    })} style={[s.choiceChip, selected && s.choiceChipActive]}><Text style={[s.choiceText, selected && s.choiceTextActive]}>{serial}</Text></Pressable>;
                  })}</View>
                </>}
              </>}
            </View>)}
            <Field label="Return reason" value={reason} onChangeText={setReason} placeholder="Reason for the supplier credit" />
            {requiresCreditNote && <>
              <Field label="Supplier credit note number (if VAT is returned)" value={creditNo} onChangeText={setCreditNo} placeholder="Credit note reference" />
              <CalendarDatePicker value={creditDate} calendar={calendar} language={language} devanagariDigits={devanagariDigits} palette={{ ...C }} onChange={setCreditDate} label="Supplier credit note date" />
            </>}
          </>}
          {!!error && <Text accessibilityRole="alert" style={{ color: C.red }}>{error}</Text>}
          <Pressable accessibilityRole="button" style={s.primaryButton} disabled={!purchase || loading || saving} onPress={save}><Text style={{ color: "#fff", fontWeight: "700" }}>{saving ? "Saving…" : mode === "physical" ? "Save Stock Return" : "Save Value Adjustment"}</Text></Pressable>
        </ScrollView>
      </View>
    </KeyboardAvoidingView></View>
  </Modal>;
}

function SaleSheet({ visible, documentType, calendar, language, devanagariDigits, palette, onClose, catalog, parties, items, company, online, saving, onSave }: {
  documentType: InvoiceDraftInput["type"];
  calendar: AppPreferences["calendar"]; language: AppPreferences["language"]; devanagariDigits: boolean; palette: typeof C;
  visible: boolean; onClose: () => void; catalog: SaleCatalog | null; parties: RecordRow[]; items: RecordRow[]; company: RecordRow | null;
  online: boolean; saving: boolean; onSave: (draft: InvoiceDraftInput) => void;
}) {
  const [party, setParty] = useState<RecordRow | null>(null);
  const [date, setDate] = useState(localIsoDate());
  const [dueDate, setDueDate] = useState("");
  const [lines, setLines] = useState<SaleLine[]>([]);
  const [itemSearch, setItemSearch] = useState("");
  const [saleLineMode, setSaleLineMode] = useState<"inventory" | "service">("inventory");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [discountId, setDiscountId] = useState("");
  const [discountAmount, setDiscountAmount] = useState("");
  const [memo, setMemo] = useState("");
  const [additionalNote, setAdditionalNote] = useState("");
  const [paymentMethodId, setPaymentMethodId] = useState("");
  const [saleTypeId, setSaleTypeId] = useState("");
  const customers = parties.filter((entry) => entry.type === "customer" || entry.type === "both");
  const discounts = (catalog?.billSundries || []).filter((entry) => entry.type === "less" && entry.accountId);
  const subtotal = lines.reduce((sum, line) => sum + line.qty * line.rate, 0);
  const vatDateEligible = company?.taxRegistrationStatus === "vat_registered" &&
    (!company.vatEffectiveDate || Date.parse(date) >= Date.parse(String(company.vatEffectiveDate)));
  const outputVat = vatDateEligible ? lines.reduce((sum, line) => {
    const assigned = Array.isArray(line.item.taxCodeIds) ? line.item.taxCodeIds : line.item.taxCodeId ? [line.item.taxCodeId] : [];
    return sum + line.taxCodeIds.filter((id) => assigned.includes(id)).reduce((lineSum, id) => {
      const tax = catalog?.taxes.find((entry) => entry.id === id);
      return lineSum + (tax?.treatment === "standard" ? line.qty * line.rate * Number(tax.rate) / 100 : 0);
    }, 0);
  }, 0) : 0;
  const selectedDiscount = discounts.find((entry) => entry.id === discountId);
  const filteredItems = items.filter((entry) => (saleLineMode === "inventory" ? entry.type !== "service" && entry.type !== "services" && entry.trackInventory !== false : entry.type === "service" || entry.type === "services" || entry.trackInventory === false) && `${entry.name} ${entry.sku || ""} ${entry.code || ""} ${entry.barcode || ""}`.toLowerCase().includes(itemSearch.trim().toLowerCase()));

  useEffect(() => {
    if (visible) return;
    setParty(null);
    setDate(localIsoDate());
    setDueDate("");
    setLines([]);
    setItemSearch("");
    setScannerOpen(false);
    setDiscountId("");
    setDiscountAmount("");
    setMemo("");
    setAdditionalNote("");
    setPaymentMethodId("");
    setSaleTypeId("");
  }, [visible]);

  const addItem = (item: RecordRow) => {
    setLines((current) => {
      const existing = current.find((line) => line.item.id === item.id);
      if (existing) return current.map((line) => line.item.id === item.id ? { ...line, qty: line.qty + 1 } : line);
      const taxCodeIds = Array.isArray(item.taxCodeIds) ? item.taxCodeIds : item.taxCodeId ? [item.taxCodeId] : [];
      return [...current, { item, qty: 1, rate: Number(item.salesPrice || 0), taxCodeIds }];
    });
  };

  const setLine = (index: number, patch: Partial<SaleLine>) => {
    setLines((current) => current.map((line, lineIndex) => lineIndex === index ? { ...line, ...patch } : line));
  };

  const toggleTax = (index: number, taxId: string) => {
    const line = lines[index];
    if (!line) return;
    const assignedTaxIds: string[] = Array.isArray(line.item.taxCodeIds) ? line.item.taxCodeIds : line.item.taxCodeId ? [line.item.taxCodeId] : [];
    if (!assignedTaxIds.includes(taxId)) return;
    const taxCodeIds = line.taxCodeIds.includes(taxId)
      ? line.taxCodeIds.filter((id) => id !== taxId)
      : [...line.taxCodeIds, taxId];
    setLine(index, { taxCodeIds });
  };

  const submit = () => {
    if (!party || !lines.length) return;
    if (dueDate && dueDate < date) {
      Alert.alert("Check due date", "The due date cannot be before the invoice date.");
      return;
    }
    if (documentType === "sales" && !paymentMethodId) {
      Alert.alert("Payment method required", "Choose the payment method classification for this sales invoice.");
      return;
    }
    const receivableAccountId = party.receivableAccountId || catalog?.accounts.find((account) => account.code === "1121" || /accounts receivable/i.test(account.name || ""))?.id;
    if (!receivableAccountId) {
      Alert.alert("Customer account required", "Add a receivable account to this customer in Lekhaly before creating a sale.");
      return;
    }
    if (lines.some((line) => !Number.isFinite(line.qty) || line.qty <= 0 || !Number.isFinite(line.rate) || line.rate < 0)) {
      Alert.alert("Check item quantities", "Each item needs a quantity above zero and a valid non-negative price.");
      return;
    }
    const discount = Number(discountAmount || 0);
    if (!Number.isFinite(discount) || discount < 0 || discount > subtotal) {
      Alert.alert("Check discount", "The discount must be a valid amount no greater than the item subtotal.");
      return;
    }
    if (discount > 0 && !selectedDiscount) {
      Alert.alert("Discount account required", "Choose a configured discount charge before applying a discount.");
      return;
    }

    onSave({
      type: documentType,
      partyId: party.id,
      date: new Date(`${date}T12:00:00.000Z`).toISOString(),
      dateBs: bsDateForAd(date),
      ...(dueDate ? { dueDate: new Date(`${dueDate}T12:00:00.000Z`).toISOString(), dueDateBs: bsDateForAd(dueDate) } : {}),
      receivableAccountId,
      items: lines.map((line) => ({
        itemId: line.item.id,
        description: line.item.name,
        qty: line.qty,
        rate: line.rate,
        ...(line.taxCodeIds.length ? { taxCodeIds: line.taxCodeIds } : {})
      })),
      ...(discount > 0 && selectedDiscount ? {
        sundries: [{ billSundryId: selectedDiscount.id, name: selectedDiscount.name, type: "less" as const, amount: discount }]
      } : {}),
      ...(memo.trim() ? { memo: memo.trim() } : {}),
      ...(additionalNote.trim() ? { additionalNote: additionalNote.trim() } : {}),
      ...(paymentMethodId ? { paymentMethodId } : {}),
      ...(saleTypeId ? { saleTypeId } : {})
    });
  };

  return <><Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}><View style={s.formModal}><KeyboardAvoidingView style={s.formKeyboard} behavior={Platform.OS === "ios" ? "padding" : undefined}><View style={s.formSheet}><View style={s.sheetHandle} /><View style={s.sheetHeading}><View><Text style={s.sheetTitle}>{documentType === "sales_return" ? "New sales return" : "New sales invoice"}</Text><Text style={s.sheetSubtitle}>{documentType === "sales_return" ? "Prepare a customer credit draft." : online ? "Save a draft, then review and post it." : "Offline mode · this sale will be saved as a proforma."}</Text></View><Pressable onPress={onClose} style={s.closeButton}><Ionicons name="close" size={19} color={C.muted} /></Pressable></View>
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.formScroll}>
      {!online && <View style={s.offlineFormNotice}><Ionicons name="cloud-offline-outline" size={16} color={C.amber} /><Text style={s.offlineFormText}>Prices and tax options are from the last successful cache.</Text></View>}
    <Text style={[s.formSection, { marginTop: 14 }]}>LINE TYPE - DEFAULT FOR NEXT LINE</Text>
    <View style={s.choiceRail}><Pressable style={[s.choiceChip, saleLineMode === "inventory" && s.choiceChipActive]} onPress={() => setSaleLineMode("inventory")}><Text style={[s.choiceText, saleLineMode === "inventory" && s.choiceTextActive]}>Inventory item</Text></Pressable><Pressable style={[s.choiceChip, saleLineMode === "service" && s.choiceChipActive]} onPress={() => setSaleLineMode("service")}><Text style={[s.choiceText, saleLineMode === "service" && s.choiceTextActive]}>Service item</Text></Pressable></View>
    <CalendarDatePicker value={date} calendar={calendar} language={language} devanagariDigits={devanagariDigits} palette={palette} onChange={setDate} label="Invoice date" />
    <Pressable style={[s.choiceChip, { alignSelf: "flex-start", marginTop: 8 }]} onPress={() => setDueDate((value) => value ? "" : localIsoDate())}><Text style={s.choiceText}>{dueDate ? "Clear due date" : "Set due date (optional)"}</Text></Pressable>
    {!!dueDate && <CalendarDatePicker value={dueDate} calendar={calendar} language={language} devanagariDigits={devanagariDigits} palette={palette} onChange={setDueDate} label="Due date" />}
    <Text style={[s.formSection, { marginTop: 14 }]}>CUSTOMER</Text>
      {customers.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.choiceRail}>{customers.map((entry) => <Pressable key={entry.id} onPress={() => setParty(entry)} style={[s.choiceChip, party?.id === entry.id && s.choiceChipActive]}><Text numberOfLines={1} style={[s.choiceText, party?.id === entry.id && s.choiceTextActive]}>{entry.name}</Text></Pressable>)}</ScrollView> : <Text style={s.emptyFieldHint}>No cached customers. Connect once to load sale options.</Text>}
      <Text style={[s.formSection, { marginTop: 19 }]}>ITEMS</Text>
      <View style={{ flexDirection: "row", gap: 8 }}><TextInput value={itemSearch} onChangeText={setItemSearch} style={[s.searchInput, { flex: 1 }]} placeholder="Search item, SKU or barcode" placeholderTextColor="#A7B0BF" /><Pressable style={s.secondaryButtonSmall} accessibilityLabel="Scan barcode" onPress={() => setScannerOpen(true)}><Ionicons name="barcode-outline" size={20} color={C.blue} /></Pressable></View>
      {filteredItems.length ? <View style={s.itemChoices}>{filteredItems.slice(0, 40).map((entry) => <Pressable key={entry.id} onPress={() => addItem(entry)} style={s.itemChoice}><View style={s.itemChoiceMark}><Ionicons name="add-circle-outline" size={17} color={C.blue} /></View><View style={s.itemChoiceCopy}><Text style={s.itemChoiceName} numberOfLines={1}>{entry.name}</Text><Text style={s.itemChoicePrice}>{entry.sku || entry.code || entry.unit || "Product"}</Text></View><Text style={s.itemChoicePrice}>{money(entry.salesPrice)}</Text></Pressable>)}</View> : <Text style={s.emptyFieldHint}>No matching cached products.</Text>}
      {lines.map((line, index) => <View key={line.item.id} style={s.saleLineCard}>
        <View style={s.saleLineHeading}><View style={{ flex: 1 }}><Text style={s.itemChoiceName} numberOfLines={1}>{line.item.name}</Text><Text style={s.itemChoicePrice}>{String(line.item.taxTreatment || "unclassified").replace("_", " ")} · {vatDateEligible && line.item.taxTreatment === "standard" ? "VAT calculated from assigned tax code" : "no VAT charged"}</Text></View><Pressable onPress={() => setLines((current) => current.filter((_, i) => i !== index))}><Ionicons name="trash-outline" size={16} color={C.red} /></Pressable></View>
        <View style={s.saleLineInputs}>
          <View style={s.saleLineField}><Text style={s.fieldLabel}>QTY</Text><TextInput keyboardType="decimal-pad" value={String(line.qty)} onChangeText={(value) => setLine(index, { qty: Number(value) })} style={s.smallInput} /></View>
          <View style={s.saleLineField}><Text style={s.fieldLabel}>RATE</Text><TextInput keyboardType="decimal-pad" value={String(line.rate)} onChangeText={(value) => setLine(index, { rate: Number(value) })} style={s.smallInput} /></View>
          <Text style={s.saleLineAmount}>{money(line.qty * line.rate)}</Text>
        </View>
        {!!catalog?.taxes.length && <View style={s.taxChoices}>{catalog.taxes.filter((tax) => {
          const assignedTaxIds: string[] = Array.isArray(line.item.taxCodeIds) ? line.item.taxCodeIds : line.item.taxCodeId ? [line.item.taxCodeId] : [];
          return assignedTaxIds.includes(tax.id);
        }).map((tax) => <Pressable key={tax.id} onPress={() => toggleTax(index, tax.id)} style={[s.taxChip, line.taxCodeIds.includes(tax.id) && s.taxChipActive]}><Text style={[s.taxChipText, line.taxCodeIds.includes(tax.id) && s.choiceTextActive]}>{tax.name} · {Number(tax.rate)}%</Text></Pressable>)}</View>}
      </View>)}
      <Text style={[s.formSection, { marginTop: 18 }]}>DISCOUNT</Text>
      {discounts.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.choiceRail}>{discounts.map((entry) => <Pressable key={entry.id} onPress={() => setDiscountId(entry.id)} style={[s.choiceChip, discountId === entry.id && s.choiceChipActive]}><Text style={[s.choiceText, discountId === entry.id && s.choiceTextActive]}>{entry.name}</Text></Pressable>)}</ScrollView> : <Text style={s.emptyFieldHint}>Configure a discount account to apply invoice discounts.</Text>}
      {!!discountId && <Field label="DISCOUNT AMOUNT" value={discountAmount} onChangeText={setDiscountAmount} placeholder="0.00" keyboardType="decimal-pad" />}
      <Text style={[s.formSection, { marginTop: 16 }]}>{documentType === "sales" ? "PAYMENT METHOD *" : "PAYMENT METHOD"}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.choiceRail}>
        {(catalog?.paymentMethods || []).map((method) => <Pressable key={method.id} onPress={() => setPaymentMethodId(method.id)} style={[s.choiceChip, paymentMethodId === method.id && s.choiceChipActive]}><Text style={[s.choiceText, paymentMethodId === method.id && s.choiceTextActive]}>{method.name}</Text></Pressable>)}
        {!!paymentMethodId && <Pressable onPress={() => setPaymentMethodId("")} style={s.choiceChip}><Text style={s.choiceText}>Clear</Text></Pressable>}
      </ScrollView>
      {!!catalog?.saleTypes.length && <>
        <Text style={[s.formSection, { marginTop: 14 }]}>SALES TRADE TYPE</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.choiceRail}>{catalog.saleTypes.map((type) => <Pressable key={type.id} onPress={() => setSaleTypeId(type.id)} style={[s.choiceChip, saleTypeId === type.id && s.choiceChipActive]}><Text style={[s.choiceText, saleTypeId === type.id && s.choiceTextActive]}>{type.name}</Text></Pressable>)}</ScrollView>
      </>}
      <Field label="MEMO" value={memo} onChangeText={setMemo} placeholder="Invoice reference or short memo" />
      <Field label="NOTES" value={additionalNote} onChangeText={setAdditionalNote} placeholder="Additional customer-facing notes" />
      <View style={s.totalPreview}><View><Text style={s.totalLabel}>ESTIMATED TOTAL</Text><Text style={s.totalCaption}>{lines.length} line{lines.length === 1 ? "" : "s"} · {vatDateEligible ? `VAT ${money(outputVat)}` : "no VAT charged for this company/date"}</Text></View><Text style={s.totalAmount}>{money(subtotal - Number(discountAmount || 0) + outputVat)}</Text></View>
    </ScrollView>
    <PrimaryButton label={online ? "Save invoice draft" : "Save proforma offline"} onPress={submit} busy={saving} disabled={!party || !lines.length} />
    <Text style={s.draftHint}><Ionicons name={online ? "cloud-outline" : "cloud-offline-outline"} size={14} color={online ? C.muted : C.amber} />  {online ? "The draft will not receive an invoice number until posted" : "Queued for automatic sync; the final invoice number comes from the server"}</Text>
  </View></KeyboardAvoidingView></View></Modal><BarcodeScannerSheet visible={scannerOpen} onClose={() => setScannerOpen(false)} palette={palette} onScan={(barcode) => {
    const matched = items.find((entry) => [entry.barcode, entry.sku, entry.code].some((value) => String(value || "").toLowerCase() === barcode.toLowerCase()));
    if (matched) addItem(matched); else { setItemSearch(barcode); Alert.alert("Barcode not matched", "No cached item matches this barcode. Search the catalog after reconnecting."); }
  }} /></>;
}

function TransactionSheet({ visible, onClose, kind, calendar, language, devanagariDigits, palette, catalog, parties, online, saving, company, canPost, onSave }: {
  visible: boolean;
  onClose: () => void;
  kind: "receipt" | "payment" | "purchase";
  calendar: AppPreferences["calendar"]; language: AppPreferences["language"]; devanagariDigits: boolean; palette: typeof C;
  catalog: SaleCatalog | null;
  parties: RecordRow[];
  company: RecordRow | null;
  online: boolean;
  saving: boolean;
  canPost: boolean;
  onSave: (payload: RecordRow) => void;
}) {
  type PurchaseLine = { id: string; kind: "item" | "expense"; itemId: string; accountId: string; qty: string; rate: string; description: string; taxCodeId: string; inputVatCharged: boolean; recoveryPercent: string };
  const [party, setParty] = useState<RecordRow | null>(null);
  const [date, setDate] = useState(localIsoDate());
  const [dueDate, setDueDate] = useState("");
  const [cashAccountId, setCashAccountId] = useState("");
  const [expenseAccountId, setExpenseAccountId] = useState("");
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  const [purchaseEvidence, setPurchaseEvidence] = useState("");
  const [paymentMethodId, setPaymentMethodId] = useState("");
  const [purchaseTypeId, setPurchaseTypeId] = useState("");
  const [supplierInvoiceDate, setSupplierInvoiceDate] = useState(localIsoDate());
  const [alternativeEvidence, setAlternativeEvidence] = useState(false);
  const [purchaseLineKind, setPurchaseLineKind] = useState<"item" | "expense">("item");
  const [purchaseLines, setPurchaseLines] = useState<PurchaseLine[]>([]);
  const [purchaseItemSearch, setPurchaseItemSearch] = useState("");
  const accounts = catalog?.accounts || [];
  const controlCode = kind === "receipt" ? "1121" : "3111";
  const controlAccount = accounts.find((account) => account.code === controlCode);
  const cashAccounts = accounts.filter((account) =>
    account.type === "asset" &&
    account.isActive !== false &&
    account.isPostable !== false &&
    account.code !== "1121" &&
    (account.controlPurpose === "cash" || account.controlPurpose === "bank")
  );
  const expenseAccounts = accounts.filter((account) =>
    account.type === "expense" && account.isActive !== false && account.isPostable !== false
  );
  const eligibleParties = parties.filter((entry) => kind === "receipt"
    ? entry.type === "customer" || entry.type === "both"
    : entry.type === "supplier" || entry.type === "both");

  useEffect(() => {
    if (visible) return;
    setParty(null);
    setDate(localIsoDate());
    setDueDate("");
    setCashAccountId("");
    setExpenseAccountId("");
    setAmount("");
    setMemo("");
    setPurchaseEvidence("");
    setPaymentMethodId("");
    setPurchaseTypeId("");
    setSupplierInvoiceDate(localIsoDate());
    setAlternativeEvidence(false);
    setPurchaseLineKind("item");
    setPurchaseLines([]);
    setPurchaseItemSearch("");
  }, [visible, kind]);

  const purchaseItems = (catalog?.items || []).filter((item) => item.isActive !== false &&
    `${item.name} ${item.sku || ""} ${item.code || ""}`.toLowerCase().includes(purchaseItemSearch.trim().toLowerCase()));
  const purchaseExpenseAccounts = accounts.filter((account) => account.type === "expense" && account.isActive !== false && account.isPostable !== false);
  const companyVatEligibleForDate = company?.taxRegistrationStatus === "vat_registered" &&
    (!company.vatEffectiveDate || Date.parse(date) >= Date.parse(String(company.vatEffectiveDate)));
  const updatePurchaseLine = (id: string, patch: Partial<PurchaseLine>) => setPurchaseLines((current) => current.map((line) => line.id === id ? { ...line, ...patch } : line));
  const addPurchaseItem = (item: RecordRow) => {
    setPurchaseLines((current) => [...current, { id: Crypto.randomUUID(), kind: "item", itemId: item.id, accountId: item.expenseAccountId || "", qty: "1", rate: String(Number(item.purchasePrice ?? item.costPrice ?? 0)), description: item.name, taxCodeId: item.taxCodeId || "", inputVatCharged: false, recoveryPercent: "100" }]);
    setPurchaseItemSearch("");
  };
  const addPurchaseExpenseLine = () => setPurchaseLines((current) => [...current, { id: Crypto.randomUUID(), kind: "expense", itemId: "", accountId: "", qty: "1", rate: "", description: "", taxCodeId: "", inputVatCharged: false, recoveryPercent: "100" }]);

  const submit = () => {
    const value = kind === "purchase" ? purchaseLines.reduce((sum, line) => {
      const base = (Number(line.qty) || 0) * (Number(line.rate) || 0);
      const tax = catalog?.taxes.find((candidate) => candidate.id === line.taxCodeId);
      return sum + base + (line.inputVatCharged && tax ? base * Number(tax.rate) / 100 : 0);
    }, 0) : Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      Alert.alert("Check amount", "Enter an amount greater than zero.");
      return;
    }
    if (kind === "purchase" && dueDate && dueDate < date) {
      Alert.alert("Check due date", "The due date cannot be before the supplier invoice date.");
      return;
    }
    const cashAccount = cashAccounts.find((account) => account.id === cashAccountId);
    if (kind !== "purchase" && !cashAccount) {
      Alert.alert("Cash or bank account required", "Choose the account where money is received or paid.");
      return;
    }
    if ((kind === "receipt" || kind === "purchase") && !party) {
      Alert.alert(kind === "purchase" ? "Supplier required" : "Customer required", "Choose the party for this transaction.");
      return;
    }
    if (kind === "purchase" && !purchaseLines.length) {
      Alert.alert("Purchase lines required", "Add at least one stock, service, or expense line to the supplier bill.");
      return;
    }
    if (kind === "purchase" && purchaseLines.some((line) => !line.accountId || Number(line.qty) <= 0 || !Number.isFinite(Number(line.rate)) || Number(line.rate) < 0)) {
      Alert.alert("Complete purchase lines", "Every purchase line needs an account, a positive quantity, and a valid unit cost."); return;
    }
    if (kind === "purchase" && purchaseLines.some((line) => line.inputVatCharged && !line.taxCodeId)) {
      Alert.alert("Select the VAT code", "Choose the tax code shown on the supplier invoice for each line where VAT was charged."); return;
    }
    if (kind === "purchase" && purchaseLines.some((line) => line.inputVatCharged &&
      (alternativeEvidence || !supplierInvoiceDate || !purchaseEvidence.trim() ||
        party?.taxRegistrationStatus !== "vat_registered"))) {
      Alert.alert("VAT invoice evidence required", "Supplier VAT can be recorded only from an invoice for a VAT-registered supplier. Alternative references do not establish a VAT invoice."); return;
    }
    if (kind === "purchase" && purchaseLines.some((line) => !Number.isFinite(Number(line.recoveryPercent)) || Number(line.recoveryPercent) < 0 || Number(line.recoveryPercent) > 100)) {
      Alert.alert("Check VAT recovery", "VAT recovery must be between 0 and 100 percent."); return;
    }
    if (kind === "purchase" && !paymentMethodId) {
      Alert.alert("Payment method required", "Choose the payment method classification for this supplier invoice.");
      return;
    }
    if (kind === "purchase" && (!purchaseEvidence.trim() || (!alternativeEvidence && !supplierInvoiceDate))) {
      Alert.alert("Purchase evidence required", "Enter the supplier invoice number and date or an alternative evidence reference.");
      return;
    }
    if (kind === "receipt" && !controlAccount?.id && !party?.receivableAccountId) {
      Alert.alert("Receivables account unavailable", "Configure an Accounts Receivable account before recording customer receipts.");
      return;
    }
    if (kind === "payment" && !party && !expenseAccountId) {
      Alert.alert("Expense account required", "Choose a vendor or an expense account for this payment.");
      return;
    }
    if (kind === "payment" && party && !controlAccount?.id && !party.payableAccountId) {
      Alert.alert("Payables account unavailable", "Configure an Accounts Payable account before recording vendor payments.");
      return;
    }

    const partyAccountId = kind === "receipt"
      ? party?.receivableAccountId || controlAccount?.id
      : party?.payableAccountId || controlAccount?.id;
    const lines = kind === "receipt"
      ? [
          { accountId: cashAccount!.id, debit: value, credit: 0, description: "Customer receipt" },
          { accountId: partyAccountId, partyId: party?.id, debit: 0, credit: value, description: `Receipt from ${party?.name}` }
        ]
      : kind === "purchase"
        ? [
            ...purchaseLines.map((line) => {
              const net = Number(line.qty) * Number(line.rate);
              const tax = catalog?.taxes.find((candidate) => candidate.id === line.taxCodeId);
              const documentVat = line.inputVatCharged && tax ? Math.round(net * Number(tax.rate) * 100) / 100 : 0;
              return { accountId: line.accountId, ...(line.itemId ? { itemId: line.itemId } : {}), qty: Number(line.qty), debit: net, credit: 0, description: line.description || (line.kind === "expense" ? accounts.find((a) => a.id === line.accountId)?.name : "Supplier purchase"), ...(documentVat > 0 && tax ? { taxCodeId: tax.id, taxAmount: documentVat, inputVatCharged: true, inputVatRecoveryPercent: companyVatEligibleForDate ? Number(line.recoveryPercent) : 0 } : {}) };
            }),
            { accountId: partyAccountId, partyId: party?.id, debit: 0, credit: value, description: `Payable to ${party?.name}` }
          ]
        : party
        ? [
            { accountId: partyAccountId, partyId: party.id, debit: value, credit: 0, description: `Payment to ${party.name}` },
            { accountId: cashAccount!.id, debit: 0, credit: value, description: "Vendor payment" }
          ]
        : [
            { accountId: expenseAccountId, debit: value, credit: 0, description: "Expense" },
            { accountId: cashAccount!.id, debit: 0, credit: value, description: "Expense payment" }
          ];
    onSave({
      voucherType: kind,
      voucherDate: new Date(`${date}T12:00:00.000Z`).toISOString(),
      voucherDateBs: bsDateForAd(date),
      ...(kind === "purchase" && dueDate ? { dueDate: new Date(`${dueDate}T12:00:00.000Z`).toISOString(), dueDateBs: bsDateForAd(dueDate) } : {}),
      ...(party ? { partyId: party.id } : {}),
      ...(kind === "purchase" ? { paymentMethodId, ...(purchaseTypeId ? { purchaseTypeId } : {}) } : {}),
      ...(kind === "purchase" ? alternativeEvidence
        ? { purchaseDocumentKind: "alternative", referenceNo: purchaseEvidence.trim() }
        : { purchaseDocumentKind: "supplier_invoice", vendorInvoiceNo: purchaseEvidence.trim(), vendorInvoiceDate: supplierInvoiceDate }
        : {}),
      memo: memo.trim() || (kind === "receipt" ? "Customer receipt" : kind === "purchase" ? "Supplier purchase" : party ? "Vendor payment" : "Expense payment"),
      lines
    });
  };

  const title = kind === "receipt" ? "Receive money" : kind === "purchase" ? "Purchase bill" : "Record expense or payment";
  const needsCashAccount = kind !== "purchase";
  const needsExpenseAccount = kind === "payment" && !party;
  const purchaseTotal = purchaseLines.reduce((sum, line) => {
    const base = (Number(line.qty) || 0) * (Number(line.rate) || 0);
    const tax = catalog?.taxes.find((candidate) => candidate.id === line.taxCodeId);
    return sum + base + (line.inputVatCharged && tax ? base * Number(tax.rate) / 100 : 0);
  }, 0);
  return <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}>
    <View style={s.formModal}><KeyboardAvoidingView style={s.formKeyboard} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={s.formSheet}><View style={s.sheetHandle} />
      <View style={s.sheetHeading}><View><Text style={s.sheetTitle}>{title}</Text><Text style={s.sheetSubtitle}>{online ? "Review the details before saving this voucher." : "Offline mode · saved locally as a proforma."}</Text></View><Pressable onPress={onClose} style={s.closeButton}><Ionicons name="close" size={19} color={C.muted} /></Pressable></View>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.formScroll}>
          {!online && <View style={s.offlineFormNotice}><Ionicons name="cloud-offline-outline" size={16} color={C.amber} /><Text style={s.offlineFormText}>This transaction will not affect balances until the server confirms the sync.</Text></View>}
        {kind === "purchase" && <><Text style={[s.formSection, { marginTop: 14 }]}>LINE TYPE - DEFAULT FOR NEXT LINE</Text><View style={s.choiceRail}><Pressable style={[s.choiceChip, purchaseLineKind === "item" && s.choiceChipActive]} onPress={() => { setPurchaseLineKind("item"); setPurchaseItemSearch(""); }}><Text style={[s.choiceText, purchaseLineKind === "item" && s.choiceTextActive]}>Inventory item</Text></Pressable><Pressable style={[s.choiceChip, purchaseLineKind === "expense" && s.choiceChipActive]} onPress={() => { setPurchaseLineKind("expense"); setPurchaseItemSearch(""); }}><Text style={[s.choiceText, purchaseLineKind === "expense" && s.choiceTextActive]}>Expense account</Text></Pressable></View></>}
        <CalendarDatePicker value={date} calendar={calendar} language={language} devanagariDigits={devanagariDigits} palette={palette} onChange={setDate} label="Transaction date" />
        {kind === "purchase" && <>
          <Pressable style={[s.choiceChip, { alignSelf: "flex-start", marginTop: 8 }]} onPress={() => setDueDate((value) => value ? "" : localIsoDate())}><Text style={s.choiceText}>{dueDate ? "Clear due date" : "Set due date (optional)"}</Text></Pressable>
          {!!dueDate && <CalendarDatePicker value={dueDate} calendar={calendar} language={language} devanagariDigits={devanagariDigits} palette={palette} onChange={setDueDate} label="Due date" />}
        </>}
        {kind === "purchase" && <>
          <Text style={s.formSection}>PURCHASE TYPE</Text>
          {(catalog?.purchaseTypes || []).length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.choiceRail}>{(catalog?.purchaseTypes || []).map((type) => <Pressable key={type.id} onPress={() => setPurchaseTypeId(type.id)} style={[s.choiceChip, purchaseTypeId === type.id && s.choiceChipActive]}><Text style={[s.choiceText, purchaseTypeId === type.id && s.choiceTextActive]}>{type.name}</Text></Pressable>)}</ScrollView> : <Text style={s.emptyFieldHint}>No purchase trade types are configured.</Text>}
          <Text style={s.formSection}>PAYMENT METHOD *</Text>
          {(catalog?.paymentMethods || []).length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.choiceRail}>
            {(catalog?.paymentMethods || []).map((method) => <Pressable key={method.id} onPress={() => setPaymentMethodId(method.id)} style={[s.choiceChip, paymentMethodId === method.id && s.choiceChipActive]}><Text style={[s.choiceText, paymentMethodId === method.id && s.choiceTextActive]}>{method.name}</Text></Pressable>)}
          </ScrollView> : <Text style={s.emptyFieldHint}>No active payment methods are available. Configure one before posting a supplier invoice.</Text>}
          <View style={s.choiceRail}>
            <Pressable style={[s.choiceChip, !alternativeEvidence && s.choiceChipActive]} onPress={() => setAlternativeEvidence(false)}>
              <Text style={[s.choiceText, !alternativeEvidence && s.choiceTextActive]}>Supplier invoice</Text>
            </Pressable>
            <Pressable style={[s.choiceChip, alternativeEvidence && s.choiceChipActive]} onPress={() => setAlternativeEvidence(true)}>
              <Text style={[s.choiceText, alternativeEvidence && s.choiceTextActive]}>Alternative evidence</Text>
            </Pressable>
          </View>
          <Field label={alternativeEvidence ? "Evidence reference" : "Supplier invoice number"} value={purchaseEvidence}
            onChangeText={setPurchaseEvidence} placeholder={alternativeEvidence ? "Document reference" : "Number on the supplier invoice"} />
          {!alternativeEvidence && <CalendarDatePicker value={supplierInvoiceDate} calendar={calendar} language={language}
            devanagariDigits={devanagariDigits} palette={palette} onChange={setSupplierInvoiceDate} label="Supplier invoice date" />}
        </>}
        <Text style={s.formSection}>{kind === "receipt" ? "CUSTOMER" : kind === "purchase" ? "SUPPLIER" : "VENDOR · OPTIONAL FOR EXPENSES"}</Text>
          {eligibleParties.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.choiceRail}>
            {eligibleParties.map((entry) => <Pressable key={entry.id} onPress={() => setParty(party?.id === entry.id ? null : entry)} style={[s.choiceChip, party?.id === entry.id && s.choiceChipActive]}><Text numberOfLines={1} style={[s.choiceText, party?.id === entry.id && s.choiceTextActive]}>{entry.name}</Text></Pressable>)}
          </ScrollView> : <Text style={s.emptyFieldHint}>No cached {kind === "receipt" ? "customers" : "vendors"}. Connect to load party data.</Text>}
          {kind === "payment" && <Text style={s.draftHint}>Choose a vendor to reduce its payable balance, or leave blank to record an expense.</Text>}
          {kind === "purchase" && <Text style={s.draftHint}>This records a supplier bill against one expense or inventory account. Use a purchase order for item-by-item ordering.</Text>}
          {needsCashAccount && <><Text style={[s.formSection, { marginTop: 16 }]}>CASH OR BANK ACCOUNT</Text>
          {cashAccounts.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.choiceRail}>
            {cashAccounts.map((account) => <Pressable key={account.id} onPress={() => setCashAccountId(account.id)} style={[s.choiceChip, cashAccountId === account.id && s.choiceChipActive]}><Text style={[s.choiceText, cashAccountId === account.id && s.choiceTextActive]}>{account.name}</Text></Pressable>)}
          </ScrollView> : <Text style={s.emptyFieldHint}>No active cash or bank accounts are cached.</Text>}
          </>}
          {kind === "purchase" && <>
            <Text style={[s.formSection, { marginTop: 16 }]}>SUPPLIER BILL LINES - ADD {purchaseLineKind === "item" ? "INVENTORY / SERVICE" : "EXPENSE"}</Text>
            {purchaseLineKind === "item" ? <>
              <TextInput value={purchaseItemSearch} onChangeText={setPurchaseItemSearch} style={s.searchInput} placeholder="Search stock item or service" placeholderTextColor={C.muted} />
              {purchaseItems.slice(0, 12).map((item) => <Pressable key={item.id} style={s.itemChoice} onPress={() => addPurchaseItem(item)}><View style={s.itemChoiceMark}><Ionicons name="add" size={17} color={C.blue} /></View><View style={s.itemChoiceCopy}><Text style={s.itemChoiceName}>{item.name}</Text><Text style={s.itemChoicePrice}>{item.type === "service" || item.trackInventory === false ? "Service" : "Stock item"} · {item.unit || item.baseUnit || "Unit"} · {money(Number(item.purchasePrice ?? item.costPrice ?? 0))}</Text></View></Pressable>)}
            </> : <>
              {purchaseExpenseAccounts.slice(0, 30).map((account) => <Pressable key={account.id} style={s.itemChoice} onPress={() => setPurchaseLines((current) => [...current, { id: Crypto.randomUUID(), kind: "expense", itemId: "", accountId: account.id, qty: "1", rate: "", description: account.name, taxCodeId: "", inputVatCharged: false, recoveryPercent: "100" }])}><View style={s.itemChoiceMark}><Ionicons name="add" size={17} color={C.green} /></View><View style={s.itemChoiceCopy}><Text style={s.itemChoiceName}>{account.code ? `${account.code} · ` : ""}{account.name}</Text><Text style={s.itemChoicePrice}>Add expense line</Text></View></Pressable>)}
            </>}
            {purchaseLines.map((line) => <View key={line.id} style={s.saleLineCard}><View style={s.orderLineHeading}><Text style={s.itemChoiceName} numberOfLines={1}>{line.description || accounts.find((account) => account.id === line.accountId)?.name || "Purchase line"}</Text><Pressable onPress={() => setPurchaseLines((current) => current.filter((entry) => entry.id !== line.id))}><Ionicons name="close-circle-outline" size={19} color={C.red} /></Pressable></View><View style={s.orderLineInputs}><TextInput value={line.qty} onChangeText={(text) => updatePurchaseLine(line.id, { qty: text })} keyboardType="decimal-pad" style={s.smallInput} placeholder="Qty" placeholderTextColor={C.muted} /><TextInput value={line.rate} onChangeText={(text) => updatePurchaseLine(line.id, { rate: text })} keyboardType="decimal-pad" style={[s.smallInput, { flex: 1 }]} placeholder="Unit cost" placeholderTextColor={C.muted} /><Text style={s.orderLineTotal}>{money((Number(line.qty) || 0) * (Number(line.rate) || 0))}</Text></View>
              {!!catalog?.taxes.length && <><Text style={[s.qtyLabel, { marginTop: 8 }]}>SUPPLIER VAT EVIDENCE</Text><View style={s.choiceRail}><Pressable style={[s.choiceChip, !line.inputVatCharged && s.choiceChipActive]} onPress={() => updatePurchaseLine(line.id, { inputVatCharged: false })}><Text style={[s.choiceText, !line.inputVatCharged && s.choiceTextActive]}>No VAT charged</Text></Pressable><Pressable style={[s.choiceChip, line.inputVatCharged && s.choiceChipActive]} onPress={() => updatePurchaseLine(line.id, { inputVatCharged: true })}><Text style={[s.choiceText, line.inputVatCharged && s.choiceTextActive]}>VAT on invoice</Text></Pressable></View>{line.inputVatCharged && <><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.choiceRail}>{catalog.taxes.filter((tax) => tax.isActive !== false).map((tax) => <Pressable key={tax.id} style={[s.choiceChip, line.taxCodeId === tax.id && s.choiceChipActive]} onPress={() => updatePurchaseLine(line.id, { taxCodeId: tax.id })}><Text style={[s.choiceText, line.taxCodeId === tax.id && s.choiceTextActive]}>{tax.name} · {Number(tax.rate)}%</Text></Pressable>)}</ScrollView><Field label={companyVatEligibleForDate ? "VAT RECOVERY %" : "VAT RECOVERY % · 0 (not eligible)"} value={companyVatEligibleForDate ? line.recoveryPercent : "0"} onChangeText={(text) => { if (companyVatEligibleForDate) updatePurchaseLine(line.id, { recoveryPercent: text }); }} placeholder="0–100" keyboardType="decimal-pad" /></>}</>}
            </View>)}
            <View style={s.totalPreview}><Text style={s.totalLabel}>BILL TOTAL</Text><Text style={s.totalAmount}>{money(purchaseTotal)}</Text></View>
          </>}
          {kind !== "purchase" && <Field label="AMOUNT" value={amount} onChangeText={setAmount} placeholder="0.00" keyboardType="decimal-pad" />}
          <Field label="NOTE" value={memo} onChangeText={setMemo} placeholder="Optional transaction note" />
        </ScrollView>
        <PrimaryButton label={online ? canPost ? "Save and post" : "Save draft" : "Save proforma offline"} onPress={submit} busy={saving}
          disabled={(kind === "purchase" ? purchaseLines.length === 0 || purchaseTotal <= 0 : !amount) || (needsCashAccount && !cashAccountId) || ((kind === "receipt" || kind === "purchase") && !party) || (needsExpenseAccount && !expenseAccountId)} />
        <Text style={s.draftHint}><Ionicons name={online ? "cloud-done-outline" : "cloud-offline-outline"} size={14} color={online ? C.muted : C.amber} />  Offline records update account balances only after the server confirms posting.</Text>
      </View>
    </KeyboardAvoidingView></View>
  </Modal>;
}

function SyncStatusBar({ online, pending, lastSyncAt, syncing, notice, onSync }: {
  online: boolean; pending: number; lastSyncAt: string | null; syncing: boolean; notice: string; onSync: () => void;
}) {
  const lastSync = lastSyncAt ? new Date(lastSyncAt).toLocaleString() : "Not synced yet";
  return <View style={s.syncBar}>
    <View style={s.syncBarTop}>
      <View style={s.connectionState}>
        <View style={[s.connectionDot, { backgroundColor: online ? C.green : C.amber }]} />
        <Text style={s.connectionText}>{online ? "Online" : "Offline"}</Text>
      </View>
      <Text style={s.syncMeta}>{pending} pending · Last sync: {lastSync}</Text>
      <Pressable onPress={onSync} disabled={syncing || !online} style={[s.syncButton, (!online || syncing) && s.syncButtonDisabled]}>
        {syncing ? <ActivityIndicator size="small" color={C.blue} /> : <><Ionicons name="sync-outline" size={14} color={C.blue} /><Text style={s.syncButtonText}>Sync now</Text></>}
      </Pressable>
    </View>
    {!online && <View style={s.offlineNoticeInline}>
      <Ionicons name="information-circle-outline" size={14} color={C.amber} />
      <Text style={s.offlineNoticeInlineText}>Showing cached activity from the last 3 days. Connect to fetch full history and the latest data; reports need a connection.</Text>
    </View>}
    {!!notice && <Text numberOfLines={2} style={[s.syncNotice, notice.toLowerCase().includes("failed") || notice.toLowerCase().includes("attention") ? s.syncNoticeError : null]}>{notice}</Text>}
  </View>;
}

function InvoiceDetailsSheet({ record, online, onClose, onPost, onShare, onRetry, onAction, actionLabel }: {
  record: RecordRow; online: boolean; onClose: () => void; onPost: () => void; onShare: () => void; onRetry: () => void;
  onAction: () => void; actionLabel: string;
}) {
  const local = Boolean(record.isLocalProforma);
  const sales = record.kind === "sales" || (!record.kind && !record.voucherType) || record.type === "sales_return";
  const lines = local
    ? sales ? record.payload.items || [] : record.payload.lines || []
    : record.items || record.lines || [];
  const total = record.grandTotal ?? record.total ?? (local
    ? lines.reduce((sum: number, line: RecordRow) => sum + (sales ? Number(line.qty) * Number(line.rate) : Number(line.debit || 0)), 0)
    : record.isVoucherDraft
      ? lines.reduce((sum: number, line: RecordRow) => sum + Number(line.debit || 0), 0)
      : 0);
  const number = record.localNumber || record.voucherNumber || record.invoiceNumber || record.invoiceNo ||
    record.quotationNo || record.orderNo || "Draft · no document number";
  const customerName = record.party?.name || (sales ? "Customer" : "Cash transaction");
  const state = record.isLocalProforma ? "Proforma" :
    record.transactionCategory && record.transactionCategory !== "sales"
      ? String(record.status || "draft").replace(/^\w/, (letter: string) => letter.toUpperCase())
      : invoiceState(record);
  const documentTitle = record.transactionCategory === "quotations" ? "Quotation"
    : record.transactionCategory === "sales-orders" ? "Sales order"
      : record.transactionCategory === "purchase-orders" ? "Purchase order"
        : record.transactionCategory === "purchases" ? "Purchase bill"
          : record.voucherType === "purchase_return" || record.kind === "purchase_return" ? "Purchase return"
            : record.type === "sales_return" ? "Sales return"
              : record.kind === "receipt" ? "Receipt" : record.kind === "payment" ? "Payment" : "Sales invoice";
  return <Modal transparent visible animationType="slide" onRequestClose={onClose}><View style={s.formModal}><View style={s.detailsSheet}>
    <View style={s.sheetHandle} />
    <View style={s.sheetHeading}><View><Text style={s.sheetTitle}>{local ? `${documentTitle} proforma` : record.isVoucherDraft ? `${documentTitle} draft` : documentTitle}</Text><Text style={s.sheetSubtitle}>{number}</Text></View><Pressable onPress={onClose} style={s.closeButton}><Ionicons name="close" size={19} color={C.muted} /></Pressable></View>
    <ScrollView showsVerticalScrollIndicator={false}>
      <View style={s.documentMeta}><Text style={s.documentMetaLabel}>PARTY</Text><Text style={s.documentMetaValue}>{customerName}</Text><Text style={s.documentMetaLabel}>STATUS</Text><Text style={s.statusBadge}>{state}</Text></View>
      {local && <View style={s.offlineFormNotice}><Ionicons name={record.syncState === "error" ? "alert-circle-outline" : "cloud-offline-outline"} size={16} color={record.syncState === "error" ? C.red : C.amber} /><Text style={s.offlineFormText}>{record.syncError || "Saved on this device. The invoice number will appear after the server confirms posting."}</Text></View>}
      <Text style={[s.formSection, { marginTop: 18 }]}>ITEMS</Text>
      {lines.map((line: RecordRow, index: number) => <View key={line.id || line.itemId || index} style={s.documentLine}>
        <View style={s.documentLineCopy}><Text style={s.itemChoiceName}>{line.itemName || line.item?.name || line.description || "Transaction line"}</Text><Text style={s.activitySubtitle}>{line.qty ? `${line.qty} × ${money(line.rate)}` : `Account ${String(line.accountId || "").slice(0, 8)}`}</Text></View>
        <Text style={s.activityValue}>{money(line.qty ? Number(line.qty) * Number(line.rate || 0) + Number(line.taxAmount || 0) : Number(line.debit || line.credit || 0))}</Text>
      </View>)}
      {record.memo ? <View style={s.documentNote}><Text style={s.formSection}>MEMO</Text><Text style={s.documentMetaValue}>{record.memo}</Text></View> : null}
      {record.additionalNote ? <View style={s.documentNote}><Text style={s.formSection}>NOTES</Text><Text style={s.documentMetaValue}>{record.additionalNote}</Text></View> : null}
      <View style={s.totalPreview}><Text style={s.totalLabel}>TOTAL</Text><Text style={s.totalAmount}>{money(total)}</Text></View>
    </ScrollView>
    <View style={s.documentActions}>
      <Pressable onPress={onShare} style={s.secondaryAction}><Ionicons name="share-outline" size={16} color={C.blue} /><Text style={s.secondaryActionText}>Share PDF</Text></Pressable>
      {local && record.syncState === "error" && <Pressable onPress={onRetry} disabled={!online} style={[s.postAction, !online && s.syncButtonDisabled]}><Ionicons name="refresh-outline" size={16} color={C.white} /><Text style={s.postActionText}>Retry sync</Text></Pressable>}
      {!!actionLabel && <Pressable onPress={onAction} disabled={!online} style={[s.postAction, !online && s.syncButtonDisabled]}><Ionicons name="arrow-forward-circle-outline" size={16} color={C.white} /><Text style={s.postActionText}>{actionLabel}</Text></Pressable>}
      {record.isVoucherDraft && <Pressable onPress={onPost} disabled={!online} style={[s.postAction, !online && s.syncButtonDisabled]}><Ionicons name="checkmark-circle-outline" size={16} color={C.white} /><Text style={s.postActionText}>Post voucher</Text></Pressable>}
      {state === "Draft" && sales && <Pressable onPress={onPost} disabled={!online} style={[s.postAction, !online && s.syncButtonDisabled]}><Ionicons name="checkmark-circle-outline" size={16} color={C.white} /><Text style={s.postActionText}>Post invoice</Text></Pressable>}
    </View>
  </View></View></Modal>;
}

function AdvanceApplicationsSheet({ party, token, online, canPost, canPreview, baseCurrency, onClose, onPartyRefresh }: {
  party: RecordRow; token: string; online: boolean; canPost: boolean; canPreview: boolean;
  baseCurrency: string; onClose: () => void; onPartyRefresh: (party: RecordRow) => void;
}) {
  type Target = {
    key: string; targetVoucherId: string; openingDetailId?: string;
    label: string; currency: string; remaining: number;
  };
  type ApplyRequest = {
    partyId: string; partyRole: "customer" | "supplier"; advanceAccountId?: string;
    voucherDate: string; allocations: Array<{ targetVoucherId: string; openingDetailId?: string; amount: number }>;
  };
  const [freshParty, setFreshParty] = useState(party);
  const [balances, setBalances] = useState<MobileOpenBalance[]>([]);
  const [openingDetails, setOpeningDetails] = useState<MobileOpeningDetail[]>([]);
  const [accounts, setAccounts] = useState<MobileAdvanceAccount[]>([]);
  const [history, setHistory] = useState<MobileAdvanceHistoryRow[]>([]);
  const [historyAsOf, setHistoryAsOf] = useState(localIsoDate());
  const [role, setRole] = useState<"customer" | "supplier" | "">(
    party.type === "customer" || party.type === "supplier" ? party.type : ""
  );
  const [advanceAccountId, setAdvanceAccountId] = useState("");
  const [voucherDate, setVoucherDate] = useState(localIsoDate());
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [reversalReasons, setReversalReasons] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [pendingReversal, setPendingReversal] = useState("");
  const [error, setError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const [notice, setNotice] = useState("");
  const applicationKey = useRef<{ fingerprint: string; key: string } | null>(null);
  const reversalKeys = useRef<Record<string, { fingerprint: string; key: string }>>({});
  const inFlight = useRef(false);
  const allowedRoles: Array<"customer" | "supplier"> = party.type === "both"
    ? ["customer", "supplier"]
    : party.type === "supplier" ? ["supplier"] : ["customer"];
  const selectedRole = role && allowedRoles.includes(role) ? role : "";

  const refresh = useCallback(async (asOf = localIsoDate()) => {
    if (!canPreview) {
      setHistoryError("Application balances and history require voucher.preview permission.");
      return;
    }
    if (!baseCurrency) throw new Error("Company base currency is unavailable.");
    const queryParty = encodeURIComponent(party.id);
    const queryDate = encodeURIComponent(asOf);
    const [openResult, detailResult, assets, liabilities, historyResult, partyResult] = await Promise.all([
      api<{ data: MobileOpenBalance[] }>(`/vouchers/open-balances?partyId=${queryParty}`, {}, token),
      party.openingVoucherId
        ? api<{ data: MobileOpeningDetail[] }>(`/parties/${queryParty}/opening-details`, {}, token)
        : Promise.resolve({ data: [] as MobileOpeningDetail[] }),
      listMobileAccounts("asset", token),
      listMobileAccounts("liability", token),
      api<MobileAdvanceHistoryRow[]>(`/vouchers/advance-applications?partyId=${queryParty}&asOf=${queryDate}`, {}, token),
      api<RecordRow>(`/parties/${queryParty}`, {}, token),
    ]);
    setBalances(openResult.data);
    setOpeningDetails(detailResult.data);
    setAccounts([...assets, ...liabilities].filter((account) =>
      account.isActive !== false && account.isPostable !== false &&
      (account.controlPurpose === "customer_advance" || account.controlPurpose === "supplier_advance")
    ));
    setHistory(historyResult);
    setHistoryError("");
    setFreshParty(partyResult);
    onPartyRefresh(partyResult);
  }, [baseCurrency, canPreview, onPartyRefresh, party.id, party.openingVoucherId, token]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    refresh().catch((loadError) => {
      if (active) setError(apiMessage(loadError));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [refresh]);

  useEffect(() => {
    if (party.type === "customer" || party.type === "supplier") setRole(party.type);
  }, [party.type]);
  const advanceAccounts = accounts.filter((account) =>
    account.controlPurpose === (selectedRole === "customer" ? "customer_advance" : "supplier_advance")
  );
  useEffect(() => {
    if (advanceAccounts.length === 1) setAdvanceAccountId(advanceAccounts[0].id);
    else if (!advanceAccounts.some((account) => account.id === advanceAccountId)) setAdvanceAccountId("");
  }, [advanceAccountId, advanceAccounts]);
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const targets = useMemo<Target[]>(() => {
    if (!selectedRole || !baseCurrency) return [];
    const expectedSide = selectedRole === "customer" ? "debit" : "credit";
    const controlPurpose = selectedRole === "customer" ? "trade_receivable" : "trade_payable";
    const result: Target[] = [];
    for (const balance of balances) {
      if (balance.balanceSide !== expectedSide || Number(balance.remainingAmount) <= 0) continue;
      const currency = String(balance.documentCurrency || "").toUpperCase();
      if (balance.voucherType === "opening") {
        if (accountById.get(balance.accountId)?.controlPurpose !== controlPurpose) continue;
        const details = openingDetails.filter((detail) =>
          detail.accountId === balance.accountId &&
          detail.account.controlPurpose === controlPurpose &&
          Number(detail.remainingAmount) > 0
        );
        for (const detail of details) result.push({
          key: `opening-detail:${detail.id}`,
          targetVoucherId: balance.id,
          openingDetailId: detail.id,
          label: `Opening invoice · ${detail.referenceNo} · due ${detail.dueDate.slice(0, 10)}`,
          currency,
          remaining: Number(detail.remainingAmount),
        });
        const unagedRemaining = Math.max(0,
          Number(balance.remainingAmount) - details.reduce((sum, detail) => sum + Number(detail.remainingAmount), 0)
        );
        if (unagedRemaining > 0) result.push({
          key: `opening-unaged:${balance.id}:${balance.accountId}`,
          targetVoucherId: balance.id,
          label: `Unaged opening balance · ${accountById.get(balance.accountId)?.name || "Trade control account"}`,
          currency,
          remaining: unagedRemaining,
        });
      } else {
        const expectedType = selectedRole === "customer" ? "sales_invoice" : "purchase";
        if (balance.voucherType !== expectedType) continue;
        result.push({
          key: `voucher:${balance.id}`,
          targetVoucherId: balance.id,
          label: `${balance.voucherNumber || "Invoice"} · ${balance.voucherDate.slice(0, 10)}`,
          currency,
          remaining: Number(balance.remainingAmount),
        });
      }
    }
    return result;
  }, [accountById, balances, baseCurrency, openingDetails, selectedRole]);
  const aggregateAvailableAdvance = Number(selectedRole === "customer"
    ? freshParty.customerAdvanceBalance || 0
    : selectedRole === "supplier" ? freshParty.supplierAdvanceBalance || 0 : 0);
  const selectedAccountBalance = advanceAccountId
    ? freshParty.advanceAccountBalances?.find((balance: RecordRow) =>
      balance.accountId === advanceAccountId && balance.partyRole === selectedRole
    )
    : undefined;
  const availableAdvance = selectedAccountBalance
    ? Number(selectedAccountBalance.availableBalance || 0)
    : aggregateAvailableAdvance;
  const allocations = targets
    .map((target) => ({ target, amount: Number(amounts[target.key] || 0) }))
    .filter((allocation) => allocation.amount > 0);
  const allocationTotal = allocations.reduce((sum, allocation) => sum + allocation.amount, 0);
  const unsupportedCurrencies = Array.from(new Set(targets
    .filter((target) => target.currency !== baseCurrency).map((target) => target.currency)));
  const eligibleTargets = targets.filter((target) => target.currency === baseCurrency);
  const groupedHistory = useMemo(() => {
    const groups = new Map<string, MobileAdvanceHistoryRow[]>();
    for (const row of history) {
      const group = groups.get(row.applicationVoucherId) || [];
      group.push(row);
      groups.set(row.applicationVoucherId, group);
    }
    return Array.from(groups.entries());
  }, [history]);

  const submitApplication = () => {
    setError("");
    setNotice("");
    if (!online) { setError("Connect to the internet to apply advances using current server balances."); return; }
    if (!canPost) { setError("Posting this application requires voucher.post permission."); return; }
    if (!selectedRole) { setError("Select customer or supplier for this party."); return; }
    if (!advanceAccounts.length) { setError(`No active ${selectedRole} advance account is configured.`); return; }
    if (advanceAccounts.length > 1 && !advanceAccountId) { setError("Select the advance account to use."); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(voucherDate) || allocations.length === 0) {
      setError("Enter a valid application date and at least one allocation.");
      return;
    }
    if (allocations.some(({ target, amount }) =>
      target.currency !== baseCurrency || amount > target.remaining ||
      !/^\d+(?:\.\d{1,2})?$/.test(amounts[target.key] || "")
    )) {
      setError("Applications must use company base currency and cannot exceed an invoice's remaining amount; enter at most two decimal places.");
      return;
    }
    if (allocationTotal > availableAdvance) { setError("The allocation total exceeds the available party advance balance."); return; }
    const request: ApplyRequest = {
      partyId: party.id,
      partyRole: selectedRole,
      ...(advanceAccountId ? { advanceAccountId } : {}),
      voucherDate,
      allocations: allocations.map(({ target, amount }) => ({
        targetVoucherId: target.targetVoucherId,
        ...(target.openingDetailId ? { openingDetailId: target.openingDetailId } : {}),
        amount,
      })),
    };
    Alert.alert(
      "Confirm advance application",
      `Apply ${money(allocationTotal)} ${baseCurrency} to ${allocations.length} outstanding item(s)? This is an accounting reclassification only; no cash or bank transaction will be created.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Apply", onPress: () => { void postApplication(request); } },
      ]
    );
  };

  const postApplication = async (request: ApplyRequest) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setError("");
    try {
      const fingerprint = JSON.stringify(request);
      if (applicationKey.current?.fingerprint !== fingerprint) {
        applicationKey.current = { fingerprint, key: Crypto.randomUUID() };
      }
      await api("/vouchers/advance-applications", {
        method: "POST",
        headers: { "Idempotency-Key": applicationKey.current.key },
        body: JSON.stringify(request),
      }, token);
      applicationKey.current = null;
      setAmounts({});
      setNotice("Advance application posted. No cash or bank transaction was created.");
      const nextAsOf = voucherDate > historyAsOf ? voucherDate : historyAsOf;
      setHistoryAsOf(nextAsOf);
      try {
        await refresh(nextAsOf);
      } catch {
        setError("Application posted, but refreshed balances or history could not be loaded. Reopen this panel before continuing.");
      }
    } catch (postError) {
      const status = typeof postError === "object" && postError !== null && "status" in postError
        ? (postError as { status?: number }).status
        : undefined;
      const permissionHint = status === 403 ? " Posting this application requires voucher.post permission." : "";
      setError(`${apiMessage(postError)}${permissionHint}`);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  };

  const reverseApplication = (applicationVoucherId: string, reason: string) => {
    const cleanedReason = reason.trim();
    if (cleanedReason.length < 8 || cleanedReason.length > 500) {
      setError("Reversal reason must contain 8–500 characters.");
      return;
    }
    if (!online) { setError("Connect to the internet to reverse an advance application."); return; }
    if (!canPost) { setError("Reversing this application requires voucher.post permission."); return; }
    Alert.alert("Confirm reversal", "Reverse this advance application? The server will validate fiscal-period locks.", [
      { text: "Cancel", style: "cancel" },
      { text: "Reverse", style: "destructive", onPress: () => { void postReversal(applicationVoucherId, cleanedReason); } },
    ]);
  };

  const postReversal = async (applicationVoucherId: string, reason: string) => {
    if (pendingReversal) return;
    setPendingReversal(applicationVoucherId);
    setError("");
    try {
      if (reversalKeys.current[applicationVoucherId]?.fingerprint !== reason) {
        reversalKeys.current[applicationVoucherId] = { fingerprint: reason, key: Crypto.randomUUID() };
      }
      await api(`/vouchers/advance-applications/${encodeURIComponent(applicationVoucherId)}/reverse`, {
        method: "POST",
        headers: { "Idempotency-Key": reversalKeys.current[applicationVoucherId].key },
        body: JSON.stringify({ reason }),
      }, token);
      delete reversalKeys.current[applicationVoucherId];
      setReversalReasons((current) => ({ ...current, [applicationVoucherId]: "" }));
      setNotice("Advance application reversed.");
      try {
        await refresh(historyAsOf);
      } catch {
        setError("Application reversed, but refreshed balances or history could not be loaded.");
      }
    } catch (reverseError) {
      const status = typeof reverseError === "object" && reverseError !== null && "status" in reverseError
        ? (reverseError as { status?: number }).status
        : undefined;
      const permissionHint = status === 403 ? " Reversal requires voucher.post permission." : "";
      setError(`${apiMessage(reverseError)}${permissionHint}`);
    } finally {
      setPendingReversal("");
    }
  };

  return <Modal transparent visible animationType="slide" onRequestClose={onClose}>
    <View style={s.formModal}><View style={s.detailsSheet}><View style={s.sheetHandle} />
      <View style={s.sheetHeading}><View><Text style={s.sheetTitle}>Advance applications</Text><Text style={s.sheetSubtitle}>{party.name} · server-authoritative balances</Text></View><Pressable accessibilityLabel="Close advance applications" onPress={onClose} style={s.closeButton}><Ionicons name="close" size={19} color={C.muted} /></Pressable></View>
      {!online && <Text style={[s.activitySubtitle, { color: C.amber }]}>Connect to the internet to view current balances or apply/reverse advances. Financial applications cannot be queued offline.</Text>}
      {!!error && <Text accessibilityRole="alert" style={[s.activitySubtitle, { color: C.red }]}>{error}</Text>}
      {!!notice && <Text accessibilityRole="status" style={[s.activitySubtitle, { color: C.green }]}>{notice}</Text>}
      {!canPreview && <Text accessibilityRole="alert" style={[s.activitySubtitle, { color: C.red }]}>Eligible invoice balances and application history require voucher.preview permission.</Text>}
      {loading ? <LoadingBlock label="Loading server balances…" /> : <ScrollView style={{ maxHeight: 570 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {party.type === "both" && <><Text style={s.fieldLabel}>APPLY ROLE</Text><View style={s.choiceRail}>{(["customer", "supplier"] as const).map((value) =>
          <Pressable key={value} onPress={() => setRole(value)} style={[s.choiceChip, role === value && s.choiceChipActive]}>
            <Text style={[s.choiceText, role === value && s.choiceTextActive]}>{value === "customer" ? "Customer" : "Supplier"}</Text>
          </Pressable>)}</View></>}
        {!!selectedRole && <>
          <View style={s.customerBalance}>
            <Text style={s.totalLabel}>AVAILABLE {selectedRole.toUpperCase()} ADVANCES</Text>
            <Text style={s.totalAmount}>{money(availableAdvance)} {baseCurrency}</Text>
            <Text style={s.activitySubtitle}>{selectedAccountBalance
              ? `${selectedAccountBalance.accountCode} ${selectedAccountBalance.accountName} — account-specific server balance`
              : `Aggregate server balance: ${money(aggregateAvailableAdvance)} ${baseCurrency}`}</Text>
            <Text style={[s.totalLabel, { marginTop: 10 }]}>ADVANCE REMAINING AFTER ALLOCATION</Text>
            <Text style={s.totalAmount}>{money(availableAdvance - allocationTotal)} {baseCurrency}</Text>
          </View>
          {advanceAccounts.length > 1 && <>
            <Text style={s.fieldLabel}>ADVANCE ACCOUNT</Text><View style={s.choiceRail}>{advanceAccounts.map((account) =>
              <Pressable key={account.id} onPress={() => setAdvanceAccountId(account.id)} style={[s.choiceChip, advanceAccountId === account.id && s.choiceChipActive]}>
                <Text style={[s.choiceText, advanceAccountId === account.id && s.choiceTextActive]}>{account.code} {account.name}</Text>
              </Pressable>)}</View>
          </>}
          {!advanceAccounts.length && <Text accessibilityRole="alert" style={[s.activitySubtitle, { color: C.red }]}>No active {selectedRole} advance account is configured.</Text>}
          {!!unsupportedCurrencies.length && <Text style={[s.activitySubtitle, { color: C.amber, marginVertical: 8 }]}>Applications in {unsupportedCurrencies.join(", ")} are disabled. The backend supports company base currency ({baseCurrency}) only.</Text>}
          <Text style={s.fieldLabel}>APPLICATION DATE</Text>
          <TextInput value={voucherDate} onChangeText={setVoucherDate} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" style={s.searchInput} placeholderTextColor={C.muted} />
          <Text style={[s.formSection, { marginTop: 10 }]}>ELIGIBLE OUTSTANDING ITEMS</Text>
          {eligibleTargets.length === 0 ? <Text style={s.emptyFieldHint}>No eligible base-currency invoices or opening balances.</Text> : eligibleTargets.map((target) =>
            <View key={target.key} style={s.documentLine}>
              <View style={s.documentLineCopy}><Text style={s.itemChoiceName}>{target.label}</Text><Text style={s.activitySubtitle}>{money(target.remaining)} {target.currency} remaining</Text></View>
              <TextInput value={amounts[target.key] || ""} onChangeText={(value) => setAmounts((current) => ({ ...current, [target.key]: value }))}
                editable={!submitting} accessibilityLabel={`Apply amount to ${target.label}`} keyboardType="decimal-pad"
                placeholder="0.00" style={[s.searchInput, { width: 110, marginBottom: 0 }]} placeholderTextColor={C.muted} />
            </View>
          )}
          <Text style={s.activitySubtitle}>Selected allocations: {money(allocationTotal)} {baseCurrency}</Text>
          {canPost && <Pressable onPress={submitApplication} disabled={submitting || loading || !online || !allocations.length || !advanceAccounts.length || availableAdvance <= 0}
            style={[s.primaryWide, { marginTop: 10 }, (submitting || !online) && s.syncButtonDisabled]}>
            <Text style={s.primaryWideText}>{submitting ? "Posting…" : "Confirm advance application"}</Text>
          </Pressable>}
          {!canPost && <Text style={[s.activitySubtitle, { color: C.amber }]}>Posting applications requires voucher.post permission.</Text>}
        </>}
        <Text style={[s.formSection, { marginTop: 20 }]}>APPLICATION HISTORY</Text>
        <Text style={s.fieldLabel}>AS OF DATE</Text>
        <TextInput value={historyAsOf} onChangeText={setHistoryAsOf} onEndEditing={() => {
          setLoading(true);
          refresh(historyAsOf).catch((loadError) => setHistoryError(apiMessage(loadError))).finally(() => setLoading(false));
        }} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" style={s.searchInput} placeholderTextColor={C.muted} />
        {!!historyError && <Text accessibilityRole="alert" style={[s.activitySubtitle, { color: C.red }]}>{historyError}</Text>}
        {groupedHistory.length === 0 ? <Text style={s.emptyFieldHint}>No advance applications found.</Text> : groupedHistory.map(([id, rows]) => {
          const first = rows[0];
          const reversed = rows.some((row) => row.reversedAt || row.reversalVoucherId);
          return <View key={id} style={[s.preferencesCard, { marginTop: 10 }]}>
            <Text style={s.itemChoiceName}>{first.applicationVoucher.voucherNumber || "Advance application"} · {first.applicationVoucher.voucherDate.slice(0, 10)}</Text>
            {rows.map((row) => <Text key={row.id} style={s.activitySubtitle}>
              {row.openingDetail ? `Opening invoice ${row.openingDetail.referenceNo}` : row.targetVoucher.voucherNumber || "Opening/unaged balance"} — {money(row.amount)} {baseCurrency}
            </Text>)}
            {reversed ? <Text style={s.activitySubtitle}>Reversed: {first.reversalReason || rows.find((row) => row.reversalReason)?.reversalReason || "Yes"}</Text> : <>
              <TextInput value={reversalReasons[id] || ""} onChangeText={(value) => setReversalReasons((current) => ({ ...current, [id]: value }))}
                editable={pendingReversal !== id} maxLength={500} placeholder="Reversal reason (8–500 characters)"
                style={s.searchInput} placeholderTextColor={C.muted} />
              {canPost && <Pressable onPress={() => reverseApplication(id, reversalReasons[id] || "")}
                disabled={!online || pendingReversal === id || (reversalReasons[id] || "").trim().length < 8}
                style={[s.secondaryAction, { minHeight: 44, flex: 0 }, (!online || pendingReversal === id) && s.syncButtonDisabled]}>
                <Text style={s.secondaryActionText}>{pendingReversal === id ? "Reversing…" : "Reverse application"}</Text>
              </Pressable>}
            </>}
          </View>;
        })}
      </ScrollView>}
    </View></View>
  </Modal>;
}

function PartyOpeningBalanceSheet({ party, token, baseCurrency, online, canWrite, canPreview, accounts: initialAccounts, calendar, language, devanagariDigits, onClose, onPartyRefresh }: {
  party: RecordRow; token: string; baseCurrency: string; online: boolean; canWrite: boolean; canPreview: boolean;
  accounts: RecordRow[]; calendar: AppPreferences["calendar"]; language: AppPreferences["language"];
  devanagariDigits: boolean; onClose: () => void; onPartyRefresh: (party: RecordRow) => void;
}) {
  const [freshParty, setFreshParty] = useState(party);
  const [accounts, setAccounts] = useState(initialAccounts);
  const [balances, setBalances] = useState<MobileOpenBalance[]>([]);
  const [openingDetails, setOpeningDetails] = useState<MobileOpeningDetail[]>([]);
  const [unagedOpening, setUnagedOpening] = useState<{ receivable?: number | string; payable?: number | string } | null>(null);
  const [openingDate, setOpeningDate] = useState(localIsoDate());
  const [referenceNo, setReferenceNo] = useState("");
  const [counterpartAccountId, setCounterpartAccountId] = useState("");
  const [openingAmounts, setOpeningAmounts] = useState<Record<string, string>>({});
  const [detailAccountId, setDetailAccountId] = useState("");
  const [detailReference, setDetailReference] = useState("");
  const [detailDocumentDate, setDetailDocumentDate] = useState("");
  const [detailDueDate, setDetailDueDate] = useState("");
  const [detailAmount, setDetailAmount] = useState("");
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingDetail, setSavingDetail] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const openingInFlight = useRef(false);
  const detailInFlight = useRef(false);
  const detailAttempt = useRef<{ fingerprint: string; key: string } | null>(null);
  const detailDatesInitialized = useRef(false);

  const refresh = useCallback(async () => {
    const updatedParty = await api<RecordRow>(`/parties/${encodeURIComponent(party.id)}`, {}, token);
    const [accountResult, balanceResult, detailResult] = await Promise.all([
      api<any>("/accounts?take=1000", {}, token),
      canPreview
        ? api<{ data: MobileOpenBalance[] }>(`/vouchers/open-balances?partyId=${encodeURIComponent(party.id)}`, {}, token)
        : Promise.resolve({ data: [] as MobileOpenBalance[] }),
      updatedParty.openingVoucherId
        ? api<{ data: MobileOpeningDetail[]; unagedOpeningBalance?: { receivable?: number | string; payable?: number | string } }>(
          `/parties/${encodeURIComponent(party.id)}/opening-details`, {}, token
        )
        : Promise.resolve({ data: [] as MobileOpeningDetail[], unagedOpeningBalance: null })
    ]);
    const accountRows: RecordRow[] = Array.isArray(accountResult)
      ? accountResult
      : accountResult?.items || accountResult?.data || [];
    setFreshParty(updatedParty);
    setAccounts(accountRows);
    setBalances(balanceResult.data);
    setOpeningDetails(detailResult.data);
    setUnagedOpening(detailResult.unagedOpeningBalance || null);
    if (!detailDatesInitialized.current) {
      const voucherDate = balanceResult.data.find((row) => row.voucherType === "opening")?.voucherDate?.slice(0, 10);
      if (voucherDate) {
        setDetailDocumentDate(voucherDate);
        setDetailDueDate(voucherDate);
        detailDatesInitialized.current = true;
      }
    }
    onPartyRefresh(updatedParty);
    setReady(true);
    setError("");
    return updatedParty;
  }, [canPreview, onPartyRefresh, party.id, token]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    refresh().catch((loadError) => {
      if (active) setError(apiMessage(loadError));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [refresh]);

  const counterpartAccounts = accounts.filter((account) =>
    ["asset", "liability", "equity"].includes(account.type) &&
    account.controlPurpose === "general" && account.isActive !== false && account.isPostable !== false
  );
  const openingRows = balances.filter((balance) => balance.voucherType === "opening");
  const detailsRemainingByAccount = new Map<string, number>();
  for (const detail of openingDetails) {
    detailsRemainingByAccount.set(
      detail.accountId,
      (detailsRemainingByAccount.get(detail.accountId) || 0) + Number(detail.remainingAmount || 0)
    );
  }
  const unagedRows = openingRows.map((balance) => ({
    ...balance,
    unagedRemaining: Math.max(0, Number(balance.remainingAmount) - (detailsRemainingByAccount.get(balance.accountId) || 0))
  }));
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const detailOptions = unagedRows.filter((balance) =>
    balance.documentCurrency.toUpperCase() === baseCurrency &&
    balance.unagedRemaining > 0 &&
    ["trade_receivable", "trade_payable"].includes(accountById.get(balance.accountId)?.controlPurpose || "")
  );
  const selectedDetailOption = detailOptions.find((balance) => balance.accountId === detailAccountId);
  const unsupportedCurrencies = Array.from(new Set(openingRows
    .filter((balance) => balance.documentCurrency.toUpperCase() !== baseCurrency)
    .map((balance) => balance.documentCurrency.toUpperCase())));
  const isCustomer = freshParty.type === "customer" || freshParty.type === "both";
  const isSupplier = freshParty.type === "supplier" || freshParty.type === "both";

  useEffect(() => {
    if (detailOptions.length === 1) setDetailAccountId(detailOptions[0].accountId);
    else if (!detailOptions.some((balance) => balance.accountId === detailAccountId)) {
      setDetailAccountId(detailOptions[0]?.accountId || "");
    }
  }, [detailAccountId, detailOptions]);

  function amountValue(value: string) {
    const cleaned = value.trim();
    if (!cleaned) return 0;
    if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) return Number.NaN;
    const amount = Number(cleaned);
    return Number.isFinite(amount) && amount <= 999999999999.99 ? amount : Number.NaN;
  }

  function submitOpeningBalance() {
    setError("");
    const receivableAmount = isCustomer ? amountValue(openingAmounts.receivable || "") : 0;
    const payableAmount = isSupplier ? amountValue(openingAmounts.payable || "") : 0;
    const customerAdvanceAmount = isCustomer ? amountValue(openingAmounts.customerAdvance || "") : 0;
    const supplierAdvanceAmount = isSupplier ? amountValue(openingAmounts.supplierAdvance || "") : 0;
    const amounts = [receivableAmount, payableAmount, customerAdvanceAmount, supplierAdvanceAmount];
    if (!ready || !online || !canWrite) { setError("Refresh online with party-opening write permission before saving."); return; }
    if (!baseCurrency) { setError("Company base currency is unavailable."); return; }
    if (!counterpartAccountId || !counterpartAccounts.some((account) => account.id === counterpartAccountId)) {
      setError("Select an active, postable general-purpose balance-sheet counterpart account.");
      return;
    }
    if (!referenceNo.trim()) { setError("Enter the opening balance reference."); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(openingDate)) { setError("Enter a valid opening balance date."); return; }
    if (amounts.some((amount) => !Number.isFinite(amount)) || amounts.every((amount) => amount === 0)) {
      setError("Enter at least one valid opening amount, using no more than two decimal places.");
      return;
    }
    const payload = {
      openingDate: new Date(`${openingDate}T12:00:00.000Z`).toISOString(),
      openingDateBs: bsDateForAd(openingDate),
      referenceNo: referenceNo.trim(),
      currency: baseCurrency,
      exchangeRate: 1,
      counterpartAccountId,
      receivableAmount,
      payableAmount,
      customerAdvanceAmount,
      supplierAdvanceAmount
    };
    const total = amounts.reduce((sum, amount) => sum + amount, 0);
    Alert.alert(
      "Post opening balance",
      `Record ${money(total)} ${baseCurrency} against ${freshParty.name}. This posts an opening voucher and is subject to fiscal-period locks.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Post opening balance", onPress: () => { void createOpeningBalance(payload); } }
      ]
    );
  }

  const createOpeningBalance = async (payload: RecordRow) => {
    if (openingInFlight.current) return;
    openingInFlight.current = true;
    setSaving(true);
    setError("");
    try {
      const created = await api<RecordRow>(`/parties/${encodeURIComponent(party.id)}/opening-balance`, {
        method: "POST",
        body: JSON.stringify(payload)
      }, token);
      if (!created?.id) throw new Error("The server did not confirm the opening voucher ID.");
      setNotice(`Opening balance posted${created.voucherNumber ? ` as ${created.voucherNumber}` : ""}.`);
      setOpeningAmounts({});
      setReferenceNo("");
      await refresh();
    } catch (saveError) {
      const message = apiMessage(saveError);
      try {
        const updatedParty = await refresh();
        if (updatedParty.openingVoucherId) {
          setNotice("The server confirms an opening balance is posted. Review the unaged balance and invoice details below.");
          return;
        }
      } catch (refreshError) {
        setError(`${message} The posting status could not be refreshed: ${apiMessage(refreshError)}`);
        return;
      }
      setError(message);
    } finally {
      openingInFlight.current = false;
      setSaving(false);
    }
  };

  const saveOpeningDetail = async () => {
    if (detailInFlight.current) return;
    setError("");
    if (!ready || !online || !canWrite || !canPreview) {
      setError("Opening invoice details require an online session with masters.write and voucher.preview permissions.");
      return;
    }
    const amount = amountValue(detailAmount);
    if (!detailAccountId || !selectedDetailOption) { setError("Select a trade control account with an unaged opening balance."); return; }
    if (!detailReference.trim()) { setError("Enter the opening invoice reference."); return; }
    if (!Number.isFinite(amount) || amount <= 0 || amount > selectedDetailOption.unagedRemaining) {
      setError(`Enter a positive amount no greater than the server-reported unaged balance of ${money(selectedDetailOption.unagedRemaining)} ${baseCurrency}.`);
      return;
    }
    if (!detailDocumentDate || !detailDueDate || detailDocumentDate > selectedDetailOption.voucherDate.slice(0, 10) || detailDueDate < detailDocumentDate) {
      setError("The opening invoice date must not be after the opening voucher date, and its due date must be on or after the invoice date.");
      return;
    }
    const payload = {
      details: [{
        accountId: detailAccountId,
        referenceNo: detailReference.trim(),
        documentDate: new Date(`${detailDocumentDate}T12:00:00.000Z`).toISOString(),
        dueDate: new Date(`${detailDueDate}T12:00:00.000Z`).toISOString(),
        amount
      }]
    };
    const fingerprint = JSON.stringify(payload);
    if (detailAttempt.current?.fingerprint !== fingerprint) {
      detailAttempt.current = { fingerprint, key: Crypto.randomUUID() };
    }
    detailInFlight.current = true;
    setSavingDetail(true);
    try {
      await api(`/parties/${encodeURIComponent(party.id)}/opening-details`, {
        method: "POST",
        headers: { "Idempotency-Key": detailAttempt.current.key },
        body: JSON.stringify(payload)
      }, token);
      detailAttempt.current = null;
      setDetailReference("");
      setDetailAmount("");
      setNotice("Opening invoice detail added to the remaining unaged balance.");
      await refresh();
    } catch (saveError) {
      setError(apiMessage(saveError));
    } finally {
      detailInFlight.current = false;
      setSavingDetail(false);
    }
  };

  const closeDisabled = saving || savingDetail;
  return <Modal transparent visible animationType="slide" onRequestClose={() => { if (!closeDisabled) onClose(); }}>
    <View style={s.formModal}><View style={s.detailsSheet}><View style={s.sheetHandle} />
      <View style={s.sheetHeading}><View><Text style={s.sheetTitle}>Opening balance</Text><Text style={s.sheetSubtitle}>{freshParty.name} · company base currency {baseCurrency || "unavailable"}</Text></View><Pressable disabled={closeDisabled} accessibilityLabel="Close opening balance" onPress={onClose} style={s.closeButton}><Ionicons name="close" size={19} color={C.muted} /></Pressable></View>
      {!!error && <Text accessibilityRole="alert" style={[s.activitySubtitle, { color: C.red }]}>{error}</Text>}
      {!!notice && <Text accessibilityRole="status" style={[s.activitySubtitle, { color: C.green }]}>{notice}</Text>}
      {loading ? <LoadingBlock label="Loading server opening balances…" /> : <ScrollView style={{ maxHeight: 590 }} contentContainerStyle={{ paddingBottom: 16 }} keyboardShouldPersistTaps="handled">
        {!online && <Text style={[s.activitySubtitle, { color: C.amber }]}>Connect to manage opening balances. These accounting entries cannot be queued offline.</Text>}
        {!canWrite && <Text style={[s.activitySubtitle, { color: C.red }]}>Managing opening balances requires masters.write permission.</Text>}
        {!baseCurrency && <Text style={[s.activitySubtitle, { color: C.red }]}>Company base currency could not be loaded.</Text>}
        {!freshParty.openingVoucherId ? <>
          <Text style={s.draftHint}>Opening balances can be posted once per party. Both-role parties may enter customer and supplier balances separately. Foreign currency is not supported in this mobile form.</Text>
          <CalendarDatePicker value={openingDate} calendar={calendar} language={language} devanagariDigits={devanagariDigits} palette={C} onChange={setOpeningDate} label="Opening balance date" />
          <Field label="Reference number *" value={referenceNo} onChangeText={setReferenceNo} placeholder="Opening reference" />
          <Text style={s.formSection}>COUNTERPART ACCOUNT *</Text>
          {counterpartAccounts.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.choiceRail}>{counterpartAccounts.map((account) =>
            <Pressable key={account.id} onPress={() => setCounterpartAccountId(account.id)} style={[s.choiceChip, counterpartAccountId === account.id && s.choiceChipActive]}>
              <Text style={[s.choiceText, counterpartAccountId === account.id && s.choiceTextActive]}>{account.code ? `${account.code} ` : ""}{account.name}</Text>
            </Pressable>
          )}</ScrollView> : <Text style={s.emptyFieldHint}>No active postable general-purpose balance-sheet accounts are available.</Text>}
          {isCustomer && <>
            <Text style={s.formSection}>CUSTOMER OPENING BALANCES · {baseCurrency}</Text>
            <Field label="Trade receivable" value={openingAmounts.receivable || ""} onChangeText={(value) => setOpeningAmounts((current) => ({ ...current, receivable: value }))} placeholder="0.00" keyboardType="decimal-pad" />
            <Field label="Customer advance" value={openingAmounts.customerAdvance || ""} onChangeText={(value) => setOpeningAmounts((current) => ({ ...current, customerAdvance: value }))} placeholder="0.00" keyboardType="decimal-pad" />
          </>}
          {isSupplier && <>
            <Text style={s.formSection}>SUPPLIER OPENING BALANCES · {baseCurrency}</Text>
            <Field label="Trade payable" value={openingAmounts.payable || ""} onChangeText={(value) => setOpeningAmounts((current) => ({ ...current, payable: value }))} placeholder="0.00" keyboardType="decimal-pad" />
            <Field label="Supplier advance" value={openingAmounts.supplierAdvance || ""} onChangeText={(value) => setOpeningAmounts((current) => ({ ...current, supplierAdvance: value }))} placeholder="0.00" keyboardType="decimal-pad" />
          </>}
          <Pressable onPress={submitOpeningBalance} disabled={!ready || !online || !canWrite || saving || savingDetail || freshParty.isActive === false} style={[s.primaryWide, { marginTop: 10 }, (!ready || !online || !canWrite || saving || freshParty.isActive === false) && s.syncButtonDisabled]}>
            <Text style={s.primaryWideText}>{saving ? "Posting…" : "Review and post opening balance"}</Text>
          </Pressable>
        </> : <>
          <View style={s.customerBalance}>
            <Text style={s.totalLabel}>OPENING BALANCE ALREADY POSTED</Text>
            <Text style={s.activitySubtitle}>Opening voucher {freshParty.openingVoucherId}. Add invoice details only against the remaining unaged amount.</Text>
            <Text style={[s.activitySubtitle, { marginTop: 8 }]}>Unaged AR {money(unagedOpening?.receivable)} · AP {money(unagedOpening?.payable)} {baseCurrency}</Text>
          </View>
          {unsupportedCurrencies.length > 0 && <Text style={[s.activitySubtitle, { color: C.amber, marginTop: 8 }]}>Opening balances in {unsupportedCurrencies.join(", ")} are not eligible for this base-currency invoice-detail interface.</Text>}
          <Text style={s.formSection}>EXISTING OPENING INVOICE DETAILS · {openingDetails.length}</Text>
          {openingDetails.length ? openingDetails.map((detail) => <View key={detail.id} style={s.documentLine}>
            <View style={s.documentLineCopy}><Text style={s.itemChoiceName}>{detail.referenceNo}</Text><Text style={s.activitySubtitle}>{detail.account.name || detail.account.controlPurpose} · due {detail.dueDate.slice(0, 10)}</Text></View>
            <Text style={s.activityValue}>{money(detail.remainingAmount)} remaining</Text>
          </View>) : <Text style={s.emptyFieldHint}>No dated opening invoices are recorded; the remaining opening balance is unaged.</Text>}
          {!canPreview
            ? <Text style={[s.activitySubtitle, { color: C.amber, marginTop: 12 }]}>Creating invoice details requires voucher.preview permission to verify server-reported remaining unaged balances.</Text>
            : <>
              <Text style={[s.formSection, { marginTop: 16 }]}>ADD OPENING INVOICE DETAIL</Text>
              {detailOptions.length ? <>
                <Text style={s.fieldLabel}>TRADE CONTROL ACCOUNT</Text>
                <View style={s.choiceRail}>{detailOptions.map((balance) => {
                  const account = accountById.get(balance.accountId);
                  return <Pressable key={balance.accountId} onPress={() => setDetailAccountId(balance.accountId)} style={[s.choiceChip, detailAccountId === balance.accountId && s.choiceChipActive]}>
                    <Text style={[s.choiceText, detailAccountId === balance.accountId && s.choiceTextActive]}>{account?.code ? `${account.code} ` : ""}{account?.name || "Trade control account"}</Text>
                  </Pressable>;
                })}</View>
                <Text style={s.activitySubtitle}>Unaged amount available: {money(selectedDetailOption?.unagedRemaining || 0)} {baseCurrency}</Text>
                <Field label="Opening invoice reference *" value={detailReference} onChangeText={setDetailReference} placeholder="Original invoice number" />
                <CalendarDatePicker value={detailDocumentDate} calendar={calendar} language={language} devanagariDigits={devanagariDigits} palette={C} onChange={setDetailDocumentDate} label="Invoice date" />
                <CalendarDatePicker value={detailDueDate} calendar={calendar} language={language} devanagariDigits={devanagariDigits} palette={C} onChange={setDetailDueDate} label="Due date" />
                <Field label="Invoice amount *" value={detailAmount} onChangeText={setDetailAmount} placeholder="0.00" keyboardType="decimal-pad" />
                <Pressable onPress={() => void saveOpeningDetail()} disabled={!ready || !online || !canWrite || savingDetail || saving || !detailOptions.length} style={[s.secondaryAction, { marginTop: 4, minHeight: 44, flex: 0 }, (!online || savingDetail || !detailOptions.length) && s.syncButtonDisabled]}>
                  <Text style={s.secondaryActionText}>{savingDetail ? "Saving invoice detail…" : "Add invoice detail"}</Text>
                </Pressable>
              </> : <Text style={s.emptyFieldHint}>No server-reported unaged base-currency amount is available for dated opening invoices.</Text>}
            </>}
        </>}
      </ScrollView>}
    </View></View>
  </Modal>;
}

function SettlementAllocationSheet({ source, token, baseCurrency, onClose }: {
  source: RecordRow; token: string; baseCurrency: string; onClose: () => void;
}) {
  const [balances, setBalances] = useState<MobileOpenBalance[]>([]);
  const [sourceRecord, setSourceRecord] = useState<RecordRow>(source);
  const [targetId, setTargetId] = useState("");
  const [amount, setAmount] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const attempt = useRef<{ fingerprint: string; key: string } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      api<RecordRow>(`/vouchers/${source.id}`, {}, token),
      api<{ data?: MobileOpenBalance[] }>(`/vouchers/open-balances?partyId=${encodeURIComponent(source.partyId || "")}`, {}, token)
    ]).then(([record, result]) => {
      if (!active) return;
      setSourceRecord(record);
      setBalances(result.data || []);
      setError("");
    }).catch((err) => { if (active) setError(apiMessage(err)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [source.id, source.partyId, token]);

  const sourceType = sourceRecord.voucherType || source.voucherType;
  const allowedTargets: Record<string, string[]> = {
    receipt: ["sales_invoice", "purchase_return"],
    payment: ["purchase", "sales_return"],
    sales_return: ["sales_invoice"],
    purchase_return: ["purchase"]
  };
  const requiredTargetSide = sourceType === "receipt" || sourceType === "sales_return"
    ? "debit"
    : sourceType === "payment" || sourceType === "purchase_return" ? "credit" : "";
  const availableSource = balances.find((row) => row.id === source.id && row.documentCurrency.toUpperCase() === baseCurrency)?.remainingAmount;
  const targets = balances.filter((row) => row.id !== source.id && row.documentCurrency.toUpperCase() === baseCurrency &&
    row.balanceSide === requiredTargetSide &&
    (row.voucherType === "opening" || allowedTargets[sourceType]?.includes(row.voucherType)));
  const target = targets.find((row) => row.id === targetId);

  useEffect(() => {
    if (!target) return;
    const maximum = Math.min(Number(availableSource || 0), Number(target.remainingAmount));
    setAmount(maximum > 0 ? maximum.toFixed(2) : "");
  }, [targetId, availableSource, target?.remainingAmount]);

  async function submit() {
    if (saving || loading || !target || !availableSource) return;
    setError("");
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0 || value > Number(availableSource) || value > Number(target.remainingAmount) || !/^\d+(?:\.\d{1,2})?$/.test(amount)) {
      setError("Enter a positive amount up to both server-reported remaining balances, with no more than two decimal places.");
      return;
    }
    const body = { targetVoucherId: target.id, amount: value, ...(target.voucherType === "opening" ? { allocationMode: "automatic" } : {}) };
    const fingerprint = JSON.stringify(body);
    if (attempt.current?.fingerprint !== fingerprint) attempt.current = { fingerprint, key: Crypto.randomUUID() };
    setSaving(true);
    try {
      await api(`/vouchers/${source.id}/allocations`, {
        method: "POST", headers: { "Idempotency-Key": attempt.current.key }, body: JSON.stringify(body)
      }, token);
      attempt.current = null;
      Alert.alert("Settlement allocated", `Applied ${money(value)} ${baseCurrency} to ${target.voucherNumber || "the selected open balance"}.`);
      onClose();
    } catch (err) {
      const status = err instanceof Error && "status" in err ? (err as Error & { status?: number }).status : undefined;
      if (status && status < 500) attempt.current = null;
      setError(apiMessage(err));
    } finally { setSaving(false); }
  }

  return <Modal transparent visible animationType="slide" onRequestClose={onClose}><View style={s.formModal}><View style={s.formSheet}>
    <View style={s.sheetHandle} />
    <View style={s.sheetHeading}><View><Text style={s.sheetTitle}>Allocate settlement</Text><Text style={s.sheetSubtitle}>{sourceRecord.voucherNumber || "Posted receipt/payment"} · {sourceType}</Text></View><Pressable accessibilityLabel="Close settlement allocation" onPress={onClose} style={s.closeButton}><Ionicons name="close" size={19} color={C.muted} /></Pressable></View>
    <ScrollView contentContainerStyle={s.formScroll} keyboardShouldPersistTaps="handled">
      {loading && <ActivityIndicator color={C.blue} />}
      <Text style={s.formSection}>AVAILABLE SOURCE BALANCE</Text>
      <Text style={s.itemChoicePrice}>{availableSource == null ? "No unallocated base-currency balance is available." : `${money(availableSource)} ${baseCurrency}`}</Text>
      <Text style={[s.formSection, { marginTop: 14 }]}>ELIGIBLE OUTSTANDING DOCUMENT</Text>
      {targets.map((row) => <Pressable key={`${row.id}:${row.accountId}`} accessibilityRole="radio" accessibilityState={{ selected: targetId === row.id }} onPress={() => setTargetId(row.id)} style={[s.documentLine, targetId === row.id && { borderColor: C.blue, borderWidth: 1 }]}>
        <View style={s.documentLineCopy}><Text style={s.itemChoiceName}>{row.voucherNumber || (row.voucherType === "opening" ? "Opening balance" : row.voucherType)}</Text><Text style={s.activitySubtitle}>{row.voucherType} · {String(row.voucherDate).slice(0, 10)} · {row.balanceSide === "debit" ? "Receivable" : "Payable"}</Text></View>
        <Text style={s.activityValue}>{money(row.remainingAmount)}</Text>
      </Pressable>)}
      {!loading && !targets.length && <Text style={s.emptyFieldHint}>No eligible base-currency open documents are available for this settlement.</Text>}
      {target && <Field label={`Allocation amount (maximum ${money(Math.min(Number(availableSource || 0), Number(target.remainingAmount)))})`} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" />}
      {target?.voucherType === "opening" && <Text style={s.draftHint}>The server applies an opening-balance allocation in due-date FIFO order. This operation only reclassifies receivable/payable balances; it creates no cash, bank, revenue, expense or VAT posting.</Text>}
      {!!error && <Text accessibilityRole="alert" style={{ color: C.red }}>{error}</Text>}
      <Pressable accessibilityRole="button" disabled={saving || loading || !target || !availableSource} style={[s.primaryButton, (saving || loading || !target || !availableSource) && s.primaryDisabled]} onPress={() => void submit()}><Text style={{ color: "#fff", fontWeight: "700" }}>{saving ? "Allocating…" : "Allocate settlement"}</Text></Pressable>
    </ScrollView>
  </View></View></Modal>;
}

function CustomerActivitySheet({ customer, invoices, vouchers, onClose, onOpenInvoice, onLedger, onAdvanceApplications, onAllocateSettlement, onOpeningBalance, canManageOpeningBalance, canAllocateSettlements }: {
  customer: RecordRow; invoices: RecordRow[]; vouchers: RecordRow[]; onClose: () => void;
  onOpenInvoice: (invoice: RecordRow) => void; onLedger: () => void; onAdvanceApplications: () => void;
  onAllocateSettlement: (voucher: RecordRow) => void; onOpeningBalance: () => void; canManageOpeningBalance: boolean; canAllocateSettlements: boolean;
}) {
  const isSupplier = customer.type === "supplier";
  const isBoth = customer.type === "both";
  const balance = customer.amount ?? customer.closingBalance;
  const tradeReceivable = customer.tradeReceivableBalance ?? (isSupplier ? 0 : balance);
  const tradePayable = customer.tradePayableBalance ?? (isSupplier ? balance : 0);
  const customerAdvance = customer.customerAdvanceBalance ?? 0;
  const supplierAdvance = customer.supplierAdvanceBalance ?? 0;
  const unagedReceivable = customer.unagedOpeningReceivableBalance ?? 0;
  const unagedPayable = customer.unagedOpeningPayableBalance ?? 0;
  const overdue = customer.overdueReceivable ?? customer.amount ?? 0;
  return <Modal transparent visible animationType="slide" onRequestClose={onClose}><View style={s.formModal}><View style={s.detailsSheet}>
    <View style={s.sheetHandle} />
    <View style={s.sheetHeading}><View><Text style={s.sheetTitle}>{customer.name || "Party"}</Text><Text style={s.sheetSubtitle}>{isBoth ? "Customer & supplier financial profile" : isSupplier ? "Supplier activity" : "Customer activity"}</Text></View><Pressable onPress={onClose} style={s.closeButton}><Ionicons name="close" size={19} color={C.muted} /></Pressable></View>
    <View style={s.customerBalance}>
      <Text style={s.totalLabel}>TRADE RECEIVABLES</Text><Text style={s.totalAmount}>{money(tradeReceivable)}</Text>
      <Text style={[s.totalLabel, { marginTop: 10 }]}>TRADE PAYABLES</Text><Text style={s.totalAmount}>{money(tradePayable)}</Text>
      <Text style={[s.activitySubtitle, { marginTop: 8 }]}>Customer advances {money(customerAdvance)} · Supplier advances {money(supplierAdvance)}</Text>
      <Text style={s.activitySubtitle}>Unaged opening AR {money(unagedReceivable)} · AP {money(unagedPayable)}</Text>
      <Text style={s.activitySubtitle}>Overdue receivables {money(overdue)} · Overdue payables {money(customer.overduePayable || 0)}</Text>
      {customer.creditLimit != null && Number(tradeReceivable) > Number(customer.creditLimit) && <Text style={[s.activitySubtitle, { color: C.red, marginTop: 6 }]}>Trade receivable credit limit exceeded</Text>}
    </View>
    <Pressable onPress={onAdvanceApplications} style={[s.secondaryAction, { marginTop: 12, minHeight: 44, flex: 0 }]}>
      <Ionicons name="swap-horizontal-outline" size={17} color={C.blue} /><Text style={s.secondaryActionText}>Apply or review advances</Text>
    </Pressable>
    {canManageOpeningBalance && <Pressable onPress={onOpeningBalance} style={[s.secondaryAction, { marginTop: 10, minHeight: 44, flex: 0 }]}>
      <Ionicons name="document-text-outline" size={17} color={C.blue} /><Text style={s.secondaryActionText}>{customer.openingVoucherId ? "Manage opening invoice details" : "Set opening balance"}</Text>
    </Pressable>}
    <Pressable onPress={onLedger} style={[s.secondaryAction, { marginTop: 12, minHeight: 44, flex: 0 }]}><Ionicons name="book-outline" size={17} color={C.blue} /><Text style={s.secondaryActionText}>View and export general ledger</Text></Pressable>
    {!isSupplier || isBoth ? <><Text style={[s.formSection, { marginTop: 18 }]}>RECENT INVOICES</Text>
    {invoices.length ? invoices.slice(0, 8).map((invoice, index) => <Pressable key={invoice.id || index} onPress={() => onOpenInvoice(invoice)} style={s.documentLine}>
      <View style={s.documentLineCopy}><Text style={s.itemChoiceName}>{invoice.localNumber || invoice.invoiceNo || invoice.invoiceNumber || "Sales invoice"}</Text><Text style={s.activitySubtitle}>{invoiceState(invoice)} · {String(invoice.date || "").slice(0, 10)}</Text></View>
      <Text style={s.activityValue}>{money(invoice.total ?? invoice.grandTotal ?? invoice.amount)}</Text>
    </Pressable>) : <Text style={s.emptyFieldHint}>No recent invoices are loaded for this customer.</Text>}
    </> : null}
    {isSupplier || isBoth ? <>
      <Text style={[s.formSection, { marginTop: 18 }]}>RECENT PURCHASE BILLS</Text>
      {vouchers.filter((voucher) => voucher.voucherType === "purchase").slice(0, 8).map((voucher, index) => <View key={`purchase-${voucher.id || index}`} style={s.documentLine}>
        <View style={s.documentLineCopy}><Text style={s.itemChoiceName}>{voucher.voucherNumber || "Purchase bill"}</Text><Text style={s.activitySubtitle}>{String(voucher.voucherDate || "").slice(0, 10)} · {voucher.status || "draft"}</Text></View>
        <Text style={s.activityValue}>{money(voucher.amount ?? voucher.lines?.reduce((sum: number, line: RecordRow) => sum + Number(line.debit || 0), 0))}</Text>
      </View>)}
      {!vouchers.some((voucher) => voucher.voucherType === "purchase") && <Text style={s.emptyFieldHint}>No recent purchase bills are available.</Text>}
    </> : null}
    <Text style={[s.formSection, { marginTop: 18 }]}>RECENT RECEIPTS & PAYMENTS</Text>
    {vouchers.length ? vouchers.filter((voucher) => voucher.voucherType === "receipt" || voucher.voucherType === "payment").slice(0, 10).map((voucher, index) => <View key={voucher.id || index} style={s.documentLine}>
      <View style={s.documentLineCopy}><Text style={s.itemChoiceName}>{voucher.voucherType === "receipt" ? "Receipt" : "Payment"} · {voucher.voucherNumber || "Draft"}</Text><Text style={s.activitySubtitle}>{String(voucher.voucherDate || "").slice(0, 10)} · {voucher.status || "draft"}</Text></View>
      <View style={{ alignItems: "flex-end", gap: 4 }}><Text style={s.activityValue}>{money(voucher.totalDebit ?? voucher.amount ?? voucher.lines?.[0]?.debit ?? voucher.lines?.[0]?.credit)}</Text>
        {canAllocateSettlements && voucher.status === "posted" && <Pressable accessibilityRole="button" onPress={() => onAllocateSettlement(voucher)}><Text style={[s.activitySubtitle, { color: C.blue, fontWeight: "700" }]}>Allocate</Text></Pressable>}
      </View>
    </View>) : <Text style={s.emptyFieldHint}>No recent receipts or payments are available.</Text>}
  </View></View></Modal>;
}

function ItemDetailsSheet({ item, stock, warehouseName, onClose }: {
  item: RecordRow; stock: RecordRow | null; warehouseName?: string; onClose: () => void;
}) {
  const quantity = stock?.closingQty ?? item.closingQty ?? 0;
  return <Modal transparent visible animationType="slide" onRequestClose={onClose}><View style={s.formModal}><View style={s.detailsSheet}>
    <View style={s.sheetHandle} />
    <View style={s.sheetHeading}><View><Text style={s.sheetTitle}>{item.name}</Text><Text style={s.sheetSubtitle}>{item.sku || item.code || "Inventory item"}</Text></View><Pressable onPress={onClose} style={s.closeButton}><Ionicons name="close" size={19} color={C.muted} /></Pressable></View>
    <View style={s.customerBalance}><Text style={s.totalLabel}>{warehouseName ? `STOCK · ${warehouseName.toUpperCase()}` : "AVAILABLE STOCK"}</Text><Text style={s.totalAmount}>{Number(quantity).toLocaleString()} {item.unit || "units"}</Text></View>
    {!stock && <Text style={s.draftHint}>Showing cached total stock. Open this item online to refresh warehouse-specific quantities.</Text>}
    <View style={s.documentLine}><Text style={s.activitySubtitle}>Sales price</Text><Text style={s.activityValue}>{money(item.salesPrice)}</Text></View>
    <View style={s.documentLine}><Text style={s.activitySubtitle}>Stock status</Text><Text style={[s.activityValue, item.isLowStock && { color: C.amber }]}>{item.isLowStock ? "Low stock" : "In stock"}</Text></View>
  </View></View></Modal>;
}

function reportTitle(report: ReportKind) {
  if (report === "trading-account") return "Trading account";
  if (report === "profit-loss") return "Profit and loss";
  if (report === "balance-sheet") return "Balance sheet";
  if (report === "trial-balance") return "Trial balance";
  if (report === "cash-flow") return "Cash flow statement";
  if (report === "general-ledger") return "General Ledger";
  if (report === "cash-book") return "Cash Book";
  if (report === "bank-book") return "Bank Book";
  if (report === "day-book") return "Day Book";
  if (report === "receipt-register") return "Receipt Register";
  if (report === "payment-register") return "Payment Register";
  if (report === "contra-register") return "Contra Register";
  if (report === "journal-register") return "Journal Register";
  if (report === "reversal-register") return "Reversal Register";
  if (report === "voided-vouchers") return "Voided Vouchers";
  if (report === "unposted-vouchers") return "Unposted Vouchers";
  if (report === "sales-register") return "Sales Register";
  if (report === "purchase-register") return "Purchase Register";
  if (report === "sales-return-register") return "Sales Return Register";
  if (report === "purchase-return-register") return "Purchase Return Register";
  if (report === "sales-order-register") return "Sales Order Register";
  if (report === "purchase-order-register") return "Purchase Order Register";
  if (report === "customer-outstanding") return "Customer Outstanding";
  if (report === "supplier-outstanding") return "Supplier Outstanding";
  if (report === "party-aging") return "Party Aging";
  if (report === "stock-summary") return "Stock summary";
  if (report === "stock-ledger") return "Stock Ledger";
  if (report === "stock-valuation") return "Inventory valuation";
  if (report === "vat") return "VAT register";
  if (report === "vat-summary") return "VAT summary";
  if (report === "tds-register") return "TDS register";
  if (report === "tds-reconciliation") return "TDS reconciliation";
  if (report === "ledger") return "Ledger";
  return "Report";
}

function profitLossPreviewRows(data: RecordRow) {
  const amount = (value: unknown) => `${data.currency || "NPR"} ${new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2, maximumFractionDigits: 2
  }).format(Number(value))}`;
  const details: RecordRow[] = Array.isArray(data.rows) ? data.rows : [];
  const lines = [
    ["Net revenue", "totalRevenue", "income"],
    ["Cost of sales", "costOfSales", "cogs"],
    ["Gross profit", "grossProfit"],
    ["Operating expenses", "operatingExpenses", "expense"],
    ["Operating profit", "operatingProfit"],
    ["Other income", "otherIncome", "other-income"],
    ["Finance costs", "financeCosts", "finance-costs"],
    ["Profit before tax", "profitBeforeTax"],
    ["Income tax expense", "incomeTax", "tax"],
    ["Net profit after tax", "netProfit"]
  ];
  if (!Array.isArray(data.rows)) {
    return [
      ...(data.income || []).map((row: RecordRow) => ({ section: "Income", name: row.label, value: amount(row.amount) })),
      ...(data.expense || []).map((row: RecordRow) => ({ section: "Expenses", name: row.label, value: amount(row.amount) })),
      { section: "Total", name: "Net profit after tax", value: amount(data.netProfit) }
    ];
  }
  return lines.flatMap(([name, field, section]) => [
    ...details.filter((row) => row.section === section).map((row) => ({
      section: name, name: String(row.label), value: amount(row.amount)
    })),
    { section: "", name, value: amount(data[field]) }
  ]);
}

function buildStockReportHtml(companyName: string, rows: RecordRow[], warehouseName?: string) {
  const cell = (value: unknown) => escapeHtml(value ?? "");
  const body = rows.map((row) => `<tr><td>${cell(row.name || row.sku || "Item")}</td><td>${cell(row.sku || "")}</td><td>${Number(row.closingQty ?? 0).toLocaleString()}</td><td>${cell(row.unit || "")}</td><td>${money(row.closingAmt)}</td><td>${row.isLowStock ? "Low" : "In stock"}</td></tr>`).join("");
  return `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>@page{size:A4;margin:14mm}body{font:12px Arial;color:#1B1838}header{border-bottom:2px solid #5B4BDB;padding-bottom:12px;margin-bottom:18px}h1{font-size:20px;margin:0 0 5px}p{color:#748198;margin:0}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:7px;border-bottom:1px solid #E9EDF4}th{background:#F5F7FB;text-transform:uppercase;font-size:9px;color:#526176}</style></head><body><header><h1>${cell(companyName)}</h1><p>Stock summary${warehouseName ? ` · ${cell(warehouseName)}` : " · All warehouses"} · Generated ${cell(new Date().toLocaleString())}</p></header><table><thead><tr><th>Item</th><th>SKU</th><th>On hand</th><th>Unit</th><th>Value</th><th>Status</th></tr></thead><tbody>${body}</tbody></table></body></html>`;
}

function buildReportHtml(
  report: "party-aging" | "ledger",
  data: RecordRow,
  companyName: string,
  generatedAt: string,
  period?: { from?: string | null; to?: string | null }
) {
  if (!data || typeof data !== "object") throw new Error("The server did not return report data.");
  const amount = (value: unknown) => `Rs ${new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(Number(value || 0))}`;
  const table = (headers: string[], rows: string[][]) =>
    `<table><thead><tr>${headers.map((header) => `<th>${escapeHtml(header)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) =>
      `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`
    ).join("")}</tbody></table>`;
  let content = "";
  if (report === "party-aging") {
    const rows = Array.isArray(data.rows) ? data.rows : [];
    content = `${table(["Party", "Side", "Current", "1–30", "31–60", "61–90", "Over 90", "Undated", "Unaged opening", "Gross control", "Unapplied credits"], rows.flatMap((row: RecordRow) => (["receivable", "payable"] as const).map((side) => [
      String(row.partyName || ""),
      side === "receivable" ? "Receivable" : "Payable",
      amount(row[side]?.totals?.current),
      amount(row[side]?.totals?.["1_30"]),
      amount(row[side]?.totals?.["31_60"]),
      amount(row[side]?.totals?.["61_90"]),
      amount(row[side]?.totals?.over_90),
      amount(row[side]?.totals?.undated),
      amount(row[side]?.unagedOpeningBalance),
      amount(row[side]?.controlBalance),
      amount(row[side]?.unappliedCreditTotal)
    ])))}`;
  } else {
    const rows = Array.isArray(data.rows) ? data.rows : [];
    content = `<p>Opening balance: <strong>${amount(data.openingBalance)}</strong></p>${table(["Date", "Reference", "Party", "Memo", "Debit", "Credit", "Balance"], rows.map((row: RecordRow) => [row.date ? new Date(row.date).toLocaleDateString() : "", String(row.ref || ""), String(row.partyName || ""), String(row.memo || ""), amount(row.debit), amount(row.credit), amount(row.balance)]))}<p class="total">Closing balance <strong>${amount(data.balance)}</strong></p>`;
  }
  const dateLabel = generatedAt ? new Date(generatedAt).toLocaleString() : new Date().toLocaleString();
  const dateOnly = (value?: string | null) => value ? value.slice(0, 10) : null;
  const periodLabel = period?.from || period?.to
    ? `${dateOnly(period.from) || "Start"} – ${dateOnly(period.to) || "End"}`
    : "All dates";
  return `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>
    @page{size:A4;margin:16mm}body{font-family:Arial,sans-serif;color:#1B1838;font-size:12px}
    header{border-bottom:2px solid #5B4BDB;padding-bottom:12px;margin-bottom:20px}
    h1{font-size:21px;margin:0 0 6px}header p{color:#748198;margin:0;font-size:11px}
    h2{font-size:14px;margin:22px 0 8px}table{width:100%;border-collapse:collapse}
    th,td{text-align:left;padding:8px 7px;border-bottom:1px solid #E9EDF4}
    th{background:#F5F7FB;color:#526176;font-size:10px;text-transform:uppercase}
    td:nth-last-child(-n+2){text-align:right}th:nth-last-child(-n+2){text-align:right}
    .total,.net{text-align:right;margin:9px 0;color:#526176}
    .net{margin-top:24px;padding-top:12px;border-top:2px solid #5B4BDB;color:#1B1838;font-size:16px}
    .summary{display:flex;justify-content:space-between;gap:12px;margin-top:18px;padding:12px;background:#F5F7FB}
    .summary span{display:flex;flex-direction:column;gap:6px;color:#748198}.summary strong{color:#1B1838}
  </style></head><body><header><h1>${escapeHtml(companyName)}</h1><p>${escapeHtml(reportTitle(report))} · ${escapeHtml(periodLabel)} · Generated ${escapeHtml(dateLabel)}</p></header>${content}</body></html>`;
}

function escapeHtml(value: unknown) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  }[character] || character));
}

function Field(props: { label: string; value: string; onChangeText: (value: string) => void; placeholder: string; secureTextEntry?: boolean; keyboardType?: any; autoCapitalize?: any }) {
  return <View style={s.fieldGroup}><Text style={s.fieldLabel}>{props.label}</Text><TextInput {...props} style={s.fieldInput} placeholderTextColor="#A7B0BF" autoCapitalize={props.autoCapitalize || "sentences"} /></View>;
}

function PrimaryButton({ label, onPress, busy, disabled }: { label: string; onPress: () => void; busy?: boolean; disabled?: boolean }) {
  return <Pressable onPress={onPress} disabled={busy || disabled} style={({ pressed }) => [s.primaryButton, (busy || disabled) && s.primaryDisabled, pressed && !busy && !disabled && s.pressed]}>{busy ? <ActivityIndicator color={C.white} /> : <><Text style={s.primaryButtonText}>{label}</Text><Ionicons name="arrow-forward" size={17} color={C.white} /></>}</Pressable>;
}

function EmptyBlock({ icon, title, copy }: { icon: keyof typeof Ionicons.glyphMap; title: string; copy: string }) {
  return <View style={s.emptyBlock}><View style={s.emptyIconLarge}><Ionicons name={icon} size={23} color={C.blue} /></View><Text style={s.emptyTitle}>{title}</Text><Text style={s.emptyCopy}>{copy}</Text></View>;
}

function LoadingBlock({ label }: { label: string }) {
  return <View style={s.loadingRow}><ActivityIndicator color={C.blue} /><Text style={s.caption}>{label}</Text></View>;
}

const fs = (n: number) => Math.round(n * 1.2 * 10) / 10;

function createStyles() { return StyleSheet.create({
  app: { flex: 1, backgroundColor: C.pale }, boot: { flex: 1, backgroundColor: C.pale, alignItems: "center", justifyContent: "center" },
  input: { height:44,borderRadius:10,borderWidth:1,borderColor:C.line,backgroundColor:C.white,paddingHorizontal:12,color:C.ink,fontSize: fs(11) },
  primaryButtonSmall: { minHeight:38,borderRadius:9,backgroundColor:C.blue,alignItems:"center",justifyContent:"center",paddingHorizontal:10 },
  secondaryButtonSmall: { minHeight:38,borderRadius:9,borderWidth:1,borderColor:C.line,backgroundColor:C.white,alignItems:"center",justifyContent:"center",paddingHorizontal:10 },
  secondaryButtonText: { color:C.ink,fontSize: fs(10),fontWeight:"700" },
  lockScreen: { flex: 1, backgroundColor: C.pale, alignItems: "center", justifyContent: "center", paddingHorizontal: 28 },
  syncBar: { backgroundColor: C.white, borderTopWidth: 1, borderBottomWidth: 1, borderColor: C.line, paddingHorizontal: 16, paddingVertical: 8 },
  syncBarTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  connectionState: { flexDirection: "row", alignItems: "center", gap: 5 },
  connectionDot: { width: 7, height: 7, borderRadius: 4 },
  connectionText: { color: C.ink, fontSize: fs(9), fontWeight: "700" },
  syncMeta: { flex: 1, color: C.muted, fontSize: fs(8), minWidth: 0 },
  syncButton: { height: 28, paddingHorizontal: 8, borderRadius: 8, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, backgroundColor: C.blueSoft },
  syncButtonDisabled: { opacity: .48 },
  syncButtonText: { color: C.blue, fontSize: fs(8.5), fontWeight: "700" },
  syncNotice: { color: C.muted, fontSize: fs(8), marginTop: 5 },
  syncNoticeError: { color: C.red },
  offlineNotice: { flexDirection: "row", alignItems: "flex-start", gap: 9, backgroundColor: C.amberSoft, borderRadius: 12, borderWidth: 1, borderColor: "#F4E4C5", padding: 12, marginBottom: 12 },
  offlineNoticeTitle: { color: C.ink, fontSize: fs(10), fontWeight: "700", marginBottom: 3 },
  offlineNoticeText: { color: C.muted, fontSize: fs(9), lineHeight: 14, marginTop: 2 },
  offlineNoticeInline: { flexDirection: "row", alignItems: "flex-start", gap: 5, marginTop: 6 },
  offlineNoticeInlineText: { flex: 1, color: C.amber, fontSize: fs(8), lineHeight: 12 },
  topbar: { height: 76, paddingHorizontal: 14, paddingTop: 8, backgroundColor: C.pale, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  topbarLeading: { flex: 1, flexDirection: "row", alignItems: "center", gap: 9, minWidth: 0 },
  menuButton: { width: 36, height: 36, borderRadius: 12, backgroundColor: C.white, borderWidth: 1, borderColor: C.line, alignItems: "center", justifyContent: "center" },
  brandLockup: { flexDirection: "row", alignItems: "center", gap: 8, minWidth: 0 }, logoMark: { width: 34, height: 34, borderRadius: 11, backgroundColor: C.blue, alignItems: "center", justifyContent: "center", shadowColor: C.blue, shadowOpacity: .22, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3 }, wordmark: { color: C.ink, fontSize: fs(17), fontWeight: "800", letterSpacing: -.4 }, companyName: { color: C.muted, fontSize: fs(10), marginTop: 0, maxWidth: 150 },
  bellButton: { width: 38, height: 38, borderRadius: 13, backgroundColor: C.white, borderWidth: 1, borderColor: C.line, alignItems: "center", justifyContent: "center" }, notificationDot: { width: 7, height: 7, borderRadius: 5, backgroundColor: "#F06F67", borderWidth: 1.5, borderColor: C.white, position: "absolute", right: 8, top: 8 },
  drawerOverlay: { flex: 1, flexDirection: "row", backgroundColor: "rgba(15,28,49,.38)" },
  drawerBackdrop: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
  drawerPanel: { width: "82%", maxWidth: 320, height: "100%", backgroundColor: C.white, paddingHorizontal: 17, shadowColor: "#142238", shadowOpacity: .18, shadowRadius: 18, shadowOffset: { width: 5, height: 0 }, elevation: 14 },
  drawerHeader: { minHeight: 69, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  drawerBrand: { flexDirection: "row", alignItems: "center", gap: 10 },
  drawerLogo: { width: 38, height: 38, borderRadius: 12, backgroundColor: C.blue, alignItems: "center", justifyContent: "center" },
  drawerBrandCopy: { gap: 2 },
  drawerBrandName: { color: C.ink, fontSize: fs(15), fontWeight: "800" },
  drawerBrandSubtitle: { color: C.muted, fontSize: fs(8.5) },
  drawerCompany: { flexDirection: "row", alignItems: "center", gap: 10, padding: 11, borderRadius: 12, backgroundColor: C.pale, marginTop: 10 },
  drawerCompanyIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: C.blueSoft, alignItems: "center", justifyContent: "center" },
  drawerCompanyCopy: { flex: 1, minWidth: 0 },
  drawerCompanyLabel: { color: C.muted, fontSize: fs(7), letterSpacing: .9, fontWeight: "800" },
  drawerCompanyName: { color: C.ink, fontSize: fs(10), fontWeight: "700", marginTop: 3 },
  drawerConnection: { minHeight: 38, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 4 },
  drawerConnectionText: { color: C.muted, fontSize: fs(9), fontWeight: "600" },
  drawerPending: { color: C.amber, fontSize: fs(9), fontWeight: "700", marginLeft: "auto" },
  drawerNavigation: { flex: 1, marginTop: 12 },
  drawerSectionLabel: { color: "#97A1B1", fontSize: fs(7), letterSpacing: 1.1, fontWeight: "800", marginBottom: 8, marginLeft: 10 },
  drawerNavRow: { minHeight: 45, flexDirection: "row", alignItems: "center", gap: 13, paddingHorizontal: 11, borderRadius: 11, marginBottom: 3 },
  drawerNavRowActive: { backgroundColor: C.blueSoft },
  drawerNavText: { flex: 1, color: C.muted, fontSize: fs(10.5), fontWeight: "600" },
  drawerNavTextActive: { color: C.blue, fontWeight: "700" },
  drawerActiveMark: { width: 5, height: 5, borderRadius: 3, backgroundColor: C.blue },
  drawerFooter: { borderTopWidth: 1, borderTopColor: C.line, paddingTop: 13, paddingBottom: 7 },
  drawerProfile: { flexDirection: "row", alignItems: "center", gap: 9 },
  drawerAvatar: { width: 34, height: 34, borderRadius: 12, backgroundColor: C.blueSoft, alignItems: "center", justifyContent: "center" },
  drawerAvatarText: { color: C.blue, fontSize: fs(10), fontWeight: "800" },
  drawerProfileCopy: { flex: 1, minWidth: 0 },
  drawerProfileName: { color: C.ink, fontSize: fs(9.5), fontWeight: "700" },
  drawerProfileEmail: { color: C.muted, fontSize: fs(8), marginTop: 2 },
  drawerSignOut: { minHeight: 40, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 8, marginTop: 8 },
  drawerSignOutText: { color: C.red, fontSize: fs(9.5), fontWeight: "700" },
  scroll: { flex: 1 }, content: { width: "100%", maxWidth: 900, alignSelf: "center", paddingHorizontal: 22, paddingTop: 13, paddingBottom: 30 },
  greetingRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 17 }, greeting: { color: C.ink, fontSize: fs(21), letterSpacing: -.55, fontWeight: "800" }, wave: { color: C.blue, fontSize: fs(17) }, today: { color: C.muted, fontSize: fs(11.5), marginTop: 5, fontWeight: "500" }, calendarMark: { color: "#A2ABBA" }, datePill: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, height: 31, borderRadius: 9, borderWidth: 1, borderColor: C.line, backgroundColor: C.white }, datePillText: { fontSize: fs(10.5), color: C.ink, fontWeight: "600" },
  heroCard: { borderRadius: 20, paddingHorizontal: 20, paddingTop: 18, paddingBottom: 15, overflow: "hidden", shadowColor: "#5B4BDB", shadowOpacity: .2, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 6 }, heroGlow: { position: "absolute", width: 200, height: 200, borderRadius: 100, borderWidth: 1, borderColor: "rgba(255,255,255,.10)", right: -72, top: -105 }, heroLabelRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, heroLabel: { flexDirection: "row", gap: 7, alignItems: "center" }, heroLiveDot: { width: 6, height: 6, borderRadius: 4, backgroundColor: "#8EE5BC" }, heroLabelText: { color: "rgba(255,255,255,.73)", fontSize: fs(9), letterSpacing: 1.4, fontWeight: "700" }, heroValue: { color: C.white, fontSize: fs(32), fontWeight: "800", letterSpacing: -1.1, marginTop: 15 }, heroTrendRow: { flexDirection: "row", gap: 8, alignItems: "center", marginTop: 8 }, heroTrend: { flexDirection: "row", alignItems: "center", gap: 3, backgroundColor: "rgba(134,235,189,.14)", paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6 }, heroTrendText: { color: "#A9F0CE", fontSize: fs(10.5), fontWeight: "700" }, heroCompare: { color: "rgba(255,255,255,.62)", fontSize: fs(10.5) }, heroDivider: { height: 1, backgroundColor: "rgba(255,255,255,.15)", marginTop: 15, marginBottom: 10 }, heroFoot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, heroFootLabel: { color: "rgba(255,255,255,.78)", fontSize: fs(10.5) }, heroSpark: { height: 32, flexDirection: "row", alignItems: "flex-end", gap: 4 }, sparkBar: { width: 5, borderRadius: 3, backgroundColor: "rgba(255,255,255,.58)" },
  sectionHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 23, marginBottom: 11 }, sectionTitle: { color: C.ink, fontSize: fs(14), fontWeight: "700" }, linkText: { color: C.blue, fontSize: fs(10.5), fontWeight: "700" }, caption: { color: C.muted, fontSize: fs(10.5) }, metricGrid: { flexDirection: "row", flexWrap: "wrap", gap: 9 }, metricCard: { width: "48.5%", flexGrow: 1, backgroundColor: C.white, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 12, borderWidth: 1, borderColor: C.line, minHeight: 105, overflow: "hidden" }, metricIcon: { width: 28, height: 28, borderRadius: 9, alignItems: "center", justifyContent: "center", marginBottom: 8 }, metricLabel: { color: C.muted, fontSize: fs(10), fontWeight: "600" }, metricValue: { color: C.ink, fontSize: fs(15), letterSpacing: -.35, fontWeight: "700", marginTop: 4 }, metricAccent: { width: 22, height: 2, borderRadius: 3, backgroundColor: C.blue, opacity: .38, marginTop: 9 },
  alertList: { backgroundColor: C.white, borderRadius: 13, borderWidth: 1, borderColor: C.line, marginTop: 8, paddingHorizontal: 11 },
  alertHeading: { minHeight: 38, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  alertHeadingText: { color: C.ink, fontSize: fs(10), fontWeight: "700" },
  alertRow: { minHeight: 43, flexDirection: "row", alignItems: "center", gap: 8, borderTopWidth: 1, borderTopColor: C.line },
  alertMark: { width: 27, height: 27, borderRadius: 9, backgroundColor: C.amberSoft, alignItems: "center", justifyContent: "center" },
  alertName: { flex: 1, color: C.ink, fontSize: fs(9.5), fontWeight: "600" },
  alertAmount: { color: C.ink, fontSize: fs(9), fontWeight: "700" },
  quickGrid: { backgroundColor: C.white, borderRadius: 15, borderWidth: 1, borderColor: C.line, overflow: "hidden" }, quickAction: { height: 54, flexDirection: "row", alignItems: "center", paddingHorizontal: 12, gap: 11, borderBottomWidth: 1, borderBottomColor: "#F1F3F7" }, quickIcon: { width: 31, height: 31, borderRadius: 10, alignItems: "center", justifyContent: "center" }, quickLabel: { color: C.ink, fontSize: fs(11.5), fontWeight: "600", flex: 1 }, pressed: { opacity: .76, transform: [{ scale: .99 }] },
  chartMenu: { width: 29, height: 27, alignItems: "center", justifyContent: "center", borderRadius: 8, backgroundColor: C.white, borderColor: C.line, borderWidth: 1 }, chartCard: { padding: 14, borderRadius: 15, backgroundColor: C.white, borderWidth: 1, borderColor: C.line }, chartTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, chartTotal: { fontSize: fs(19), fontWeight: "800", color: C.ink, letterSpacing: -.5 }, chartLegend: { flexDirection: "row", gap: 10 }, legendItem: { flexDirection: "row", alignItems: "center", gap: 4 }, legendDot: { width: 6, height: 6, borderRadius: 4 }, legendLabel: { color: C.muted, fontSize: fs(9) }, chartBars: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", marginTop: 18, height: 115 }, chartColumn: { alignItems: "center", flex: 1 }, barPair: { height: 89, flexDirection: "row", alignItems: "flex-end", gap: 3 }, chartBar: { width: 9, borderTopLeftRadius: 4, borderTopRightRadius: 4 }, chartMonth: { color: C.muted, fontSize: fs(9), marginTop: 7 },
  activityCard: { borderRadius: 20, backgroundColor: C.white, borderWidth: 1, borderColor: C.line, paddingHorizontal: 12 }, activityRow: { minHeight: 66, flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderBottomColor: "#F0F2F6", gap: 10 }, activityLast: { borderBottomWidth: 0 }, activityIcon: { width: 34, height: 34, borderRadius: 11, backgroundColor: C.blueSoft, alignItems: "center", justifyContent: "center" }, activityInfo: { flex: 1, minWidth: 0 }, activityTitle: { color: C.ink, fontSize: fs(11), fontWeight: "700" }, activitySubtitle: { color: C.muted, fontSize: fs(9.5), marginTop: 4 }, activityAmount: { alignItems: "flex-end" }, activityValue: { color: C.ink, fontSize: fs(10.5), fontWeight: "700" }, activityStatus: { color: C.muted, fontSize: fs(9), marginTop: 4, textTransform: "capitalize" }, emptySmall: { alignItems: "center", paddingVertical: 22 }, emptyIcon: { width: 35, height: 35, borderRadius: 12, backgroundColor: C.pale, alignItems: "center", justifyContent: "center", marginBottom: 8 }, emptyTitle: { color: C.ink, fontSize: fs(12), fontWeight: "700" }, emptyCopy: { color: C.muted, fontSize: fs(10), lineHeight: 16, textAlign: "center", marginTop: 4, maxWidth: 240 }, loadingRow: { minHeight: 90, alignItems: "center", justifyContent: "center", gap: 9 }, bottomNote: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 19 }, bottomNoteText: { color: "#8A96A9", fontSize: fs(9) },
  pageHeading: { marginTop: 8, marginBottom: 19 }, pageTitle: { color: C.ink, fontSize: fs(26), letterSpacing: -.7, fontWeight: "800" }, pageSubtitle: { color: C.muted, fontSize: fs(11), marginTop: 5 },
  transactionHeadingRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  transactionRefresh: { width: 38, height: 38, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, alignItems: "center", justifyContent: "center" },
  transactionSummary: { flexDirection: "row", gap: 9, marginBottom: 11 },
  transactionSummaryCard: { flex: 1, minHeight: 87, borderRadius: 14, padding: 12, backgroundColor: C.white, borderWidth: 1, borderColor: C.line },
  transactionSummaryCardAlt: { backgroundColor: "#F1EEFF", borderColor: "#E2DDFB" },
  transactionSummaryLabel: { color: C.muted, fontSize: fs(8), letterSpacing: .9, fontWeight: "800" },
  transactionSummaryValue: { color: C.ink, fontSize: fs(17), fontWeight: "800", marginTop: 7 },
  transactionSummaryHint: { color: C.muted, fontSize: fs(9), marginTop: 2 },
  transactionCreateButton: { minHeight: 62, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 13, backgroundColor: C.blue, borderRadius: 14, marginBottom: 11 },
  transactionCreateIcon: { width: 34, height: 34, borderRadius: 11, backgroundColor: "rgba(255,255,255,.17)", alignItems: "center", justifyContent: "center" },
  transactionCreateCopy: { flex: 1 },
  transactionCreateTitle: { color: C.white, fontSize: fs(12), fontWeight: "800" },
  transactionCreateHint: { color: "rgba(255,255,255,.76)", fontSize: fs(8.5), marginTop: 4 },
  transactionSearch: { height: 40, borderRadius: 11, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 12, color: C.ink, fontSize: fs(10) },
  transactionRowDate: { color: C.muted, fontSize: fs(8), marginTop: 3 },
  orderLine: { padding: 10, marginTop: 8, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: "#FCFDFF" },
  orderLineHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  orderLineInputs: { flexDirection: "row", alignItems: "center", gap: 7, marginTop: 8 },
  orderLineTotal: { color: C.ink, fontSize: fs(9), fontWeight: "700", minWidth: 58, textAlign: "right" },
  salesHero: { backgroundColor: C.navy, borderRadius: 17, padding: 19, flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }, salesHeroLabel: { color: "#C9C3E8", fontSize: fs(9), fontWeight: "700", letterSpacing: 1.2 }, salesHeroValue: { color: C.white, fontSize: fs(26), fontWeight: "800", letterSpacing: -.7, marginTop: 8 }, salesHeroNote: { color: "#BDB7E4", fontSize: fs(10), marginTop: 2 }, salesHeroIcon: { width: 45, height: 45, borderRadius: 15, backgroundColor: "rgba(255,255,255,.1)", alignItems: "center", justifyContent: "center" }, primaryWide: { height: 49, borderRadius: 12, backgroundColor: C.blue, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, shadowColor: C.blue, shadowOpacity: .2, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3 }, primaryWideText: { color: C.white, fontSize: fs(12), fontWeight: "700" }, filterRow: { flexDirection: "row", gap: 7, marginBottom: 10 }, filterChip: { paddingHorizontal: 13, height: 29, justifyContent: "center", borderRadius: 9, borderColor: C.line, borderWidth: 1, backgroundColor: C.white }, filterChipActive: { backgroundColor: C.blueSoft, borderColor: "#DCD6FA" }, filterText: { color: C.muted, fontSize: fs(10), fontWeight: "600" }, filterTextActive: { color: C.blue }, listCard: { paddingHorizontal: 12, borderRadius: 20, borderWidth: 1, borderColor: C.line, backgroundColor: C.white }, invoiceRow: { minHeight: 68, flexDirection: "row", alignItems: "center", gap: 10, borderBottomWidth: 1, borderBottomColor: "#F0F2F6" }, invoiceIcon: { width: 35, height: 35, borderRadius: 11, alignItems: "center", justifyContent: "center" }, invoiceInfo: { flex: 1, minWidth: 0 }, statusBadge: { overflow: "hidden", borderRadius: 5, paddingHorizontal: 6, paddingVertical: 3, marginTop: 4, fontSize: fs(8), fontWeight: "700" }, statusDraft: { backgroundColor: C.amberSoft, color: C.amber }, statusPosted: { backgroundColor: C.greenSoft, color: C.green }, refreshLink: { height: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }, refreshLinkText: { fontSize: fs(10), color: C.blue, fontWeight: "700" },
  retryBanner: { minHeight: 40, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10, marginBottom: 8, borderRadius: 10, backgroundColor: C.amberSoft },
  retryText: { flex: 1, color: C.red, fontSize: fs(9), fontWeight: "700" },
  retryAction: { color: C.blue, fontSize: fs(9), fontWeight: "700" },
  syncErrorText: { color: C.red, fontSize: fs(8), marginTop: 4 },
  emptyBlock: { alignItems: "center", paddingHorizontal: 25, paddingVertical: 30 }, emptyIconLarge: { width: 48, height: 48, borderRadius: 16, backgroundColor: C.blueSoft, alignItems: "center", justifyContent: "center", marginBottom: 11 },
  inventoryStatRow: { minHeight: 100, backgroundColor: C.white, borderRadius: 15, borderWidth: 1, borderColor: C.line, flexDirection: "row", alignItems: "center", paddingHorizontal: 19, marginBottom: 8 }, inventoryStat: { flex: 1 }, inventoryStatLabel: { color: C.muted, fontSize: fs(9), letterSpacing: 1, fontWeight: "700" }, inventoryStatValue: { color: C.ink, fontSize: fs(22), fontWeight: "800", marginTop: 5 }, inventoryStatSub: { color: C.muted, fontSize: fs(9), marginTop: 1 }, inventoryDivider: { width: 1, height: 49, backgroundColor: C.line, marginHorizontal: 20 }, productIcon: { width: 35, height: 35, borderRadius: 11, backgroundColor: C.blueSoft, alignItems: "center", justifyContent: "center" }, stockUnit: { color: C.muted, fontSize: fs(9), fontWeight: "500" },
  profileCard: { minHeight: 73, backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 15, padding: 12, flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 11 }, avatar: { width: 42, height: 42, borderRadius: 15, backgroundColor: C.blueSoft, alignItems: "center", justifyContent: "center" }, avatarText: { color: C.blue, fontSize: fs(14), fontWeight: "800" }, profileInfo: { flex: 1 }, profileName: { color: C.ink, fontSize: fs(12), fontWeight: "700" }, profileEmail: { color: C.muted, fontSize: fs(10), marginTop: 4 }, companyCard: { backgroundColor: "#F1EEFF", borderWidth: 1, borderColor: "#E2DDFB", borderRadius: 14, padding: 12, flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 18 }, companyIcon: { height: 34, width: 34, borderRadius: 11, backgroundColor: C.white, alignItems: "center", justifyContent: "center" }, companyCaption: { fontSize: fs(8), letterSpacing: 1, color: C.muted, fontWeight: "700" }, companyValue: { color: C.ink, fontSize: fs(11), fontWeight: "700", marginTop: 4 }, companyCheck: { width: 21, height: 21, borderRadius: 11, backgroundColor: C.greenSoft, alignItems: "center", justifyContent: "center", marginLeft: "auto" }, moreList: { borderRadius: 15, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 12 }, moreRow: { minHeight: 66, flexDirection: "row", alignItems: "center", gap: 10, borderBottomWidth: 1, borderBottomColor: "#F0F2F6" }, moreIcon: { width: 34, height: 34, borderRadius: 11, backgroundColor: C.blueSoft, alignItems: "center", justifyContent: "center" }, moreCopy: { flex: 1 }, moreTitle: { fontSize: fs(11), color: C.ink, fontWeight: "700" }, moreSubtitle: { fontSize: fs(9), color: C.muted, marginTop: 4 }, signOutButton: { height: 47, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderWidth: 1, borderColor: "#F0DADA", borderRadius: 12, backgroundColor: C.white, marginTop: 17 }, signOutText: { fontSize: fs(11), color: C.red, fontWeight: "700" }, versionLabel: { textAlign: "center", fontSize: fs(8), letterSpacing: 1.1, color: "#9EA8B8", marginTop: 16, marginBottom: 20 },
  reportOptionList: { borderRadius: 14, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 11 },
  reportOption: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 10, borderBottomWidth: 1, borderBottomColor: "#F0F2F6" },
  reportOptionActive: { backgroundColor: "#F8F7FF" },
  reportOptionIcon: { width: 29, height: 29, borderRadius: 9, backgroundColor: C.blueSoft, alignItems: "center", justifyContent: "center" },
  reportOptionIconActive: { backgroundColor: C.blue },
  reportFootnote: { color: C.muted, fontSize: fs(9), lineHeight: 14, marginTop: 13 },
  reportExportButton: { minHeight: 46, borderRadius: 11, backgroundColor: C.blue, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 12, marginBottom: 8 },
  reportExportButtonText: { color: C.white, fontSize: fs(11), fontWeight: "700" },
  signInPage: { flex: 1, backgroundColor: C.pale, paddingHorizontal: 24, justifyContent: "center" }, signInBrand: { alignItems: "center", marginBottom: 25 }, logoMarkLarge: { width: 50, height: 50, borderRadius: 17, backgroundColor: C.blue, alignItems: "center", justifyContent: "center", marginBottom: 10 }, signInWordmark: { fontSize: fs(24), fontWeight: "800", color: C.ink, letterSpacing: -.8 }, signInTagline: { color: C.muted, fontSize: fs(11), marginTop: 5 }, signInCard: { backgroundColor: C.white, borderRadius: 19, borderWidth: 1, borderColor: C.line, padding: 21, shadowColor: "#1B1838", shadowOpacity: .06, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 3 }, eyebrow: { color: C.blue, fontSize: fs(8), letterSpacing: 1.4, fontWeight: "800" }, signInTitle: { fontSize: fs(20), color: C.ink, fontWeight: "800", marginTop: 7 }, signInCopy: { color: C.muted, fontSize: fs(10.5), lineHeight: 16, marginTop: 5, marginBottom: 17 }, fieldGroup: { marginBottom: 11 }, fieldLabel: { color: C.ink, fontSize: fs(9.5), fontWeight: "700", marginBottom: 6 }, fieldInput: { height: 44, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: "#FCFDFF", paddingHorizontal: 12, color: C.ink, fontSize: fs(11) }, errorText: { color: C.red, fontSize: fs(10), lineHeight: 16, marginBottom: 10 }, primaryButton: { minHeight: 47, borderRadius: 11, backgroundColor: C.blue, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 8, paddingHorizontal: 15 }, primaryDisabled: { opacity: .52 }, primaryButtonText: { color: C.white, fontSize: fs(11.5), fontWeight: "700" }, secureNote: { textAlign: "center", color: C.muted, fontSize: fs(9), marginTop: 15 }, signInFooter: { textAlign: "center", marginTop: 22, color: "#9EA8B8", fontSize: fs(8), letterSpacing: 1.1, fontWeight: "700" },
  modalScrim: { flex: 1, backgroundColor: "rgba(15,28,49,.38)", justifyContent: "flex-end" }, actionSheet: { backgroundColor: C.white, borderTopLeftRadius: 23, borderTopRightRadius: 23, paddingTop: 10, paddingHorizontal: 21, paddingBottom: 8, maxHeight: "88%" }, sheetHandle: { width: 35, height: 4, borderRadius: 3, backgroundColor: "#D9DEE7", alignSelf: "center", marginBottom: 17 }, sheetHeading: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }, sheetTitle: { color: C.ink, fontSize: fs(16), fontWeight: "800", letterSpacing: -.3 }, sheetSubtitle: { color: C.muted, fontSize: fs(10), marginTop: 5 }, closeButton: { width: 31, height: 31, alignItems: "center", justifyContent: "center", borderRadius: 10, backgroundColor: C.pale }, actionRow: { minHeight: 63, flexDirection: "row", alignItems: "center", gap: 11, borderTopWidth: 1, borderTopColor: "#F0F2F6" }, actionIcon: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" }, actionCopy: { flex: 1 }, actionTitle: { color: C.ink, fontSize: fs(11.5), fontWeight: "700" }, actionNote: { color: C.muted, fontSize: fs(9.5), marginTop: 4 },
  formModal: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(15,28,49,.38)" }, formKeyboard: { width: "100%" }, formSheet: { backgroundColor: C.white, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 21, paddingTop: 10, paddingBottom: Platform.OS === "ios" ? 25 : 15, maxHeight: "91%" }, formScroll: { paddingBottom: 13 }, formSection: { color: C.muted, fontSize: fs(8), letterSpacing: 1.1, fontWeight: "800", marginBottom: 8, marginTop: 2 }, choiceRail: { gap: 7 }, choiceChip: { maxWidth: 160, height: 32, paddingHorizontal: 11, justifyContent: "center", borderRadius: 9, borderWidth: 1, borderColor: C.line, backgroundColor: "#FCFDFF" }, choiceChipActive: { backgroundColor: C.blueSoft, borderColor: "#C5BCF5" }, choiceText: { color: C.muted, fontSize: fs(9.5), fontWeight: "600" }, choiceTextActive: { color: C.blue }, emptyFieldHint: { color: C.muted, fontSize: fs(10), backgroundColor: C.pale, borderRadius: 10, padding: 12 }, itemChoices: { borderWidth: 1, borderColor: C.line, borderRadius: 12, overflow: "hidden" }, itemChoice: { minHeight: 47, flexDirection: "row", alignItems: "center", paddingHorizontal: 10, gap: 8, borderBottomWidth: 1, borderBottomColor: C.line }, itemChoiceActive: { backgroundColor: "#F8F7FF" }, itemChoiceMark: { width: 26, height: 26, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: C.pale }, itemChoiceCopy: { flex: 1, minWidth: 0 }, itemChoiceName: { color: C.ink, fontSize: fs(10), fontWeight: "700" }, itemChoicePrice: { color: C.muted, fontSize: fs(9), fontWeight: "600" }, qtyRow: { minHeight: 43, flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 11 }, qtyLabel: { color: C.muted, fontSize: fs(8), letterSpacing: 1, fontWeight: "800" }, qtyStepper: { height: 31, flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: C.line, borderRadius: 9, overflow: "hidden" }, qtyButton: { width: 33, height: 31, alignItems: "center", justifyContent: "center", backgroundColor: C.pale }, qtyAddButton: { backgroundColor: C.blueSoft }, qtyValue: { width: 34, textAlign: "center", color: C.ink, fontSize: fs(11), fontWeight: "700" }, totalPreview: { minHeight: 58, flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: C.pale, borderRadius: 11, paddingHorizontal: 12, marginTop: 4 }, totalLabel: { color: C.muted, fontSize: fs(8), letterSpacing: 1, fontWeight: "800" }, totalCaption: { color: C.muted, fontSize: fs(9), marginTop: 4 }, totalAmount: { color: C.ink, fontSize: fs(16), fontWeight: "800" }, draftHint: { textAlign: "center", color: C.muted, fontSize: fs(9), marginTop: 10 },
  offlineFormNotice: { minHeight: 39, flexDirection: "row", alignItems: "center", gap: 7, padding: 9, marginBottom: 12, borderRadius: 10, backgroundColor: C.amberSoft },
  offlineFormText: { flex: 1, color: C.amber, fontSize: fs(9), lineHeight: 14 },
  searchInput: { height: 38, borderRadius: 10, borderWidth: 1, borderColor: C.line, paddingHorizontal: 10, marginBottom: 7, color: C.ink, fontSize: fs(10) },
  saleLineCard: { padding: 10, marginTop: 8, borderRadius: 11, borderWidth: 1, borderColor: C.line, backgroundColor: "#FCFDFF" },
  saleLineHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  saleLineInputs: { flexDirection: "row", alignItems: "flex-end", gap: 9, marginTop: 8 },
  saleLineField: { flex: 1 },
  smallInput: { height: 34, borderRadius: 8, borderWidth: 1, borderColor: C.line, paddingHorizontal: 8, color: C.ink, fontSize: fs(10) },
  saleLineAmount: { color: C.ink, fontSize: fs(10), fontWeight: "700", paddingBottom: 9 },
  taxChoices: { flexDirection: "row", flexWrap: "wrap", gap: 5, marginTop: 8 },
  taxChip: { borderRadius: 8, paddingHorizontal: 7, paddingVertical: 5, backgroundColor: C.pale },
  taxChipActive: { backgroundColor: C.blueSoft },
  taxChipText: { color: C.muted, fontSize: fs(8) },
  detailsSheet: { backgroundColor: C.white, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 20, paddingTop: 11, paddingBottom: Platform.OS === "ios" ? 26 : 15, maxHeight: "88%" },
  documentMeta: { backgroundColor: C.pale, padding: 12, borderRadius: 11, gap: 5 },
  documentMetaLabel: { color: C.muted, fontSize: fs(8), letterSpacing: 1, fontWeight: "800", marginTop: 5 },
  documentMetaValue: { color: C.ink, fontSize: fs(10), fontWeight: "600" },
  documentLine: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, borderBottomWidth: 1, borderBottomColor: C.line },
  documentLineCopy: { flex: 1 },
  documentNote: { marginTop: 13 },
  documentActions: { flexDirection: "row", gap: 9, marginTop: 11 },
  secondaryAction: { flex: 1, height: 42, borderRadius: 10, borderWidth: 1, borderColor: C.line, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  secondaryActionText: { color: C.blue, fontSize: fs(10), fontWeight: "700" },
  postAction: { flex: 1, height: 42, borderRadius: 10, backgroundColor: C.blue, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  postActionText: { color: C.white, fontSize: fs(10), fontWeight: "700" },
  customerBalance: { backgroundColor: C.blueSoft, borderRadius: 12, padding: 14, marginBottom: 8 },
  chartEmpty: { height: 110, alignItems: "center", justifyContent: "center", gap: 8 },
  preferencesCard: { borderRadius: 15, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 13, marginBottom: 12 },
  preferenceGroup: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.line, gap: 8 },
  preferenceChoices: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  preferenceChoice: { minHeight: 44, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: C.pale, alignItems: "center", justifyContent: "center" },
  preferenceChoiceActive: { borderColor: C.blue, backgroundColor: C.blueSoft },
  preferenceChoiceText: { color: C.muted, fontSize: fs(10), fontWeight: "600" },
  preferenceChoiceTextActive: { color: C.blue, fontWeight: "700" },
  preferenceSwitch: { minHeight: 58, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  preferenceSwitchCopy: { flex: 1, gap: 3 },
}); }

const s = new Proxy({} as ReturnType<typeof createStyles>, {
  get(_target, property: string | symbol) {
    if (!styleCache || styleCache.version !== styleVersion) {
      styleCache = { version: styleVersion, value: createStyles() };
    }
    return styleCache.value[property as keyof ReturnType<typeof createStyles>];
  },
});
