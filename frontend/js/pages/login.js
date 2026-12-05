import { apiRequest } from "../api.js";
import { authState, login, logout, refreshMe } from "../auth.js";
import { icon } from "../icons.js";
import { startNotificationPolling } from "../layout.js";
import { navigate } from "../router.js";
import { renderThemeToggleHtml, toggleTheme } from "../theme.js";
import { esc } from "../ui.js";

export async function renderLoginPage(container) {
  container.innerHTML = `
    <div class="login-shell" style="position:relative">
      <div style="position:fixed;top:18px;left:18px;z-index:20" id="login-theme-slot">${renderThemeToggleHtml()}</div>
      <div class="login-card">
        <div style="text-align:center;margin-bottom:24px">
          <div style="width:52px;height:52px;border-radius:14px;background:linear-gradient(135deg,#0891b2,#5b46c4);color:#fff;font-weight:800;font-size:22px;display:grid;place-items:center;margin:0 auto 12px">U</div>
          <h1 style="margin:0;font-size:22px;font-weight:800">UNION Platform</h1>
          <p style="margin:6px 0 0;font-size:13.5px;color:var(--text-muted)">منصة إدارة الاتحاد الطلابي والتيمات</p>
        </div>

        <div id="login-error" class="alert alert-error" style="display:none"></div>

        <form id="login-form">
          <div class="field">
            <label>اسم المستخدم</label>
            <input class="input" id="login-username" required autocomplete="username" placeholder="أدخل اسم المستخدم" />
          </div>
          <div class="field">
            <label>كلمة المرور</label>
            <input class="input" type="password" id="login-password" required autocomplete="current-password" placeholder="أدخل كلمة المرور" />
          </div>
          <button type="submit" class="btn btn-primary" id="login-submit" style="width:100%;margin-top:6px">
            تسجيل الدخول
          </button>
        </form>
      </div>
    </div>
  `;

  document.getElementById("login-theme-slot")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action='toggle-theme']");
    if (!btn) return;
    toggleTheme(e, () => {
      const s = document.getElementById("login-theme-slot");
      if (s) s.innerHTML = renderThemeToggleHtml();
    });
  });

  document.getElementById("login-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("login-error");
    const btn = document.getElementById("login-submit");
    errEl.style.display = "none";
    btn.disabled = true;
    btn.textContent = "جاري التحقق...";
    try {
      const u = await login(
        document.getElementById("login-username").value.trim(),
        document.getElementById("login-password").value
      );
      startNotificationPolling();
      navigate(u.must_change_password ? "/change-password" : "/");
    } catch (err) {
      errEl.textContent = err.message || "بيانات الدخول غير صحيحة.";
      errEl.style.display = "block";
      btn.disabled = false;
      btn.textContent = "تسجيل الدخول";
    }
  });
}

export async function renderChangePasswordPage(container) {
  container.innerHTML = `
    <div class="login-shell">
      <div class="login-card">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:14px">
          <div class="page-icon" style="color:var(--brand-amber)">${icon("key", 20)}</div>
          <div>
            <h2 style="margin:0;font-size:19px">تغيير كلمة المرور الإجباري</h2>
            <span style="font-size:12.5px;color:var(--text-muted)">حسابك (${esc(authState.user?.full_name)}) يتطلب تعيين كلمة مرور جديدة</span>
          </div>
        </div>
        <div id="cp-error" class="alert alert-error" style="display:none"></div>
        <form id="cp-form">
          <div class="field">
            <label>كلمة المرور الحالية</label>
            <input type="password" class="input" id="cp-old" required />
          </div>
          <div class="field">
            <label>كلمة المرور الجديدة (10+ أحرف)</label>
            <input type="password" class="input" id="cp-new" minlength="10" required />
          </div>
          <div style="display:flex;gap:8px;margin-top:8px">
            <button type="submit" class="btn btn-primary" style="flex:1">تحديث والمتابعة</button>
            <button type="button" class="btn btn-ghost" id="cp-logout">خروج</button>
          </div>
        </form>
      </div>
    </div>
  `;

  document.getElementById("cp-logout")?.addEventListener("click", async () => {
    await logout();
    navigate("/login");
  });

  document.getElementById("cp-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("cp-error");
    errEl.style.display = "none";
    try {
      await apiRequest("/auth/change-password", {
        method: "POST",
        body: JSON.stringify({
          old_password: document.getElementById("cp-old").value,
          new_password: document.getElementById("cp-new").value,
        }),
      });
      await refreshMe();
      navigate("/");
    } catch (err) {
      errEl.textContent = err.message;
      errEl.style.display = "block";
    }
  });
}
