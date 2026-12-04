from django.urls import include, path
from common.routers import OptionalSlashRouter
from .views import AuditLogViewSet, ChangeRequestViewSet

router = OptionalSlashRouter()
router.register("audit-logs", AuditLogViewSet, basename="audit-log")
router.register("change-requests", ChangeRequestViewSet, basename="change-request")

urlpatterns = [
    path("", include(router.urls)),
]
