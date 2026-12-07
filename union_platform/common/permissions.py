from rest_framework.permissions import BasePermission
from common.exceptions import (
    AccountFrozenError,
    PasswordChangeRequiredError,
    ReadOnlyChangeRequestError,
)


def get_perm_scope(user, perm_code: str) -> str:
    from apps.rbac.services import get_perm_scope as _get_scope
    return _get_scope(user, perm_code)


def has_perm(user, perm_code: str, obj=None) -> bool:
    from apps.rbac.services import has_perm as _has_perm
    return _has_perm(user, perm_code, obj=obj)


class RolePermission(BasePermission):
    """
    Fail-closed DRF permission enforcing:
    1. Frozen/inactive account blocking
    2. Forced password change blocking
    3. Vice President read-only guard (READ_ONLY_USE_CHANGE_REQUEST)
    4. RBAC permission & scope verification via `required_permission` / `permission_map`
    """

    def _resolve_perm_code(self, request, view):
        perm_map = getattr(view, "permission_map", None)
        if isinstance(perm_map, dict):
            action = getattr(view, "action", None)
            if action and action in perm_map:
                return perm_map[action]
            method = request.method.upper()
            if method in perm_map:
                return perm_map[method]
        return getattr(view, "required_permission", None)

    def has_permission(self, request, view):
        if getattr(view, "allow_public", False):
            return True

        user = request.user
        if not user or not user.is_authenticated:
            return False

        from apps.audit.middleware import set_audit_context
        xff = request.META.get("HTTP_X_FORWARDED_FOR")
        ip = xff.split(",")[0].strip() if xff else request.META.get("REMOTE_ADDR")
        set_audit_context(user=user, ip_address=ip, user_agent=request.META.get("HTTP_USER_AGENT", ""))

        if getattr(user, "is_frozen", False) or not getattr(user, "is_active", True):
            raise AccountFrozenError()

        if getattr(user, "must_change_password", False) and not getattr(
            view, "allow_when_password_change_required", False
        ):
            raise PasswordChangeRequiredError()

        if (
            getattr(user, "role", None) == "VICE_PRESIDENT"
            and request.method in ("POST", "PUT", "PATCH", "DELETE")
            and not getattr(view, "vp_write_allowed", False)
        ):
            raise ReadOnlyChangeRequestError()

        if getattr(view, "allow_authenticated_only", False):
            return True

        perm_code = self._resolve_perm_code(request, view)
        if not perm_code:
            return False

        return has_perm(user, perm_code)

    def has_object_permission(self, request, view, obj):
        if getattr(view, "allow_public", False) or getattr(view, "allow_authenticated_only", False):
            return True
        perm_code = self._resolve_perm_code(request, view)
        if not perm_code:
            return False
        return has_perm(request.user, perm_code, obj=obj)
