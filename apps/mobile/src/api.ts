import * as SecureStore from "expo-secure-store";

const baseUrl = (process.env.EXPO_PUBLIC_API_URL || "http://localhost:4000/v1").replace(/\/$/, "");
const TOKEN_KEY = "lekhaly.access-token";
const REFRESH_KEY = "lekhaly.refresh-token";
let refreshInFlight: Promise<string | null> | null = null;
let sessionExpiredHandler: (() => void) | null = null;

export type ApiError = Error & { status?: number };

export async function readToken() {
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function saveSession(accessToken: string, refreshToken: string) {
  await Promise.all([
    SecureStore.setItemAsync(TOKEN_KEY, accessToken),
    SecureStore.setItemAsync(REFRESH_KEY, refreshToken),
  ]);
}

export async function clearSession() {
  await Promise.all([SecureStore.deleteItemAsync(TOKEN_KEY), SecureStore.deleteItemAsync(REFRESH_KEY)]);
}

export function setSessionExpiredHandler(handler: (() => void) | null) {
  sessionExpiredHandler = handler;
}

export async function revokeSession() {
  const refreshToken = await SecureStore.getItemAsync(REFRESH_KEY);
  if (!refreshToken) return;
  const result = await perform("/auth/logout", {
    method: "POST",
    body: JSON.stringify({ refreshToken })
  });
  if (result.error) throw result.error;
}

async function perform<T>(path: string, options: RequestInit, token?: string | null) {
  const headers = new Headers(options.headers);
  headers.set("Accept", "application/json");
  if (options.body && !(options.body instanceof FormData)) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(`${baseUrl}${path.startsWith("/") ? path : `/${path}`}`, { ...options, headers });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(payload?.message || "Something went wrong. Please try again.") as ApiError;
    error.status = response.status;
    return { payload, error } as const;
  }
  return { payload: payload as T, error: null } as const;
}

async function refreshSession() {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      const refreshToken = await SecureStore.getItemAsync(REFRESH_KEY);
      if (!refreshToken) return null;
      const result = await perform<any>("/auth/refresh", { method: "POST", body: JSON.stringify({ refreshToken }) });
      if (result.error || !result.payload?.accessToken || !result.payload?.refreshToken) return null;
      await saveSession(result.payload.accessToken, result.payload.refreshToken);
      return result.payload.accessToken as string;
    } catch { return null; }
  })();
  return refreshInFlight.finally(() => { refreshInFlight = null; });
}

export async function api<T>(path: string, options: RequestInit = {}, token?: string | null): Promise<T> {
  const result = await perform<T>(path, options, token);
  if (result.error?.status === 401 && token) {
    const nextToken = await refreshSession();
    if (nextToken) {
      const retried = await perform<T>(path, options, nextToken);
      if (!retried.error) return retried.payload;
      throw retried.error;
    }

    await clearSession();
    sessionExpiredHandler?.();
  }
  if (result.error) throw result.error;
  return result.payload;
}

export async function pingApi() {
  return api<{ ok: boolean; ts: number }>("/sync/ping", {}, null);
}

export async function signIn(email: string, password: string, companyCode?: string) {
  return api<any>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password, ...(companyCode ? { companyCode } : {}) }),
  });
}

export async function signInWithTotp(challengeToken: string, code: string) {
  return api<any>("/auth/login/totp", {
    method: "POST",
    body: JSON.stringify({ challengeToken, code }),
  });
}

export async function uploadStatementDocument(statementId: string, file: { uri: string; name: string; type: string }) {
  const token = await readToken();
  const form = new FormData();
  form.append("file", file as any);
  return api<any>(`/banking/statements/${statementId}/upload`, { method: "POST", body: form }, token);
}

export function money(value: number | string | null | undefined) {
  const amount = Number(value || 0);
  return `Rs ${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(amount)}`;
}

export function apiMessage(error: unknown) {
  if (error instanceof Error && error.message) return error.message;
  return "Unable to connect. Check your connection and API URL.";
}
