import { authState } from "../auth.js";
import { icon } from "../icons.js";
import { navigate } from "../router.js";
import { renderThemeToggleHtml, toggleTheme } from "../theme.js";

export function renderPublicHeader(activePath = "/") {
  const isLoggedIn = Boolean(authState.user);
  return `
    <header class="public-header">
      <div class="public-nav-inner">
        <a href="/" data-link="/" class="row" style="gap:10px">
          <img src="/assets/union-logo.png" alt="شعار اتحاد طلاب حاسبات ومعلومات" class="brand-logo" />
          <div>
            <div style="font-weight:700;font-size:14.5px">اتحاد طلاب حاسبات ومعلومات</div>
            <div style="font-size:11px;color:var(--text-muted)">UNION Platform</div>
          </div>
        </a>

        <nav class="row" style="gap:8px;flex-wrap:wrap">
          <a href="/" data-link="/" class="btn ${activePath === "/" ? "btn-secondary" : "btn-ghost"} btn-sm">الرئيسية</a>
          <a href="/about-teams" data-link="/about-teams" class="btn ${activePath === "/about-teams" ? "btn-secondary" : "btn-ghost"} btn-sm">تعريف التيمات</a>
          <span id="public-theme-slot">${renderThemeToggleHtml()}</span>
          ${
            isLoggedIn
              ? `<a href="/" data-link="/" class="btn btn-primary btn-sm">لوحة التحكم</a>`
              : `<a href="/login" data-link="/login" class="btn btn-primary btn-sm">${icon("lock", 13)} تسجيل الدخول</a>`
          }
        </nav>
      </div>
    </header>
  `;
}

export function bindPublicHeaderEvents(container) {
  container.querySelectorAll("[data-link]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      navigate(el.getAttribute("data-link"));
    });
  });

  container.querySelector("#public-theme-slot")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action='toggle-theme']");
    if (!btn) return;
    toggleTheme(e, () => {
      const slot = container.querySelector("#public-theme-slot");
      if (slot) slot.innerHTML = renderThemeToggleHtml();
    });
  });
}

export async function renderLandingPage(container) {
  container.innerHTML = `
    <div style="min-height:100vh;display:flex;flex-direction:column">
      ${renderPublicHeader("/")}

      <main class="hero-section" style="flex:1;display:grid;place-items:center;border-bottom:none;padding:64px 24px">
        <div style="max-width:780px;width:100%;text-align:center;margin:0 auto">
          <img src="/assets/union-logo.png" alt="شعار اتحاد طلاب حاسبات ومعلومات" class="brand-logo-lg" />
          <span class="badge badge-blue" style="padding:5px 14px;font-size:12.5px">البوابة الرسمية للاتحاد</span>

          <h1 style="margin:18px 0 14px;font-size:clamp(34px,5.2vw,54px);line-height:1.2;font-weight:700;letter-spacing:-0.02em;color:var(--text-main)">
            اتحاد طلاب حاسبات ومعلومات
          </h1>

          <p style="font-size:clamp(15.5px,2vw,18px);color:var(--text-secondary);margin:0 auto 30px;max-width:580px;line-height:1.75">
            أهلاً بكم في المنصة الموحدة لتنظيم أعمال الاتحاد، متابعة المهام، والتنسيق الفعّال بين جميع اللجان والأعضاء.
          </p>

          <div class="row" style="justify-content:center;gap:12px;flex-wrap:wrap">
            <a href="/login" data-link="/login" class="btn btn-primary btn-lg" style="min-width:190px">
              ${icon("lock", 15)} تسجيل الدخول
            </a>
            <a href="/about-teams" data-link="/about-teams" class="btn btn-secondary btn-lg" style="min-width:190px">
              تعريف التيمات ${icon("arrowLeft", 15)}
            </a>
          </div>
        </div>
      </main>

      <footer style="border-top:1px solid var(--border);background:var(--bg-surface);padding:16px 24px">
        <div class="public-nav-inner" style="font-size:12.5px;color:var(--text-muted)">
          <span>منصة اتحاد طلاب حاسبات ومعلومات — UNION Platform</span>
          <div class="row" style="gap:16px">
            <a href="/about-teams" data-link="/about-teams">تعريف التيمات</a>
            <a href="/login" data-link="/login">تسجيل الدخول</a>
          </div>
        </div>
      </footer>
    </div>
  `;

  bindPublicHeaderEvents(container);
}
