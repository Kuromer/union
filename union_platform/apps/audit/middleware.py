from contextvars import ContextVar

_current_request_meta: ContextVar[dict] = ContextVar("audit_request_meta", default={})


def set_audit_context(user=None, ip_address=None, user_agent=""):
    _current_request_meta.set(
        {
            "user": user,
            "ip_address": ip_address,
            "user_agent": user_agent[:500] if user_agent else "",
        }
    )


def get_audit_context() -> dict:
    return _current_request_meta.get()


class AuditContextMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        xff = request.META.get("HTTP_X_FORWARDED_FOR")
        ip = xff.split(",")[0].strip() if xff else request.META.get("REMOTE_ADDR")
        ua = request.META.get("HTTP_USER_AGENT", "")
        user = getattr(request, "user", None)
        set_audit_context(user=user, ip_address=ip, user_agent=ua)
        try:
            response = self.get_response(request)
        finally:
            set_audit_context()
        return response
