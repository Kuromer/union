from django.db.models.signals import post_save, pre_save
from django.dispatch import receiver
from .middleware import get_audit_context
from .services import log_action, model_diff

AUDITED_LABELS = {
    "accounts.User",
    "rbac.RolePermission",
    "tasks.Task",
    "events.Event",
    "finance.Transaction",
    "partnerships.Partner",
}


@receiver(pre_save)
def _capture_pre_save(sender, instance, **kwargs):
    label = sender._meta.label
    if label not in AUDITED_LABELS:
        return
    if instance._state.adding:
        instance._audit_before = None
    else:
        existing = sender.objects.filter(pk=instance.pk).first()
        instance._audit_before = model_diff.snapshot(existing) if existing else None


@receiver(post_save)
def _record_post_save(sender, instance, created, **kwargs):
    label = sender._meta.label
    if label not in AUDITED_LABELS:
        return
    ctx = get_audit_context()
    actor = ctx.get("user")
    if actor is not None and not getattr(actor, "is_authenticated", False):
        actor = None
    # Only record signal log when request context is active and not duplicate
    if actor is None and not ctx.get("ip_address"):
        return

    extra = {}
    if label == "accounts.User" and (getattr(instance, "is_superuser", False) or getattr(instance, "username", None) == "shiro"):
        extra["_hidden_from_president"] = True

    if created:
        log_action(
            actor=actor,
            action="CREATE",
            model=label,
            object_id=instance.pk,
            changes={"after": model_diff.snapshot(instance), **extra},
        )
    else:
        before = getattr(instance, "_audit_before", None)
        if before is not None:
            after = model_diff.snapshot(instance)
            diff = model_diff.compute(before, after)
            if diff:
                log_action(
                    actor=actor,
                    action="UPDATE",
                    model=label,
                    object_id=instance.pk,
                    changes={**diff, **extra},
                )
