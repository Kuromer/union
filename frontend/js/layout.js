import { apiRequest } from "./api.js";
import { authState, can, canAny, isPresidentLike, isSuperuser, logout } from "./auth.js";
import { icon } from "./icons.js";
import { navigate } from "./router.js";
import { renderThemeToggleHtml, toggleTheme } from "./theme.js";
import { badge, emptyState, esc, fmtDateTime, openModal } from "./ui.js";

let sidebarOpen = typeof window !== "undefined" ? window.innerWidth > 900 : true;
let unreadCount = 0;
let pollTimer = null;

async function refreshUnreadBadge() {
  if (!authState.user || authState.user.must_change_password) return;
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
        <div class="stack-sm">
          ${notifs
            .map(
              (n) => `
            <div class="notif-item ${n.is_read ? "" : "unread"}">
              <div class="row-between">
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
  const role = user?.role;
  const appEl = document.getElementById("app");
  const isPresident = isPresidentLike(user);
  const isSuper = isSuperuser(user);
  const isMember = role === "MEMBER" && !isSuper;
  const isUnassignedHr = role === "HR_MONITOR" && !isSuper && !(user?.monitored_team_ids || []).length;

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
        { to: "/my-team", label: "فريقي", ico: "users", show: isMember && Boolean(user?.team) },
        { to: "/users", label: "الأعضاء والتيمات", ico: "users", show: can("user.view") },
        { to: "/courses", label: "المواد الدراسية", ico: "book", show: isPresident || role === "VICE_PRESIDENT" },
        {
          to: "/scoring",
          label: "نظام السكور والتقارير",
          ico: "award",
          show: !isUnassignedHr && canAny("score.hr.view", "score.head.view", "score.total.view", "score.period.manage", "score.hr_report.view"),
        },
        { to: "/finance", label: "المالية والميزانيات", ico: "wallet", show: can("finance.view") },
        { to: "/partnerships", label: "الشراكات", ico: "briefcase", show: can("partner.view") },
      ],
    },
    {
      title: "الحوكمة والحساب",
      items: [
        // Strictly visible ONLY to President / Superuser (`changerequest.view`)
        {
          to: "/change-requests",
          label: "طلبات التعديل والموافقات",
          ico: "fileDiff",
          show: isPresident && can("changerequest.view"),
        },
        { to: "/rbac", label: "صلاحيات الأدوار (RBAC)", ico: "key", show: isSuper },
        { to: "/audit-logs", label: isSuper ? "سجل العمليات والـ IP" : "سجل العمليات", ico: "shield", show: can("audit.view") },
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
          <div style="display:flex;align-items:center;gap:9px">
            <img src="/assets/union-logo.png" alt="شعار الاتحاد" class="brand-logo" />
            <div>
              <div style="font-weight:700;font-size:14px">منصة الاتحاد</div>
              <div style="font-size:11px;color:var(--text-muted)">UNION Platform</div>
            </div>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" id="sidebar-close-btn" style="padding:5px" title="إخفاء القائمة">
            ${icon("x", 15)}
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
                    ${icon(i.ico, 16)}
                    <span>${esc(i.label)}</span>
                  </a>
                `
                  )
                  .join("")}
              `;
            })
            .join("")}
        </nav>

        <div style="border-top:1px solid var(--border);padding-top:12px;margin-top:12px">
          <div style="font-size:13px;font-weight:600;padding:0 6px">${esc(user?.full_name)}</div>
          <div style="font-size:11.5px;color:var(--text-muted);padding:0 6px;margin-bottom:8px">
            ${esc(user?.role_display)} ${user?.team_code ? `· ${esc(user.team_code)}` : ""}
          </div>
          <button type="button" id="logout-btn" class="btn btn-secondary btn-sm" style="width:100%">
            ${icon("logout", 14)} تسجيل الخروج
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
            ${isSuper ? badge("إدارة عليا + تتبع IP", "emerald") : ""}
            ${user?.team_code ? badge(`تيم ${esc(user.team_code)}`, "cyan") : ""}
            ${role === "VICE_PRESIDENT" ? badge("عرض شامل + اقتراحات للرئيس", "amber") : ""}
            ${role === "VICE" ? badge("قراءة ومتابعة التيم فقط", "blue") : ""}
            ${role === "HEAD_HR" ? badge("تقييم مباشر + طلبات أعضاء للرئيس", "orchid") : ""}
          </div>

          <div style="display:flex;align-items:center;gap:10px">
            <span id="theme-toggle-slot">${renderThemeToggleHtml()}</span>
            <button type="button" class="btn btn-secondary btn-sm" id="open-notifs-btn">
              ${icon("bell", 15)}
              <span>الإشعارات</span>
              <span id="notif-unread-badge" style="display:${unreadCount > 0 ? "inline-block" : "none"};background:var(--tone-rose);color:#fff;border-radius:999px;padding:1px 7px;font-size:11px">${unreadCount}</span>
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
    navigate("/");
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
