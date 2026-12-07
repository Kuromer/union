from django.conf import settings
from django.db.models import Q
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView
from apps.accounts.models import HRAssignment, User
from apps.audit.services import log_action, log_read
from common.exceptions import ConflictError
from common.files import SUBMISSION_EXTENSIONS, save_protected_file, serve_protected_file
from .models import Meeting, Minutes
from .pdf import generate_minutes_pdf
from .serializers import MeetingSerializer, MinutesSerializer


def _scoped_meetings_queryset(user):
    qs = Meeting.objects.select_related("team", "event", "created_by").prefetch_related("invited")
    if user.is_president_level or user.role in {User.Role.VICE_PRESIDENT, User.Role.HEAD_HR}:
        return qs
    if user.role == User.Role.HR_MONITOR:
        monitored_ids = list(
            HRAssignment.objects.filter(hr_user=user, is_active=True).values_list("monitored_team_id", flat=True)
        )
        return qs.filter(Q(team_id__in=monitored_ids) | Q(team_id=user.team_id) | Q(type=Meeting.Type.GENERAL)).distinct()
    if user.role in {User.Role.CONSULTANT, User.Role.HEAD, User.Role.VICE, User.Role.MEMBER}:
        if not user.team_id:
            return qs.filter(invited=user).distinct() if user.role == User.Role.MEMBER else qs.none()
        if user.role == User.Role.MEMBER:
            return qs.filter(Q(team_id=user.team_id) | Q(invited=user) | Q(type=Meeting.Type.GENERAL)).distinct()
        return qs.filter(Q(team_id=user.team_id) | Q(type=Meeting.Type.GENERAL)).distinct()
    return qs.none()


class MeetingViewSet(viewsets.ModelViewSet):
    queryset = Meeting.objects.all()
    serializer_class = MeetingSerializer
    permission_map = {
        "list": "meeting.view",
        "retrieve": "meeting.view",
        "details": "meeting.view",
        "create": "meeting.create",
        "update": "meeting.create",
        "partial_update": "meeting.create",
        "destroy": "meeting.create",
        "cancel": "meeting.create",
    }
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]
    filterset_fields = ["type", "team", "status", "event", "date"]
    search_fields = ["title", "location"]
    ordering_fields = ["date", "start_time", "created_at"]

    def get_queryset(self):
        qs = _scoped_meetings_queryset(self.request.user)
        scope_filter = self.request.query_params.get("scope_filter")
        if scope_filter == "union":
            qs = qs.filter(type__in=[Meeting.Type.GENERAL, Meeting.Type.EXEC])
        elif scope_filter == "team":
            qs = qs.filter(type=Meeting.Type.TEAM)
        return qs

    def perform_create(self, serializer):
        meeting = serializer.save(created_by=self.request.user)
        log_action(actor=self.request.user, action="CREATE", model="meetings.Meeting", object_id=meeting.pk, changes={"title": meeting.title}, request=self.request)

    def perform_destroy(self, instance):
        instance.status = Meeting.Status.CANCELLED
        instance.save(update_fields=["status", "updated_at"])
        log_action(actor=self.request.user, action="DELETE", model="meetings.Meeting", object_id=instance.pk, changes={"status": "CANCELLED"}, request=self.request)

    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        meeting = self.get_object()
        if meeting.status == Meeting.Status.CANCELLED:
            raise ConflictError("الاجتماع ملغي بالفعل.")
        meeting.status = Meeting.Status.CANCELLED
        meeting.save(update_fields=["status", "updated_at"])
        log_action(actor=request.user, action="UPDATE", model="meetings.Meeting", object_id=meeting.pk, changes={"status": "CANCELLED"}, request=request)
        return Response(MeetingSerializer(meeting).data)

    @action(detail=True, methods=["get"])
    def details(self, request, pk=None):
        from apps.attendance.models import AttendanceRecord
        from apps.attendance.serializers import AttendanceRecordSerializer
        from common.permissions import has_perm

        meeting = self.get_object()
        minutes = getattr(meeting, "minutes", None)

        can_view_attendance = has_perm(request.user, "attendance.view")
        attendance_data = None
        attendance_summary = None
        if can_view_attendance:
            records = AttendanceRecord.objects.filter(meeting=meeting).select_related(
                "user", "user__team", "recorded_by"
            ).order_by("user__full_name")
            attendance_data = AttendanceRecordSerializer(records, many=True).data
            total_rec = records.count()
            present_cnt = records.filter(status=AttendanceRecord.Status.PRESENT).count()
            excused_cnt = records.filter(status=AttendanceRecord.Status.ABSENT_EXCUSED).count()
            unexcused_cnt = records.filter(status=AttendanceRecord.Status.ABSENT_UNEXCUSED).count()
            attendance_summary = {
                "total_invited": meeting.invited.count(),
                "recorded_count": total_rec,
                "present": present_cnt,
                "absent_excused": excused_cnt,
                "absent_unexcused": unexcused_cnt,
                "attendance_rate": round((present_cnt / total_rec) * 100, 1) if total_rec else 0,
            }

        return Response(
            {
                "meeting": MeetingSerializer(meeting).data,
                "minutes": MinutesSerializer(minutes).data if minutes else None,
                "can_view_attendance": can_view_attendance,
                "attendance": attendance_data,
                "attendance_summary": attendance_summary,
            }
        )


class MeetingMinutesView(APIView):
    permission_map = {
        "GET": "meeting.view",
        "PUT": "meeting.minutes",
    }

    def get(self, request, meeting_id):
        meeting = get_object_or_404(_scoped_meetings_queryset(request.user), pk=meeting_id)
        minutes = getattr(meeting, "minutes", None)
        if not minutes:
            return Response({"code": "NOT_FOUND", "detail": "لم يتم كتابة محضر لهذا الاجتماع بعد."}, status=status.HTTP_404_NOT_FOUND)
        return Response(MinutesSerializer(minutes).data)

    def put(self, request, meeting_id):
        # Allow President/Head HR override on FINAL minutes
        meeting = get_object_or_404(_scoped_meetings_queryset(request.user), pk=meeting_id)
        if request.user.role in {User.Role.HEAD, User.Role.CONSULTANT} and meeting.team_id != request.user.team_id:
            raise PermissionDenied("يمكنك كتابة وتعديل محاضر اجتماعات تيمك فقط.")
        existing = getattr(meeting, "minutes", None)
        if existing and existing.status == Minutes.Status.FINAL:
            if not request.user.is_president_level and request.user.role != User.Role.HEAD_HR:
                raise PermissionDenied("لا يمكن تعديل المحضر بعد اعتماده.")
            reason = (request.data.get("reason") or "").strip()
            if not reason:
                return Response({"code": "VALIDATION_ERROR", "detail": "يجب كتابة سبب لتعديل محضر معتمد."}, status=status.HTTP_400_BAD_REQUEST)
            ser = MinutesSerializer(existing, data=request.data, partial=True)
            ser.is_valid(raise_exception=True)
            ser.validated_data.pop("reason", None)
            minutes = ser.save()
            log_action(actor=request.user, action="UPDATE", model="meetings.Minutes", object_id=minutes.pk, changes={"override_reason": reason}, request=request)
            return Response(MinutesSerializer(minutes).data)

        if existing:
            ser = MinutesSerializer(existing, data=request.data, partial=True)
            ser.is_valid(raise_exception=True)
            ser.validated_data.pop("reason", None)
            minutes = ser.save()
        else:
            ser = MinutesSerializer(data=request.data)
            ser.is_valid(raise_exception=True)
            ser.validated_data.pop("reason", None)
            minutes = ser.save(meeting=meeting, written_by=request.user, created_by=request.user)
        return Response(MinutesSerializer(minutes).data)


class MeetingMinutesFinalizeView(APIView):
    required_permission = "meeting.minutes"

    def post(self, request, meeting_id):
        from apps.attendance.models import AttendanceRecord

        meeting = get_object_or_404(_scoped_meetings_queryset(request.user), pk=meeting_id)
        if request.user.role in {User.Role.HEAD, User.Role.CONSULTANT} and meeting.team_id != request.user.team_id:
            raise PermissionDenied("يمكنك اعتماد محاضر اجتماعات تيمك فقط.")
        minutes = getattr(meeting, "minutes", None)
        if not minutes:
            return Response({"code": "NOT_FOUND", "detail": "لا يوجد محضر لاعتماده."}, status=status.HTTP_404_NOT_FOUND)
        if minutes.status == Minutes.Status.FINAL:
            raise ConflictError("المحضر معتمد بالفعل.")
        if meeting.status == Meeting.Status.HELD and not AttendanceRecord.objects.filter(meeting=meeting).exists():
            raise ConflictError("يجب تسجيل الحضور للاجتماع المنعقد قبل اعتماد المحضر.")

        minutes.status = Minutes.Status.FINAL
        minutes.finalized_at = timezone.now()
        minutes.save(update_fields=["status", "finalized_at", "updated_at"])
        log_action(actor=request.user, action="APPROVE", model="meetings.Minutes", object_id=minutes.pk, changes={"status": "FINAL"}, request=request)
        return Response(MinutesSerializer(minutes).data)


class MeetingMinutesPDFView(APIView):
    required_permission = "meeting.view"

    def get(self, request, meeting_id):
        from apps.attendance.models import AttendanceRecord

        meeting = get_object_or_404(_scoped_meetings_queryset(request.user), pk=meeting_id)
        minutes = getattr(meeting, "minutes", None)
        if not minutes:
            return Response({"code": "NOT_FOUND", "detail": "لا يوجد محضر لتصديره."}, status=status.HTTP_404_NOT_FOUND)
        records = AttendanceRecord.objects.filter(meeting=meeting).select_related("user")
        pdf_bytes = generate_minutes_pdf(meeting, minutes, records)
        log_action(actor=request.user, action="EXPORT", model="meetings.Minutes", object_id=minutes.pk, changes={"format": "pdf"}, request=request)
        response = HttpResponse(pdf_bytes, content_type="application/pdf")
        response["Content-Disposition"] = f'attachment; filename="minutes-{meeting.date}.pdf"'
        return response


class MeetingMinutesUploadView(APIView):
    required_permission = "meeting.minutes"

    def post(self, request, meeting_id):
        meeting = get_object_or_404(_scoped_meetings_queryset(request.user), pk=meeting_id)
        if request.user.role in {User.Role.HEAD, User.Role.CONSULTANT} and meeting.team_id != request.user.team_id:
            raise PermissionDenied("يمكنك رفع محاضر اجتماعات تيمك فقط.")
        uploaded = request.FILES.get("file")
        if not uploaded:
            return Response(
                {"code": "VALIDATION_ERROR", "detail": "يرجى اختيار ملف المحضر لرفعه."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        rel_path, orig_name = save_protected_file(
            uploaded,
            subdir="minutes",
            allowed_extensions=SUBMISSION_EXTENSIONS,
            max_bytes=settings.MAX_SUBMISSION_UPLOAD_BYTES,
            strip_exif=True,
        )
        minutes, _ = Minutes.objects.get_or_create(
            meeting=meeting,
            defaults={"written_by": request.user, "created_by": request.user},
        )
        minutes.file_path = rel_path
        minutes.original_name = orig_name
        minutes.save(update_fields=["file_path", "original_name", "updated_at"])
        log_action(
            actor=request.user,
            action="UPDATE",
            model="meetings.Minutes",
            object_id=minutes.pk,
            changes={"file_uploaded": orig_name},
            request=request,
        )
        return Response(MinutesSerializer(minutes).data, status=status.HTTP_200_OK)


class MeetingMinutesFileView(APIView):
    required_permission = "meeting.view"

    def get(self, request, meeting_id):
        allowed_roles = {
            User.Role.PRESIDENT,
            User.Role.VICE_PRESIDENT,
            User.Role.HEAD_HR,
            User.Role.HR_MONITOR,
        }
        if not request.user.is_president_level and request.user.role not in allowed_roles:
            raise PermissionDenied("عرض وتحميل ملف المحضر متاح للـ HR والرئيس ونائب الرئيس فقط.")
        meeting = get_object_or_404(_scoped_meetings_queryset(request.user), pk=meeting_id)
        minutes = getattr(meeting, "minutes", None)
        if not minutes or not minutes.file_path:
            return Response(
                {"code": "NOT_FOUND", "detail": "لا يوجد ملف محضر مرفوع لهذا الاجتماع."},
                status=status.HTTP_404_NOT_FOUND,
            )
        as_download = request.query_params.get("download") in {"1", "true", "yes"}
        log_read(
            request.user,
            "meetings.Minutes",
            object_id=minutes.pk,
            detail="تحميل ملف المحضر" if as_download else "عرض ملف المحضر",
            request=request,
        )
        return serve_protected_file(
            minutes.file_path,
            download_name=minutes.original_name or f"minutes-{meeting.date}",
            as_attachment=as_download,
        )
