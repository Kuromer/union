from django.db import transaction
from django.utils import timezone
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken


def blacklist_user_tokens(user):
    """Blacklist all outstanding refresh tokens for a user."""
    for token in OutstandingToken.objects.filter(user=user):
        BlacklistedToken.objects.get_or_create(token=token)


@transaction.atomic
def freeze_user(user, reason: str, by=None):
    """
    Freeze a user account immediately, revoke refresh tokens, log in AuditLog,
    and notify President, Head of user's team, HR monitor, and the user.
    """
    from apps.accounts.models import User, HRAssignment
    from apps.audit.services import log_action
    from apps.announcements.services import notify

    user.is_frozen = True
    user.frozen_reason = reason
    user.frozen_at = timezone.now()
    user.frozen_by = by
    user.save(update_fields=["is_frozen", "frozen_reason", "frozen_at", "frozen_by", "updated_at"])

    blacklist_user_tokens(user)

    log_action(
        actor=by,
        action="FREEZE",
        model="accounts.User",
        object_id=user.pk,
        changes={"reason": reason, "by_system": by is None},
    )

    recipients = set()
    recipients.add(user)
    president = User.objects.filter(role=User.Role.PRESIDENT, is_active=True).first()
    if president:
        recipients.add(president)
    if user.team_id:
        for leader in User.objects.filter(
            team_id=user.team_id,
            role__in=[User.Role.HEAD, User.Role.CONSULTANT],
            is_active=True,
        ):
            recipients.add(leader)
        assignment = HRAssignment.objects.filter(
            monitored_team_id=user.team_id, is_active=True
        ).select_related("hr_user").first()
        if assignment:
            recipients.add(assignment.hr_user)

    for recipient in recipients:
        notify(
            user=recipient,
            notif_type="ACCOUNT_FROZEN",
            title=f"تم تجميد حساب {user.full_name}",
            body=f"السبب: {reason}" if reason else "تم تجميد الحساب من قبل الإدارة.",
            related_model="accounts.User",
            related_id=user.pk,
        )
    return user


@transaction.atomic
def unfreeze_user(user, by):
    """Unfreeze a user account and reset absence counter baseline."""
    from apps.audit.services import log_action

    now = timezone.now()
    user.is_frozen = False
    user.frozen_reason = ""
    user.frozen_at = None
    user.frozen_by = None
    user.absence_reset_at = now
    user.save(
        update_fields=[
            "is_frozen",
            "frozen_reason",
            "frozen_at",
            "frozen_by",
            "absence_reset_at",
            "updated_at",
        ]
    )

    log_action(
        actor=by,
        action="UNFREEZE",
        model="accounts.User",
        object_id=user.pk,
        changes={"absence_reset_at": now.isoformat()},
    )
    return user
