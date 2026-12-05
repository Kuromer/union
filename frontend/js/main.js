import { refreshMe } from "./auth.js";
import { startNotificationPolling } from "./layout.js";
import { registerRoute, renderCurrentRoute } from "./router.js";
import { applyInitialTheme } from "./theme.js";

import { renderAnnouncementsPage } from "./pages/announcements.js";
import { renderAuditLogsPage } from "./pages/auditLogs.js";
import { renderCalendarPage } from "./pages/calendar.js";
import { renderChangeRequestsPage } from "./pages/changeRequests.js";
import { renderDashboardPage } from "./pages/dashboard.js";
import { renderEventsPage } from "./pages/events.js";
import { renderFinancePage } from "./pages/finance.js";
import { renderChangePasswordPage, renderLoginPage } from "./pages/login.js";
import { renderMeetingDetailPage } from "./pages/meetingDetail.js";
import { renderMeetingsPage } from "./pages/meetings.js";
import { renderPartnershipsPage } from "./pages/partnerships.js";
import { renderProfilePage } from "./pages/profile.js";
import { renderScoringPage } from "./pages/scoring.js";
import { renderTaskDetailPage } from "./pages/taskDetail.js";
import { renderTasksPage } from "./pages/tasks.js";
import { renderTeamDetailPage } from "./pages/teamDetail.js";
import { renderUsersTeamsPage } from "./pages/usersTeams.js";

registerRoute("/login", renderLoginPage, { publicOnly: true });
registerRoute("/change-password", renderChangePasswordPage, { standalone: true });

registerRoute("/", renderDashboardPage);
registerRoute("/announcements", renderAnnouncementsPage, { requiredPermission: "announcement.view" });
registerRoute("/tasks", renderTasksPage, { requiredPermission: "task.view" });
registerRoute("/tasks/:id", renderTaskDetailPage, { requiredPermission: "task.view" });
registerRoute("/calendar", renderCalendarPage, { requiredPermission: "task.view" });
registerRoute("/meetings", renderMeetingsPage, { requiredPermission: "meeting.view" });
registerRoute("/meetings/:id", renderMeetingDetailPage, { requiredPermission: "meeting.view" });
registerRoute("/events", renderEventsPage, { requiredPermission: "event.view" });
registerRoute("/users", renderUsersTeamsPage, { requiredPermission: "user.view" });
registerRoute("/teams/:id", renderTeamDetailPage, { requiredPermission: "team.view" });
registerRoute("/scoring", renderScoringPage);
registerRoute("/finance", renderFinancePage, { requiredPermission: "finance.view" });
registerRoute("/partnerships", renderPartnershipsPage, { requiredPermission: "partner.view" });
registerRoute("/change-requests", renderChangeRequestsPage);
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
