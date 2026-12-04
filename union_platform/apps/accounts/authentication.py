from drf_spectacular.extensions import OpenApiAuthenticationExtension
from rest_framework_simplejwt.authentication import JWTAuthentication
from common.exceptions import AccountFrozenError


class UnionJWTAuthentication(JWTAuthentication):
    """
    Custom JWT authentication that enforces `is_active` and `is_frozen`
    on every authenticated request so frozen/deactivated users are blocked immediately.
    """

    def authenticate(self, request):
        result = super().authenticate(request)
        if result is not None:
            user, _token = result
            from apps.audit.middleware import get_audit_context, set_audit_context
            ctx = get_audit_context()
            set_audit_context(
                user=user,
                ip_address=ctx.get("ip_address"),
                user_agent=ctx.get("user_agent", ""),
            )
        return result

    def get_user(self, validated_token):
        user = super().get_user(validated_token)
        if not user.is_active or user.is_frozen:
            raise AccountFrozenError()
        return user


class UnionJWTAuthenticationScheme(OpenApiAuthenticationExtension):
    target_class = "apps.accounts.authentication.UnionJWTAuthentication"
    name = "BearerAuth"

    def get_security_definition(self, auto_schema):
        return {
            "type": "http",
            "scheme": "bearer",
            "bearerFormat": "JWT",
        }
