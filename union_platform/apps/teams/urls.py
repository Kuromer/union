from django.urls import include, path
from common.routers import OptionalSlashRouter
from .views import TeamViewSet

router = OptionalSlashRouter()
router.register("teams", TeamViewSet, basename="team")

urlpatterns = [
    path("", include(router.urls)),
]
