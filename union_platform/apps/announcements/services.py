from django.db import IntegrityError
from .models import Notification, NotificationLog


def notify(user, notif_type: str, title: str, body: str = "", related_model: str = "", related_id=None):
    """Central notification dispatch helper (in-platform now; extensible to email/telegram)."""
    if not user or not getattr(user, "is_active", True):
        return None
    return Notification.objects.create(
        recipient=user,
        type=notif_type,
        title=title,
        body=body,
        related_model=related_model,
        related_id=related_id,
    )


def notify_once(user, notif_type: str, title: str, body: str, related_model: str, related_id, bucket_key: str):
    """Idempotent notification using NotificationLog to prevent duplicate scheduled alerts."""
    try:
        NotificationLog.objects.create(
            recipient=user,
            notif_type=notif_type,
            related_id=related_id,
            bucket_key=bucket_key,
        )
    except IntegrityError:
        return None
    return notify(user, notif_type, title, body=body, related_model=related_model, related_id=related_id)
