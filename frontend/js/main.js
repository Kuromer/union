import { authState, refreshMe, verifyBackendAccess } from "./auth.js";
import { renderShell, startNotificationPolling } from "./layout.js";
import { navigate, registerRoute, renderCurrentRoute } from "./router.js";
import { applyInitialTheme } from "./theme.js";
import { loadingBox } from "./ui.js";

import { renderAboutTeamsPage } from "./pages/aboutTeams.js";
import { renderAnnouncementsPage } from "./pages/announcements.js";
import { renderAuditLogsPage } from "./pages/auditLogs.js";
import { renderCalendarPage } from "./pages/calendar.js";
import { renderChangeRequestsPage } from "./pages/changeRequests.js";
import { renderCoursesPage } from "./pages/courses.js";
import { renderDashboardPage } from "./pages/dashboard.js";
import { renderEventsPage } from "./pages/events.js";
import { renderFinancePage } from "./pages/finance.js";
import { renderLandingPage } from "./pages/landing.js";
import { renderChangePasswordPage, renderLoginPage } from "./pages/login.js";
import { renderMeetingDetailPage } from "./pages/meetingDetail.js";
import { renderMeetingsPage } from "./pages/meetings.js";
import { renderMyTeamPage } from "./pages/myTeam.js";
import { renderPartnershipsPage } from "./pages/partnerships.js";
import { renderProfilePage } from "./pages/profile.js";
import { renderRbacAdminPage } from "./pages/rbacAdmin.js";
import { renderScoringPage } from "./pages/scoring.js";
import { renderTaskDetailPage } from "./pages/taskDetail.js";
import { renderTasksPage } from "./pages/tasks.js";
import { renderTeamDetailPage } from "./pages/teamDetail.js";
import { renderUsersTeamsPage } from "./pages/usersTeams.js";

async function renderHomeEntry(appEl) {
  if (!authState.user) {
    await renderLandingPage(appEl);
    return;
  }
  if (authState.user.must_change_password) {
    navigate("/change-password");
    return;
  }
  const contentEl = renderShell("/");
  contentEl.innerHTML = loadingBox("جاري تحميل لوحة التحكم...");
  try {
    await verifyBackendAccess("");
  } catch (err) {
    if (err.code === "PASSWORD_CHANGE_REQUIRED") {
      navigate("/change-password");
      return;
    }
    if (err.status === 401) {
      await renderLandingPage(appEl);
      return;
    }
    contentEl.innerHTML = `<div class="alert alert-error">${err.message || "تعذر التحقق من الصلاحيات."}</div>`;
    return;
  }
  await renderDashboardPage(contentEl);
}

registerRoute("/", renderHomeEntry, { public: true });
registerRoute("/about-teams", renderAboutTeamsPage, { public: true });
registerRoute("/login", renderLoginPage, { publicOnly: true });
registerRoute("/change-password", renderChangePasswordPage, { standalone: true });

registerRoute("/announcements", renderAnnouncementsPage, { requiredPermission: "announcement.view" });
registerRoute("/tasks", renderTasksPage, { requiredPermission: "task.view" });
registerRoute("/tasks/:id", renderTaskDetailPage, { requiredPermission: "task.view" });
registerRoute("/calendar", renderCalendarPage, { requiredPermission: "task.view" });
registerRoute("/meetings", renderMeetingsPage, { requiredPermission: "meeting.view" });
registerRoute("/meetings/:id", renderMeetingDetailPage, { requiredPermission: "meeting.view" });
registerRoute("/events", renderEventsPage, { requiredPermission: "event.view" });
registerRoute("/my-team", renderMyTeamPage, { requiredPermission: "team.view" });
registerRoute("/users", renderUsersTeamsPage, { requiredPermission: "user.view" });
registerRoute("/courses", renderCoursesPage, { requiredPermission: "user.view" });
registerRoute("/teams/:id", renderTeamDetailPage, { requiredPermission: "team.view" });
registerRoute("/scoring", renderScoringPage);
registerRoute("/finance", renderFinancePage, { requiredPermission: "finance.view" });
registerRoute("/partnerships", renderPartnershipsPage, { requiredPermission: "partner.view" });
registerRoute("/change-requests", renderChangeRequestsPage, { requiredPermission: "changerequest.view" });
registerRoute("/rbac", renderRbacAdminPage, { requiredPermission: "rbac.view" });
registerRoute("/audit-logs", renderAuditLogsPage, { requiredPermission: "audit.view" });
registerRoute("/profile", renderProfilePage);

async function boot() {
  applyInitialTheme();
  await refreshMe();
  startNotificationPolling();
  window.addEventListener("popstate", () => renderCurrentRoute());
  await renderCurrentRoute();
}

boot();
