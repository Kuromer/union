from django.core.cache import cache
from rest_framework.response import Response
from rest_framework.views import APIView
from .services import (
    build_head_dashboard,
    build_hr_dashboard,
    build_president_dashboard,
    build_vice_dashboard,
    build_vice_president_dashboard,
)


class PresidentDashboardView(APIView):
    required_permission = "dashboard.president"

    def get(self, request):
        is_super = bool(getattr(request.user, "is_superuser", False))
        key = "dashboard:superuser:v2" if is_super else "dashboard:president:v2"
        data = cache.get(key)
        if data is None:
            data = build_president_dashboard(viewer_is_superuser=is_super)
            cache.set(key, data, timeout=10)
        return Response(data)


class VicePresidentDashboardView(APIView):
    required_permission = "dashboard.vice_president"

    def get(self, request):
        key = f"dashboard:vp:v2:{request.user.pk}"
        data = cache.get(key)
        if data is None:
            data = build_vice_president_dashboard(request.user)
            cache.set(key, data, timeout=10)
        return Response(data)


class HeadDashboardView(APIView):
    required_permission = "dashboard.head"

    def get(self, request):
        key = f"dashboard:head:{request.user.pk}:{request.user.team_id}"
        data = cache.get(key)
        if data is None:
            data = build_head_dashboard(request.user)
            cache.set(key, data, timeout=10)
        return Response(data)


class HRDashboardView(APIView):
    required_permission = "dashboard.hr"

    def get(self, request):
        key = f"dashboard:hr:{request.user.pk}:{request.user.role}"
        data = cache.get(key)
        if data is None:
            data = build_hr_dashboard(request.user)
            cache.set(key, data, timeout=10)
        return Response(data)


class ViceDashboardView(APIView):
    required_permission = "dashboard.vice"

    def get(self, request):
        key = f"dashboard:vice:{request.user.pk}:{request.user.team_id}"
        data = cache.get(key)
        if data is None:
            data = build_vice_dashboard(request.user)
            cache.set(key, data, timeout=10)
        return Response(data)
