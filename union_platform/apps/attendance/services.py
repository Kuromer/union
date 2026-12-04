from django.conf import settings
from apps.accounts.models import HRAssignment, User
from apps.accounts.services import freeze_user
from apps.announcements.services import notify
from .models import AttendanceRecord


def get_unexcused_count_since_reset(user: User) -> int:
    qs = AttendanceRecord.objects.filter(
        user=user, status=AttendanceRecord.Status.ABSENT_UNEXCUSED
    )
    if user.absence_reset_at:
        qs = qs.filter(recorded_at__gte=user.absence_reset_at)
    return qs.count()


def evaluate_absence_strikes(user: User):
    """Apply warning at 2 unexcused absences and auto-freeze at 3+."""
    count = get_unexcused_count_since_reset(user)
    if count >= settings.UNEXCUSED_ABSENCE_FREEZE_THRESHOLD and not user.is_frozen:
        freeze_user(
            user,
            reason=f"تجميد تلقائي بسبب {count} غيابات بدون عذر.",
            by=None,
        )
    elif count == settings.UNEXCUSED_ABSENCE_WARNING_THRESHOLD:
        recipients = {user}
        if user.team_id:
            for leader in User.objects.filter(
                team_id=user.team_id, role__in=[User.Role.HEAD, User.Role.CONSULTANT], is_active=True
            ):
                recipients.add(leader)
            hr = HRAssignment.objects.filter(monitored_team_id=user.team_id, is_active=True).select_related("hr_user").first()
            if hr:
                recipients.add(hr.hr_user)
        for rec in recipients:
            notify(
                user=rec,
                notif_type="ABSENCE_WARNING",
                title=f"تحذير غياب: {user.full_name}",
                body="وصل العضو إلى غيابين بدون عذر. الغياب الثالث سيؤدي لتجميد الحساب تلقائياً.",
                related_model="accounts.User",
                related_id=user.pk,
            )
    return count
