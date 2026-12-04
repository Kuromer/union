from django.urls import include, path
from common.routers import OptionalSlashRouter
from .views import AnnouncementViewSet, NotificationViewSet

router = OptionalSlashRouter()
router.register("announcements", AnnouncementViewSet, basename="announcement")
router.register("notifications", NotificationViewSet, basename="notification")

urlpatterns = [
    path("", include(router.urls)),
]
