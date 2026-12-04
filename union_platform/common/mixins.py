from django.db.models import Q
from common.permissions import get_perm_scope


class TeamScopedQuerysetMixin:
    """
    Filters queryset based on the caller's RBAC scope for `scope_permission`
    (or resolved `required_permission`). Out-of-scope objects yield 404.
    """

    scope_permission: str | None = None
    team_field: str = "team"
    owner_field: str = "created_by"

    def get_scope_permission(self):
        if self.scope_permission:
            return self.scope_permission
        perm_map = getattr(self, "permission_map", None)
        if isinstance(perm_map, dict):
            action = getattr(self, "action", None)
            if action and action in perm_map:
                return perm_map[action]
            if self.request.method.upper() in perm_map:
                return perm_map[self.request.method.upper()]
        return getattr(self, "required_permission", None)

    def get_monitored_team_ids(self, user):
        from apps.accounts.models import HRAssignment
        if user.role == "HEAD_HR":
            from apps.teams.models import Team
            return list(Team.objects.filter(is_active=True).values_list("id", flat=True))
        return list(
            HRAssignment.objects.filter(hr_user=user, is_active=True).values_list(
                "monitored_team_id", flat=True
            )
        )

    def scope_queryset(self, qs, user, perm_code: str):
        scope = get_perm_scope(user, perm_code)
        if scope in ("ALL", "READ_ONLY_ALL"):
            return qs
        if scope == "OWN_TEAM":
            if not user.team_id:
                return qs.none()
            return qs.filter(**{f"{self.team_field}_id": user.team_id})
        if scope == "MONITORED_TEAM":
            team_ids = self.get_monitored_team_ids(user)
            if not team_ids:
                return qs.none()
            return qs.filter(**{f"{self.team_field}_id__in": team_ids})
        if scope == "OWN":
            return qs.filter(**{self.owner_field: user})
        return qs.none()

    def get_queryset(self):
        qs = super().get_queryset()
        user = getattr(self.request, "user", None)
        if not user or not user.is_authenticated:
            return qs.none()
        perm_code = self.get_scope_permission()
        if not perm_code:
            return qs.none()
        return self.scope_queryset(qs, user, perm_code)


class AuditedViewSetMixin:
    """Logs create/update/delete operations performed through a ViewSet."""

    audit_model_name: str | None = None
    audit_sensitive_fields: set[str] = set()

    def _get_model_label(self, instance):
        return self.audit_model_name or instance.__class__._meta.label

    def perform_create(self, serializer):
        from apps.audit.services import log_action
        instance = serializer.save()
        log_action(
            actor=self.request.user,
            action="CREATE",
            model=self._get_model_label(instance),
            object_id=instance.pk,
            changes={"after": "created"},
            request=self.request,
        )

    def perform_update(self, serializer):
        from apps.audit.services import log_action, model_diff
        before = model_diff.snapshot(serializer.instance, self.audit_sensitive_fields)
        instance = serializer.save()
        after = model_diff.snapshot(instance, self.audit_sensitive_fields)
        changes = model_diff.compute(before, after, self.audit_sensitive_fields)
        if changes:
            log_action(
                actor=self.request.user,
                action="UPDATE",
                model=self._get_model_label(instance),
                object_id=instance.pk,
                changes=changes,
                request=self.request,
            )

    def perform_destroy(self, instance):
        from apps.audit.services import log_action
        if hasattr(instance, "is_active"):
            instance.is_active = False
            instance.save(update_fields=["is_active"])
        elif hasattr(instance, "is_archived"):
            instance.is_archived = True
            instance.save(update_fields=["is_archived"])
        elif hasattr(instance, "is_deleted"):
            instance.is_deleted = True
            instance.save(update_fields=["is_deleted"])
        log_action(
            actor=self.request.user,
            action="DELETE",
            model=self._get_model_label(instance),
            object_id=instance.pk,
            changes={"deleted": True},
            request=self.request,
        )
