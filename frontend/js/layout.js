import { apiRequest } from "./api.js";
import { authState, can, logout } from "./auth.js";
import { icon } from "./icons.js";
import { navigate } from "./router.js";
import { renderThemeToggleHtml, toggleTheme } from "./theme.js";
import { badge, emptyState, esc, fmtDateTime, openModal } from "./ui.js";

let sidebarOpen = typeof window !== "undefined" ? window.innerWidth > 900 : true;
let unreadCount = 0;
let pollTimer = null;

async function refreshUnreadBadge() {
  if (!authState.user) return;
  try {
    const res = await apiRequest("/notifications/unread-count");
    unreadCount = res.unread_count || 0;
    const badgeEl = document.getElementById("notif-unread-badge");
    if (badgeEl) {
      badgeEl.textContent = String(unreadCount);
      badgeEl.style.display = unreadCount > 0 ? "inline-block" : "none";
    }
  } catch {
    // ignore
  }
}

export function startNotificationPolling() {
  if (pollTimer) clearInterval(pollTimer);
  refreshUnreadBadge();
  pollTimer = setInterval(refreshUnreadBadge, 30000);
}

async function openNotificationsModal() {
  openModal("الإشعارات", `<div class="alert alert-info">جاري تحميل الإشعارات...</div>`);
  try {
    const res = await apiRequest("/notifications/");
    const notifs = res.results || [];
    const renderBody = () => {
      if (!notifs.length) {
        return emptyState("لا توجد إشعارات حالياً", "ستظهر هنا كل التحديثات والتنبيهات الخاصة بك", icon("bell", 22));
      }
      return `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
          <span style="font-size:13px;color:var(--text-muted)">غير المقروءة تظهر أولاً</span>
          <button type="button" class="btn btn-secondary btn-sm" id="mark-all-notifs-btn">تحديد الكل كمقروء</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:10px">
          ${notifs
            .map(
              (n) => `
            <div class="notif-item ${n.is_read ? "" : "unread"}">
              <div style="display:flex;justify-content:space-between;gap:8px;align-items:center">
                <strong>${esc(n.title)}</strong>
                ${
                  !n.is_read
                    ? `<button type="button" class="btn btn-ghost btn-sm" data-read-notif="${esc(n.id)}">تمت القراءة</button>`
                    : ""
                }
              </div>
              ${n.body ? `<div style="font-size:13px;color:var(--text-muted);margin-top:4px">${esc(n.body)}</div>` : ""}
              <div style="font-size:11px;color:var(--text-muted);margin-top:6px">${fmtDateTime(n.created_at)}</div>
            </div>
          `
            )
            .join("")}
        </div>
      `;
    };

    openModal("الإشعارات", renderBody(), (slot) => {
      slot.querySelector("#mark-all-notifs-btn")?.addEventListener("click", async () => {
        await apiRequest("/notifications/read-all", { method: "POST" });
        notifs.forEach((n) => (n.is_read = true));
        unreadCount = 0;
        refreshUnreadBadge();
        openNotificationsModal();
      });
      slot.querySelectorAll("[data-read-notif]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const id = btn.getAttribute("data-read-notif");
          await apiRequest(`/notifications/${id}/read`, { method: "POST" });
          const target = notifs.find((x) => x.id === id);
          if (target) target.is_read = true;
          refreshUnreadBadge();
          openNotificationsModal();
        });
      });
    });
  } catch (err) {
    openModal("الإشعارات", `<div class="alert alert-error">${esc(err.message)}</div>`);
  }
}

export function renderShell(currentPath) {
  const user = authState.user;
  const appEl = document.getElementById("app");

  const navGroups = [
    {
      title: "نظرة عامة",
      items: [
        { to: "/", label: "لوحة التحكم", ico: "dashboard", show: true },
        { to: "/announcements", label: "الإعلانات", ico: "megaphone", show: can("announcement.view") },
      ],
    },
    {
      title: "العمل والأنشطة",
      items: [
        { to: "/tasks", label: "المهام والتسليمات", ico: "tasks", show: can("task.view") },
        { to: "/calendar", label: "التقويم", ico: "calendar", show: can("task.view") },
        { to: "/meetings", label: "الاجتماعات", ico: "meetings", show: can("meeting.view") },
        { to: "/events", label: "الفعاليات", ico: "events", show: can("event.view") },
      ],
    },
    {
      title: "الإدارة والموارد",
      items: [
        { to: "/users", label: "الأعضاء والتيمات", ico: "users", show: can("user.view") },
        {
          to: "/scoring",
          label: "نظام السكور",
          ico: "award",
          show:
            can("score.hr.view") ||
            can("score.head.view") ||
            can("score.total.view") ||
            can("score.period.manage"),
        },
        { to: "/finance", label: "المالية", ico: "wallet", show: can("finance.view") },
        { to: "/partnerships", label: "الشراكات", ico: "briefcase", show: can("partner.view") },
      ],
    },
    {
      title: "الحوكمة والحساب",
      items: [
        {
          to: "/change-requests",
          label: "طلبات التعديل",
          ico: "fileDiff",
          show: can("changerequest.view") || can("changerequest.create"),
        },
        { to: "/audit-logs", label: "سجل العمليات", ico: "shield", show: can("audit.view") },
        { to: "/profile", label: "حسابي", ico: "user", show: true },
      ],
    },
  ];

  const isActive = (to) => (to === "/" ? currentPath === "/" : currentPath === to || currentPath.startsWith(`${to}/`));

  appEl.innerHTML = `
    <div class="app-shell">
      <div id="sidebar-backdrop" class="sidebar-backdrop ${sidebarOpen ? "is-open" : ""}"></div>
      <aside id="app-sidebar" class="sidebar ${sidebarOpen ? "is-open" : "is-closed"}">
        <div class="brand-box">
          <div style="display:flex;align-items:center;gap:10px">
            <div class="brand-logo">U</div>
            <div>
              <div style="font-weight:800;font-size:15.5px">UNION Platform</div>
              <div style="font-size:11.5px;opacity:0.8">نظام إدارة الاتحاد الطلابي</div>
            </div>
          </div>
          <button type="button" class="btn btn-sm" id="sidebar-close-btn" style="background:rgba(255,255,255,0.14);color:#fff;padding:6px" title="إخفاء القائمة">
            ${icon("x", 16)}
          </button>
        </div>

        <nav class="nav-list">
          ${navGroups
            .map((g) => {
              const visible = g.items.filter((i) => i.show);
              if (!visible.length) return "";
              return `
                <div class="nav-group-label">${esc(g.title)}</div>
                ${visible
                  .map(
                    (i) => `
                  <a href="${i.to}" data-link="${i.to}" class="nav-item ${isActive(i.to) ? "active" : ""}">
                    ${icon(i.ico, 17)}
                    <span>${esc(i.label)}</span>
                  </a>
                `
                  )
                  .join("")}
              `;
            })
            .join("")}
        </nav>

        <div style="border-top:1px solid rgba(255,255,255,0.14);padding-top:14px;margin-top:14px">
          <div style="font-size:13.5px;font-weight:700">${esc(user?.full_name)}</div>
          <div style="font-size:12px;opacity:0.82;margin-bottom:10px">
            ${esc(user?.role_display)} ${user?.team_code ? `• ${esc(user.team_code)}` : ""}
          </div>
          <button type="button" id="logout-btn" class="btn btn-sm" style="width:100%;background:rgba(255,255,255,0.14);color:#fff">
            ${icon("logout", 15)} تسجيل الخروج
          </button>
        </div>
      </aside>

      <div class="main-area">
        <header class="topbar">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-ghost btn-sm" id="sidebar-toggle-btn" title="إظهار أو إخفاء القائمة">
              ${icon("menu", 17)}
            </button>
            ${badge(esc(user?.role_display), "violet")}
            ${user?.team_code ? badge(`تيم ${esc(user.team_code)}`, "cyan") : ""}
            ${user?.role === "VICE_PRESIDENT" ? badge("قراءة ومراجعة + طلبات تعديل", "amber") : ""}
          </div>

          <div style="display:flex;align-items:center;gap:10px">
            <span id="theme-toggle-slot">${renderThemeToggleHtml()}</span>
            <button type="button" class="btn btn-secondary btn-sm" id="open-notifs-btn">
              ${icon("bell", 15)}
              <span>الإشعارات</span>
              <span id="notif-unread-badge" style="display:${unreadCount > 0 ? "inline-block" : "none"};background:var(--brand-orange);color:#fff;border-radius:999px;padding:1px 7px;font-size:11px">${unreadCount}</span>
            </button>
          </div>
        </header>

        <main class="content-wrap" id="page-content"></main>
      </div>
    </div>
  `;

  const syncSidebarClasses = () => {
    const sb = document.getElementById("app-sidebar");
    const bd = document.getElementById("sidebar-backdrop");
    if (!sb || !bd) return;
    sb.classList.toggle("is-open", sidebarOpen);
    sb.classList.toggle("is-closed", !sidebarOpen);
    bd.classList.toggle("is-open", sidebarOpen);
  };

  document.getElementById("sidebar-close-btn")?.addEventListener("click", () => {
    sidebarOpen = false;
    syncSidebarClasses();
  });
  document.getElementById("sidebar-backdrop")?.addEventListener("click", () => {
    sidebarOpen = false;
    syncSidebarClasses();
  });
  document.getElementById("sidebar-toggle-btn")?.addEventListener("click", () => {
    sidebarOpen = !sidebarOpen;
    syncSidebarClasses();
  });

  document.getElementById("theme-toggle-slot")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action='toggle-theme']");
    if (!btn) return;
    toggleTheme(e, () => {
      const slot = document.getElementById("theme-toggle-slot");
      if (slot) slot.innerHTML = renderThemeToggleHtml();
    });
  });

  document.getElementById("open-notifs-btn")?.addEventListener("click", openNotificationsModal);

  document.getElementById("logout-btn")?.addEventListener("click", async () => {
    await logout();
    navigate("/login");
  });

  appEl.querySelectorAll("[data-link]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      if (window.innerWidth <= 900) sidebarOpen = false;
      navigate(el.getAttribute("data-link"));
    });
  });

  return document.getElementById("page-content");
}
