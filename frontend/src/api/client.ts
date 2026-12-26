const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000/api";

export class ApiError extends Error {
  status: number;
  payload: unknown;
  constructor(status: number, message: string, payload?: unknown) {
    super(message);
    this.status = status;
    this.payload = payload;
  }
}

export interface TokenHooks {
  getAccess: () => string | null;
  getRefresh: () => string | null;
  onTokensRefreshed: (access: string) => void;
  onUnauthorized: () => void;
}

let tokenHooks: TokenHooks | null = null;
let refreshInFlight: Promise<string | null> | null = null;

export function registerTokenHooks(hooks: TokenHooks) {
  tokenHooks = hooks;
}

async function refreshAccessToken(): Promise<string | null> {
  const refresh = tokenHooks?.getRefresh();
  if (!refresh) return null;

  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const res = await fetch(`${API_BASE}/auth/refresh/`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refresh }),
        });
        if (!res.ok) return null;
        const data = (await res.json()) as { access?: string };
        if (!data.access) return null;
        tokenHooks?.onTokensRefreshed(data.access);
        return data.access;
      } catch {
        return null;
      } finally {
        refreshInFlight = null;
      }
    })();
  }
  return refreshInFlight;
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  auth?: boolean;
  idempotencyKey?: string;
  _retried?: boolean;
}

export async function apiRequest<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (opts.auth) {
    const token = tokenHooks?.getAccess();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  if (opts.idempotencyKey) {
    headers["Idempotency-Key"] = opts.idempotencyKey;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method: opts.method ?? "GET",
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });

  if (res.status === 401 && opts.auth && !opts._retried) {
    const nextAccess = await refreshAccessToken();
    if (nextAccess) {
      return apiRequest<T>(path, { ...opts, _retried: true });
    }
    tokenHooks?.onUnauthorized();
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      (data && typeof data === "object" && "detail" in data && String(data.detail)) ||
      (typeof data === "string" ? data : `Request failed (${res.status})`);
    throw new ApiError(res.status, message, data);
  }
  return data as T;
}

export function createIdempotencyKey(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}