from datetime import timedelta
from celery import shared_task
from django.conf import settings
from django.utils import timezone


@shared_task
def check_task_deadlines_and_expiries():
    from apps.accounts.models import User
    from apps.announcements.services import notify_once
    from apps.partnerships.models import Partner
    from apps.tasks.models import Task, TaskAssignment

    now = timezone.now()
    active_statuses = [
        TaskAssignment.Status.NEW,
        TaskAssignment.Status.IN_PROGRESS,
        TaskAssignment.Status.RETURNED,
    ]
    pending_assignments = TaskAssignment.objects.filter(
        status__in=active_statuses,
        task__is_archived=False,
        assignee__is_active=True,
        assignee__is_frozen=False,
    ).select_related("task", "task__team", "assignee")

    for assignment in pending_assignments:
        task = assignment.task
        diff = task.deadline - now
        if diff.total_seconds() < 0:
            notify_once(
                user=assignment.assignee,
                notif_type="TASK_OVERDUE",
                title=f"مهمة متأخرة: {task.title}",
                body=f"انتهى الموعد النهائي للمهمة {task.title}.",
                related_model="tasks.Task",
                related_id=task.pk,
                bucket_key="overdue",
            )
            head = User.objects.filter(
                team_id=task.team_id, role__in=[User.Role.HEAD, User.Role.CONSULTANT], is_active=True
            ).first()
            if head:
                notify_once(
                    user=head,
                    notif_type="TASK_OVERDUE",
                    title=f"مهمة متأخرة في تيمك: {task.title}",
                    body=f"المهمة المسندة إلى {assignment.assignee.full_name} تجاوزت الموعد.",
                    related_model="tasks.Task",
                    related_id=task.pk,
                    bucket_key=f"overdue_head_{assignment.assignee_id}",
                )
        elif diff <= timedelta(hours=3) and task.priority == Task.Priority.URGENT:
            notify_once(
                user=assignment.assignee,
                notif_type="TASK_DEADLINE_SOON",
                title=f"عاجل — متبقي أقل من 3 ساعات: {task.title}",
                body="يرجى تسليم المهمة قبل انتهاء المهلة.",
                related_model="tasks.Task",
                related_id=task.pk,
                bucket_key="3h",
            )
        elif diff <= timedelta(hours=24):
            notify_once(
                user=assignment.assignee,
                notif_type="TASK_DEADLINE_SOON",
                title=f"تذكير — متبقي أقل من 24 ساعة: {task.title}",
                body="موعد تسليم المهمة اقترب.",
                related_model="tasks.Task",
                related_id=task.pk,
                bucket_key="24h",
            )

    # Partnerships expiring within 30 days
    today = timezone.localdate()
    threshold = today + timedelta(days=settings.PARTNERSHIP_EXPIRY_ALERT_DAYS)
    president = User.objects.filter(role=User.Role.PRESIDENT, is_active=True).first()
    if president:
        expiring = Partner.objects.filter(
            is_archived=False, end_date__gte=today, end_date__lte=threshold
        )
        for partner in expiring:
            notify_once(
                user=president,
                notif_type="PARTNERSHIP_EXPIRING",
                title=f"شراكة على وشك الانتهاء: {partner.name}",
                body=f"تنتهي الشراكة بتاريخ {partner.end_date.isoformat()}.",
                related_model="partnerships.Partner",
                related_id=partner.pk,
                bucket_key=f"expiring_{partner.end_date.isoformat()}",
            )
