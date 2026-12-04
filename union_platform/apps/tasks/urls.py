from django.urls import include, path
from common.routers import OptionalSlashRouter
from .views import (
    AssignmentHistoryView,
    AssignmentStartView,
    AssignmentSubmissionsListView,
    AssignmentSubmitView,
    CalendarView,
    CommentDetailView,
    SubmissionAcceptView,
    SubmissionDownloadView,
    SubmissionReturnView,
    TaskCommentsView,
    TaskViewSet,
)

router = OptionalSlashRouter()
router.register("tasks", TaskViewSet, basename="task")

urlpatterns = [
    path("", include(router.urls)),
    path("assignments/<uuid:assignment_id>/start", AssignmentStartView.as_view(), name="assignment-start"),
    path("assignments/<uuid:assignment_id>/submit", AssignmentSubmitView.as_view(), name="assignment-submit"),
    path("assignments/<uuid:assignment_id>/submissions", AssignmentSubmissionsListView.as_view(), name="assignment-submissions"),
    path("assignments/<uuid:assignment_id>/history", AssignmentHistoryView.as_view(), name="assignment-history"),
    path("submissions/<uuid:submission_id>/download", SubmissionDownloadView.as_view(), name="submission-download"),
    path("submissions/<uuid:submission_id>/accept", SubmissionAcceptView.as_view(), name="submission-accept"),
    path("submissions/<uuid:submission_id>/return", SubmissionReturnView.as_view(), name="submission-return"),
    path("tasks/<uuid:task_id>/comments", TaskCommentsView.as_view(), name="task-comments"),
    path("comments/<uuid:comment_id>", CommentDetailView.as_view(), name="comment-detail"),
    path("calendar", CalendarView.as_view(), name="calendar"),
]
