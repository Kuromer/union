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


class FrontendStaticView(View):
    """Serve pure CSS and ES-module JavaScript directly from frontend/ with zero build step."""

    subdir = ""

    def get(self, request, file_path: str):
        base_root = (Path(settings.FRONTEND_DIR) / self.subdir).resolve()
        target = (base_root / file_path).resolve()
        if not str(target).startswith(str(base_root)) or not target.is_file():
            raise Http404("File not found")
        ext = target.suffix.lower()
        if ext == ".js":
            content_type = "application/javascript; charset=utf-8"
        elif ext == ".css":
            content_type = "text/css; charset=utf-8"
        else:
            content_type = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        return FileResponse(open(target, "rb"), content_type=content_type)


class FrontendEntryView(View):
    """Serve frontend/index.html for public landing, teams showcase, and SPA routes."""

    def get(self, request):
        index_file = Path(settings.FRONTEND_DIR) / "index.html"
        if not index_file.is_file():
            return HttpResponse(
                "Frontend index.html not found.",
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
    path("css/<path:file_path>", FrontendStaticView.as_view(subdir="css"), name="frontend-css"),
    path("js/<path:file_path>", FrontendStaticView.as_view(subdir="js"), name="frontend-js"),
    path("assets/<path:file_path>", FrontendStaticView.as_view(subdir="assets"), name="frontend-assets"),
    re_path(r"^(?!api/|admin/|static/|css/|js/|assets/).*$", FrontendEntryView.as_view(), name="spa-entry"),
]
