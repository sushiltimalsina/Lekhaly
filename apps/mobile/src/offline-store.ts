import { openDatabaseAsync, type SQLiteDatabase } from "expo-sqlite";

export type SaleCatalog = {
  parties: Record<string, any>[];
  items: Record<string, any>[];
  accounts: Record<string, any>[];
  taxes: Record<string, any>[];
  paymentMethods: Record<string, any>[];
  saleTypes: Record<string, any>[];
  purchaseTypes: Record<string, any>[];
  billSundries: Record<string, any>[];
};

export type LocalSale = {
  id: string;
  companyId: string;
  kind: OfflineRecordKind;
  localNumber: string;
  payload: Record<string, any>;
  syncState: "pending" | "syncing" | "error" | "synced";
  syncError: string | null;
  serverProformaId: string | null;
  invoiceId: string | null;
  invoiceNumber: string | null;
  createdAt: string;
};

export type CachedWorkspace = {
  company: Record<string, any>;
  profile: Record<string, any>;
  permissions?: string[];
};

export type OfflineRecordKind = "sales" | "receipt" | "payment";
export type AlertPreferences = {
  lowStock: boolean;
  overdue: boolean;
  approvals: boolean;
  syncProblems: boolean;
};

export const DEFAULT_ALERT_PREFERENCES: AlertPreferences = {
  lowStock: true,
  overdue: true,
  approvals: true,
  syncProblems: true
};

let databasePromise: Promise<SQLiteDatabase> | null = null;

async function database() {
  if (!databasePromise) {
    databasePromise = openDatabaseAsync("lekhaly-mobile.db").then(async (db) => {
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS sale_catalog (
          company_id TEXT PRIMARY KEY NOT NULL,
          data TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS offline_sales (
          id TEXT PRIMARY KEY NOT NULL,
          company_id TEXT NOT NULL,
          transaction_type TEXT NOT NULL DEFAULT 'sales',
          local_number TEXT NOT NULL,
          payload TEXT NOT NULL,
          sync_state TEXT NOT NULL,
          sync_error TEXT,
          server_proforma_id TEXT,
          invoice_id TEXT,
          invoice_number TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS offline_sales_company_created
          ON offline_sales(company_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS offline_sales_sync_state
          ON offline_sales(company_id, sync_state);
        CREATE TABLE IF NOT EXISTS app_meta (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL
        );
      `);
      const columns = await db.getAllAsync<{ name: string }>("PRAGMA table_info(offline_sales)");
      if (!columns.some((column) => column.name === "transaction_type")) {
        await db.execAsync("ALTER TABLE offline_sales ADD COLUMN transaction_type TEXT NOT NULL DEFAULT 'sales'");
      }
      return db;
    }).catch((error) => {
      databasePromise = null;
      throw error;
    });
  }
  return databasePromise;
}

export async function saveSaleCatalog(companyId: string, catalog: SaleCatalog) {
  const db = await database();
  await db.runAsync(
    `INSERT INTO sale_catalog(company_id, data, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(company_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
    companyId,
    JSON.stringify(catalog),
    new Date().toISOString()
  );
}

export async function loadSaleCatalog(companyId: string): Promise<SaleCatalog | null> {
  const db = await database();
  const row = await db.getFirstAsync<{ data: string }>(
    "SELECT data FROM sale_catalog WHERE company_id = ?",
    companyId
  );
  return row ? JSON.parse(row.data) as SaleCatalog : null;
}

export async function saveOfflineSale(sale: Omit<LocalSale, "syncState" | "syncError" | "serverProformaId" | "invoiceId" | "invoiceNumber">) {
  const db = await database();
  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO offline_sales(
       id, company_id, transaction_type, local_number, payload, sync_state, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)`,
    sale.id,
    sale.companyId,
    sale.kind,
    sale.localNumber,
    JSON.stringify(sale.payload),
    sale.createdAt,
    now
  );
}

function mapLocalSale(row: Record<string, any>): LocalSale {
  return {
    id: row.id,
    companyId: row.company_id,
    kind: row.transaction_type || "sales",
    localNumber: row.local_number,
    payload: JSON.parse(row.payload),
    syncState: row.sync_state,
    syncError: row.sync_error,
    serverProformaId: row.server_proforma_id,
    invoiceId: row.invoice_id,
    invoiceNumber: row.invoice_number,
    createdAt: row.created_at,
  };
}

export async function listOfflineSales(companyId: string): Promise<LocalSale[]> {
  const db = await database();
  const rows = await db.getAllAsync<Record<string, any>>(
    "SELECT * FROM offline_sales WHERE company_id = ? ORDER BY created_at DESC",
    companyId
  );
  return rows.map(mapLocalSale);
}

export async function listPendingSales(companyId: string): Promise<LocalSale[]> {
  const db = await database();
  const rows = await db.getAllAsync<Record<string, any>>(
    "SELECT * FROM offline_sales WHERE company_id = ? AND sync_state != 'synced' ORDER BY created_at ASC",
    companyId
  );
  return rows.map(mapLocalSale);
}

export async function updateOfflineSale(
  id: string,
  update: Partial<Pick<LocalSale, "syncState" | "syncError" | "serverProformaId" | "invoiceId" | "invoiceNumber">>
) {
  const db = await database();
  const current = await db.getFirstAsync<Record<string, any>>(
    "SELECT * FROM offline_sales WHERE id = ?",
    id
  );
  if (!current) throw new Error("Offline sale was not found on this device.");
  const sale = mapLocalSale(current);
  const next = { ...sale, ...update };
  await db.runAsync(
    `UPDATE offline_sales SET
       sync_state = ?, sync_error = ?, server_proforma_id = ?,
       invoice_id = ?, invoice_number = ?, updated_at = ?
     WHERE id = ?`,
    next.syncState,
    next.syncError,
    next.serverProformaId,
    next.invoiceId,
    next.invoiceNumber,
    new Date().toISOString(),
    id
  );
}

export async function saveLastSyncAt(companyId: string, value: string) {
  const db = await database();
  const key = `last_sync_at:${companyId}`;
  await db.runAsync(
    `INSERT INTO app_meta(key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    key,
    value
  );
}

export async function loadLastSyncAt(companyId: string) {
  const db = await database();
  const row = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM app_meta WHERE key = ?",
    `last_sync_at:${companyId}`
  );
  return row?.value || null;
}

export async function saveCachedData<T>(companyId: string, name: string, data: T, updatedAt = new Date().toISOString()) {
  const db = await database();
  await db.runAsync(
    `INSERT INTO app_meta(key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    `cached_data:${companyId}:${name}`,
    JSON.stringify({ data, updatedAt })
  );
}

export async function loadCachedData<T>(companyId: string, name: string): Promise<{ data: T; updatedAt: string } | null> {
  const db = await database();
  const row = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM app_meta WHERE key = ?",
    `cached_data:${companyId}:${name}`
  );
  return row ? JSON.parse(row.value) as { data: T; updatedAt: string } : null;
}

export async function saveAlertPreferences(companyId: string, preferences: AlertPreferences) {
  const db = await database();
  await db.runAsync(
    `INSERT INTO app_meta(key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    `alert_preferences:${companyId}`,
    JSON.stringify(preferences)
  );
}

export async function loadAlertPreferences(companyId: string): Promise<AlertPreferences> {
  const db = await database();
  const row = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM app_meta WHERE key = ?",
    `alert_preferences:${companyId}`
  );
  if (!row) return DEFAULT_ALERT_PREFERENCES;
  return { ...DEFAULT_ALERT_PREFERENCES, ...JSON.parse(row.value) } as AlertPreferences;
}

export async function saveCachedWorkspace(workspace: CachedWorkspace) {
  const db = await database();
  await db.runAsync(
    `INSERT INTO app_meta(key, value) VALUES ('cached_workspace', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    JSON.stringify(workspace)
  );
}

export async function loadCachedWorkspace(): Promise<CachedWorkspace | null> {
  const db = await database();
  const row = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM app_meta WHERE key = 'cached_workspace'"
  );
  return row ? JSON.parse(row.value) as CachedWorkspace : null;
}

export async function clearUserCache() {
  const db = await database();
  await db.execAsync("DELETE FROM offline_sales; DELETE FROM sale_catalog;");
  await db.runAsync("DELETE FROM app_meta WHERE key != 'app_preferences'");
}
