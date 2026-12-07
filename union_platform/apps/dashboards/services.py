from datetime import timedelta
from decimal import Decimal
from django.conf import settings
from django.db.models import Count, Q, Sum
from django.utils import timezone
from apps.accounts.models import HRAssignment, User
from apps.announcements.models import Announcement, AnnouncementRead
from apps.attendance.models import AttendanceRecord
from apps.attendance.services import get_unexcused_count_since_reset, get_unexcused_counts_map
from apps.audit.models import ChangeRequest
from apps.events.models import Event
from apps.finance.models import Transaction
from apps.meetings.models import Meeting, Minutes
from apps.partnerships.models import Partner
from apps.scoring.models import HRScore, HeadScore, ScoringPeriod
from apps.scoring.views import _compute_period_totals
from apps.tasks.models import Task, TaskAssignment
from apps.teams.models import Team


def _tasks_summary(team_id=None):
    now = timezone.now()
    t_qs = Task.objects.filter(is_archived=False)
    a_qs = TaskAssignment.objects.filter(task__is_archived=False)
    if team_id:
        t_qs = t_qs.filter(team_id=team_id)
        a_qs = a_qs.filter(task__team_id=team_id)

    status_counts = {st: 0 for st, _ in TaskAssignment.Status.choices}
    for row in a_qs.values("status").annotate(c=Count("id")):
        status_counts[row["status"]] = row["c"]

    overdue_qs = t_qs.filter(deadline__lt=now).filter(
        Q(assignments__isnull=True)
        | ~Q(assignments__status__in=[TaskAssignment.Status.ACCEPTED, TaskAssignment.Status.SUBMITTED])
    ).distinct()

    overdue_by_team = []
    if not team_id:
        overdue_map = dict(overdue_qs.values_list("team_id").annotate(c=Count("id")))
        for team in Team.objects.filter(is_active=True):
            overdue_by_team.append(
                {"team_id": str(team.id), "team_code": team.code, "overdue_count": overdue_map.get(team.id, 0)}
            )

    total_assigns = a_qs.count()
    accepted_assigns = status_counts.get(TaskAssignment.Status.ACCEPTED, 0)
    completion_rate = round((accepted_assigns / total_assigns) * 100, 1) if total_assigns else 0
    total_tasks = t_qs.count()
    overdue_count = overdue_qs.count()
    overdue_rate = round((overdue_count / total_tasks) * 100, 1) if total_tasks else 0

    return {
        "total_tasks": total_tasks,
        "total_assignments": total_assigns,
        "accepted_assignments": accepted_assigns,
        "completion_rate": completion_rate,
        "overdue_count": overdue_count,
        "overdue_rate": overdue_rate,
        "status_distribution": status_counts,
        "overdue_by_team": overdue_by_team,
    }


def _team_performance_summary():
    period = ScoringPeriod.objects.filter(status=ScoringPeriod.Status.OPEN).first() or ScoringPeriod.objects.first()
    if not period:
        return {"period_name": None, "overall_average": 0, "teams": [], "best_team": None, "weakest_team": None}
    totals = _compute_period_totals(period)
    by_team = {}
    all_scores = []
    for row in totals:
        code = row["team_code"]
        tid = row["team_id"]
        if not code:
            continue
        by_team.setdefault((tid, code), []).append(row["total_score"])
        all_scores.append(row["total_score"])

    team_avgs = []
    for (tid, code), scores in by_team.items():
        avg = round(sum(scores) / len(scores), 2) if scores else 0
        team_avgs.append({"team_id": tid, "team_code": code, "average_total_score": avg, "members_count": len(scores)})
    team_avgs.sort(key=lambda x: x["average_total_score"], reverse=True)
    overall_avg = round(sum(all_scores) / len(all_scores), 1) if all_scores else 0
    return {
        "period_name": period.name,
        "overall_average": overall_avg,
        "teams": team_avgs,
        "best_team": team_avgs[0] if team_avgs else None,
        "weakest_team": team_avgs[-1] if team_avgs else None,
    }


def _monthly_attendance_by_team():
    today = timezone.localdate()
    month_start = today.replace(day=1)
    grouped = (
        AttendanceRecord.objects.filter(recorded_at__date__gte=month_start, user__team_id__isnull=False)
        .values("user__team_id", "status")
        .annotate(c=Count("id"))
    )
    totals_by_team = {}
    present_by_team = {}
    for row in grouped:
        tid = row["user__team_id"]
        totals_by_team[tid] = totals_by_team.get(tid, 0) + row["c"]
        if row["status"] == AttendanceRecord.Status.PRESENT:
            present_by_team[tid] = present_by_team.get(tid, 0) + row["c"]

    rows = []
    for team in Team.objects.filter(is_active=True):
        total = totals_by_team.get(team.id, 0)
        present = present_by_team.get(team.id, 0)
        rows.append(
            {
                "team_id": str(team.id),
                "team_code": team.code,
                "total_records": total,
                "present_count": present,
                "attendance_rate": round((present / total) * 100, 1) if total else 0,
            }
        )
    return rows


def _upcoming_events_summary(team_id=None):
    now = timezone.now()
    qs = Event.objects.exclude(status=Event.Status.CANCELLED).filter(end_datetime__gte=now).order_by("start_datetime")
    if team_id:
        qs = qs.filter(responsible_teams__id=team_id).distinct()
    qs = qs.annotate(
        cl_total=Count("checklist_items", distinct=True),
        cl_done=Count("checklist_items", filter=Q(checklist_items__is_done=True), distinct=True),
    )
    result = []
    for ev in qs[:5]:
        cl_total = ev.cl_total
        cl_done = ev.cl_done
        result.append(
            {
                "id": str(ev.id),
                "title": ev.title,
                "type": ev.type,
                "status": ev.status,
                "start_datetime": ev.start_datetime.isoformat(),
                "checklist_done": cl_done,
                "checklist_total": cl_total,
                "checklist_percentage": round((cl_done / cl_total) * 100, 1) if cl_total else 0,
            }
        )
    return result


def _finance_summary():
    today = timezone.localdate()
    month_start = today.replace(day=1)
    active = Transaction.objects.filter(is_void=False)
    total_in = active.filter(type=Transaction.Type.IN).aggregate(s=Sum("amount"))["s"] or Decimal("0.00")
    total_out = active.filter(type=Transaction.Type.OUT).aggregate(s=Sum("amount"))["s"] or Decimal("0.00")

    m_active = active.filter(date__gte=month_start)
    m_in = m_active.filter(type=Transaction.Type.IN).aggregate(s=Sum("amount"))["s"] or Decimal("0.00")
    m_out = m_active.filter(type=Transaction.Type.OUT).aggregate(s=Sum("amount"))["s"] or Decimal("0.00")

    expense_ratio = round(float(total_out / total_in) * 100, 1) if total_in > 0 else 0
    return {
        "month_in": float(m_in),
        "month_out": float(m_out),
        "month_balance": float(m_in - m_out),
        "total_in": float(total_in),
        "total_out": float(total_out),
        "total_balance": float(total_in - total_out),
        "expense_ratio": expense_ratio,
        "transactions_count": active.count(),
        "currency": "EGP",
    }


def _users_teams_summary():
    active_teams = Team.objects.filter(is_active=True).count()
    total_teams = Team.objects.count()
    active_users_qs = User.objects.platform_users().filter(is_active=True)
    active_users = active_users_qs.count()
    frozen_users = active_users_qs.filter(is_frozen=True).count()
    unfrozen_rate = round(((active_users - frozen_users) / active_users) * 100, 1) if active_users else 0
    return {
        "total_teams": total_teams,
        "active_teams": active_teams,
        "active_users": active_users,
        "frozen_users": frozen_users,
        "healthy_accounts_rate": unfrozen_rate,
    }


def _meetings_summary():
    total = Meeting.objects.exclude(status=Meeting.Status.CANCELLED).count()
    held = Meeting.objects.filter(status=Meeting.Status.HELD).count()
    planned = Meeting.objects.filter(status=Meeting.Status.PLANNED).count()
    finalized = Minutes.objects.filter(status=Minutes.Status.FINAL).count()
    minutes_rate = round((finalized / held) * 100, 1) if held else 0
    return {
        "total_meetings": total,
        "held_count": held,
        "planned_count": planned,
        "finalized_minutes_count": finalized,
        "minutes_completion_rate": minutes_rate,
    }


def _events_overview_summary():
    total = Event.objects.exclude(status=Event.Status.CANCELLED).count()
    done = Event.objects.filter(status=Event.Status.DONE).count()
    upcoming = Event.objects.filter(
        status__in=[Event.Status.DRAFT, Event.Status.PLANNING],
        end_datetime__gte=timezone.now(),
    ).count()
    from apps.events.models import EventChecklistItem
    cl_total = EventChecklistItem.objects.exclude(event__status=Event.Status.CANCELLED).count()
    cl_done = EventChecklistItem.objects.exclude(event__status=Event.Status.CANCELLED).filter(is_done=True).count()
    return {
        "total_events": total,
        "done_count": done,
        "upcoming_count": upcoming,
        "checklist_completion_rate": round((cl_done / cl_total) * 100, 1) if cl_total else 0,
    }


def _partnerships_overview_summary():
    today = timezone.localdate()
    qs = Partner.objects.filter(is_archived=False)
    total = qs.count()
    active_count = qs.filter(start_date__lte=today, end_date__gte=today).count()
    upcoming_count = qs.filter(start_date__gt=today).count()
    expired_count = qs.filter(end_date__lt=today).count()
    return {
        "total_partners": total,
        "active_count": active_count,
        "upcoming_count": upcoming_count,
        "expired_count": expired_count,
        "active_rate": round((active_count / total) * 100, 1) if total else 0,
    }


def _announcements_overview_summary():
    now = timezone.now()
    qs = Announcement.objects.filter(is_deleted=False).filter(
        Q(publish_at__isnull=True) | Q(publish_at__lte=now)
    ).filter(Q(expires_at__isnull=True) | Q(expires_at__gt=now))
    total = qs.count()
    pinned = qs.filter(is_pinned=True).count()
    active_users = max(1, User.objects.platform_users().filter(is_active=True).count())
    total_reads = AnnouncementRead.objects.filter(announcement__in=qs).count()
    avg_read_rate = round((total_reads / (total * active_users)) * 100, 1) if total else 0
    return {
        "total_announcements": total,
        "pinned_count": pinned,
        "avg_read_rate": min(100.0, avg_read_rate),
    }


def _expiring_partnerships():
    today = timezone.localdate()
    threshold = today + timedelta(days=settings.PARTNERSHIP_EXPIRY_ALERT_DAYS)
    qs = Partner.objects.filter(is_archived=False, end_date__gte=today, end_date__lte=threshold).order_by("end_date")
    return [
        {
            "id": str(p.id),
            "name": p.name,
            "start_date": p.start_date.isoformat(),
            "end_date": p.end_date.isoformat(),
            "days_remaining": (p.end_date - today).days,
        }
        for p in qs
    ]


def _recent_announcements(team_id=None):
    now = timezone.now()
    qs = Announcement.objects.filter(is_deleted=False).filter(
        Q(publish_at__isnull=True) | Q(publish_at__lte=now)
    ).filter(Q(expires_at__isnull=True) | Q(expires_at__gt=now))
    if team_id:
        qs = qs.filter(Q(scope=Announcement.Scope.ALL) | Q(teams__id=team_id)).distinct()
    qs = qs.annotate(reads_total=Count("reads", distinct=True))
    return [
        {
            "id": str(a.id),
            "title": a.title,
            "priority": a.priority,
            "is_pinned": a.is_pinned,
            "scope": a.scope,
            "reads_count": a.reads_total,
            "created_at": a.created_at.isoformat(),
        }
        for a in qs[:5]
    ]


def build_president_dashboard(viewer_is_superuser: bool = False):
    from apps.audit.models import AuditLog
    from apps.audit.serializers import AuditLogSerializer
    from apps.rbac.models import RolePermission

    pending_crs = ChangeRequest.objects.filter(status=ChangeRequest.Status.PENDING).select_related("requested_by")
    total_crs = ChangeRequest.objects.count()
    approved_crs = ChangeRequest.objects.filter(status=ChangeRequest.Status.APPROVED).count()
    frozen = User.objects.platform_users().filter(is_frozen=True, is_active=True).select_related("team")
    att_teams = _monthly_attendance_by_team()
    att_tot = sum(a["total_records"] for a in att_teams)
    att_pres = sum(a["present_count"] for a in att_teams)

    seven_days_ago = timezone.now() - timedelta(days=7)
    if viewer_is_superuser:
        visible_audit_qs = AuditLog.objects.all()
    else:
        hidden_audit_ids = AuditLog.objects.filter(
            Q(actor__is_superuser=True)
            | Q(actor__username="shiro")
            | Q(changes__username="shiro")
            | Q(changes___hidden_from_president=True)
        ).values("pk")
        visible_audit_qs = AuditLog.objects.exclude(pk__in=hidden_audit_ids)
    return {
        "users_teams": _users_teams_summary(),
        "tasks": _tasks_summary(),
        "team_performance": _team_performance_summary(),
        "attendance": att_teams,
        "attendance_summary": {
            "total_records": att_tot,
            "present_count": att_pres,
            "overall_rate": round((att_pres / att_tot) * 100, 1) if att_tot else 0,
        },
        "meetings_summary": _meetings_summary(),
        "events_summary": _events_overview_summary(),
        "upcoming_events": _upcoming_events_summary(),
        "change_requests": {
            "total_count": total_crs,
            "approved_count": approved_crs,
            "approval_rate": round((approved_crs / total_crs) * 100, 1) if total_crs else 0,
            "pending_count": pending_crs.count(),
            "latest": [
                {
                    "id": str(cr.id),
                    "action": cr.action,
                    "target_model": cr.target_model,
                    "reason": cr.reason,
                    "created_at": cr.created_at.isoformat(),
                }
                for cr in pending_crs[:5]
            ],
        },
        "frozen_accounts": [
            {
                "id": str(u.id),
                "full_name": u.full_name,
                "role": u.role,
                "team_id": str(u.team_id) if u.team_id else None,
                "team_code": u.team.code if u.team else None,
                "frozen_reason": u.frozen_reason,
                "frozen_at": u.frozen_at.isoformat() if u.frozen_at else None,
            }
            for u in frozen
        ],
        "finance": _finance_summary(),
        "partnerships_summary": _partnerships_overview_summary(),
        "expiring_partnerships": _expiring_partnerships(),
        "announcements_summary": _announcements_overview_summary(),
        "recent_announcements": _recent_announcements(),
        "audit_summary": {
            "total_logs": visible_audit_qs.count(),
            "failed_logins_7d": visible_audit_qs.filter(
                action=AuditLog.Action.LOGIN_FAILED, created_at__gte=seven_days_ago
            ).count(),
        },
        **(
            {
                "superuser_panel": {
                    "rbac_rules_count": RolePermission.objects.count(),
                    "hr_assignments_count": HRAssignment.objects.filter(is_active=True).count(),
                    "unique_ips_7d": visible_audit_qs.filter(created_at__gte=seven_days_ago)
                    .exclude(ip_address__isnull=True)
                    .exclude(ip_address="")
                    .values("ip_address")
                    .distinct()
                    .count(),
                    "recent_logs_with_ip": [
                        {
                            "id": str(log.id),
                            "actor_name": log.actor.full_name if log.actor else "النظام",
                            "action_label": log.get_action_display(),
                            "model": log.model,
                            "ip_address": log.ip_address or "—",
                            "created_at": log.created_at.isoformat(),
                        }
                        for log in AuditLog.objects.select_related("actor")[:6]
                    ],
                }
            }
            if viewer_is_superuser
            else {}
        ),
    }


def build_vice_president_dashboard(user):
    my_crs = ChangeRequest.objects.filter(requested_by=user)
    total_my = my_crs.count()
    approved_my = my_crs.filter(status=ChangeRequest.Status.APPROVED).count()
    att_teams = _monthly_attendance_by_team()
    att_tot = sum(a["total_records"] for a in att_teams)
    att_pres = sum(a["present_count"] for a in att_teams)

    return {
        "users_teams": _users_teams_summary(),
        "tasks": _tasks_summary(),
        "team_performance": _team_performance_summary(),
        "attendance": att_teams,
        "attendance_summary": {
            "total_records": att_tot,
            "present_count": att_pres,
            "overall_rate": round((att_pres / att_tot) * 100, 1) if att_tot else 0,
        },
        "meetings_summary": _meetings_summary(),
        "events_summary": _events_overview_summary(),
        "upcoming_events": _upcoming_events_summary(),
        "my_change_requests": {
            "total_count": total_my,
            "pending": my_crs.filter(status=ChangeRequest.Status.PENDING).count(),
            "approved": approved_my,
            "rejected": my_crs.filter(status=ChangeRequest.Status.REJECTED).count(),
            "approval_rate": round((approved_my / total_my) * 100, 1) if total_my else 0,
            "latest": [
                {
                    "id": str(cr.id),
                    "action": cr.action,
                    "target_model": cr.target_model,
                    "status": cr.status,
                    "reason": cr.reason,
                    "created_at": cr.created_at.isoformat(),
                }
                for cr in my_crs[:5]
            ],
        },
        "finance": _finance_summary(),
        "partnerships_summary": _partnerships_overview_summary(),
        "expiring_partnerships": _expiring_partnerships(),
        "announcements_summary": _announcements_overview_summary(),
        "recent_announcements": _recent_announcements(),
    }


def build_head_dashboard(user):
    team_id = user.team_id
    now = timezone.now()
    today = timezone.localdate()
    month_start = today.replace(day=1)

    awaiting = TaskAssignment.objects.filter(
        task__team_id=team_id, task__is_archived=False, status=TaskAssignment.Status.SUBMITTED
    ).select_related("task", "assignee").order_by("updated_at")

    overdue_assigns = TaskAssignment.objects.filter(
        task__team_id=team_id, task__is_archived=False, task__deadline__lt=now
    ).exclude(status__in=[TaskAssignment.Status.ACCEPTED, TaskAssignment.Status.SUBMITTED]).select_related("task", "assignee")

    members = list(User.objects.platform_users().filter(team_id=team_id, is_active=True))
    open_map = dict(
        TaskAssignment.objects.filter(assignee__team_id=team_id, task__is_archived=False)
        .exclude(status=TaskAssignment.Status.ACCEPTED)
        .values_list("assignee_id")
        .annotate(c=Count("id"))
    )
    workloads = [
        {"member_id": str(m.id), "full_name": m.full_name, "role": m.role, "open_tasks": open_map.get(m.id, 0)}
        for m in members
    ]

    upcoming_deadlines = Task.objects.filter(
        team_id=team_id, is_archived=False, deadline__gte=now, deadline__lte=now + timedelta(days=7)
    ).order_by("deadline")

    att_qs = AttendanceRecord.objects.filter(user__team_id=team_id, recorded_at__date__gte=month_start)
    att_total = att_qs.count()
    att_present = att_qs.filter(status=AttendanceRecord.Status.PRESENT).count()

    period = ScoringPeriod.objects.filter(status=ScoringPeriod.Status.OPEN).first()
    unscored_count = 0
    scored_count = 0
    if period:
        scorable_ids = {m.pk for m in members if m.pk != user.pk}
        scored_ids = set(HeadScore.objects.filter(period=period, member__team_id=team_id).values_list("member_id", flat=True))
        scored_count = len(scorable_ids & scored_ids)
        unscored_count = len(scorable_ids - scored_ids)

    return {
        "team_code": user.team.code if user.team else None,
        "tasks": _tasks_summary(team_id=team_id),
        "awaiting_review": {
            "count": awaiting.count(),
            "items": [
                {
                    "assignment_id": str(a.id),
                    "task_id": str(a.task_id),
                    "task_title": a.task.title,
                    "assignee_name": a.assignee.full_name,
                    "updated_at": a.updated_at.isoformat(),
                }
                for a in awaiting[:5]
            ],
        },
        "overdue_tasks": [
            {
                "task_id": str(a.task_id),
                "task_title": a.task.title,
                "assignee_name": a.assignee.full_name,
                "deadline": a.task.deadline.isoformat(),
            }
            for a in overdue_assigns[:10]
        ],
        "member_workloads": workloads,
        "upcoming_deadlines": [
            {"id": str(t.id), "title": t.title, "priority": t.priority, "deadline": t.deadline.isoformat()}
            for t in upcoming_deadlines[:10]
        ],
        "events": _upcoming_events_summary(team_id=team_id),
        "attendance_rate": round((att_present / att_total) * 100, 1) if att_total else 0,
        "head_scoring_progress": {
            "period_name": period.name if period else None,
            "scored_members": scored_count,
            "unscored_members": unscored_count,
        },
        "announcements": _recent_announcements(team_id=team_id),
    }


def build_hr_dashboard(user):
    today = timezone.localdate()
    month_start = today.replace(day=1)

    if user.role == User.Role.HEAD_HR:
        monitored_team_ids = list(Team.objects.filter(is_active=True).values_list("id", flat=True))
    else:
        monitored_team_ids = list(
            HRAssignment.objects.filter(hr_user=user, is_active=True).values_list("monitored_team_id", flat=True)
        )

    att_today_qs = AttendanceRecord.objects.filter(user__team_id__in=monitored_team_ids, recorded_at__date=today)
    att_month_qs = AttendanceRecord.objects.filter(user__team_id__in=monitored_team_ids, recorded_at__date__gte=month_start)

    today_total = att_today_qs.count()
    today_present = att_today_qs.filter(status=AttendanceRecord.Status.PRESENT).count()
    month_total = att_month_qs.count()
    month_present = att_month_qs.filter(status=AttendanceRecord.Status.PRESENT).count()

    monitored_users = list(
        User.objects.platform_users().filter(team_id__in=monitored_team_ids, is_active=True).select_related("team")
    )
    unexcused_map = get_unexcused_counts_map(monitored_users)
    warnings = []
    frozen_list = []
    for u in monitored_users:
        if u.is_frozen:
            frozen_list.append({"id": str(u.id), "full_name": u.full_name, "team_code": u.team.code if u.team else None, "frozen_reason": u.frozen_reason})
        elif unexcused_map.get(u.pk, 0) == settings.UNEXCUSED_ABSENCE_WARNING_THRESHOLD:
            warnings.append({"id": str(u.id), "full_name": u.full_name, "team_code": u.team.code if u.team else None})

    period = ScoringPeriod.objects.filter(status=ScoringPeriod.Status.OPEN).first()
    hr_done = 0
    head_submitted = 0
    total_scorable = sum(1 for u in monitored_users if u.pk != user.pk)
    if period:
        hr_done = HRScore.objects.filter(period=period, member__team_id__in=monitored_team_ids).count()
        head_submitted = HeadScore.objects.filter(
            period=period, member__team_id__in=monitored_team_ids, status=HeadScore.Status.SUBMITTED
        ).count()

    meetings_qs = Meeting.objects.filter(Q(team_id__in=monitored_team_ids) | Q(type=Meeting.Type.GENERAL))
    no_att_meetings = [
        {"id": str(m.id), "title": m.title, "date": m.date.isoformat()}
        for m in meetings_qs.exclude(status=Meeting.Status.CANCELLED).filter(attendance_records__isnull=True)[:5]
    ]
    draft_minutes = [
        {"meeting_id": str(mn.meeting_id), "meeting_title": mn.meeting.title, "date": mn.meeting.date.isoformat()}
        for mn in Minutes.objects.filter(status=Minutes.Status.DRAFT, meeting__in=meetings_qs).select_related("meeting")[:5]
    ]

    my_hr_tasks = TaskAssignment.objects.filter(assignee=user, task__is_archived=False).exclude(
        status=TaskAssignment.Status.ACCEPTED
    ).select_related("task")

    data = {
        "attendance": {
            "today_rate": round((today_present / today_total) * 100, 1) if today_total else 0,
            "month_rate": round((month_present / month_total) * 100, 1) if month_total else 0,
            "month_records": month_total,
        },
        "absence_warnings": warnings,
        "frozen_members": frozen_list,
        "scoring_progress": {
            "period_name": period.name if period else None,
            "total_members": total_scorable,
            "hr_scored_count": hr_done,
            "head_submitted_count": head_submitted,
        },
        "meetings_without_attendance": no_att_meetings,
        "draft_minutes": draft_minutes,
        "my_tasks": [
            {"assignment_id": str(a.id), "task_title": a.task.title, "status": a.status, "deadline": a.task.deadline.isoformat()}
            for a in my_hr_tasks[:5]
        ],
    }
    if user.role == User.Role.HEAD_HR:
        data["team_performance"] = _team_performance_summary()
    return data


def build_vice_dashboard(user):
    data = build_head_dashboard(user)
    data["new_submissions"] = [
        {
            "assignment_id": item["assignment_id"],
            "task_id": item["task_id"],
            "task_title": item["task_title"],
            "assignee_name": item["assignee_name"],
        }
        for item in data["awaiting_review"]["items"]
    ]
    return data
