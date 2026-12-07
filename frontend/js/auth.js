import { apiRequest, clearTokens, getTokens, setTokens } from "./api.js";

export const authState = {
  user: null,
  ready: false,
};

export function can(perm) {
  const scope = authState.user?.permissions?.[perm];
  return Boolean(scope && scope !== "NONE");
}

export function canAny(...perms) {
  return perms.some((p) => can(p));
}

export function isSuperuser(u = authState.user) {
  return Boolean(u?.is_superuser);
}

export function isPresidentLike(u = authState.user) {
  return Boolean(u?.is_superuser || u?.role === "PRESIDENT");
}

export async function refreshMe() {
  const { access } = getTokens();
  if (!access) {
    authState.user = null;
    authState.ready = true;
    return null;
  }
  try {
    const me = await apiRequest("/me");
    authState.user = me;
  } catch {
    authState.user = null;
  } finally {
    authState.ready = true;
  }
  return authState.user;
}

export async function login(username, password) {
  const res = await apiRequest("/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
  setTokens(res.access, res.refresh);
  authState.user = res.user;
  authState.ready = true;
  return res.user;
}

export async function logout() {
  const { refresh } = getTokens();
  try {
    if (refresh) {
      await apiRequest("/auth/logout", {
        method: "POST",
        body: JSON.stringify({ refresh }),
      });
    }
  } catch {
    // ignore
  } finally {
    clearTokens();
    authState.user = null;
  }
}

export async function verifyBackendAccess(requiredPermission = "") {
  const q = requiredPermission ? `?permission=${encodeURIComponent(requiredPermission)}` : "";
  const res = await apiRequest(`/auth/verify-access${q}`);
  if (res?.user) {
    authState.user = res.user;
  }
  return res;
}
