const API_BASE = "/api/v1";
const ACCESS_KEY = "union_access";
const REFRESH_KEY = "union_refresh";

export function getTokens() {
  return {
    access: localStorage.getItem(ACCESS_KEY),
    refresh: localStorage.getItem(REFRESH_KEY),
  };
}

export function setTokens(access, refresh) {
  if (access) localStorage.setItem(ACCESS_KEY, access);
  if (refresh) localStorage.setItem(REFRESH_KEY, refresh);
}

export function clearTokens() {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

let refreshPromise = null;

async function tryRefreshToken() {
  if (refreshPromise) return refreshPromise;
  const { refresh } = getTokens();
  if (!refresh) return null;

  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh }),
      });
      if (!res.ok) {
        clearTokens();
        return null;
      }
      const data = await res.json();
      setTokens(data.access, data.refresh || refresh);
      return data.access;
    } catch {
      clearTokens();
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

function extractErrorMessage(data, fallbackStatus) {
  if (!data) return `خطأ في الخادم (${fallbackStatus})`;
  if (typeof data === "string") return data;
  if (data.detail) return typeof data.detail === "string" ? data.detail : JSON.stringify(data.detail);
  const firstKey = Object.keys(data).find((k) => k !== "code");
  if (firstKey) {
    const v = data[firstKey];
    if (Array.isArray(v)) return `${firstKey}: ${v[0]}`;
    if (typeof v === "string") return v;
  }
  return `حدث خطأ غير متوقع (${fallbackStatus})`;
}

export async function apiRequest(path, options = {}, retryOn401 = true) {
  const { access } = getTokens();
  const isFormData = options.body instanceof FormData;
  const headers = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(options.headers || {}),
  };
  if (access) headers.Authorization = `Bearer ${access}`;

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });

  if (res.status === 401 && retryOn401) {
    const nextToken = await tryRefreshToken();
    if (nextToken) {
      return apiRequest(path, options, false);
    }
  }

  if (res.status === 204) return null;

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!res.ok) {
    const err = new Error(extractErrorMessage(data, res.status));
    err.status = res.status;
    err.code = data?.code || "";
    err.data = data;
    throw err;
  }
  return data;
}

function appendPageSize(path, pageSize) {
  const url = new URL(`${API_BASE}${path}`, window.location.origin);
  if (!url.searchParams.has("page_size")) {
    url.searchParams.set("page_size", String(pageSize));
  }
  return `${url.pathname.slice(API_BASE.length)}${url.search}`;
}

export async function fetchAllPages(path, { pageSize = 100, maxPages = 50 } = {}) {
  let nextPath = appendPageSize(path, pageSize);
  const allResults = [];
  let count = 0;

  for (let i = 0; i < maxPages && nextPath; i += 1) {
    const data = await apiRequest(nextPath);
    if (Array.isArray(data)) {
      return { count: data.length, results: data };
    }
    const pageItems = Array.isArray(data?.results) ? data.results : [];
    allResults.push(...pageItems);
    if (typeof data?.count === "number") count = data.count;

    if (!data?.next) break;
    const nextUrl = new URL(data.next, window.location.origin);
    const stripped = nextUrl.pathname.startsWith(API_BASE)
      ? nextUrl.pathname.slice(API_BASE.length)
      : nextUrl.pathname;
    const candidate = `${stripped}${nextUrl.search}`;
    if (candidate === nextPath) break;
    nextPath = candidate;
  }

  return { count: count || allResults.length, results: allResults };
}

export async function fetchProtectedBlob(path) {
  const { access } = getTokens();
  const res = await fetch(`${API_BASE}${path}`, {
    headers: access ? { Authorization: `Bearer ${access}` } : {},
  });
  if (!res.ok) {
    const err = new Error(`تعذر تحميل الملف (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return {
    blob: await res.blob(),
    contentType: res.headers.get("Content-Type") || "application/octet-stream",
  };
}

export async function downloadProtected(path, filename = "file") {
  const { blob } = await fetchProtectedBlob(path);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
