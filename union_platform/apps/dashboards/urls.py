from django.urls import path
from .views import (
    HRDashboardView,
    HeadDashboardView,
    PresidentDashboardView,
    ViceDashboardView,
    VicePresidentDashboardView,
)

urlpatterns = [
    path("dashboards/president", PresidentDashboardView.as_view(), name="dashboard-president"),
    path("dashboards/vice-president", VicePresidentDashboardView.as_view(), name="dashboard-vice-president"),
    path("dashboards/head", HeadDashboardView.as_view(), name="dashboard-head"),
    path("dashboards/hr", HRDashboardView.as_view(), name="dashboard-hr"),
    path("dashboards/vice", ViceDashboardView.as_view(), name="dashboard-vice"),
]
