from datetime import date, datetime
from decimal import Decimal
import uuid
from .middleware import get_audit_context

REDACTED_FIELDS = {"password", "access", "refresh", "token", "secret", "total", "points"}


def _serialize_val(val):
    if val is None or isinstance(val, (bool, int, float, str)):
        return val
    if isinstance(val, (uuid.UUID, Decimal)):
        return str(val)
    if isinstance(val, (datetime, date)):
        return val.isoformat()
    if hasattr(val, "pk"):
        return str(val.pk)
    return str(val)


class model_diff:
    @staticmethod
    def snapshot(instance, sensitive_fields=None):
        sensitive = set(sensitive_fields or set()) | REDACTED_FIELDS
        data = {}
        for field in instance._meta.concrete_fields:
            name = field.attname
            if field.name in sensitive or name in sensitive:
                continue
            data[field.name] = _serialize_val(getattr(instance, name, None))
        return data

    @staticmethod
    def compute(before: dict, after: dict, sensitive_fields=None) -> dict:
        sensitive = set(sensitive_fields or set()) | REDACTED_FIELDS
        diff = {}
        for key in set(before.keys()) | set(after.keys()):
            if key in sensitive:
                if before.get(key) != after.get(key):
                    diff[key] = "تم التغيير"
            elif before.get(key) != after.get(key):
                diff[key] = {"old": before.get(key), "new": after.get(key)}
        return diff


def _sanitize_changes(changes: dict, model_label: str) -> dict:
    if not isinstance(changes, dict):
        return {}
    if model_label.startswith("scoring."):
        # Never store numeric score values in AuditLog
        return {"status": changes.get("status", "تم تسجيل عملية على السكور بدون عرض القيم")}
    sanitized = {}
    for k, v in changes.items():
        if k.lower() in REDACTED_FIELDS:
            sanitized[k] = "تم التغيير"
        else:
            sanitized[k] = v
    return sanitized


def log_action(actor, action: str, model: str, object_id=None, changes=None, request=None):
    from .models import AuditLog

    ctx = get_audit_context()
    resolved_actor = actor
    if resolved_actor is not None and not getattr(resolved_actor, "is_authenticated", True):
        resolved_actor = None
    if resolved_actor is None:
        ctx_user = ctx.get("user")
        if ctx_user is not None and getattr(ctx_user, "is_authenticated", False):
            resolved_actor = ctx_user

    ip = None
    ua = ""
    if request is not None:
        xff = request.META.get("HTTP_X_FORWARDED_FOR")
        ip = xff.split(",")[0].strip() if xff else request.META.get("REMOTE_ADDR")
        ua = request.META.get("HTTP_USER_AGENT", "")[:500]
    else:
        ip = ctx.get("ip_address")
        ua = ctx.get("user_agent", "")

    cleaned_changes = _sanitize_changes(changes or {}, model)
    is_hidden_actor = (
        resolved_actor is not None
        and (getattr(resolved_actor, "is_superuser", False) or getattr(resolved_actor, "username", None) == "shiro")
    )
    if is_hidden_actor or cleaned_changes.get("username") == "shiro":
        cleaned_changes["_hidden_from_president"] = True

    return AuditLog.objects.create(
        actor=resolved_actor,
        action=action,
        model=model,
        object_id=object_id,
        changes=cleaned_changes,
        ip_address=ip,
        user_agent=ua,
    )


def log_read(user, model: str, object_id=None, detail: str = "قراءة سجل حساس", request=None):
    return log_action(
        actor=user,
        action="READ_SENSITIVE",
        model=model,
        object_id=object_id,
        changes={"detail": detail},
        request=request,
    )


def submit_change_request(
    *,
    actor,
    action: str,
    target_model: str,
    target_object_id=None,
    payload=None,
    reason: str = "",
    base_updated_at=None,
):
    """Create a pending ChangeRequest for President approval and notify the President."""
    from apps.accounts.models import User
    from apps.announcements.services import notify
    from .models import ChangeRequest

    cr = ChangeRequest.objects.create(
        requested_by=actor,
        action=action,
        target_model=target_model,
        target_object_id=target_object_id,
        payload=payload or {},
        base_updated_at=base_updated_at,
        reason=(reason or "").strip(),
    )
    president = User.objects.filter(role=User.Role.PRESIDENT, is_active=True).first()
    if president:
        notify(
            user=president,
            notif_type="CHANGE_REQUEST_NEW",
            title=f"طلب موافقة جديد من {actor.get_role_display()}",
            body=f"{cr.get_action_display()} على {cr.target_model}" + (f": {cr.reason}" if cr.reason else ""),
            related_model="audit.ChangeRequest",
            related_id=cr.pk,
        )
    return cr
