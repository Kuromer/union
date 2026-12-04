import React, { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import {
  Award,
  Bell,
  Briefcase,
  Calendar,
  CheckSquare,
  ClipboardCheck,
  FileDiff,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  PartyPopper,
  ShieldAlert,
  UserCircle,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { Badge, EmptyState, Modal } from "./UI";
import { ThemeToggle } from "./ThemeToggle";

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  is_read: boolean;
  created_at: string;
}

export const Layout: React.FC = () => {
  const { user, logout, can } = useAuth();
  const location = useLocation();
  const [unread, setUnread] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifs, setNotifs] = useState<NotificationItem[]>([]);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth > 900 : true
  );

  const loadUnread = async () => {
    try {
      const res = await apiRequest<{ unread_count: number }>("/notifications/unread-count");
      setUnread(res.unread_count);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadUnread();
    const timer = setInterval(loadUnread, 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth <= 900) {
      setSidebarOpen(false);
    }
  }, [location.pathname]);

  const openNotifs = async () => {
    setNotifOpen(true);
    try {
      const res = await apiRequest<{ results: NotificationItem[] }>("/notifications/");
      setNotifs(res.results || []);
    } catch {
      // ignore
    }
  };

  const markRead = async (id: string) => {
    await apiRequest(`/notifications/${id}/read`, { method: "POST" });
    setNotifs((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    loadUnread();
  };

  const markAllRead = async () => {
    await apiRequest("/notifications/read-all", { method: "POST" });
    setNotifs((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnread(0);
  };

  const navGroups = [
    {
      title: "نظرة عامة",
      items: [
        { to: "/", label: "لوحة التحكم", icon: <LayoutDashboard size={18} />, show: true },
        { to: "/announcements", label: "الإعلانات", icon: <Megaphone size={18} />, show: can("announcement.view") },
      ],
    },
    {
      title: "العمل والأنشطة",
      items: [
        { to: "/tasks", label: "المهام والتسليمات", icon: <CheckSquare size={18} />, show: can("task.view") },
        { to: "/calendar", label: "التقويم", icon: <Calendar size={18} />, show: can("task.view") },
        { to: "/meetings", label: "الاجتماعات", icon: <ClipboardCheck size={18} />, show: can("meeting.view") },
        { to: "/events", label: "الفعاليات", icon: <PartyPopper size={18} />, show: can("event.view") },
      ],
    },
    {
      title: "الإدارة والموارد",
      items: [
        { to: "/users", label: "الأعضاء والتيمات", icon: <Users size={18} />, show: can("user.view") },
        {
          to: "/scoring",
          label: "نظام السكور",
          icon: <Award size={18} />,
          show:
            can("score.hr.view") ||
            can("score.head.view") ||
            can("score.total.view") ||
            can("score.period.manage"),
        },
        { to: "/finance", label: "المالية", icon: <Wallet size={18} />, show: can("finance.view") },
        { to: "/partnerships", label: "الشراكات", icon: <Briefcase size={18} />, show: can("partner.view") },
      ],
    },
    {
      title: "الحوكمة والحساب",
      items: [
        {
          to: "/change-requests",
          label: "طلبات التعديل",
          icon: <FileDiff size={18} />,
          show: can("changerequest.view") || can("changerequest.create"),
        },
        { to: "/audit-logs", label: "سجل العمليات", icon: <ShieldAlert size={18} />, show: can("audit.view") },
        { to: "/profile", label: "حسابي", icon: <UserCircle size={18} />, show: true },
      ],
    },
  ];

  return (
    <div className="app-shell">
      <div
        className={`sidebar-backdrop ${sidebarOpen ? "is-open" : ""}`}
        onClick={() => setSidebarOpen(false)}
      />
      <aside className={`sidebar ${sidebarOpen ? "is-open" : "is-closed"}`}>
        <div className="brand-box" style={{ justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div className="brand-logo">U</div>
            <div>
              <div style={{ fontWeight: 800, fontSize: 16 }}>UNION Platform</div>
              <div style={{ fontSize: 12, opacity: 0.85 }}>نظام إدارة الاتحاد الطلابي</div>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm sidebar-close-btn"
            style={{ background: "rgba(255,255,255,0.16)", color: "#fff", padding: 6 }}
            onClick={() => setSidebarOpen(false)}
            aria-label="إغلاق القائمة"
            title="إخفاء القائمة الجانبية"
          >
            <X size={16} />
          </button>
        </div>

        <nav className="nav-list">
          {navGroups.map((group) => {
            const visible = group.items.filter((i) => i.show);
            if (!visible.length) return null;
            return (
              <div key={group.title} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <div className="nav-group-label">{group.title}</div>
                {visible.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === "/"}
                    className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </NavLink>
                ))}
              </div>
            );
          })}
        </nav>

        <div style={{ borderTop: "1px solid rgba(255,255,255,0.16)", paddingTop: 14, marginTop: 14 }}>
          <div style={{ fontSize: 13.5, fontWeight: 700 }}>{user?.full_name}</div>
          <div style={{ fontSize: 12, opacity: 0.85, marginBottom: 10 }}>
            {user?.role_display} {user?.team_code ? `• ${user.team_code}` : ""}
          </div>
          <button
            type="button"
            className="btn btn-sm"
            style={{ width: "100%", background: "rgba(255,255,255,0.16)", color: "#fff" }}
            onClick={logout}
          >
            <LogOut size={15} /> تسجيل الخروج
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm sidebar-toggle-btn"
              onClick={() => setSidebarOpen((prev) => !prev)}
              aria-label="إظهار أو إخفاء القائمة الجانبية"
              title={sidebarOpen ? "إخفاء القائمة الجانبية" : "إظهار القائمة الجانبية"}
            >
              <Menu size={18} />
            </button>
            <Badge tone="violet">{user?.role_display}</Badge>
            {user?.team_code && <Badge tone="cyan">تيم {user.team_code}</Badge>}
            {user?.role === "VICE_PRESIDENT" && (
              <Badge tone="amber">صلاحية قراءة ومراجعة + طلبات تعديل</Badge>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <ThemeToggle />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={openNotifs}
              style={{ position: "relative" }}
            >
              <Bell size={16} />
              <span>الإشعارات</span>
              {unread > 0 && (
                <span
                  style={{
                    background: "var(--brand-orange)",
                    color: "#fff",
                    borderRadius: 999,
                    padding: "1px 7px",
                    fontSize: 11,
                  }}
                >
                  {unread}
                </span>
              )}
            </button>
          </div>
        </header>

        <main className="content-wrap">
          <Outlet />
        </main>
      </div>

      <Modal open={notifOpen} title="الإشعارات" onClose={() => setNotifOpen(false)}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <span style={{ fontSize: 13, color: "var(--text-muted)" }}>غير المقروءة تظهر أولاً</span>
          {notifs.length > 0 && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={markAllRead}>
              تحديد الكل كمقروء
            </button>
          )}
        </div>
        {notifs.length === 0 ? (
          <EmptyState title="لا توجد إشعارات حالياً" subtitle="ستظهر هنا كل التحديثات والتنبيهات الخاصة بك" icon={<Bell size={22} />} />
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {notifs.map((n) => (
              <div key={n.id} className={`notif-item ${n.is_read ? "" : "unread"}`}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
                  <strong>{n.title}</strong>
                  {!n.is_read && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => markRead(n.id)}>
                      تمت القراءة
                    </button>
                  )}
                </div>
                {n.body && <div style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 4 }}>{n.body}</div>}
                <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 6 }}>
                  {new Date(n.created_at).toLocaleString("ar-EG")}
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
};
