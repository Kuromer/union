import { icon } from "./icons.js";

const THEME_KEY = "union_theme";

export function getTheme() {
  return localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
}

export function applyInitialTheme() {
  document.documentElement.setAttribute("data-theme", getTheme());
}

export function toggleTheme(event, onAfterToggle) {
  const current = getTheme();
  const next = current === "light" ? "dark" : "light";
  const btn = event?.currentTarget || event?.target?.closest?.("[data-action='toggle-theme']");
  const rect = btn?.getBoundingClientRect?.();
  const x = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
  const y = rect ? rect.top + rect.height / 2 : 30;
  const endRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  );

  const commit = () => {
    localStorage.setItem(THEME_KEY, next);
    document.documentElement.setAttribute("data-theme", next);
    if (onAfterToggle) onAfterToggle(next);
  };

  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  if (typeof document.startViewTransition === "function" && !reduceMotion) {
    const transition = document.startViewTransition(() => commit());
    transition.ready.then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${endRadius}px at ${x}px ${y}px)`,
          ],
        },
        { duration: 420, easing: "cubic-bezier(0.22, 1, 0.36, 1)", pseudoElement: "::view-transition-new(root)" }
      );
    });
  } else {
    commit();
  }
}

export function renderThemeToggleHtml() {
  const dark = getTheme() === "dark";
  return `
    <button
      type="button"
      class="theme-toggle-btn ${dark ? "is-dark" : "is-light"}"
      data-action="toggle-theme"
      title="${dark ? "التبديل إلى الوضع النهاري" : "التبديل إلى الوضع الليلي"}"
    >
      <span class="theme-icon-wrap">${icon(dark ? "moon" : "sun", 14)}</span>
      <span>${dark ? "ليلي" : "نهاري"}</span>
    </button>
  `;
}
