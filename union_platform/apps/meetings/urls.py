from django.urls import include, path
from common.routers import OptionalSlashRouter
from .views import (
    MeetingMinutesFileView,
    MeetingMinutesFinalizeView,
    MeetingMinutesPDFView,
    MeetingMinutesUploadView,
    MeetingMinutesView,
    MeetingViewSet,
)

router = OptionalSlashRouter()
router.register("meetings", MeetingViewSet, basename="meeting")

urlpatterns = [
    path("", include(router.urls)),
    path("meetings/<uuid:meeting_id>/minutes", MeetingMinutesView.as_view(), name="meeting-minutes"),
    path("meetings/<uuid:meeting_id>/minutes/finalize", MeetingMinutesFinalizeView.as_view(), name="meeting-minutes-finalize"),
    path("meetings/<uuid:meeting_id>/minutes/pdf", MeetingMinutesPDFView.as_view(), name="meeting-minutes-pdf"),
    path("meetings/<uuid:meeting_id>/minutes/upload", MeetingMinutesUploadView.as_view(), name="meeting-minutes-upload"),
    path("meetings/<uuid:meeting_id>/minutes/file", MeetingMinutesFileView.as_view(), name="meeting-minutes-file"),
]
