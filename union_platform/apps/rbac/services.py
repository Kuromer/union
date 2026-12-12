from django.db import OperationalError, ProgrammingError
from .matrix import ALL, DEFAULT_ROLE_PERMISSIONS, NONE, PERMISSIONS_CATALOG


def seed_default_rbac():
    """Idempotently populate Permission and RolePermission tables."""
    from apps.accounts.models import User
    from .models import Permission, RolePermission

    try:
        perm_objs = {}
        for code, module, desc in PERMISSIONS_CATALOG:
            obj, _ = Permission.objects.update_or_create(
                code=code,
                defaults={"module": module, "description": desc},
            )
            perm_objs[code] = obj

        for role, _label in User.Role.choices:
            role_map = DEFAULT_ROLE_PERMISSIONS.get(role, {})
            for code, perm_obj in perm_objs.items():
                scope = role_map.get(code, NONE)
                rp, created = RolePermission.objects.get_or_create(
                    role=role,
                    permission=perm_obj,
                    defaults={"scope": scope},
                )
                if not created and rp.scope != scope:
                    rp.scope = scope
                    rp.save(update_fields=["scope", "updated_at"])
    except (OperationalError, ProgrammingError):
        pass


def get_perm_scope(user, perm_code: str) -> str:
    if not user or not getattr(user, "is_authenticated", False):
        return NONE
    if not getattr(user, "is_active", True) or getattr(user, "is_frozen", False):
        return NONE
    if getattr(user, "is_superuser", False):
        return ALL

    from .models import RolePermission

    try:
        rp = (
            RolePermission.objects.filter(role=user.role, permission__code=perm_code)
            .values_list("scope", flat=True)
            .first()
        )
        if rp is not None:
            return rp
    except (OperationalError, ProgrammingError):
        pass

    return DEFAULT_ROLE_PERMISSIONS.get(user.role, {}).get(perm_code, NONE)


def get_user_permissions_map(user) -> dict[str, str]:
    if not user or not getattr(user, "is_authenticated", False):
        return {}
    if getattr(user, "is_superuser", False):
        return {code: ALL for code, _mod, _desc in PERMISSIONS_CATALOG}
    from .models import RolePermission

    try:
        rows = RolePermission.objects.filter(role=user.role).exclude(scope=NONE).select_related("permission")
        if rows.exists():
            return {r.permission.code: r.scope for r in rows}
    except (OperationalError, ProgrammingError):
        pass
    return dict(DEFAULT_ROLE_PERMISSIONS.get(user.role, {}))


def _obj_team_id(obj):
    if getattr(getattr(obj, "_meta", None), "model_name", None) == "team":
        return getattr(obj, "pk", None)
    if hasattr(obj, "team_id"):
        return obj.team_id
    if hasattr(obj, "monitored_team_id"):
        return obj.monitored_team_id
    if hasattr(obj, "task") and hasattr(obj.task, "team_id"):
        return obj.task.team_id
    if hasattr(obj, "member") and hasattr(obj.member, "team_id"):
        return obj.member.team_id
    if hasattr(obj, "user") and hasattr(obj.user, "team_id"):
        return obj.user.team_id
    return None


def _obj_owner_ids(obj) -> set:
    ids = set()
    for attr in ("created_by_id", "requested_by_id", "assignee_id", "author_id", "head_id", "monitor_id", "user_id", "recipient_id"):
        val = getattr(obj, attr, None)
        if val:
            ids.add(val)
    if hasattr(obj, "assignments"):
        try:
            ids.update(a.assignee_id for a in obj.assignments.all())
        except Exception:
            pass
    if hasattr(obj, "task") and hasattr(obj.task, "assignments"):
        try:
            ids.update(a.assignee_id for a in obj.task.assignments.all())
        except Exception:
            pass
    return ids


def has_perm(user, perm_code: str, obj=None) -> bool:
    scope = get_perm_scope(user, perm_code)
    if scope == NONE:
        return False
    if obj is None:
        return True
    if scope in ("ALL", "READ_ONLY_ALL"):
        return True
    if scope == "OWN_TEAM":
        if not user.team_id:
            return False
        if hasattr(obj, "responsible_teams"):
            return obj.responsible_teams.filter(pk=user.team_id).exists()
        if perm_code == "meeting.view" and getattr(obj, "type", None) == "GENERAL":
            return True
        if perm_code == "meeting.view" and hasattr(obj, "invited"):
            if obj.invited.filter(pk=user.pk).exists():
                return True
        return _obj_team_id(obj) == user.team_id
    if scope == "MONITORED_TEAM":
        from apps.accounts.models import HRAssignment
        monitored_ids = set(
            HRAssignment.objects.filter(hr_user=user, is_active=True).values_list(
                "monitored_team_id", flat=True
            )
        )
        if hasattr(obj, "responsible_teams"):
            return obj.responsible_teams.filter(pk__in=monitored_ids).exists()
        return _obj_team_id(obj) in monitored_ids
    if scope == "OWN":
        return user.pk in _obj_owner_ids(obj) or getattr(obj, "pk", None) == user.pk
    return False
