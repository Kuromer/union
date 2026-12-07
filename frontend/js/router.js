import { authState, verifyBackendAccess } from "./auth.js";
import { renderShell } from "./layout.js";
import { closeModal, loadingBox } from "./ui.js";

const routes = [];

export function registerRoute(pattern, handler, options = {}) {
  const paramNames = [];
  const regexStr =
    "^" +
    pattern
      .replace(/\//g, "\\/")
      .replace(/:([a-zA-Z0-9_]+)/g, (_, name) => {
        paramNames.push(name);
        return "([^\\/]+)";
      }) +
    "$";
  routes.push({
    pattern,
    regex: new RegExp(regexStr),
    paramNames,
    handler,
    requiredPermission: options.requiredPermission || "",
    public: Boolean(options.public),
    publicOnly: Boolean(options.publicOnly),
    standalone: Boolean(options.standalone),
  });
}

export function navigate(path) {
  closeModal();
  if (window.location.pathname !== path) {
    window.history.pushState({}, "", path);
  }
  renderCurrentRoute();
}

function matchRoute(pathname) {
  for (const r of routes) {
    const m = pathname.match(r.regex);
    if (m) {
      const params = {};
      r.paramNames.forEach((name, idx) => {
        params[name] = decodeURIComponent(m[idx + 1]);
      });
      return { route: r, params };
    }
  }
  return null;
}

export async function renderCurrentRoute() {
  closeModal();
  const pathname = window.location.pathname || "/";
  const matched = matchRoute(pathname);
  const appEl = document.getElementById("app");
  if (!matched) {
    navigate("/");
    return;
  }

  const { route, params } = matched;

  if (route.public) {
    await route.handler(appEl, params);
    return;
  }

  if (route.publicOnly) {
    if (authState.user) {
      navigate(authState.user.must_change_password ? "/change-password" : "/");
      return;
    }
    await route.handler(appEl, params);
    return;
  }

  if (!authState.user) {
    navigate("/login");
    return;
  }

  if (route.standalone) {
    if (pathname === "/change-password" && !authState.user.must_change_password) {
      navigate("/");
      return;
    }
    await route.handler(appEl, params);
    return;
  }

  if (authState.user.must_change_password) {
    navigate("/change-password");
    return;
  }

  const contentEl = renderShell(pathname);
  contentEl.innerHTML = loadingBox("جاري التحقق من الصلاحيات وتحميل الصفحة...");

  try {
    await verifyBackendAccess(route.requiredPermission);
  } catch (err) {
    if (err.code === "PASSWORD_CHANGE_REQUIRED") {
      navigate("/change-password");
      return;
    }
    if (err.status === 401) {
      navigate("/login");
      return;
    }
    contentEl.innerHTML = `<div class="alert alert-error">${err.message || "غير مصرح بالوصول لهذه الصفحة."}</div>`;
    return;
  }

  await route.handler(contentEl, params);
}
