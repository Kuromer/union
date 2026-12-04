import React from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ThemeProvider } from "./context/ThemeContext";
import { Layout } from "./components/Layout";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { LoadingBox } from "./components/UI";
import { LoginPage } from "./pages/LoginPage";
import { ChangePasswordPage } from "./pages/ChangePasswordPage";
import { DashboardPage } from "./pages/DashboardPage";
import { TasksPage } from "./pages/TasksPage";
import { TaskDetailPage } from "./pages/TaskDetailPage";
import { CalendarPage } from "./pages/CalendarPage";
import { MeetingsAttendancePage } from "./pages/MeetingsAttendancePage";
import { MeetingDetailPage } from "./pages/MeetingDetailPage";
import { EventsPage } from "./pages/EventsPage";
import { ScoringPage } from "./pages/ScoringPage";
import { FinancePage } from "./pages/FinancePage";
import { PartnershipsPage } from "./pages/PartnershipsPage";
import { AnnouncementsPage } from "./pages/AnnouncementsPage";
import { ChangeRequestsPage } from "./pages/ChangeRequestsPage";
import { UsersTeamsPage } from "./pages/UsersTeamsPage";
import { TeamDetailPage } from "./pages/TeamDetailPage";
import { AuditLogsPage } from "./pages/AuditLogsPage";
import { ProfilePage } from "./pages/ProfilePage";

const AppRoutes: React.FC = () => {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div style={{ padding: 40 }}>
        <LoadingBox text="جاري التحقق من الجلسة..." />
      </div>
    );
  }

  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  if (user.must_change_password) {
    return (
      <Routes>
        <Route path="/change-password" element={<ChangePasswordPage />} />
        <Route path="*" element={<Navigate to="/change-password" replace />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route path="/login" element={<Navigate to="/" replace />} />
      <Route element={<Layout />}>
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <DashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/tasks"
          element={
            <ProtectedRoute requiredPermission="task.view">
              <TasksPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/tasks/:taskId"
          element={
            <ProtectedRoute requiredPermission="task.view">
              <TaskDetailPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/calendar"
          element={
            <ProtectedRoute requiredPermission="task.view">
              <CalendarPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/meetings"
          element={
            <ProtectedRoute requiredPermission="meeting.view">
              <MeetingsAttendancePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/meetings/:meetingId"
          element={
            <ProtectedRoute requiredPermission="meeting.view">
              <MeetingDetailPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/events"
          element={
            <ProtectedRoute requiredPermission="event.view">
              <EventsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/scoring"
          element={
            <ProtectedRoute requiredPermission="score.hr.view,score.head.view,score.total.view,score.period.manage">
              <ScoringPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/finance"
          element={
            <ProtectedRoute requiredPermission="finance.view">
              <FinancePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/partnerships"
          element={
            <ProtectedRoute requiredPermission="partner.view">
              <PartnershipsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/announcements"
          element={
            <ProtectedRoute requiredPermission="announcement.view">
              <AnnouncementsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/change-requests"
          element={
            <ProtectedRoute requiredPermission="changerequest.view,changerequest.create">
              <ChangeRequestsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/users"
          element={
            <ProtectedRoute requiredPermission="user.view,team.view">
              <UsersTeamsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/teams/:teamId"
          element={
            <ProtectedRoute requiredPermission="team.view">
              <TeamDetailPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/audit-logs"
          element={
            <ProtectedRoute requiredPermission="audit.view">
              <AuditLogsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/profile"
          element={
            <ProtectedRoute>
              <ProfilePage />
            </ProtectedRoute>
          }
        />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

export const App: React.FC = () => (
  <ThemeProvider>
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  </ThemeProvider>
);

export default App;
