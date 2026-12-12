from decimal import Decimal
from django.db.models import Q, Sum
from django.shortcuts import get_object_or_404
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView
from apps.accounts.models import HRAssignment, User
from apps.audit.services import log_action
from common.exceptions import ConflictError
from common.mixins import AuditedViewSetMixin
from .models import Event, EventChecklistItem, EventLogisticsItem
from .serializers import (
    EventChecklistItemSerializer,
    EventLogisticsItemSerializer,
    EventPublicSerializer,
    EventSerializer,
    EventStatusSerializer,
)


def _can_see_event_budget(user, event: Event) -> bool:
    if user.is_president_level or user.role == User.Role.VICE_PRESIDENT:
        return True
    if user.role in {User.Role.HEAD, User.Role.CONSULTANT} and user.team_id:
        return event.responsible_teams.filter(pk=user.team_id).exists()
    return False


def _scoped_events_queryset(user, qs=None):
    if qs is None:
        qs = Event.objects.prefetch_related("responsible_teams").select_related("lead").all()
    if not user or not getattr(user, "is_authenticated", False):
        return qs.none()
    if (
        getattr(user, "is_superuser", False)
        or getattr(user, "is_president_level", False)
        or getattr(user, "role", None) in {User.Role.VICE_PRESIDENT, User.Role.HEAD_HR}
    ):
        return qs
    if getattr(user, "role", None) == User.Role.HR_MONITOR:
        monitored_ids = list(
            HRAssignment.objects.filter(hr_user=user, is_active=True).values_list(
                "monitored_team_id", flat=True
            )
        )
        if not monitored_ids:
            return qs.filter(responsible_teams__isnull=True).distinct()
        return qs.filter(
            Q(responsible_teams__id__in=monitored_ids) | Q(responsible_teams__isnull=True)
        ).distinct()
    if getattr(user, "team_id", None):
        return qs.filter(
            Q(responsible_teams=user.team_id) | Q(responsible_teams__isnull=True)
        ).distinct()
    return qs.filter(responsible_teams__isnull=True).distinct()


class EventViewSet(AuditedViewSetMixin, viewsets.ModelViewSet):
    queryset = Event.objects.prefetch_related("responsible_teams").select_related("lead").all()
    permission_map = {
        "list": "event.view",
        "retrieve": "event.view",
        "create": "event.create",
        "update": "event.edit",
        "partial_update": "event.edit",
        "destroy": "event.edit",
        "change_status": "event.edit",
        "overview": "event.view",
    }
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]
    filterset_fields = ["status", "type"]
    search_fields = ["title", "description", "location"]
    ordering_fields = ["start_datetime", "created_at"]

    def get_queryset(self):
        return _scoped_events_queryset(getattr(self.request, "user", None), super().get_queryset())

    def get_serializer_class(self):
        user = getattr(self.request, "user", None)
        role = getattr(user, "role", None)
        if self.action in {"create", "update", "partial_update"}:
            return EventSerializer
        if getattr(user, "is_president_level", False) or role == User.Role.VICE_PRESIDENT:
            return EventSerializer
        if self.action == "retrieve":
            # Checked dynamically in retrieve()
            return EventSerializer
        return EventPublicSerializer

    def retrieve(self, request, *args, **kwargs):
        event = self.get_object()
        ser_cls = EventSerializer if _can_see_event_budget(request.user, event) else EventPublicSerializer
        return Response(ser_cls(event).data)

    def perform_create(self, serializer):
        instance = serializer.save(created_by=self.request.user)
        log_action(actor=self.request.user, action="CREATE", model="events.Event", object_id=instance.pk, changes={"title": instance.title}, request=self.request)

    def perform_destroy(self, instance):
        instance.status = Event.Status.CANCELLED
        instance.save(update_fields=["status", "updated_at"])
        log_action(actor=self.request.user, action="DELETE", model="events.Event", object_id=instance.pk, changes={"status": "CANCELLED"}, request=self.request)

    @action(detail=True, methods=["post"], url_path="status")
    def change_status(self, request, pk=None):
        event = self.get_object()
        ser = EventStatusSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        old_status = event.status
        event.status = ser.validated_data["status"]
        event.save(update_fields=["status", "updated_at"])
        log_action(actor=request.user, action="UPDATE", model="events.Event", object_id=event.pk, changes={"status": {"old": old_status, "new": event.status}}, request=request)
        return Response(EventSerializer(event).data)

    @action(detail=True, methods=["get"])
    def overview(self, request, pk=None):
        from apps.tasks.models import Task, TaskAssignment
        from apps.meetings.models import Meeting
        from apps.attendance.models import AttendanceRecord
        from apps.finance.models import Transaction

        event = self.get_object()
        tasks_qs = Task.objects.filter(event=event, is_archived=False)
        total_tasks = tasks_qs.count()
        accepted_tasks = 0
        for t in tasks_qs:
            assigns = t.assignments.all()
            if assigns.exists() and not assigns.exclude(status=TaskAssignment.Status.ACCEPTED).exists():
                accepted_tasks += 1

        checklist_qs = event.checklist_items.all()
        cl_total = checklist_qs.count()
        cl_done = checklist_qs.filter(is_done=True).count()

        logistics_qs = event.logistics_items.all()
        log_total = logistics_qs.count()
        by_status = {}
        for st, _lbl in EventLogisticsItem.Status.choices:
            by_status[st] = logistics_qs.filter(status=st).count()

        meetings_count = Meeting.objects.filter(event=event).count()
        att_qs = AttendanceRecord.objects.filter(event=event)
        att_total = att_qs.count()
        att_present = att_qs.filter(status=AttendanceRecord.Status.PRESENT).count()

        can_budget = _can_see_event_budget(request.user, event)
        budget_data = None
        if can_budget:
            actual_out = (
                Transaction.objects.filter(event=event, type=Transaction.Type.OUT, is_void=False)
                .aggregate(total=Sum("amount"))["total"]
                or Decimal("0.00")
            )
            planned = event.budget_planned
            budget_data = {
                "planned": float(planned),
                "actual_spent": float(actual_out),
                "remaining": float(planned - actual_out),
                "is_over_budget": actual_out > planned if planned > Decimal("0.00") else False,
            }

        ser_cls = EventSerializer if can_budget else EventPublicSerializer
        return Response(
            {
                "event": ser_cls(event).data,
                "tasks_progress": {
                    "total": total_tasks,
                    "accepted": accepted_tasks,
                    "percentage": round((accepted_tasks / total_tasks) * 100, 1) if total_tasks else 0,
                },
                "checklist_progress": {
                    "total": cl_total,
                    "done": cl_done,
                    "percentage": round((cl_done / cl_total) * 100, 1) if cl_total else 0,
                },
                "logistics_summary": {
                    "total": log_total,
                    "by_status": by_status,
                },
                "budget": budget_data,
                "meetings_count": meetings_count,
                "attendance_rate": round((att_present / att_total) * 100, 1) if att_total else 0,
            }
        )


class EventChecklistListCreateView(APIView):
    permission_map = {
        "GET": "event.view",
        "POST": "event.items.manage",
    }

    def get(self, request, event_id):
        event = get_object_or_404(_scoped_events_queryset(request.user), pk=event_id)
        items = event.checklist_items.select_related("team", "assigned_to", "done_by").all()
        return Response(EventChecklistItemSerializer(items, many=True).data)

    def post(self, request, event_id):
        event = get_object_or_404(_scoped_events_queryset(request.user), pk=event_id)
        data = request.data.copy()
        if request.user.role in {User.Role.HEAD, User.Role.CONSULTANT} and not data.get("team"):
            data["team"] = str(request.user.team_id)
        ser = EventChecklistItemSerializer(data=data, context={"request": request, "event": event})
        ser.is_valid(raise_exception=True)
        item = ser.save(event=event, created_by=request.user)
        return Response(EventChecklistItemSerializer(item).data, status=status.HTTP_201_CREATED)


class EventChecklistDetailView(APIView):
    required_permission = "event.items.manage"

    def patch(self, request, event_id, item_id):
        event = get_object_or_404(_scoped_events_queryset(request.user), pk=event_id)
        item = get_object_or_404(EventChecklistItem, pk=item_id, event=event)
        if request.user.role in {User.Role.HEAD, User.Role.CONSULTANT}:
            if item.team_id != request.user.team_id or not event.responsible_teams.filter(pk=request.user.team_id).exists():
                raise PermissionDenied("يمكنك تعديل بنود تيمك فقط.")
        ser = EventChecklistItemSerializer(item, data=request.data, partial=True, context={"request": request, "event": event})
        ser.is_valid(raise_exception=True)
        ser.save()
        return Response(ser.data)

    def delete(self, request, event_id, item_id):
        event = get_object_or_404(_scoped_events_queryset(request.user), pk=event_id)
        if event.status == Event.Status.CANCELLED:
            raise ConflictError("الفعالية ملغاة وبنودها مقفولة.")
        item = get_object_or_404(EventChecklistItem, pk=item_id, event=event)
        if request.user.role in {User.Role.HEAD, User.Role.CONSULTANT}:
            if item.team_id != request.user.team_id or not event.responsible_teams.filter(pk=request.user.team_id).exists():
                raise PermissionDenied("يمكنك حذف بنود تيمك فقط.")
        item.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class EventLogisticsListCreateView(APIView):
    permission_map = {
        "GET": "event.view",
        "POST": "event.items.manage",
    }

    def get(self, request, event_id):
        event = get_object_or_404(_scoped_events_queryset(request.user), pk=event_id)
        items = event.logistics_items.select_related("team", "responsible").all()
        data = EventLogisticsItemSerializer(items, many=True).data
        if request.user.role == User.Role.MEMBER and not request.user.is_superuser:
            for row in data:
                row.pop("estimated_cost", None)
                row.pop("actual_cost", None)
        return Response(data)

    def post(self, request, event_id):
        event = get_object_or_404(_scoped_events_queryset(request.user), pk=event_id)
        data = request.data.copy()
        if request.user.role in {User.Role.HEAD, User.Role.CONSULTANT} and not data.get("team"):
            data["team"] = str(request.user.team_id)
        ser = EventLogisticsItemSerializer(data=data, context={"request": request, "event": event})
        ser.is_valid(raise_exception=True)
        item = ser.save(event=event, created_by=request.user)
        return Response(EventLogisticsItemSerializer(item).data, status=status.HTTP_201_CREATED)


class EventLogisticsDetailView(APIView):
    required_permission = "event.items.manage"

    def patch(self, request, event_id, item_id):
        event = get_object_or_404(_scoped_events_queryset(request.user), pk=event_id)
        item = get_object_or_404(EventLogisticsItem, pk=item_id, event=event)
        if request.user.role in {User.Role.HEAD, User.Role.CONSULTANT}:
            if item.team_id != request.user.team_id or not event.responsible_teams.filter(pk=request.user.team_id).exists():
                raise PermissionDenied("يمكنك تعديل تجهيزات تيمك فقط.")
        ser = EventLogisticsItemSerializer(item, data=request.data, partial=True, context={"request": request, "event": event})
        ser.is_valid(raise_exception=True)
        ser.save()
        return Response(ser.data)

    def delete(self, request, event_id, item_id):
        event = get_object_or_404(_scoped_events_queryset(request.user), pk=event_id)
        if event.status == Event.Status.CANCELLED:
            raise ConflictError("الفعالية ملغاة وتجهيزاتها مقفولة.")
        item = get_object_or_404(EventLogisticsItem, pk=item_id, event=event)
        if request.user.role in {User.Role.HEAD, User.Role.CONSULTANT}:
            if item.team_id != request.user.team_id or not event.responsible_teams.filter(pk=request.user.team_id).exists():
                raise PermissionDenied("يمكنك حذف تجهيزات تيمك فقط.")
        item.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
