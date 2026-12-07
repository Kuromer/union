from datetime import datetime, timedelta
import django_filters
from django.db import transaction
from django.db.models import Q
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import mixins, status, viewsets
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView
from apps.accounts.models import HRAssignment, User
from apps.audit.services import log_action
from apps.events.models import Event
from apps.meetings.models import Meeting
from apps.teams.models import Team
from common.exceptions import ConflictError
from .models import AttendanceRecord
from .serializers import AttendanceRecordSerializer, BulkAttendanceSerializer
from .services import evaluate_absence_strikes, get_unexcused_count_since_reset, get_unexcused_counts_map


class AttendanceFilter(django_filters.FilterSet):
    from_date = django_filters.DateFilter(field_name="recorded_at", lookup_expr="date__gte")
    to_date = django_filters.DateFilter(field_name="recorded_at", lookup_expr="date__lte")
    team = django_filters.UUIDFilter(field_name="user__team_id")

    class Meta:
        model = AttendanceRecord
        fields = ["user", "status", "meeting", "event"]


def _scoped_attendance_queryset(user):
    qs = AttendanceRecord.objects.select_related("user", "user__team", "meeting", "event", "recorded_by")
    if user.is_president_level or user.role in {User.Role.VICE_PRESIDENT, User.Role.HEAD_HR}:
        return qs
    if user.role == User.Role.HR_MONITOR:
        monitored_ids = list(
            HRAssignment.objects.filter(hr_user=user, is_active=True).values_list("monitored_team_id", flat=True)
        )
        return qs.filter(user__team_id__in=monitored_ids)
    if user.role in {User.Role.HEAD, User.Role.CONSULTANT, User.Role.VICE}:
        return qs.filter(user__team_id=user.team_id) if user.team_id else qs.none()
    return qs.none()


class AttendanceViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    queryset = AttendanceRecord.objects.all()
    serializer_class = AttendanceRecordSerializer
    permission_map = {
        "list": "attendance.view",
        "retrieve": "attendance.view",
        "update": "attendance.record",
        "partial_update": "attendance.record",
    }
    http_method_names = ["get", "patch", "head", "options"]
    filterset_class = AttendanceFilter

    def get_queryset(self):
        return _scoped_attendance_queryset(self.request.user)

    def perform_update(self, serializer):
        record = serializer.instance
        if timezone.now() - record.recorded_at > timedelta(hours=48):
            raise PermissionDenied("لا يمكن تعديل سجل الحضور بعد مرور 48 ساعة.")
        old_status = record.status
        updated = serializer.save()
        log_action(
            actor=self.request.user,
            action="UPDATE",
            model="attendance.AttendanceRecord",
            object_id=updated.pk,
            changes={"status": {"old": old_status, "new": updated.status}},
            request=self.request,
        )
        if updated.status == AttendanceRecord.Status.ABSENT_UNEXCUSED and old_status != updated.status:
            evaluate_absence_strikes(updated.user)


class MeetingAttendanceBulkView(APIView):
    required_permission = "attendance.record"

    def post(self, request, meeting_id):
        meeting = get_object_or_404(Meeting.objects.prefetch_related("invited"), pk=meeting_id)
        if meeting.status == Meeting.Status.CANCELLED:
            raise ConflictError("لا يمكن تسجيل حضور لاجتماع ملغي.")

        meeting_start = timezone.make_aware(datetime.combine(meeting.date, meeting.start_time))
        if meeting_start > timezone.now() and meeting.status != Meeting.Status.HELD:
            raise ConflictError("لا يمكن تسجيل حضور لاجتماع لم يبدأ بعد.")

        if request.user.role == User.Role.HR_MONITOR:
            monitored_ids = set(
                HRAssignment.objects.filter(hr_user=request.user, is_active=True).values_list("monitored_team_id", flat=True)
            )
            if meeting.team_id and meeting.team_id not in monitored_ids:
                raise PermissionDenied("يمكنك تسجيل حضور التيم الذي تراقبه فقط.")
        elif request.user.role in {User.Role.HEAD, User.Role.CONSULTANT}:
            if not request.user.team_id or meeting.team_id != request.user.team_id:
                raise PermissionDenied("يمكنك تسجيل حضور اجتماعات تيمك فقط.")

        ser = BulkAttendanceSerializer(data=request.data)
        ser.is_valid(raise_exception=True)

        invited_ids = set(meeting.invited.values_list("id", flat=True))
        created_or_updated = []
        with transaction.atomic():
            for item in ser.validated_data["records"]:
                target_user = get_object_or_404(User, pk=item["user"])
                if invited_ids and target_user.id not in invited_ids:
                    return Response(
                        {"code": "VALIDATION_ERROR", "detail": f"المستخدم {target_user.full_name} غير مدعو للاجتماع."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                if request.user.role == User.Role.HR_MONITOR and target_user.team_id not in monitored_ids:
                    raise PermissionDenied("يمكنك تسجيل حضور أعضاء التيم الذي تراقبه فقط.")
                if request.user.role in {User.Role.HEAD, User.Role.CONSULTANT} and target_user.team_id != request.user.team_id:
                    raise PermissionDenied("يمكنك تسجيل حضور أعضاء تيمك فقط.")

                record, _ = AttendanceRecord.objects.update_or_create(
                    user=target_user,
                    meeting=meeting,
                    defaults={
                        "status": item["status"],
                        "excuse_reason": item.get("excuse_reason", ""),
                        "recorded_by": request.user,
                        "created_by": request.user,
                    },
                )
                created_or_updated.append(record)
                if record.status == AttendanceRecord.Status.ABSENT_UNEXCUSED:
                    evaluate_absence_strikes(target_user)

        return Response(AttendanceRecordSerializer(created_or_updated, many=True).data, status=status.HTTP_201_CREATED)


class EventAttendanceBulkView(APIView):
    required_permission = "attendance.record"

    def post(self, request, event_id):
        event = get_object_or_404(Event, pk=event_id)
        if event.status == Event.Status.CANCELLED:
            raise ConflictError("لا يمكن تسجيل حضور لفعالية ملغاة.")
        if event.start_datetime > timezone.now() and event.status != Event.Status.DONE:
            raise ConflictError("لا يمكن تسجيل حضور لفعالية لم تبدأ بعد.")

        monitored_ids = set()
        if request.user.role == User.Role.HR_MONITOR:
            monitored_ids = set(
                HRAssignment.objects.filter(hr_user=request.user, is_active=True).values_list("monitored_team_id", flat=True)
            )

        ser = BulkAttendanceSerializer(data=request.data)
        ser.is_valid(raise_exception=True)

        created_or_updated = []
        with transaction.atomic():
            for item in ser.validated_data["records"]:
                target_user = get_object_or_404(User, pk=item["user"])
                if request.user.role == User.Role.HR_MONITOR and target_user.team_id not in monitored_ids:
                    raise PermissionDenied("يمكنك تسجيل حضور أعضاء التيم الذي تراقبه فقط.")
                if request.user.role in {User.Role.HEAD, User.Role.CONSULTANT} and target_user.team_id != request.user.team_id:
                    raise PermissionDenied("يمكنك تسجيل حضور أعضاء تيمك فقط.")
                record, _ = AttendanceRecord.objects.update_or_create(
                    user=target_user,
                    event=event,
                    defaults={
                        "status": item["status"],
                        "excuse_reason": item.get("excuse_reason", ""),
                        "recorded_by": request.user,
                        "created_by": request.user,
                    },
                )
                created_or_updated.append(record)
                if record.status == AttendanceRecord.Status.ABSENT_UNEXCUSED:
                    evaluate_absence_strikes(target_user)

        return Response(AttendanceRecordSerializer(created_or_updated, many=True).data, status=status.HTTP_201_CREATED)


class UserAttendanceStatsView(APIView):
    required_permission = "attendance.view"

    def get(self, request, user_id):
        target = get_object_or_404(User.objects.platform_users().select_related("team"), pk=user_id)
        if request.user.role in {User.Role.HEAD, User.Role.CONSULTANT, User.Role.VICE} and target.team_id != request.user.team_id:
            raise Http404()
        if request.user.role == User.Role.HR_MONITOR:
            monitored_ids = set(
                HRAssignment.objects.filter(hr_user=request.user, is_active=True).values_list("monitored_team_id", flat=True)
            )
            if target.team_id not in monitored_ids:
                raise Http404()

        qs = AttendanceRecord.objects.filter(user=target)
        total = qs.count()
        present = qs.filter(status=AttendanceRecord.Status.PRESENT).count()
        excused = qs.filter(status=AttendanceRecord.Status.ABSENT_EXCUSED).count()
        unexcused = qs.filter(status=AttendanceRecord.Status.ABSENT_UNEXCUSED).count()
        return Response(
            {
                "user_id": str(target.id),
                "full_name": target.full_name,
                "team_code": target.team.code if target.team else None,
                "total_sessions": total,
                "present": present,
                "absent_excused": excused,
                "absent_unexcused": unexcused,
                "unexcused_since_reset": get_unexcused_count_since_reset(target),
                "attendance_rate": round((present / total) * 100, 1) if total else 0,
            }
        )


class TeamAttendanceStatsView(APIView):
    required_permission = "attendance.view"

    def get(self, request, team_id):
        team = get_object_or_404(Team, pk=team_id)
        if request.user.role in {User.Role.HEAD, User.Role.CONSULTANT, User.Role.VICE} and team.id != request.user.team_id:
            raise Http404()
        if request.user.role == User.Role.HR_MONITOR:
            monitored_ids = set(
                HRAssignment.objects.filter(hr_user=request.user, is_active=True).values_list("monitored_team_id", flat=True)
            )
            if team.id not in monitored_ids:
                raise Http404()

        qs = AttendanceRecord.objects.filter(user__team=team)
        total = qs.count()
        present = qs.filter(status=AttendanceRecord.Status.PRESENT).count()
        members = list(User.objects.platform_users().filter(team=team, is_active=True))
        unexcused_map = get_unexcused_counts_map(members)
        member_absences = []
        for m in members:
            unexcused = unexcused_map.get(m.pk, 0)
            member_absences.append({"user_id": str(m.id), "full_name": m.full_name, "unexcused_since_reset": unexcused, "is_frozen": m.is_frozen})
        member_absences.sort(key=lambda x: x["unexcused_since_reset"], reverse=True)

        return Response(
            {
                "team_id": str(team.id),
                "team_code": team.code,
                "team_name": team.name,
                "total_records": total,
                "present_count": present,
                "attendance_rate": round((present / total) * 100, 1) if total else 0,
                "top_absences": member_absences[:5],
            }
        )
