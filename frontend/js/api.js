const API_BASE = "/api/v1";

export function getTokens() {
  return {
    access: localStorage.getItem("union_access"),
    refresh: localStorage.getItem("union_refresh"),
  };
}

export function setTokens(access, refresh) {
  localStorage.setItem("union_access", access);
  localStorage.setItem("union_refresh", refresh);
}

export function clearTokens() {
  localStorage.removeItem("union_access");
  localStorage.removeItem("union_refresh");
}

async function tryRefreshToken() {
  const { refresh } = getTokens();
  if (!refresh) return null;
  const resp = await fetch(`${API_BASE}/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh }),
  });
  if (!resp.ok) {
    clearTokens();
    return null;
  }
  const data = await resp.json();
  setTokens(data.access, data.refresh || refresh);
  return data.access;
}

export async function apiRequest(path, options = {}) {
  const { access } = getTokens();
  const headers = new Headers(options.headers || {});
  if (!options.isFormData && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (access) {
    headers.set("Authorization", `Bearer ${access}`);
  }

  let resp = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (resp.status === 401 && access) {
    const newAccess = await tryRefreshToken();
    if (newAccess) {
      headers.set("Authorization", `Bearer ${newAccess}`);
      resp = await fetch(`${API_BASE}${path}`, { ...options, headers });
    }
  }

  if (resp.status === 204) return null;

  const contentType = resp.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    const data = await resp.json();
    if (!resp.ok) {
      const err = new Error(data.detail || "حدث خطأ في الاتصال بالخادم.");
      err.code = data.code;
      err.status = resp.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  if (!resp.ok) {
    const err = new Error("تعذر إتمام الطلب.");
    err.status = resp.status;
    throw err;
  }
  return resp;
}

export async function fetchProtectedBlob(path) {
  const { access } = getTokens();
  const resp = await fetch(`${API_BASE}${path}`, {
    headers: access ? { Authorization: `Bearer ${access}` } : {},
  });
  if (!resp.ok) throw new Error("تعذر تحميل الملف أو غير مصرح بالوصول.");
  return resp.blob();
}

export async function downloadProtected(path, filename) {
  const blob = await fetchProtectedBlob(path);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
