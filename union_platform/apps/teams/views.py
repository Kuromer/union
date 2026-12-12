from django.db.models import Count
from django.http import Http404
from django.utils import timezone
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from apps.accounts.models import HRAssignment, User
from common.mixins import AuditedViewSetMixin
from .models import Team
from .serializers import TeamSerializer


class TeamViewSet(AuditedViewSetMixin, viewsets.ModelViewSet):
    queryset = Team.objects.all()
    serializer_class = TeamSerializer
    permission_map = {
        "list": "team.view",
        "retrieve": "team.view",
        "details": "team.view",
        "roster": "team.view",
        "assign_member": "user.edit",
        "create": "team.manage",
        "update": "team.manage",
        "partial_update": "team.manage",
        "destroy": "team.manage",
    }
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]
    filterset_fields = ["is_active", "code"]
    search_fields = ["name", "code"]
    ordering_fields = ["code", "name", "created_at"]

    def get_queryset(self):
        qs = super().get_queryset()
        user = getattr(self.request, "user", None)
        if not user or not getattr(user, "is_authenticated", False):
            return qs.none()
        if getattr(user, "is_superuser", False) or getattr(user, "is_president_level", False):
            if self.request.query_params.get("include_inactive") == "true":
                return qs
            return qs.filter(is_active=True)
        if getattr(user, "role", None) in {User.Role.VICE_PRESIDENT, User.Role.HEAD_HR}:
            return qs.filter(is_active=True)
        if getattr(user, "role", None) == User.Role.HR_MONITOR:
            monitored_ids = list(
                HRAssignment.objects.filter(hr_user=user, is_active=True).values_list(
                    "monitored_team_id", flat=True
                )
            )
            return qs.filter(is_active=True, pk__in=monitored_ids)
        if getattr(user, "team_id", None):
            return qs.filter(is_active=True, pk=user.team_id)
        return qs.none()

    @action(detail=True, methods=["get"])
    def roster(self, request, pk=None):
        """
        Safe team roster view (names and roles only; zero personal profile/phone/email/courses).
        Members may inspect only their own team's roster.
        """
        from apps.accounts.serializers import UserMemberSerializer

        team = self.get_object()
        if request.user.role == User.Role.MEMBER and not request.user.is_superuser and team.id != request.user.team_id:
            raise Http404()
        members_qs = User.objects.platform_users().filter(team=team, is_active=True).select_related("team").order_by("role", "full_name")
        return Response(
            {
                "team": TeamSerializer(team).data,
                "members": UserMemberSerializer(members_qs, many=True).data,
            }
        )

    @action(detail=True, methods=["post"], url_path="assign-member")
    def assign_member(self, request, pk=None):
        """
        Assign an existing platform user to this team with a chosen role.
        Completely strips all permissions, groups, HR assignments, and unstarted tasks
        bound to their previous role/team so they hold ONLY the new role's access.
        - PRESIDENT: executes immediately.
        - HEAD_HR: submits ChangeRequest for President approval (cannot touch CONSULTANT/PRESIDENT/VICE_PRESIDENT).
        - CONSULTANT: executes within own team for non-privileged roles.
        """
        from django.db import transaction
        from rest_framework import status
        from apps.audit.models import ChangeRequest
        from apps.audit.serializers import ChangeRequestSerializer
        from apps.audit.services import log_action, submit_change_request
        from apps.tasks.models import TaskAssignment

        team = self.get_object()
        actor = request.user
        if not actor.is_president_level and actor.role not in {User.Role.HEAD_HR, User.Role.CONSULTANT}:
            raise PermissionDenied("نقل الأعضاء وتغيير أدوارهم متاح لرئيس الاتحاد أو الاستشاري (داخل تيمه) أو Head HR بموافقة الرئيس.")

        user_id = request.data.get("user_id")
        new_role = request.data.get("role")

        if not user_id or not new_role:
            return Response(
                {"code": "VALIDATION_ERROR", "detail": "يجب تحديد المستخدم والدور الجديد."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        allowed_team_roles = {
            User.Role.MEMBER,
            User.Role.VICE,
            User.Role.CONSULTANT,
            User.Role.HEAD,
            User.Role.HR_MONITOR,
            User.Role.HEAD_HR,
        }
        if new_role not in allowed_team_roles:
            return Response(
                {"code": "VALIDATION_ERROR", "detail": "الدور المختار غير صالح داخل التيم."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        target = User.objects.platform_users().filter(pk=user_id).select_related("team").first()
        if not target:
            return Response({"code": "NOT_FOUND", "detail": "المستخدم غير موجود."}, status=status.HTTP_404_NOT_FOUND)
        if target.pk == actor.pk or target.role == User.Role.PRESIDENT:
            return Response(
                {"code": "VALIDATION_ERROR", "detail": "لا يمكن نقل رئيس الاتحاد أو تغيير صلاحيات حسابك من هنا."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if actor.role == User.Role.HEAD_HR:
            if target.role in {User.Role.CONSULTANT, User.Role.VICE_PRESIDENT} or new_role == User.Role.CONSULTANT:
                raise PermissionDenied("هيد الـ HR لا يمتلك صلاحية على الاستشاريين أو نائب الرئيس.")
            cr = submit_change_request(
                actor=actor,
                action=ChangeRequest.Action.UPDATE,
                target_model="accounts.User",
                target_object_id=target.pk,
                payload={"operation": "assign_team", "team": str(team.id), "role": new_role},
                base_updated_at=target.updated_at,
                reason=(request.data.get("reason") or "").strip(),
            )
            return Response(
                {
                    "pending_approval": True,
                    "detail": "تم إرسال طلب النقل وتغيير الدور إلى رئيس الاتحاد للموافقة قبل التنفيذ.",
                    "change_request": ChangeRequestSerializer(cr).data,
                },
                status=status.HTTP_202_ACCEPTED,
            )

        if actor.role == User.Role.CONSULTANT:
            if team.id != actor.team_id or target.team_id != actor.team_id:
                raise PermissionDenied("الاستشاري يمتلك صلاحية التعديل داخل تيمه فقط.")
            if target.role in {User.Role.CONSULTANT, User.Role.VICE_PRESIDENT, User.Role.HEAD_HR} or new_role in {
                User.Role.CONSULTANT,
                User.Role.HEAD_HR,
            }:
                raise PermissionDenied("غير مسموح بتعديل هذا الدور.")

        with transaction.atomic():
            old_role = target.role
            old_team_id = target.team_id
            old_team_code = target.team.code if target.team else None

            # Strip all bindings from previous role and old team
            target.groups.clear()
            target.user_permissions.clear()
            HRAssignment.objects.filter(hr_user=target).delete()
            if old_team_id and old_team_id != team.id:
                TaskAssignment.objects.filter(
                    assignee=target,
                    task__team_id=old_team_id,
                    status=TaskAssignment.Status.NEW,
                ).delete()

            target.role = new_role
            target.team = team
            target.save(update_fields=["role", "team", "updated_at"])

            log_action(
                actor=request.user,
                action="UPDATE",
                model="accounts.User",
                object_id=target.pk,
                changes={
                    "role": {"old": old_role, "new": new_role},
                    "team": {"old": old_team_code, "new": team.code},
                    "stripped_old_role_bindings": True,
                },
                request=request,
            )

        return Response(
            {
                "id": str(target.id),
                "full_name": target.full_name,
                "role": target.role,
                "role_display": target.get_role_display(),
                "team": str(team.id),
                "team_code": team.code,
            }
        )

    @action(detail=True, methods=["get"])
    def details(self, request, pk=None):
        from apps.attendance.models import AttendanceRecord
        from apps.attendance.services import get_unexcused_counts_map
        from apps.events.models import Event
        from apps.meetings.models import Meeting
        from apps.scoring.models import ScoringPeriod
        from apps.scoring.services import ensure_current_scoring_period
        from apps.scoring.views import _compute_period_totals
        from apps.tasks.models import Task, TaskAssignment

        team = self.get_object()
        user = request.user

        # Scope check for non-global roles
        if user.role == User.Role.MEMBER and not user.is_superuser:
            raise PermissionDenied("تفاصيل التيم المتقدمة غير متاحة لهذا الدور.")
        if user.role in {User.Role.HEAD, User.Role.CONSULTANT, User.Role.VICE} and user.team_id != team.id:
            raise Http404()
        if user.role == User.Role.HR_MONITOR:
            is_monitored = HRAssignment.objects.filter(
                hr_user=user, monitored_team=team, is_active=True
            ).exists()
            if not is_monitored:
                raise Http404()

        can_view_private = user.is_president_level or user.role in {
            User.Role.VICE_PRESIDENT,
            User.Role.HEAD,
            User.Role.VICE,
        }
        members_qs = list(User.objects.platform_users().filter(team=team).order_by("role", "full_name"))
        open_map = dict(
            TaskAssignment.objects.filter(assignee__team=team, task__is_archived=False)
            .exclude(status=TaskAssignment.Status.ACCEPTED)
            .values_list("assignee_id")
            .annotate(c=Count("id"))
        )
        unexcused_map = get_unexcused_counts_map(members_qs)
        members_data = []
        for m in members_qs:
            open_tasks = open_map.get(m.id, 0)
            member_item = {
                "id": str(m.id),
                "full_name": m.full_name,
                "role": m.role,
                "role_display": m.get_role_display(),
                "is_active": m.is_active,
                "is_frozen": m.is_frozen,
                "frozen_reason": m.frozen_reason if (user.is_president_level or user.role == User.Role.VICE_PRESIDENT) else "",
                "open_tasks_count": open_tasks,
                "unexcused_absences": unexcused_map.get(m.pk, 0),
            }
            if can_view_private:
                member_item.update(
                    {
                        "username": m.username,
                        "email": m.email,
                        "phone": m.phone,
                        "enrolled_courses": m.enrolled_courses,
                    }
                )
            elif user.role == User.Role.HEAD_HR:
                member_item["phone"] = m.phone
            members_data.append(member_item)

        hr_assignment = HRAssignment.objects.filter(
            monitored_team=team, is_active=True
        ).select_related("hr_user").first()

        tasks_qs = Task.objects.filter(team=team, is_archived=False).prefetch_related("assignments__assignee")[:30]
        tasks_data = [
            {
                "id": str(t.id),
                "title": t.title,
                "priority": t.priority,
                "deadline": t.deadline.isoformat(),
                "overall_status": t.overall_status,
                "is_overdue": t.is_overdue,
                "assignees": [a.assignee.full_name for a in t.assignments.all()],
            }
            for t in tasks_qs
        ]

        meetings_qs = Meeting.objects.filter(team=team).select_related("minutes").order_by("-date")[:20]
        meetings_data = [
            {
                "id": str(m.id),
                "title": m.title,
                "date": m.date.isoformat(),
                "start_time": str(m.start_time),
                "status": m.status,
                "has_minutes": hasattr(m, "minutes"),
                "minutes_status": m.minutes.status if hasattr(m, "minutes") else None,
            }
            for m in meetings_qs
        ]

        events_qs = Event.objects.filter(responsible_teams=team).order_by("-start_datetime")[:15]
        events_data = [
            {
                "id": str(ev.id),
                "title": ev.title,
                "type": ev.type,
                "status": ev.status,
                "start_datetime": ev.start_datetime.isoformat(),
            }
            for ev in events_qs
        ]

        today = timezone.localdate()
        month_start = today.replace(day=1)
        att_qs = AttendanceRecord.objects.filter(user__team=team, recorded_at__date__gte=month_start)
        att_total = att_qs.count()
        att_present = att_qs.filter(status=AttendanceRecord.Status.PRESENT).count()

        scoring_data = None
        scoring_periods = []
        if user.is_president_level or user.role in {User.Role.VICE_PRESIDENT, User.Role.HEAD_HR}:
            ensure_current_scoring_period()
            all_periods = list(ScoringPeriod.objects.all().order_by("-start_date"))
            scoring_periods = [
                {
                    "id": str(p.id),
                    "name": p.name,
                    "start_date": p.start_date.isoformat(),
                    "end_date": p.end_date.isoformat(),
                    "status": p.status,
                }
                for p in all_periods
            ]
            requested_period_id = request.query_params.get("scoring_period")
            period = (
                next((p for p in all_periods if str(p.id) == requested_period_id), None)
                if requested_period_id
                else (next((p for p in all_periods if p.status == ScoringPeriod.Status.OPEN), None) or (all_periods[0] if all_periods else None))
            )
            if period:
                scoring_data = {
                    "period_id": str(period.id),
                    "period_name": period.name,
                    "members": _compute_period_totals(
                        period,
                        team_id=team.id,
                        include_breakdown=True,
                        include_draft_head=user.is_president_level,
                    ),
                }

        return Response(
            {
                "team": TeamSerializer(team).data,
                "hr_monitor": (
                    {
                        "assignment_id": str(hr_assignment.id),
                        "user_id": str(hr_assignment.hr_user_id),
                        "full_name": hr_assignment.hr_user.full_name,
                    }
                    if hr_assignment
                    else None
                ),
                "members": members_data,
                "tasks": tasks_data,
                "meetings": meetings_data,
                "events": events_data,
                "attendance_rate_month": round((att_present / att_total) * 100, 1) if att_total else 0,
                "scoring_periods": scoring_periods,
                "scoring": scoring_data,
            }
        )
