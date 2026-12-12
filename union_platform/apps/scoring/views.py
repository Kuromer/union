from decimal import Decimal
from django.db.models import Sum
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView
from apps.accounts.models import HRAssignment, User
from apps.audit.services import log_action, log_read
from common.exceptions import ConflictError
from common.files import serve_protected_file
from .models import Criterion, HRMonthlyReport, HRScore, HeadScore, ScoringPeriod, TaskScore
from .serializers import (
    CriterionSerializer,
    HRMonthlyReportSerializer,
    HRScoreSerializer,
    HeadScoreSerializer,
    ScoringPeriodSerializer,
)
from .services import ensure_current_scoring_period, ensure_default_criteria


def _hr_monitored_team_ids(user) -> list:
    if not user or getattr(user, "role", None) != User.Role.HR_MONITOR:
        return []
    return list(
        HRAssignment.objects.filter(hr_user=user, is_active=True).values_list("monitored_team_id", flat=True)
    )


def _ensure_hr_has_assignment(user):
    if getattr(user, "role", None) == User.Role.HR_MONITOR and not getattr(user, "is_superuser", False):
        monitored_ids = _hr_monitored_team_ids(user)
        if not monitored_ids:
            raise PermissionDenied("لم يتم تعيينك لمراقبة أي تيم حالياً ولا يمكنك الوصول لنظام السكور والتقييمات.")
        return monitored_ids
    return None


class ScoringPeriodViewSet(viewsets.ModelViewSet):
    queryset = ScoringPeriod.objects.all()
    serializer_class = ScoringPeriodSerializer
    permission_map = {
        "list": "score.period.view",
        "retrieve": "score.period.view",
        "create": "score.period.manage",
        "update": "score.period.manage",
        "partial_update": "score.period.manage",
        "close": "score.period.manage",
        "reopen": "score.period.manage",
    }
    filterset_fields = ["status"]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        _ensure_hr_has_assignment(request.user)

    def list(self, request, *args, **kwargs):
        ensure_current_scoring_period()
        return super().list(request, *args, **kwargs)

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)

    @action(detail=True, methods=["post"])
    def close(self, request, pk=None):
        period = self.get_object()
        if period.status == ScoringPeriod.Status.CLOSED:
            raise ConflictError("الفترة مغلقة بالفعل.")
        period.status = ScoringPeriod.Status.CLOSED
        period.closed_by = request.user
        period.closed_at = timezone.now()
        period.save(update_fields=["status", "closed_by", "closed_at", "updated_at"])
        log_action(actor=request.user, action="UPDATE", model="scoring.ScoringPeriod", object_id=period.pk, changes={"status": "CLOSED"}, request=request)
        return Response(ScoringPeriodSerializer(period).data)

    @action(detail=True, methods=["post"])
    def reopen(self, request, pk=None):
        period = self.get_object()
        reason = request.data.get("reason", "").strip()
        if not reason:
            return Response({"code": "VALIDATION_ERROR", "detail": "يجب كتابة سبب إعادة فتح الفترة."}, status=status.HTTP_400_BAD_REQUEST)
        period.status = ScoringPeriod.Status.OPEN
        period.save(update_fields=["status", "updated_at"])
        log_action(actor=request.user, action="UPDATE", model="scoring.ScoringPeriod", object_id=period.pk, changes={"status": "OPEN", "reason": reason}, request=request)
        return Response(ScoringPeriodSerializer(period).data)


class CriterionViewSet(viewsets.ModelViewSet):
    queryset = Criterion.objects.all()
    serializer_class = CriterionSerializer
    permission_map = {
        "list": "score.period.view",
        "retrieve": "score.period.view",
        "create": "score.period.manage",
        "update": "score.period.manage",
        "partial_update": "score.period.manage",
        "destroy": "score.period.manage",
    }
    filterset_fields = ["kind", "is_active"]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        _ensure_hr_has_assignment(request.user)

    def list(self, request, *args, **kwargs):
        ensure_default_criteria()
        return super().list(request, *args, **kwargs)

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)


class HRScoreViewSet(viewsets.ModelViewSet):
    queryset = HRScore.objects.select_related("period", "member", "member__team", "monitor").prefetch_related("items__criterion")
    serializer_class = HRScoreSerializer
    permission_map = {
        "list": "score.hr.view",
        "retrieve": "score.hr.view",
        "task_totals": "score.hr.view",
        "create": "score.hr.write",
        "update": "score.hr.write",
        "partial_update": "score.hr.write",
    }
    http_method_names = ["get", "post", "patch", "head", "options"]
    filterset_fields = ["period", "member", "member__team"]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        _ensure_hr_has_assignment(request.user)

    def get_queryset(self):
        qs = (
            super()
            .get_queryset()
            .exclude(member__role=User.Role.CONSULTANT)
            .exclude(member__is_superuser=True)
            .exclude(member__username="shiro")
        )
        team_param = self.request.query_params.get("team")
        if team_param:
            qs = qs.filter(member__team_id=team_param)
        user = self.request.user
        if user.is_president_level or user.role == User.Role.HEAD_HR:
            return qs
        if user.role == User.Role.HR_MONITOR:
            monitored_ids = _hr_monitored_team_ids(user)
            if not monitored_ids:
                return qs.none()
            return qs.filter(member__team_id__in=monitored_ids, member__role=User.Role.MEMBER)
        return qs.none()

    def list(self, request, *args, **kwargs):
        log_read(request.user, "scoring.HRScore", detail="قراءة قائمة سكور HR", request=request)
        return super().list(request, *args, **kwargs)

    def retrieve(self, request, *args, **kwargs):
        obj = self.get_object()
        log_read(request.user, "scoring.HRScore", object_id=obj.pk, detail="قراءة سكور HR", request=request)
        return Response(self.get_serializer(obj).data)

    def perform_create(self, serializer):
        instance = serializer.save()
        log_action(actor=self.request.user, action="CREATE", model="scoring.HRScore", object_id=instance.pk, changes={"status": "تم تسجيل سكور HR"}, request=self.request)

    def perform_update(self, serializer):
        instance = serializer.save()
        log_action(actor=self.request.user, action="UPDATE", model="scoring.HRScore", object_id=instance.pk, changes={"status": "تم تعديل سكور HR"}, request=self.request)

    @action(detail=False, methods=["get"], url_path="task-totals")
    def task_totals(self, request):
        period_id = request.query_params.get("period")
        team_id = request.query_params.get("team")
        qs = TaskScore.objects.filter(kind=Criterion.Kind.HR)
        if period_id:
            qs = qs.filter(period_id=period_id)
        if team_id:
            qs = qs.filter(member__team_id=team_id)
        if request.user.role == User.Role.HR_MONITOR:
            monitored_ids = _hr_monitored_team_ids(request.user)
            if not monitored_ids:
                return Response({})
            qs = qs.filter(member__team_id__in=monitored_ids, member__role=User.Role.MEMBER)
        rows = qs.values("member_id").annotate(total=Sum("points"))
        return Response({str(r["member_id"]): float(r["total"] or 0) for r in rows})


class HeadScoreViewSet(viewsets.ModelViewSet):
    queryset = HeadScore.objects.select_related("period", "member", "member__team", "head").prefetch_related("items__criterion")
    serializer_class = HeadScoreSerializer
    permission_map = {
        "list": "score.head.view",
        "retrieve": "score.head.view",
        "task_totals": "score.head.view",
        "create": "score.head.write",
        "update": "score.head.write",
        "partial_update": "score.head.write",
        "submit": "score.head.write",
    }
    http_method_names = ["get", "post", "patch", "head", "options"]
    filterset_fields = ["period", "member", "member__team", "status"]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        _ensure_hr_has_assignment(request.user)

    def get_queryset(self):
        qs = (
            super()
            .get_queryset()
            .exclude(member__role=User.Role.CONSULTANT)
            .exclude(member__is_superuser=True)
            .exclude(member__username="shiro")
        )
        team_param = self.request.query_params.get("team")
        if team_param:
            qs = qs.filter(member__team_id=team_param)
        user = self.request.user
        if user.is_president_level or user.role == User.Role.HEAD_HR:
            return qs
        if user.role == User.Role.HR_MONITOR:
            monitored_ids = _hr_monitored_team_ids(user)
            if not monitored_ids:
                return qs.none()
            return qs.filter(
                member__team_id__in=monitored_ids,
                member__role=User.Role.MEMBER,
                status=HeadScore.Status.SUBMITTED,
            )
        if user.role in {User.Role.HEAD, User.Role.CONSULTANT, User.Role.VICE}:
            if not user.team_id:
                return qs.none()
            return qs.filter(member__team_id=user.team_id)
        return qs.none()

    def list(self, request, *args, **kwargs):
        log_read(request.user, "scoring.HeadScore", detail="قراءة قائمة سكور الهيد", request=request)
        return super().list(request, *args, **kwargs)

    def retrieve(self, request, *args, **kwargs):
        obj = self.get_object()
        log_read(request.user, "scoring.HeadScore", object_id=obj.pk, detail="قراءة سكور الهيد", request=request)
        return Response(self.get_serializer(obj).data)

    def perform_create(self, serializer):
        instance = serializer.save()
        log_action(actor=self.request.user, action="CREATE", model="scoring.HeadScore", object_id=instance.pk, changes={"status": "تم تسجيل سكور الهيد"}, request=self.request)

    def perform_update(self, serializer):
        instance = serializer.save()
        log_action(actor=self.request.user, action="UPDATE", model="scoring.HeadScore", object_id=instance.pk, changes={"status": "تم تعديل سكور الهيد"}, request=self.request)

    @action(detail=True, methods=["post"])
    def submit(self, request, pk=None):
        score = self.get_object()
        can_submit = (
            score.head_id == request.user.pk
            or request.user.is_president_level
            or request.user.role == User.Role.HEAD_HR
            or (request.user.role == User.Role.CONSULTANT and score.member.team_id == request.user.team_id)
        )
        if not can_submit:
            return Response({"code": "NOT_FOUND", "detail": "غير موجود."}, status=status.HTTP_404_NOT_FOUND)
        if score.status == HeadScore.Status.SUBMITTED:
            raise ConflictError("تم إرسال السكور مسبقاً.")
        score.status = HeadScore.Status.SUBMITTED
        score.submitted_at = timezone.now()
        score.save(update_fields=["status", "submitted_at", "updated_at"])
        log_action(actor=request.user, action="UPDATE", model="scoring.HeadScore", object_id=score.pk, changes={"status": "تم إرسال سكور الهيد للـ HR"}, request=request)
        return Response(HeadScoreSerializer(score).data)

    @action(detail=False, methods=["get"], url_path="task-totals")
    def task_totals(self, request):
        period_id = request.query_params.get("period")
        team_id = request.query_params.get("team")
        qs = TaskScore.objects.filter(kind=Criterion.Kind.HEAD)
        if period_id:
            qs = qs.filter(period_id=period_id)
        if team_id:
            qs = qs.filter(member__team_id=team_id)
        if request.user.role in {User.Role.HEAD, User.Role.CONSULTANT}:
            qs = qs.filter(member__team_id=request.user.team_id)
        elif request.user.role == User.Role.HR_MONITOR:
            monitored_ids = _hr_monitored_team_ids(request.user)
            if not monitored_ids:
                return Response({})
            qs = qs.filter(member__team_id__in=monitored_ids, member__role=User.Role.MEMBER)
        rows = qs.values("member_id").annotate(total=Sum("points"))
        return Response({str(r["member_id"]): float(r["total"] or 0) for r in rows})


def _compute_period_totals(period: ScoringPeriod, team_id=None, include_breakdown: bool = False, include_draft_head: bool = False):
    members = User.objects.platform_users().filter(is_active=True).exclude(
        role__in=[User.Role.PRESIDENT, User.Role.VICE_PRESIDENT, User.Role.CONSULTANT]
    ).select_related("team")
    if team_id:
        members = members.filter(team_id=team_id)

    hr_scores = {
        s.member_id: s
        for s in HRScore.objects.filter(period=period)
    }
    head_qs = HeadScore.objects.filter(period=period)
    if not include_draft_head:
        head_qs = head_qs.filter(status=HeadScore.Status.SUBMITTED)
    head_scores = {s.member_id: s for s in head_qs}

    task_head_map = {
        r["member_id"]: r["total"]
        for r in TaskScore.objects.filter(period=period, kind=Criterion.Kind.HEAD)
        .values("member_id")
        .annotate(total=Sum("points"))
    }
    task_hr_rows = {
        r["member_id"]: r
        for r in TaskScore.objects.filter(period=period, kind=Criterion.Kind.HR)
        .values("member_id")
        .annotate(
            total=Sum("points"),
            deadline_total=Sum("deadline_points"),
            quality_total=Sum("quality_points"),
        )
    }
    task_hr_map = {mid: r["total"] for mid, r in task_hr_rows.items()}

    rows = []
    for member in members:
        hr_obj = hr_scores.get(member.id)
        head_obj = head_scores.get(member.id)
        hr_direct = hr_obj.total if hr_obj else None
        head_direct = head_obj.total if head_obj else None
        hr_task = task_hr_map.get(member.id)
        head_task = task_head_map.get(member.id)
        hr_detail = task_hr_rows.get(member.id) or {}

        hr_val = (
            (hr_direct or Decimal("0.00")) + (hr_task or Decimal("0.00"))
            if (hr_direct is not None or hr_task is not None)
            else None
        )
        head_val = (
            (head_direct or Decimal("0.00")) + (head_task or Decimal("0.00"))
            if (head_direct is not None or head_task is not None)
            else None
        )

        is_complete = hr_val is not None and head_val is not None
        total = (hr_val or Decimal("0.00")) + (head_val or Decimal("0.00"))
        row = {
            "member_id": str(member.id),
            "member_name": member.full_name,
            "role": member.role,
            "team_id": str(member.team_id) if member.team_id else None,
            "team_code": member.team.code if member.team else None,
            "total_score": float(total),
            "is_complete": is_complete,
            "completion_status": "مكتمل" if is_complete else "غير مكتمل",
        }
        if include_breakdown:
            row["head_score"] = float(head_val) if head_val is not None else None
            row["head_task_score"] = float(head_task or 0)
            row["head_direct_score"] = float(head_direct) if head_direct is not None else None
            row["head_bonus"] = float(head_obj.bonus) if head_obj else 0.0
            row["head_score_id"] = str(head_obj.id) if head_obj else None
            row["head_status"] = head_obj.status if head_obj else None
            row["hr_score"] = float(hr_val) if hr_val is not None else None
            row["hr_task_score"] = float(hr_task or 0)
            row["hr_deadline_score"] = float(hr_detail.get("deadline_total") or 0)
            row["hr_quality_score"] = float(hr_detail.get("quality_total") or 0)
            row["hr_direct_score"] = float(hr_direct) if hr_direct is not None else None
            row["hr_score_id"] = str(hr_obj.id) if hr_obj else None
        rows.append(row)
    return rows


class ScoringTotalsView(APIView):
    required_permission = "score.total.view"

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        _ensure_hr_has_assignment(request.user)

    def get(self, request):
        period_id = request.query_params.get("period")
        team_id = request.query_params.get("team")
        period = (
            ScoringPeriod.objects.filter(pk=period_id).first()
            if period_id
            else ScoringPeriod.objects.first()
        )
        if not period:
            return Response({"period": None, "results": []})
        log_read(request.user, "scoring.Total", object_id=period.pk, detail="قراءة المجموع النهائي", request=request)
        rows = _compute_period_totals(period, team_id=team_id)
        return Response({"period": ScoringPeriodSerializer(period).data, "results": rows})


class LeaderboardView(APIView):
    required_permission = "score.total.view"

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        _ensure_hr_has_assignment(request.user)

    def get(self, request):
        period_id = request.query_params.get("period")
        team_id = request.query_params.get("team")
        if period_id:
            period = ScoringPeriod.objects.filter(pk=period_id).first()
        else:
            period = ensure_current_scoring_period()
        if not period:
            return Response({"period": None, "results": []})
        log_read(request.user, "scoring.Leaderboard", object_id=period.pk, detail="قراءة لوحة الترتيب", request=request)
        rows = _compute_period_totals(
            period,
            team_id=team_id,
            include_breakdown=True,
            include_draft_head=request.user.is_president_level,
        )
        rows.sort(key=lambda r: (r["total_score"], r["is_complete"]), reverse=True)
        for idx, row in enumerate(rows, start=1):
            row["rank"] = idx
        return Response({"period": ScoringPeriodSerializer(period).data, "results": rows})


class MemberScoreHistoryView(APIView):
    required_permission = "score.total.view"

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        _ensure_hr_has_assignment(request.user)

    def get(self, request, member_id):
        member = User.objects.platform_users().filter(pk=member_id).select_related("team").first()
        if not member:
            return Response({"code": "NOT_FOUND", "detail": "العضو غير موجود."}, status=status.HTTP_404_NOT_FOUND)
        log_read(request.user, "scoring.MemberHistory", object_id=member.pk, detail="قراءة تاريخ أداء عضو", request=request)

        periods = ScoringPeriod.objects.all().order_by("start_date")
        hr_by_period = {s.period_id: s.total for s in HRScore.objects.filter(member=member)}
        head_by_period = {
            s.period_id: s.total
            for s in HeadScore.objects.filter(member=member, status=HeadScore.Status.SUBMITTED)
        }
        task_hr_by_period = {
            r["period_id"]: r["total"]
            for r in TaskScore.objects.filter(member=member, kind=Criterion.Kind.HR)
            .values("period_id")
            .annotate(total=Sum("points"))
        }
        task_head_by_period = {
            r["period_id"]: r["total"]
            for r in TaskScore.objects.filter(member=member, kind=Criterion.Kind.HEAD)
            .values("period_id")
            .annotate(total=Sum("points"))
        }
        history = []
        for p in periods:
            hr_direct = hr_by_period.get(p.id)
            head_direct = head_by_period.get(p.id)
            hr_task = task_hr_by_period.get(p.id)
            head_task = task_head_by_period.get(p.id)
            hr_val = (
                (hr_direct or Decimal("0.00")) + (hr_task or Decimal("0.00"))
                if (hr_direct is not None or hr_task is not None)
                else None
            )
            head_val = (
                (head_direct or Decimal("0.00")) + (head_task or Decimal("0.00"))
                if (head_direct is not None or head_task is not None)
                else None
            )
            is_complete = hr_val is not None and head_val is not None
            total = (hr_val or Decimal("0.00")) + (head_val or Decimal("0.00"))
            history.append(
                {
                    "period_id": str(p.id),
                    "period_name": p.name,
                    "start_date": p.start_date.isoformat(),
                    "end_date": p.end_date.isoformat(),
                    "total_score": float(total),
                    "is_complete": is_complete,
                    "completion_status": "مكتمل" if is_complete else "غير مكتمل",
                }
            )
        return Response(
            {
                "member": {
                    "id": str(member.id),
                    "full_name": member.full_name,
                    "role": member.role,
                    "team_code": member.team.code if member.team else None,
                },
                "history": history,
            }
        )


class HRMonthlyReportViewSet(viewsets.ModelViewSet):
    queryset = HRMonthlyReport.objects.select_related("period", "uploaded_by").all()
    serializer_class = HRMonthlyReportSerializer
    permission_map = {
        "list": "score.hr_report.view",
        "retrieve": "score.hr_report.view",
        "download": "score.hr_report.view",
        "create": "score.hr_report.manage",
        "destroy": "score.hr_report.manage",
    }
    http_method_names = ["get", "post", "delete", "head", "options"]
    filterset_fields = ["period"]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        _ensure_hr_has_assignment(request.user)

    def perform_create(self, serializer):
        report = serializer.save()
        log_action(
            actor=self.request.user,
            action="CREATE",
            model="scoring.HRMonthlyReport",
            object_id=report.pk,
            changes={"file_uploaded": report.original_name or report.title},
            request=self.request,
        )

    def perform_destroy(self, instance):
        log_action(
            actor=self.request.user,
            action="DELETE",
            model="scoring.HRMonthlyReport",
            object_id=instance.pk,
            changes={"deleted": True},
            request=self.request,
        )
        instance.delete()

    @action(detail=True, methods=["get"])
    def download(self, request, pk=None):
        report = self.get_object()
        log_read(
            request.user,
            "scoring.HRMonthlyReport",
            object_id=report.pk,
            detail=f"تحميل تقرير HR الشهري: {report.title}",
            request=request,
        )
        return serve_protected_file(report.file_path, download_name=report.original_name or None)
