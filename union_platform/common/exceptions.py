from rest_framework import status
from rest_framework.exceptions import (
    APIException,
    AuthenticationFailed,
    NotAuthenticated,
    NotFound,
    PermissionDenied,
    Throttled,
    ValidationError,
)


class ConflictError(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "تعارض في حالة العنصر أو تكرار غير مسموح."
    default_code = "CONFLICT"


class AccountFrozenError(APIException):
    status_code = status.HTTP_403_FORBIDDEN
    default_detail = "الحساب مجمد حالياً ولا يمكنه تنفيذ هذا الإجراء."
    default_code = "ACCOUNT_FROZEN"


class PasswordChangeRequiredError(APIException):
    status_code = status.HTTP_403_FORBIDDEN
    default_detail = "يجب تغيير كلمة المرور أولاً قبل استخدام المنصة."
    default_code = "PASSWORD_CHANGE_REQUIRED"


class ReadOnlyChangeRequestError(APIException):
    status_code = status.HTTP_403_FORBIDDEN
    default_detail = "حساب نائب الرئيس للقراءة فقط. يرجى تقديم طلب تعديل للرئيس."
    default_code = "READ_ONLY_USE_CHANGE_REQUEST"


def _extract_detail_and_fields(data):
    if isinstance(data, dict):
        if "detail" in data and len(data) == 1:
            return str(data["detail"]), None
        non_field = data.get("non_field_errors")
        detail = str(non_field[0]) if isinstance(non_field, list) and non_field else "بيانات غير صالحة."
        fields = {k: v for k, v in data.items() if k != "non_field_errors"}
        return detail, fields or None
    if isinstance(data, list) and data:
        return str(data[0]), None
    return str(data), None


def custom_exception_handler(exc, context):
    from rest_framework.views import exception_handler

    response = exception_handler(exc, context)
    if response is None:
        return None

    code = "ERROR"
    if isinstance(exc, ValidationError):
        code = "VALIDATION_ERROR"
    elif isinstance(exc, (NotAuthenticated, AuthenticationFailed)):
        code = "AUTHENTICATION_FAILED"
    elif isinstance(exc, PermissionDenied):
        code = getattr(exc, "default_code", "PERMISSION_DENIED").upper()
    elif isinstance(exc, NotFound):
        code = "NOT_FOUND"
    elif isinstance(exc, Throttled):
        code = "RATE_LIMITED"
    elif isinstance(exc, APIException):
        raw_code = exc.get_codes()
        if isinstance(raw_code, str):
            code = raw_code.upper()
        else:
            code = getattr(exc, "default_code", "API_ERROR").upper()

    detail, fields = _extract_detail_and_fields(response.data)
    payload = {
        "code": code,
        "detail": detail,
    }
    if fields:
        payload["fields"] = fields

    response.data = payload
    return response
