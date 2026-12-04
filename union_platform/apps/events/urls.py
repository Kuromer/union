from django.urls import include, path
from common.routers import OptionalSlashRouter
from .views import (
    EventChecklistDetailView,
    EventChecklistListCreateView,
    EventLogisticsDetailView,
    EventLogisticsListCreateView,
    EventViewSet,
)

router = OptionalSlashRouter()
router.register("events", EventViewSet, basename="event")

urlpatterns = [
    path("", include(router.urls)),
    path("events/<uuid:event_id>/checklist", EventChecklistListCreateView.as_view(), name="event-checklist"),
    path("events/<uuid:event_id>/checklist/<uuid:item_id>", EventChecklistDetailView.as_view(), name="event-checklist-detail"),
    path("events/<uuid:event_id>/logistics", EventLogisticsListCreateView.as_view(), name="event-logistics"),
    path("events/<uuid:event_id>/logistics/<uuid:item_id>", EventLogisticsDetailView.as_view(), name="event-logistics-detail"),
]
