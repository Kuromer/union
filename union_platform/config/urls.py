import mimetypes
from pathlib import Path
from django.conf import settings
from django.contrib import admin
from django.http import FileResponse, Http404, HttpResponse
from django.urls import include, path, re_path
from django.views import View
from drf_spectacular.views import (
    SpectacularAPIView,
    SpectacularRedocView,
    SpectacularSwaggerView,
)
from rest_framework.response import Response
from rest_framework.views import APIView


class HealthCheckView(APIView):
    allow_public = True

    def get(self, request):
        return Response({"status": "ok", "service": "union-platform-api"})


class SpaAssetView(View):
    def get(self, request, asset_path: str):
        assets_root = (Path(settings.FRONTEND_DIST_DIR) / "assets").resolve()
        target = (assets_root / asset_path).resolve()
        if not str(target).startswith(str(assets_root)) or not target.is_file():
            raise Http404("Asset not found")
        mime, _ = mimetypes.guess_type(str(target))
        return FileResponse(open(target, "rb"), content_type=mime or "application/octet-stream")


class SpaEntryView(View):
    def get(self, request):
        index_file = Path(settings.FRONTEND_DIST_DIR) / "index.html"
        if not index_file.is_file():
            return HttpResponse(
                "Frontend bundle not built yet. Run `npm run build` in frontend/.",
                status=503,
                content_type="text/plain; charset=utf-8",
            )
        return HttpResponse(index_file.read_text(encoding="utf-8"), content_type="text/html; charset=utf-8")


api_v1_patterns = [
    path("health", HealthCheckView.as_view(), name="health-check"),
    path("", include("apps.accounts.urls")),
    path("", include("apps.teams.urls")),
    path("", include("apps.rbac.urls")),
    path("", include("apps.audit.urls")),
    path("", include("apps.scoring.urls")),
    path("", include("apps.events.urls")),
    path("", include("apps.finance.urls")),
    path("", include("apps.partnerships.urls")),
    path("", include("apps.tasks.urls")),
    path("", include("apps.meetings.urls")),
    path("", include("apps.attendance.urls")),
    path("", include("apps.announcements.urls")),
    path("", include("apps.dashboards.urls")),
]

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/", include(api_v1_patterns)),
    path("api/schema/", SpectacularAPIView.as_view(permission_classes=[]), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema", permission_classes=[]), name="swagger-ui"),
    path("api/redoc/", SpectacularRedocView.as_view(url_name="schema", permission_classes=[]), name="redoc"),
    path("assets/<path:asset_path>", SpaAssetView.as_view(), name="spa-assets"),
    re_path(r"^(?!api/|admin/|static/).*$", SpaEntryView.as_view(), name="spa-entry"),
]
