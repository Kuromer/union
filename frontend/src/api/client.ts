import { ApiErrorPayload } from "../types";

const ACCESS_KEY = "union_access_token";
const REFRESH_KEY = "union_refresh_token";

export function getTokens() {
  return {
    access: localStorage.getItem(ACCESS_KEY),
    refresh: localStorage.getItem(REFRESH_KEY),
  };
}

export function setTokens(access: string, refresh: string) {
  localStorage.setItem(ACCESS_KEY, access);
  localStorage.setItem(REFRESH_KEY, refresh);
}

export function clearTokens() {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

export class ApiError extends Error {
  status: number;
  code: string;
  fields?: Record<string, string[]>;

  constructor(status: number, payload: ApiErrorPayload) {
    super(payload.detail || "حدث خطأ غير متوقع");
    this.status = status;
    this.code = payload.code || "ERROR";
    this.fields = payload.fields;
  }
}

async function tryRefresh(): Promise<string | null> {
  const { refresh } = getTokens();
  if (!refresh) return null;
  const resp = await fetch("/api/v1/auth/refresh", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh }),
  });
  if (!resp.ok) {
    clearTokens();
    window.dispatchEvent(new CustomEvent("union:auth-invalid"));
    return null;
  }
  const data = await resp.json();
  setTokens(data.access, data.refresh || refresh);
  return data.access;
}

export async function apiRequest<T = any>(
  path: string,
  options: RequestInit & { isFormData?: boolean } = {}
): Promise<T> {
  const { access } = getTokens();
  const headers: Record<string, string> = {};
  if (!options.isFormData) {
    headers["Content-Type"] = "application/json";
  }
  if (access) {
    headers["Authorization"] = `Bearer ${access}`;
  }

  let resp = await fetch(`/api/v1${path}`, {
    ...options,
    headers: {
      ...headers,
      ...(options.headers as Record<string, string> | undefined),
    },
  });

  if (resp.status === 401 && access && !path.startsWith("/auth/")) {
    const newAccess = await tryRefresh();
    if (newAccess) {
      headers["Authorization"] = `Bearer ${newAccess}`;
      resp = await fetch(`/api/v1${path}`, {
        ...options,
        headers: {
          ...headers,
          ...(options.headers as Record<string, string> | undefined),
        },
      });
    }
  }

  if (resp.status === 204) {
    return undefined as T;
  }

  const contentType = resp.headers.get("content-type") || "";
  if (!resp.ok) {
    let payload: ApiErrorPayload = { detail: `خطأ (${resp.status})` };
    if (contentType.includes("application/json")) {
      payload = await resp.json();
    }
    if ((resp.status === 401 && !path.startsWith("/auth/")) || payload.code === "ACCOUNT_FROZEN") {
      clearTokens();
      window.dispatchEvent(new CustomEvent("union:auth-invalid"));
    }
    throw new ApiError(resp.status, payload);
  }

  if (contentType.includes("application/json")) {
    return resp.json();
  }
  return resp as unknown as T;
}

export async function downloadProtected(path: string, filename: string) {
  const { access } = getTokens();
  const resp = await fetch(`/api/v1${path}`, {
    headers: access ? { Authorization: `Bearer ${access}` } : {},
  });
  if (!resp.ok) {
    throw new ApiError(resp.status, { detail: "تعذر تحميل الملف أو غير مصرح." });
  }
  const blob = await resp.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
