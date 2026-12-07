import { apiRequest } from "../api.js";
import { login, refreshMe } from "../auth.js";
import { icon } from "../icons.js";
import { navigate } from "../router.js";
import { renderThemeToggleHtml, toggleTheme } from "../theme.js";
import { esc } from "../ui.js";

export async function renderLoginPage(container) {
  container.innerHTML = `
    <div class="auth-page">
      <div style="width:100%;max-width:420px">
        <div class="row-between" style="margin-bottom:14px">
          <a href="/" data-link="/" class="btn btn-ghost btn-sm">${icon("arrowRight", 14)} الصفحة التعريفية</a>
          <span id="login-theme-slot">${renderThemeToggleHtml()}</span>
        </div>

        <div class="auth-card">
          <div style="display:flex;align-items:center;gap:11px;margin-bottom:20px">
            <img src="/assets/union-logo.png" alt="شعار الاتحاد" class="brand-logo" style="width:40px;height:40px" />
            <div>
              <h1 style="margin:0;font-size:18px;font-weight:700">تسجيل الدخول</h1>
              <div style="font-size:12.5px;color:var(--text-muted)">منصة اتحاد الطلاب (UNION Platform)</div>
            </div>
          </div>

          <div id="login-error"></div>

          <form id="login-form" class="stack-md">
            <div class="field">
              <label class="label">اسم المستخدم</label>
              <input class="input" name="username" required autocomplete="username" placeholder="أدخل اسم المستخدم" />
            </div>
            <div class="field">
              <label class="label">كلمة المرور</label>
              <input class="input" type="password" name="password" required autocomplete="current-password" placeholder="••••••••" />
            </div>
            <button type="submit" class="btn btn-primary btn-lg" id="login-submit-btn">دخول</button>
          </form>

          <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border);text-align:center">
            <a href="/about-teams" data-link="/about-teams" style="font-size:12.5px;color:var(--brand);font-weight:600">
              استعراض دليل تيمات الاتحاد (PR, HR, Dev, Media, OR)
            </a>
          </div>
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll("[data-link]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      navigate(el.getAttribute("data-link"));
    });
  });

  container.querySelector("#login-theme-slot")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action='toggle-theme']");
    if (!btn) return;
    toggleTheme(e, () => {
      const slot = container.querySelector("#login-theme-slot");
      if (slot) slot.innerHTML = renderThemeToggleHtml();
    });
  });

  container.querySelector("#login-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = container.querySelector("#login-error");
    const btn = container.querySelector("#login-submit-btn");
    errEl.innerHTML = "";
    btn.disabled = true;
    btn.textContent = "جاري التحقق...";
    const fd = new FormData(e.target);
    try {
      const user = await login(String(fd.get("username") || "").trim(), String(fd.get("password") || ""));
      navigate(user?.must_change_password ? "/change-password" : "/");
    } catch (err) {
      errEl.innerHTML = `<div class="alert alert-error" style="margin-bottom:12px">${esc(err.message)}</div>`;
    } finally {
      btn.disabled = false;
      btn.textContent = "دخول";
    }
  });
}

export async function renderChangePasswordPage(container) {
  container.innerHTML = `
    <div class="auth-page">
      <div class="auth-card">
        <div style="display:flex;align-items:center;gap:11px;margin-bottom:14px">
          <img src="/assets/union-logo.png" alt="شعار الاتحاد" class="brand-logo" style="width:38px;height:38px" />
          <div>
            <h1 style="margin:0;font-size:18px;font-weight:700">تغيير كلمة المرور الإلزامي</h1>
            <div style="font-size:12px;color:var(--text-muted)">منصة اتحاد الطلاب (UNION Platform)</div>
          </div>
        </div>
        <p style="margin:0 0 18px;font-size:13px;color:var(--text-muted)">
          يرجى تعيين كلمة مرور شخصية قوية قبل متابعة استخدام المنصة.
        </p>
        <div id="cp-error"></div>
        <form id="cp-form" class="stack-md">
          <div class="field">
            <label class="label">كلمة المرور المؤقتة الحالية</label>
            <input class="input" type="password" name="old_password" required />
          </div>
          <div class="field">
            <label class="label">كلمة المرور الجديدة</label>
            <input class="input" type="password" name="new_password" required minlength="8" />
          </div>
          <button type="submit" class="btn btn-primary btn-lg">حفظ ومتابعة</button>
        </form>
      </div>
    </div>
  `;

  container.querySelector("#cp-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = container.querySelector("#cp-error");
    errEl.innerHTML = "";
    const fd = new FormData(e.target);
    try {
      await apiRequest("/auth/change-password", {
        method: "POST",
        body: JSON.stringify({
          old_password: String(fd.get("old_password") || ""),
          new_password: String(fd.get("new_password") || ""),
        }),
      });
      await refreshMe();
      navigate("/");
    } catch (err) {
      errEl.innerHTML = `<div class="alert alert-error" style="margin-bottom:12px">${esc(err.message)}</div>`;
    }
  });
}
