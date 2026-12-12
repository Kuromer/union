from datetime import datetime, time, timedelta
from decimal import Decimal, InvalidOperation
import django_filters
from django.conf import settings
from django.db import transaction
from django.db.models import Q, Sum
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView
from apps.accounts.models import HRAssignment, User
from apps.announcements.services import notify
from apps.audit.services import log_action
from common.exceptions import ConflictError
from common.files import serve_protected_file
from common.mixins import AuditedViewSetMixin
from .models import (
    SubmissionReview,
    Task,
    TaskAssignment,
    TaskComment,
    TaskStatusHistory,
    TaskSubmission,
)
from .serializers import (
    TaskAssignActionSerializer,
    TaskAssignmentSerializer,
    TaskCommentSerializer,
    TaskReadSerializer,
    TaskStatusHistorySerializer,
    TaskSubmissionSerializer,
    TaskWriteSerializer,
    SubmissionReturnSerializer,
)


class CommentRateThrottle(UserRateThrottle):
    scope = "comment"


class TaskFilter(django_filters.FilterSet):
    deadline_from = django_filters.IsoDateTimeFilter(field_name="deadline", lookup_expr="gte")
    deadline_to = django_filters.IsoDateTimeFilter(field_name="deadline", lookup_expr="lte")
    assignee = django_filters.UUIDFilter(field_name="assignments__assignee_id")
    status = django_filters.CharFilter(field_name="assignments__status")
    overdue = django_filters.BooleanFilter(method="filter_overdue")

    class Meta:
        model = Task
        fields = ["priority", "team", "event", "is_archived"]

    def filter_overdue(self, queryset, name, value):
        now = timezone.now()
        if value:
            return queryset.filter(is_archived=False, deadline__lt=now).filter(
                Q(assignments__isnull=True)
                | ~Q(assignments__status__in=[TaskAssignment.Status.ACCEPTED, TaskAssignment.Status.SUBMITTED])
            ).distinct()
        return queryset


def _scoped_tasks_queryset(user):
    qs = Task.objects.select_related("team", "event", "created_by").prefetch_related(
        "assignments__assignee", "attachments"
    )
    if user.is_president_level or user.role in {User.Role.VICE_PRESIDENT, User.Role.HEAD_HR}:
        return qs
    if user.role in {User.Role.CONSULTANT, User.Role.HEAD, User.Role.VICE}:
        return qs.filter(team_id=user.team_id) if user.team_id else qs.none()
    if user.role == User.Role.HR_MONITOR:
        monitored_ids = list(
            HRAssignment.objects.filter(hr_user=user, is_active=True).values_list("monitored_team_id", flat=True)
        )
        return qs.filter(team_id__in=monitored_ids)
    if user.role == User.Role.MEMBER:
        if not user.team_id:
            return qs.filter(assignments__assignee=user, is_archived=False).distinct()
        return qs.filter(Q(team_id=user.team_id) | Q(assignments__assignee=user), is_archived=False).distinct()
    return qs.none()


class TaskViewSet(AuditedViewSetMixin, viewsets.ModelViewSet):
    queryset = Task.objects.all()
    permission_map = {
        "list": "task.view",
        "retrieve": "task.view",
        "details": "task.view",
        "mine": "task.view",
        "create": "task.create",
        "update": "task.edit",
        "partial_update": "task.edit",
        "assign": "task.assign",
        "mark_completion": "task.review",
        "score_head": "score.head.write",
        "score_hr": "score.hr.write",
        "archive": "task.archive",
        "destroy": "task.archive",
    }
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]
    filterset_class = TaskFilter
    search_fields = ["title", "description"]
    ordering_fields = ["deadline", "priority", "created_at"]

    def get_queryset(self):
        return _scoped_tasks_queryset(self.request.user)

    def get_serializer_class(self):
        if self.action in {"create", "update", "partial_update"}:
            return TaskWriteSerializer
        return TaskReadSerializer

    def create(self, request, *args, **kwargs):
        data = request.data.copy()
        if not request.user.is_president_level and not data.get("team") and request.user.team_id:
            data["team"] = str(request.user.team_id)
        serializer = TaskWriteSerializer(data=data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        task = serializer.save()
        log_action(actor=request.user, action="CREATE", model="tasks.Task", object_id=task.pk, changes={"title": task.title}, request=request)
        return Response(TaskReadSerializer(task, context={"request": request}).data, status=status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        serializer = TaskWriteSerializer(instance, data=request.data, partial=partial, context={"request": request})
        serializer.is_valid(raise_exception=True)
        task = serializer.save()
        log_action(actor=request.user, action="UPDATE", model="tasks.Task", object_id=task.pk, changes={"title": task.title}, request=request)
        return Response(TaskReadSerializer(task, context={"request": request}).data)

    @action(detail=False, methods=["get"])
    def mine(self, request):
        assigns = TaskAssignment.objects.filter(
            assignee=request.user, task__is_archived=False
        ).select_related("task", "task__team", "assignee")
        return Response(TaskAssignmentSerializer(assigns, many=True).data)

    @action(detail=True, methods=["post"])
    def assign(self, request, pk=None):
        task = self.get_object()
        ser = TaskAssignActionSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        add_ids = ser.validated_data["add"]
        remove_ids = ser.validated_data["remove"]

        with transaction.atomic():
            for uid in add_ids:
                u = User.objects.platform_users().filter(pk=uid).first()
                if not u or not u.is_active or u.is_frozen:
                    return Response({"code": "VALIDATION_ERROR", "detail": "المستخدم غير متاح للإسناد."}, status=status.HTTP_400_BAD_REQUEST)
                if not request.user.is_president_level and u.team_id != task.team_id:
                    return Response({"code": "VALIDATION_ERROR", "detail": "المستخدم ليس من نفس تيم المهمة."}, status=status.HTTP_400_BAD_REQUEST)
                assignment, created = TaskAssignment.objects.get_or_create(
                    task=task, assignee=u, defaults={"created_by": request.user}
                )
                if created:
                    TaskStatusHistory.objects.create(
                        assignment=assignment, from_status="", to_status=TaskAssignment.Status.NEW, changed_by=request.user, created_by=request.user
                    )
                    notify(
                        user=u,
                        notif_type="TASK_ASSIGNED",
                        title=f"مهمة جديدة: {task.title}",
                        body=f"الموعد النهائي: {task.deadline.strftime('%Y-%m-%d %H:%M')}",
                        related_model="tasks.Task",
                        related_id=task.pk,
                    )

            for uid in remove_ids:
                assignment = TaskAssignment.objects.filter(task=task, assignee_id=uid).first()
                if assignment:
                    if assignment.status in {TaskAssignment.Status.SUBMITTED, TaskAssignment.Status.ACCEPTED}:
                        raise ConflictError("لا يمكن إزالة عضو قام بتسليم المهمة بالفعل.")
                    assignment.delete()

        return Response(TaskReadSerializer(task).data)

    @action(detail=True, methods=["post"])
    def archive(self, request, pk=None):
        task = self.get_object()
        task.is_archived = True
        task.save(update_fields=["is_archived", "updated_at"])
        log_action(actor=request.user, action="DELETE", model="tasks.Task", object_id=task.pk, changes={"is_archived": True}, request=request)
        return Response(TaskReadSerializer(task).data)

    @action(detail=True, methods=["get"])
    def details(self, request, pk=None):
        from apps.scoring.models import Criterion, TaskScore
        from apps.scoring.services import ensure_scoring_period_for_date
        from common.permissions import has_perm

        task = self.get_object()
        user = request.user

        # Comments
        comments_qs = task.comments.select_related("author").all()

        # Submissions & status history per assignment
        assignments = list(task.assignments.select_related("assignee").all())
        if user.role == User.Role.MEMBER and not user.is_superuser:
            assignments = [a for a in assignments if a.assignee_id == user.pk]

        submissions_by_assignment = {}
        history_by_assignment = {}
        for a in assignments:
            subs = a.submissions.prefetch_related("reviews__reviewer").all()
            submissions_by_assignment[str(a.id)] = TaskSubmissionSerializer(subs, many=True).data
            if user.role != User.Role.MEMBER or user.is_superuser:
                hist = a.status_history.select_related("changed_by").all()
                history_by_assignment[str(a.id)] = TaskStatusHistorySerializer(hist, many=True).data

        # Scoring permissions & period resolution
        period = ensure_scoring_period_for_date(task.deadline.date())
        monitored_ids = set()
        if user.role == User.Role.HR_MONITOR:
            monitored_ids = set(
                HRAssignment.objects.filter(hr_user=user, is_active=True).values_list("monitored_team_id", flat=True)
            )

        can_mark_completion = has_perm(user, "task.review") and (
            user.is_president_level or task.team_id == user.team_id
        )
        can_rate_head = has_perm(user, "score.head.write") and (
            user.is_president_level
            or user.role == User.Role.HEAD_HR
            or (user.role == User.Role.HR_MONITOR and task.team_id in monitored_ids)
            or (user.role != User.Role.HR_MONITOR and task.team_id == user.team_id)
        )
        can_rate_hr = has_perm(user, "score.hr.write") and (
            user.is_president_level
            or user.role == User.Role.HEAD_HR
            or (user.role == User.Role.HR_MONITOR and task.team_id in monitored_ids)
        )

        # Role-isolated TaskScore rows
        visible_kinds = set()
        if user.is_president_level or user.role == User.Role.HEAD_HR:
            visible_kinds = {Criterion.Kind.HEAD, Criterion.Kind.HR}
        elif user.role in {User.Role.HEAD, User.Role.CONSULTANT} and task.team_id == user.team_id:
            visible_kinds = {Criterion.Kind.HEAD}
        elif user.role == User.Role.HR_MONITOR and task.team_id in monitored_ids:
            visible_kinds = {Criterion.Kind.HR, Criterion.Kind.HEAD}

        task_scores = []
        if visible_kinds:
            ts_qs = TaskScore.objects.filter(task=task, kind__in=visible_kinds).select_related("member", "evaluator")
            if user.role == User.Role.HR_MONITOR:
                ts_qs = ts_qs.filter(member__role=User.Role.MEMBER)
            for ts in ts_qs:
                task_scores.append(
                    {
                        "id": str(ts.id),
                        "member": str(ts.member_id),
                        "member_name": ts.member.full_name,
                        "kind": ts.kind,
                        "deadline_points": float(ts.deadline_points),
                        "quality_points": float(ts.quality_points),
                        "points": float(ts.points),
                        "note": ts.note,
                        "evaluator_name": ts.evaluator.full_name,
                        "updated_at": ts.updated_at.isoformat(),
                    }
                )

        on_time_map = {}
        has_sub_map = {}
        for a in assignments:
            subs = a.submissions.all()
            has_sub_map[a.assignee_id] = bool(subs)
            on_time_map[a.assignee_id] = any(not s.is_late for s in subs)

        evaluable_source = (
            [a.assignee for a in assignments]
            if assignments
            else list(User.objects.platform_users().filter(team_id=task.team_id, is_active=True).order_by("full_name"))
        )
        evaluable_members = [
            {
                "id": str(m.id),
                "full_name": m.full_name,
                "role": m.role,
                "has_submission": has_sub_map.get(m.id, False),
                "submitted_on_time": on_time_map.get(m.id, False),
            }
            for m in evaluable_source
            if m.id != user.pk
            and m.role not in {User.Role.PRESIDENT, User.Role.VICE_PRESIDENT, User.Role.CONSULTANT}
            and (user.role != User.Role.HR_MONITOR or m.role == User.Role.MEMBER)
        ]

        return Response(
            {
                "task": TaskReadSerializer(task, context={"request": request}).data,
                "submissions_by_assignment": submissions_by_assignment,
                "history_by_assignment": history_by_assignment,
                "comments": TaskCommentSerializer(comments_qs, many=True).data,
                "scoring_period": {"id": str(period.id), "name": period.name},
                "task_scores": task_scores,
                "evaluable_members": evaluable_members,
                "can_mark_completion": can_mark_completion,
                "can_rate_head": can_rate_head,
                "can_rate_hr": can_rate_hr,
            }
        )

    @action(detail=True, methods=["post"], url_path="mark-completion")
    def mark_completion(self, request, pk=None):
        task = self.get_object()
        if not request.user.is_president_level and task.team_id != request.user.team_id:
            raise Http404()

        records = request.data.get("records")
        if records is None and request.data.get("assignment_id"):
            records = [request.data]
        if not isinstance(records, list) or not records:
            return Response(
                {"code": "VALIDATION_ERROR", "detail": "يجب تحديد سجل واحد على الأقل."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        allowed_statuses = {
            TaskAssignment.Status.NEW,
            TaskAssignment.Status.IN_PROGRESS,
            TaskAssignment.Status.RETURNED,
            TaskAssignment.Status.ACCEPTED,
        }
        updated_items = []
        with transaction.atomic():
            for rec in records:
                assign_id = rec.get("assignment_id")
                target_status = rec.get("status")
                note = (rec.get("note") or "").strip()
                if target_status not in allowed_statuses:
                    return Response(
                        {"code": "VALIDATION_ERROR", "detail": "حالة التسليم غير صالحة."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                assignment = TaskAssignment.objects.filter(pk=assign_id, task=task).select_related("assignee").first()
                if not assignment:
                    return Response(
                        {"code": "NOT_FOUND", "detail": "أحد الإسنادات غير موجود في هذه المهمة."},
                        status=status.HTTP_404_NOT_FOUND,
                    )
                old_status = assignment.status
                if old_status != target_status:
                    assignment.status = target_status
                    assignment.accepted_at = timezone.now() if target_status == TaskAssignment.Status.ACCEPTED else None
                    assignment.save(update_fields=["status", "accepted_at", "updated_at"])
                    TaskStatusHistory.objects.create(
                        assignment=assignment,
                        from_status=old_status,
                        to_status=target_status,
                        changed_by=request.user,
                        created_by=request.user,
                    )
                    if target_status == TaskAssignment.Status.ACCEPTED:
                        notify(
                            user=assignment.assignee,
                            notif_type="TASK_ACCEPTED",
                            title=f"تم اعتماد إنجازك: {task.title}",
                            body=note or "تم رصد إنجاز المهمة عملياً من قبل القائد.",
                            related_model="tasks.Task",
                            related_id=task.pk,
                        )
                    elif target_status == TaskAssignment.Status.RETURNED:
                        notify(
                            user=assignment.assignee,
                            notif_type="TASK_RETURNED",
                            title=f"تحديث حالة المهمة: {task.title}",
                            body=note or "تم تسجيل عدم اكتمال التسليم حتى الآن.",
                            related_model="tasks.Task",
                            related_id=task.pk,
                        )
                updated_items.append(assignment)

        log_action(
            actor=request.user,
            action="UPDATE",
            model="tasks.TaskAssignment",
            object_id=task.pk,
            changes={"task": task.title, "manual_completion_updated": len(updated_items)},
            request=request,
        )
        return Response(TaskReadSerializer(task, context={"request": request}).data)

    def _save_task_scores(self, request, task, kind: str):
        from apps.scoring.models import Criterion, HRScore, HeadScore, ScoringPeriod, TaskScore
        from apps.scoring.services import ensure_scoring_period_for_date

        user = request.user
        monitored_ids = set()
        if user.role == User.Role.HR_MONITOR:
            monitored_ids = set(
                HRAssignment.objects.filter(hr_user=user, is_active=True).values_list("monitored_team_id", flat=True)
            )
            if not monitored_ids:
                raise PermissionDenied("لم يتم تعيينك لمراقبة أي تيم حالياً ولا يمكنك تسجيل تقييمات.")

        if kind == "HEAD":
            can_head_on_task = (
                user.is_president_level
                or user.role == User.Role.HEAD_HR
                or (user.role == User.Role.HR_MONITOR and task.team_id in monitored_ids)
                or (user.role != User.Role.HR_MONITOR and task.team_id == user.team_id)
            )
            if not can_head_on_task:
                raise Http404()
        if kind == "HR" and user.role == User.Role.HR_MONITOR and task.team_id not in monitored_ids:
            raise Http404()

        period = ensure_scoring_period_for_date(task.deadline.date())
        if period.status == ScoringPeriod.Status.CLOSED and not user.is_president_level:
            raise ConflictError("فترة التقييم لهذا الشهر مغلقة.")

        is_hr_override_head = (
            kind == Criterion.Kind.HEAD
            and (user.is_president_level or user.role in {User.Role.HEAD_HR, User.Role.HR_MONITOR})
        )

        records = request.data.get("records")
        if records is None and request.data.get("member"):
            records = [request.data]
        if not isinstance(records, list) or not records:
            return Response(
                {"code": "VALIDATION_ERROR", "detail": "يجب إدخال تقييم عضو واحد على الأقل."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        saved_rows = []
        with transaction.atomic():
            for rec in records:
                member_id = rec.get("member")
                note = (rec.get("note") or "").strip()
                member = User.objects.platform_users().filter(pk=member_id, is_active=True).first()
                if not member:
                    return Response({"code": "NOT_FOUND", "detail": "العضو غير موجود."}, status=status.HTTP_404_NOT_FOUND)
                if member.pk == user.pk:
                    return Response({"code": "VALIDATION_ERROR", "detail": "لا يمكنك تقييم نفسك."}, status=status.HTTP_400_BAD_REQUEST)
                if member.role in {User.Role.PRESIDENT, User.Role.VICE_PRESIDENT, User.Role.CONSULTANT}:
                    return Response(
                        {"code": "VALIDATION_ERROR", "detail": "الاستشاري والقيادات العليا غير خاضعين لهذا التقييم."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                if user.role == User.Role.HR_MONITOR and member.role != User.Role.MEMBER:
                    return Response(
                        {"code": "VALIDATION_ERROR", "detail": "مراقب HR يمكنه تقييم الأعضاء (Member) فقط ولا يمكنه تقييم القيادات."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                if member.team_id != task.team_id and not task.assignments.filter(assignee=member).exists():
                    return Response(
                        {"code": "VALIDATION_ERROR", "detail": "العضو غير تابع لتيم هذه المهمة."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                dl_pts = Decimal("0.00")
                ql_pts = Decimal("0.00")
                if kind == Criterion.Kind.HR:
                    has_split = "deadline_points" in rec or "quality_points" in rec
                    if has_split:
                        try:
                            dl_pts = Decimal(str(rec.get("deadline_points", 0) or 0))
                            ql_pts = Decimal(str(rec.get("quality_points", 0) or 0))
                        except (InvalidOperation, TypeError):
                            return Response({"code": "VALIDATION_ERROR", "detail": "قيمة النقاط غير صالحة."}, status=status.HTTP_400_BAD_REQUEST)
                        max_dl_task = Decimal(str(settings.HR_TASK_DEADLINE_PER_TASK))
                        max_ql_task = Decimal(str(settings.HR_TASK_QUALITY_PER_TASK))
                        if dl_pts < Decimal("0") or dl_pts > max_dl_task:
                            return Response(
                                {"code": "VALIDATION_ERROR", "detail": f"درجة التسليم قبل الديدلاين للمهمة بين 0 و {max_dl_task}."},
                                status=status.HTTP_400_BAD_REQUEST,
                            )
                        if ql_pts < Decimal("0") or ql_pts > max_ql_task:
                            return Response(
                                {"code": "VALIDATION_ERROR", "detail": f"درجة جودة المهمة بين 0 و {max_ql_task}."},
                                status=status.HTTP_400_BAD_REQUEST,
                            )
                        other_agg = (
                            TaskScore.objects.filter(period=period, member=member, kind=kind)
                            .exclude(task=task)
                            .aggregate(dl=Sum("deadline_points"), ql=Sum("quality_points"), tot=Sum("points"))
                        )
                        other_dl = other_agg["dl"] or Decimal("0.00")
                        other_ql = other_agg["ql"] or Decimal("0.00")
                        if other_dl + dl_pts > Decimal(str(settings.HR_TASK_DEADLINE_MAX_TOTAL)):
                            rem_dl = max(Decimal("0.00"), Decimal(str(settings.HR_TASK_DEADLINE_MAX_TOTAL)) - other_dl)
                            return Response(
                                {
                                    "code": "VALIDATION_ERROR",
                                    "detail": f"إجمالي درجات الديدلاين الشهرية للعضو {member.full_name} لا يتجاوز {settings.HR_TASK_DEADLINE_MAX_TOTAL} (المتاح: {rem_dl}).",
                                },
                                status=status.HTTP_400_BAD_REQUEST,
                            )
                        if other_ql + ql_pts > Decimal(str(settings.HR_TASK_QUALITY_MAX_TOTAL)):
                            rem_ql = max(Decimal("0.00"), Decimal(str(settings.HR_TASK_QUALITY_MAX_TOTAL)) - other_ql)
                            return Response(
                                {
                                    "code": "VALIDATION_ERROR",
                                    "detail": f"إجمالي درجات جودة المهام الشهرية للعضو {member.full_name} لا يتجاوز {settings.HR_TASK_QUALITY_MAX_TOTAL} (المتاح: {rem_ql}).",
                                },
                                status=status.HTTP_400_BAD_REQUEST,
                            )
                        pts = dl_pts + ql_pts
                    else:
                        try:
                            pts = Decimal(str(rec.get("points")))
                        except (InvalidOperation, TypeError):
                            return Response({"code": "VALIDATION_ERROR", "detail": "قيمة النقاط غير صالحة."}, status=status.HTTP_400_BAD_REQUEST)
                        max_task_hr = Decimal(str(settings.HR_TASK_DEADLINE_PER_TASK + settings.HR_TASK_QUALITY_PER_TASK))
                        if pts < Decimal("0") or pts > max_task_hr:
                            return Response(
                                {"code": "VALIDATION_ERROR", "detail": f"نقاط الـ HR للمهمة بين 0 و {max_task_hr} (5 ديدلاين + 5 جودة)."},
                                status=status.HTTP_400_BAD_REQUEST,
                            )
                        dl_pts = min(Decimal(str(settings.HR_TASK_DEADLINE_PER_TASK)), pts)
                        ql_pts = pts - dl_pts
                        other_tot = (
                            TaskScore.objects.filter(period=period, member=member, kind=kind)
                            .exclude(task=task)
                            .aggregate(s=Sum("points"))["s"]
                            or Decimal("0.00")
                        )
                        max_hr_tasks = Decimal(str(settings.HR_TASK_DEADLINE_MAX_TOTAL + settings.HR_TASK_QUALITY_MAX_TOTAL))
                        if other_tot + pts > max_hr_tasks:
                            rem = max(Decimal("0.00"), max_hr_tasks - other_tot)
                            return Response(
                                {"code": "VALIDATION_ERROR", "detail": f"إجمالي نقاط مهام الـ HR الشهرية لا يتجاوز {max_hr_tasks} (المتاح: {rem})."},
                                status=status.HTTP_400_BAD_REQUEST,
                            )
                else:
                    try:
                        pts = Decimal(str(rec.get("points")))
                    except (InvalidOperation, TypeError):
                        return Response({"code": "VALIDATION_ERROR", "detail": "قيمة النقاط غير صالحة."}, status=status.HTTP_400_BAD_REQUEST)
                    max_head = Decimal(str(settings.HEAD_SCORE_MAX_TOTAL))
                    if pts < Decimal("0"):
                        return Response(
                            {"code": "VALIDATION_ERROR", "detail": "النقاط لا يمكن أن تكون سالبة."},
                            status=status.HTTP_400_BAD_REQUEST,
                        )
                    if not is_hr_override_head:
                        if pts > max_head:
                            return Response(
                                {"code": "VALIDATION_ERROR", "detail": f"نقاط المهمة للهيد يجب أن تكون بين 0 و {max_head}."},
                                status=status.HTTP_400_BAD_REQUEST,
                            )
                        direct_total = (
                            HeadScore.objects.filter(period=period, member=member).values_list("total", flat=True).first()
                            or Decimal("0.00")
                        )
                        other_tasks_total = (
                            TaskScore.objects.filter(period=period, member=member, kind=kind)
                            .exclude(task=task)
                            .aggregate(s=Sum("points"))["s"]
                            or Decimal("0.00")
                        )
                        if direct_total + other_tasks_total + pts > max_head:
                            remaining = max(Decimal("0.00"), max_head - direct_total - other_tasks_total)
                            return Response(
                                {
                                    "code": "VALIDATION_ERROR",
                                    "detail": (
                                        f"إجمالي تقييم الهيد الشهري للعضو {member.full_name} لا يتجاوز "
                                        f"{max_head} درجة (المتاح حالياً: {remaining})."
                                    ),
                                },
                                status=status.HTTP_400_BAD_REQUEST,
                            )

                ts_obj, _ = TaskScore.objects.update_or_create(
                    task=task,
                    member=member,
                    kind=kind,
                    defaults={
                        "period": period,
                        "evaluator": user,
                        "deadline_points": dl_pts,
                        "quality_points": ql_pts,
                        "points": pts,
                        "note": note,
                        "created_by": user,
                    },
                )
                saved_rows.append(
                    {
                        "id": str(ts_obj.id),
                        "member": str(ts_obj.member_id),
                        "member_name": member.full_name,
                        "kind": ts_obj.kind,
                        "deadline_points": float(ts_obj.deadline_points),
                        "quality_points": float(ts_obj.quality_points),
                        "points": float(ts_obj.points),
                        "note": ts_obj.note,
                        "evaluator_name": user.full_name,
                    }
                )

        log_action(
            actor=user,
            action="UPDATE",
            model=f"scoring.TaskScore.{kind}",
            object_id=task.pk,
            changes={"task": task.title, "kind": kind, "count": len(saved_rows)},
            request=request,
        )
        return Response({"period": period.name, "results": saved_rows})

    @action(detail=True, methods=["post"], url_path="score-head")
    def score_head(self, request, pk=None):
        task = self.get_object()
        return self._save_task_scores(request, task, "HEAD")

    @action(detail=True, methods=["post"], url_path="score-hr")
    def score_hr(self, request, pk=None):
        task = self.get_object()
        return self._save_task_scores(request, task, "HR")


def _get_scoped_assignment(user, assignment_id):
    assignment = get_object_or_404(
        TaskAssignment.objects.select_related("task", "task__team", "assignee"), pk=assignment_id
    )
    if not _scoped_tasks_queryset(user).filter(pk=assignment.task_id).exists():
        raise Http404()
    return assignment


class AssignmentStartView(APIView):
    required_permission = "task.submit"

    def post(self, request, assignment_id):
        assignment = _get_scoped_assignment(request.user, assignment_id)
        if assignment.assignee_id != request.user.pk:
            raise Http404()
        if assignment.status != TaskAssignment.Status.NEW:
            raise ConflictError("يمكن بدء المهمة وهي في حالة جديدة فقط.")
        old_status = assignment.status
        assignment.status = TaskAssignment.Status.IN_PROGRESS
        assignment.save(update_fields=["status", "updated_at"])
        TaskStatusHistory.objects.create(
            assignment=assignment,
            from_status=old_status,
            to_status=TaskAssignment.Status.IN_PROGRESS,
            changed_by=request.user,
            created_by=request.user,
        )
        log_action(
            actor=request.user,
            action="UPDATE",
            model="tasks.Task",
            object_id=assignment.task_id,
            changes={"detail": f"بدء تنفيذ المهمة: {assignment.task.title}"},
            request=request,
        )
        return Response(TaskAssignmentSerializer(assignment).data)


class AssignmentSubmitView(APIView):
    required_permission = "task.submit"

    def post(self, request, assignment_id):
        assignment = _get_scoped_assignment(request.user, assignment_id)
        if assignment.assignee_id != request.user.pk:
            raise Http404()
        if assignment.status not in {TaskAssignment.Status.IN_PROGRESS, TaskAssignment.Status.RETURNED}:
            raise ConflictError("لا يمكن تسليم المهمة في حالتها الحالية.")

        with transaction.atomic():
            ser = TaskSubmissionSerializer(
                data=request.data, context={"request": request, "assignment": assignment}
            )
            ser.is_valid(raise_exception=True)
            submission = ser.save()
            old_status = assignment.status
            assignment.status = TaskAssignment.Status.SUBMITTED
            assignment.save(update_fields=["status", "updated_at"])
            TaskStatusHistory.objects.create(
                assignment=assignment,
                from_status=old_status,
                to_status=TaskAssignment.Status.SUBMITTED,
                changed_by=request.user,
                created_by=request.user,
            )

        leaders = User.objects.filter(
            team_id=assignment.task.team_id,
            role__in=[User.Role.HEAD, User.Role.CONSULTANT],
            is_active=True,
        )
        for leader in leaders:
            notify(
                user=leader,
                notif_type="TASK_SUBMITTED",
                title=f"تسليم جديد: {assignment.task.title}",
                body=f"سلم {request.user.full_name} النسخة رقم {submission.version}.",
                related_model="tasks.Task",
                related_id=assignment.task_id,
            )
        log_action(
            actor=request.user,
            action="UPDATE",
            model="tasks.Task",
            object_id=assignment.task_id,
            changes={"detail": f"تسليم المهمة: {assignment.task.title} (نسخة {submission.version})"},
            request=request,
        )
        return Response(TaskSubmissionSerializer(submission).data, status=status.HTTP_201_CREATED)


class AssignmentSubmissionsListView(APIView):
    required_permission = "task.view"

    def get(self, request, assignment_id):
        assignment = _get_scoped_assignment(request.user, assignment_id)
        subs = assignment.submissions.prefetch_related("reviews__reviewer").all()
        return Response(TaskSubmissionSerializer(subs, many=True).data)


class AssignmentHistoryView(APIView):
    required_permission = "task.view"

    def get(self, request, assignment_id):
        assignment = _get_scoped_assignment(request.user, assignment_id)
        if request.user.role == User.Role.MEMBER and not request.user.is_superuser:
            raise PermissionDenied("غير مسموح بعرض سجل الحالات.")
        history = assignment.status_history.select_related("changed_by").all()
        return Response(TaskStatusHistorySerializer(history, many=True).data)


class SubmissionDownloadView(APIView):
    required_permission = "task.view"

    def get(self, request, submission_id):
        submission = get_object_or_404(
            TaskSubmission.objects.select_related("assignment__task"), pk=submission_id
        )
        if not _scoped_tasks_queryset(request.user).filter(pk=submission.assignment.task_id).exists():
            raise Http404()
        if not submission.file_path:
            raise Http404("لا يوجد ملف مرفق.")
        return serve_protected_file(submission.file_path, download_name=submission.original_name or None)


class SubmissionAcceptView(APIView):
    required_permission = "task.review"

    def post(self, request, submission_id):
        submission = get_object_or_404(
            TaskSubmission.objects.select_related("assignment__task", "assignment__assignee"),
            pk=submission_id,
        )
        assignment = submission.assignment
        if not request.user.is_president_level and assignment.task.team_id != request.user.team_id:
            raise Http404()
        if assignment.status != TaskAssignment.Status.SUBMITTED:
            raise ConflictError("لا يمكن قبول مهمة ليست في حالة تم التسليم.")

        with transaction.atomic():
            SubmissionReview.objects.create(
                submission=submission,
                reviewer=request.user,
                decision=SubmissionReview.Decision.ACCEPTED,
                notes=request.data.get("notes", ""),
                created_by=request.user,
            )
            old_status = assignment.status
            assignment.status = TaskAssignment.Status.ACCEPTED
            assignment.accepted_at = timezone.now()
            assignment.save(update_fields=["status", "accepted_at", "updated_at"])
            TaskStatusHistory.objects.create(
                assignment=assignment,
                from_status=old_status,
                to_status=TaskAssignment.Status.ACCEPTED,
                changed_by=request.user,
                created_by=request.user,
            )

        notify(
            user=assignment.assignee,
            notif_type="TASK_ACCEPTED",
            title=f"تم قبول تسليمك: {assignment.task.title}",
            body="أحسنت! تم قبول التسليم بنجاح.",
            related_model="tasks.Task",
            related_id=assignment.task_id,
        )
        log_action(
            actor=request.user,
            action="APPROVE",
            model="tasks.Task",
            object_id=assignment.task_id,
            changes={"detail": f"اعتماد تسليم {assignment.assignee.full_name} للمهمة: {assignment.task.title}"},
            request=request,
        )
        return Response(TaskAssignmentSerializer(assignment).data)


class SubmissionReturnView(APIView):
    required_permission = "task.review"

    def post(self, request, submission_id):
        submission = get_object_or_404(
            TaskSubmission.objects.select_related("assignment__task", "assignment__assignee"),
            pk=submission_id,
        )
        assignment = submission.assignment
        if not request.user.is_president_level and assignment.task.team_id != request.user.team_id:
            raise Http404()
        if assignment.status != TaskAssignment.Status.SUBMITTED:
            raise ConflictError("لا يمكن إرجاع مهمة ليست في حالة تم التسليم.")

        ser = SubmissionReturnSerializer(data=request.data)
        ser.is_valid(raise_exception=True)

        with transaction.atomic():
            SubmissionReview.objects.create(
                submission=submission,
                reviewer=request.user,
                decision=SubmissionReview.Decision.RETURNED,
                notes=ser.validated_data["notes"],
                created_by=request.user,
            )
            old_status = assignment.status
            assignment.status = TaskAssignment.Status.RETURNED
            assignment.save(update_fields=["status", "updated_at"])
            TaskStatusHistory.objects.create(
                assignment=assignment,
                from_status=old_status,
                to_status=TaskAssignment.Status.RETURNED,
                changed_by=request.user,
                created_by=request.user,
            )

        notify(
            user=assignment.assignee,
            notif_type="TASK_RETURNED",
            title=f"تم إرجاع المهمة: {assignment.task.title}",
            body=f"ملاحظات المراجع: {ser.validated_data['notes']}",
            related_model="tasks.Task",
            related_id=assignment.task_id,
        )
        log_action(
            actor=request.user,
            action="REJECT",
            model="tasks.Task",
            object_id=assignment.task_id,
            changes={"detail": f"إرجاع تسليم {assignment.assignee.full_name}: {ser.validated_data['notes']}"},
            request=request,
        )
        return Response(TaskAssignmentSerializer(assignment).data)


class TaskCommentsView(APIView):
    permission_map = {
        "GET": "task.view",
        "POST": "task.comment",
    }

    def get_throttles(self):
        if self.request.method == "POST":
            return [CommentRateThrottle()]
        return super().get_throttles()

    def get(self, request, task_id):
        task = get_object_or_404(_scoped_tasks_queryset(request.user), pk=task_id)
        comments = task.comments.select_related("author").all()
        return Response(TaskCommentSerializer(comments, many=True).data)

    def post(self, request, task_id):
        task = get_object_or_404(_scoped_tasks_queryset(request.user), pk=task_id)
        ser = TaskCommentSerializer(data=request.data, context={"request": request, "task": task})
        ser.is_valid(raise_exception=True)
        comment = ser.save(task=task, author=request.user, created_by=request.user)

        participants = set(User.objects.filter(pk__in=task.assignments.values_list("assignee_id", flat=True)))
        if task.created_by:
            participants.add(task.created_by)
        participants.discard(request.user)
        for p in participants:
            notify(
                user=p,
                notif_type="TASK_COMMENT",
                title=f"تعليق جديد على: {task.title}",
                body=f"{request.user.full_name}: {comment.body[:120]}",
                related_model="tasks.Task",
                related_id=task.pk,
            )
        log_action(
            actor=request.user,
            action="CREATE",
            model="tasks.Task",
            object_id=task.pk,
            changes={"detail": f"تعليق على {task.title}: {comment.body[:80]}"},
            request=request,
        )
        return Response(TaskCommentSerializer(comment).data, status=status.HTTP_201_CREATED)


class CommentDetailView(APIView):
    required_permission = "task.comment"

    def patch(self, request, comment_id):
        comment = get_object_or_404(TaskComment.objects.select_related("task"), pk=comment_id)
        if not _scoped_tasks_queryset(request.user).filter(pk=comment.task_id).exists():
            raise Http404()
        if comment.author_id != request.user.pk:
            raise PermissionDenied("يمكنك تعديل تعليقاتك فقط.")
        if comment.is_deleted:
            raise ConflictError("لا يمكن تعديل تعليق محذوف.")
        if timezone.now() - comment.created_at > timedelta(minutes=15):
            raise PermissionDenied("انتهت مهلة التعديل (15 دقيقة).")
        ser = TaskCommentSerializer(comment, data=request.data, partial=True, context={"request": request, "task": comment.task})
        ser.is_valid(raise_exception=True)
        ser.save(edited_at=timezone.now())
        return Response(ser.data)

    def delete(self, request, comment_id):
        comment = get_object_or_404(TaskComment.objects.select_related("task"), pk=comment_id)
        if not _scoped_tasks_queryset(request.user).filter(pk=comment.task_id).exists():
            raise Http404()
        can_moderate = request.user.is_president_level or (
            request.user.role in {User.Role.HEAD, User.Role.CONSULTANT}
            and comment.task.team_id == request.user.team_id
        )
        if comment.author_id != request.user.pk and not can_moderate:
            raise PermissionDenied("غير مسموح بحذف هذا التعليق.")
        comment.is_deleted = True
        comment.save(update_fields=["is_deleted", "updated_at"])
        return Response(status=status.HTTP_204_NO_CONTENT)


class CalendarView(APIView):
    required_permission = "task.view"

    def get(self, request):
        from apps.events.models import Event
        from apps.meetings.models import Meeting

        user = request.user
        from_str = request.query_params.get("from")
        to_str = request.query_params.get("to")
        today = timezone.localdate()
        try:
            start_date = datetime.strptime(from_str, "%Y-%m-%d").date() if from_str else today.replace(day=1)
            end_date = datetime.strptime(to_str, "%Y-%m-%d").date() if to_str else (start_date + timedelta(days=30))
        except ValueError:
            return Response({"code": "VALIDATION_ERROR", "detail": "صيغة التاريخ يجب أن تكون YYYY-MM-DD."}, status=status.HTTP_400_BAD_REQUEST)

        if end_date < start_date or (end_date - start_date).days > 92:
            return Response({"code": "VALIDATION_ERROR", "detail": "فترة التقويم يجب ألا تتجاوز 92 يوماً."}, status=status.HTTP_400_BAD_REQUEST)

        requested_team = request.query_params.get("team")
        allowed_team_ids = None
        if user.is_president_level or user.role in {User.Role.VICE_PRESIDENT, User.Role.HEAD_HR}:
            if requested_team:
                allowed_team_ids = [requested_team]
        elif user.role == User.Role.HR_MONITOR:
            monitored = [
                str(tid)
                for tid in HRAssignment.objects.filter(hr_user=user, is_active=True).values_list("monitored_team_id", flat=True)
            ]
            if requested_team and requested_team not in monitored:
                return Response({"results": []})
            allowed_team_ids = [requested_team] if requested_team else monitored
        else:
            if requested_team and str(user.team_id) != requested_team:
                return Response({"results": []})
            allowed_team_ids = [str(user.team_id)] if user.team_id else []

        types_param = request.query_params.get("types", "task,event,meeting")
        wanted_types = {t.strip().lower() for t in types_param.split(",") if t.strip()}

        start_dt = timezone.make_aware(datetime.combine(start_date, time.min))
        end_dt = timezone.make_aware(datetime.combine(end_date, time.max))

        items = []

        if "task" in wanted_types:
            t_qs = Task.objects.filter(is_archived=False, deadline__gte=start_dt, deadline__lte=end_dt).select_related("team")
            if allowed_team_ids is not None:
                t_qs = t_qs.filter(team_id__in=allowed_team_ids)
            for t in t_qs:
                items.append(
                    {
                        "id": str(t.id),
                        "type": "task",
                        "title": t.title,
                        "start": t.deadline.isoformat(),
                        "end": t.deadline.isoformat(),
                        "teams": [{"id": str(t.team_id), "code": t.team.code, "name": t.team.name}],
                        "scope_label": f"تيم {t.team.code}",
                        "status": t.overall_status,
                        "is_overdue": t.is_overdue,
                        "ref": f"/tasks/{t.id}",
                    }
                )

        if "event" in wanted_types:
            e_qs = Event.objects.filter(start_datetime__lte=end_dt, end_datetime__gte=start_dt).prefetch_related("responsible_teams")
            if allowed_team_ids is not None:
                e_qs = e_qs.filter(Q(responsible_teams__id__in=allowed_team_ids) | Q(responsible_teams__isnull=True)).distinct()
            for ev in e_qs:
                ev_teams = [{"id": str(tm.id), "code": tm.code, "name": tm.name} for tm in ev.responsible_teams.all()]
                scope_lbl = "، ".join(f"تيم {tm['code']}" for tm in ev_teams) if ev_teams else "الاتحاد بالكامل"
                items.append(
                    {
                        "id": str(ev.id),
                        "type": "event",
                        "title": ev.title,
                        "start": ev.start_datetime.isoformat(),
                        "end": ev.end_datetime.isoformat(),
                        "teams": ev_teams,
                        "scope_label": scope_lbl,
                        "location": ev.location,
                        "status": ev.status,
                        "is_overdue": False,
                        "ref": f"/events/{ev.id}",
                    }
                )

        if "meeting" in wanted_types:
            m_qs = Meeting.objects.filter(date__gte=start_date, date__lte=end_date).select_related("team")
            if allowed_team_ids is not None:
                m_qs = m_qs.filter(Q(team_id__in=allowed_team_ids) | Q(type=Meeting.Type.GENERAL))
            for m in m_qs:
                m_start = timezone.make_aware(datetime.combine(m.date, m.start_time))
                m_end = timezone.make_aware(datetime.combine(m.date, m.end_time)) if m.end_time else m_start
                if m.team_id:
                    scope_lbl = f"تيم {m.team.code}"
                elif m.type == Meeting.Type.EXEC:
                    scope_lbl = "قيادات الاتحاد"
                else:
                    scope_lbl = "الاتحاد بالكامل"
                items.append(
                    {
                        "id": str(m.id),
                        "type": "meeting",
                        "title": m.title,
                        "start": m_start.isoformat(),
                        "end": m_end.isoformat(),
                        "teams": [{"id": str(m.team_id), "code": m.team.code, "name": m.team.name}] if m.team_id else [],
                        "scope_label": scope_lbl,
                        "location": m.location,
                        "status": m.status,
                        "is_overdue": False,
                        "ref": f"/meetings/{m.id}",
                    }
                )

        items.sort(key=lambda x: x["start"])
        return Response({"from": start_date.isoformat(), "to": end_date.isoformat(), "results": items})
