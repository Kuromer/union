from django.urls import include, path
from common.routers import OptionalSlashRouter
from .views import (
    AttendanceViewSet,
    EventAttendanceBulkView,
    MeetingAttendanceBulkView,
    TeamAttendanceStatsView,
    UserAttendanceStatsView,
)

router = OptionalSlashRouter()
router.register("attendance", AttendanceViewSet, basename="attendance")

urlpatterns = [
    path("", include(router.urls)),
    path("meetings/<uuid:meeting_id>/attendance/bulk", MeetingAttendanceBulkView.as_view(), name="meeting-attendance-bulk"),
    path("events/<uuid:event_id>/attendance/bulk", EventAttendanceBulkView.as_view(), name="event-attendance-bulk"),
    path("attendance/stats/users/<uuid:user_id>", UserAttendanceStatsView.as_view(), name="attendance-user-stats"),
    path("attendance/stats/teams/<uuid:team_id>", TeamAttendanceStatsView.as_view(), name="attendance-team-stats"),
]
