// apps/desktop/src/lib/api/client.ts
import { clearToken, getRefreshToken, getToken, setToken } from "../store/auth";

export type ApiErrorResponse = {
  statusCode?: number;
  message?: string;
  error?: string;
};

export type OfflineQueuedResponse = {
  offlineQueued: true;
  localId: string;
  message: string;
};

export class ApiError extends Error {
  status?: number;
  details?: ApiErrorResponse;

  constructor(message: string, status?: number, details?: ApiErrorResponse) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }
}

type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

type OfflineQueueItem = {
  id: string;
  method: HttpMethod;
  path: string;
  body: unknown;
  createdAt: string;
  resource: "voucher" | "invoice";
};

type RequestOptions = {
  signal?: AbortSignal;
  method?: HttpMethod;
  path: string;
  query?: Record<string, string | number | boolean | undefined | null>;
  body?: unknown;
  headers?: Record<string, string>;
  auth?: boolean; // default true
  offlineQueue?: {
    enabled: boolean;
    resource: "voucher" | "invoice";
  };
};

const DEFAULT_BASE_URL =
  (import.meta as any).env?.VITE_API_BASE_URL || "http://localhost:4000/v1";
const OFFLINE_DB_NAME = "lekhaly-offline-db";
const OFFLINE_STORE_NAME = "pending-api-requests";
export const OFFLINE_SYNC_EVENT = "lekhaly:offline-sync";

export function buildUrl(path: string, query?: RequestOptions["query"]) {
  let base = DEFAULT_BASE_URL.endsWith("/") ? DEFAULT_BASE_URL.slice(0, -1) : DEFAULT_BASE_URL;
  if (base.endsWith("/v1")) base = base.slice(0, -3);
  if (base.endsWith("/v1/")) base = base.slice(0, -4);
  const normalizedPath = path.startsWith("/v1") ? path : `/v1${path}`;
  const url = new URL(normalizedPath, base);
  if (query) {
    Object.entries(query).forEach(([k, v]) => {
      if (v === undefined || v === null) return;
      url.searchParams.set(k, String(v));
    });
  }
  return url.toString();
}

function createLocalId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `offline-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function isOfflineQueuedResponse(value: unknown): value is OfflineQueuedResponse {
  return !!value && typeof value === "object" && (value as OfflineQueuedResponse).offlineQueued === true;
}

function canUseIndexedDb() {
  return typeof window !== "undefined" && typeof indexedDB !== "undefined";
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(OFFLINE_DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(OFFLINE_STORE_NAME)) {
        db.createObjectStore(OFFLINE_STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Failed to open offline database."));
  });
}

async function withStore<T>(mode: IDBTransactionMode, handler: (store: IDBObjectStore) => void | Promise<T>): Promise<T> {
  const db = await openOfflineDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(OFFLINE_STORE_NAME, mode);
    const store = tx.objectStore(OFFLINE_STORE_NAME);
    let resolvedValue: T | undefined;

    Promise.resolve(handler(store))
      .then((result) => {
        resolvedValue = result as T;
      })
      .catch((error) => {
        db.close();
        reject(error);
      });

    tx.oncomplete = () => {
      db.close();
      resolve(resolvedValue as T);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error("Offline transaction failed."));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error ?? new Error("Offline transaction aborted."));
    };
  });
}

async function putOfflineQueueItem(item: OfflineQueueItem) {
  if (!canUseIndexedDb()) {
    throw new Error("Offline storage is unavailable in this browser.");
  }

  await withStore("readwrite", (store) => {
    store.put(item);
  });
}

async function getOfflineQueueItems(): Promise<OfflineQueueItem[]> {
  if (!canUseIndexedDb()) return [];

  return withStore("readonly", (store) => {
    return new Promise<OfflineQueueItem[]>((resolve, reject) => {
      const request = store.getAll();
      request.onsuccess = () => resolve((request.result as OfflineQueueItem[]) ?? []);
      request.onerror = () => reject(request.error ?? new Error("Failed to read offline queue."));
    });
  });
}

async function deleteOfflineQueueItem(id: string) {
  if (!canUseIndexedDb()) return;

  await withStore("readwrite", (store) => {
    store.delete(id);
  });
}

export async function getPendingOfflineRequestCount() {
  const items = await getOfflineQueueItems();
  return items.length;
}

function emitOfflineSyncEvent(detail?: Record<string, unknown>) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OFFLINE_SYNC_EVENT, { detail }));
}

function isLikelyNetworkError(error: unknown) {
  if (!(error instanceof Error)) return false;
  return error.name === "TypeError" || /network|fetch|failed to fetch|load failed/i.test(error.message);
}

function isLikelyAuthValidationFailure(errObj?: ApiErrorResponse, message?: string) {
  const normalized = `${errObj?.message ?? ""} ${errObj?.error ?? ""} ${message ?? ""}`.toLowerCase();
  return /(invalid password|wrong password|incorrect password|invalid recovery code|invalid authenticator|invalid code|invalid credentials|recovery code already used|authenticator or recovery code)/.test(normalized);
}

async function queueOfflineRequest(opts: RequestOptions): Promise<OfflineQueuedResponse> {
  const config = opts.offlineQueue;
  if (!config?.enabled || opts.body === undefined) {
    throw new Error("Offline queueing is not available for this request.");
  }

  const localId = createLocalId();
  await putOfflineQueueItem({
    id: localId,
    method: opts.method ?? "GET",
    path: opts.path,
    body: opts.body,
    createdAt: new Date().toISOString(),
    resource: config.resource,
  });

  emitOfflineSyncEvent({ queued: true, localId });

  return {
    offlineQueued: true,
    localId,
    message: "Offline mode: draft saved to local storage. Go online to sync it with the server.",
  };
}

async function buildRequestHeaders(opts: RequestOptions) {
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(opts.headers ?? {}),
  };

  if (opts.body !== undefined && !(opts.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }

  if (opts.auth ?? true) {
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  return headers;
}

async function executeRequest(opts: RequestOptions) {
  const headers = await buildRequestHeaders(opts);
  return fetch(buildUrl(opts.path, opts.query), {
    method: opts.method ?? "GET",
    headers,
    signal: opts.signal,
    body: opts.body instanceof FormData ? opts.body : opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
}

let refreshInFlight: Promise<boolean> | null = null;

function refreshSession() {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    const refreshToken = getRefreshToken();
    if (!refreshToken) return false;

    try {
      const requestRefresh = async (token: string) => {
        const response = await fetch(buildUrl("/auth/refresh"), {
          method: "POST",
          headers: { Accept: "application/json", "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken: token })
        });
        return { response, result: await response.json() };
      };

      let { response, result } = await requestRefresh(refreshToken);
      if (!response.ok) {
        const latestRefreshToken = getRefreshToken();
        if (latestRefreshToken && latestRefreshToken !== refreshToken) {
          ({ response, result } = await requestRefresh(latestRefreshToken));
        }
      }
      if (!response.ok || !result?.accessToken || !result?.refreshToken) return false;
      setToken(result.accessToken, result.refreshToken);
      return true;
    } catch {
      return false;
    }
  })();

  return refreshInFlight.finally(() => {
    refreshInFlight = null;
  });
}

export async function syncPendingOfflineRequests() {
  if (typeof window === "undefined" || !navigator.onLine) {
    return { synced: 0, failed: 0, pending: await getPendingOfflineRequestCount() };
  }

  const items = await getOfflineQueueItems();
  let synced = 0;
  let failed = 0;

  for (const item of items) {
    try {
      await apiRequest({
        method: item.method,
        path: item.path,
        body: item.body,
      });
      await deleteOfflineQueueItem(item.id);
      synced += 1;
    } catch (error) {
      if (isLikelyNetworkError(error)) break;
      failed += 1;
      if (!(error instanceof ApiError) || error.status === 401 || (error.status ?? 0) >= 500) break;
      await deleteOfflineQueueItem(item.id);
    }
  }

  const pending = await getPendingOfflineRequestCount();
  emitOfflineSyncEvent({ synced, failed, pending });
  return { synced, failed, pending };
}

export async function apiRequest<T>(opts: RequestOptions): Promise<T> {
  if (opts.offlineQueue?.enabled && typeof window !== "undefined" && navigator.onLine === false) {
    return (await queueOfflineRequest(opts)) as T;
  }

  let res: Response;
  try {
    res = await executeRequest(opts);
  } catch (error) {
    if (opts.offlineQueue?.enabled && isLikelyNetworkError(error)) {
      return (await queueOfflineRequest(opts)) as T;
    }
    throw error;
  }

  if (res.status === 401 && (opts.auth ?? true) && !opts.path.endsWith("/auth/refresh")) {
    if (await refreshSession()) {
      res = await executeRequest(opts);
    }
  }

  let data: any = null;
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!res.ok) {
    const errObj: ApiErrorResponse =
      typeof data === "object" && data ? data : { message: String(data ?? "Request failed") };

    const msg =
      errObj?.message ||
      errObj?.error ||
      `Request failed with status ${res.status}`;

    // Only sign the user out for genuine session expiry. Invalid password / OTP / recovery code
    // checks are user validation errors and should keep them in the current settings flow.
    if (
      res.status === 401 &&
      (opts.auth ?? true) &&
      typeof window !== "undefined" &&
      !window.location.pathname.startsWith("/login") &&
      !isLikelyAuthValidationFailure(errObj, msg)
    ) {
      clearToken();
      window.location.href = "/login";
    }

    throw new ApiError(msg, res.status, errObj);
  }

  return data as T;
}

export const apiClient = {
  get: (path: string, opts?: any) => apiRequest({ method: "GET", path, query: opts?.params, ...opts }),
  post: (path: string, body: any, opts?: any) => apiRequest({ method: "POST", path, body, ...opts }),
  patch: (path: string, body: any, opts?: any) => apiRequest({ method: "PATCH", path, body, ...opts }),
  put: (path: string, body: any, opts?: any) => apiRequest({ method: "PUT", path, body, ...opts }),
  delete: (path: string, opts?: any) => apiRequest({ method: "DELETE", path, ...opts }),
};
