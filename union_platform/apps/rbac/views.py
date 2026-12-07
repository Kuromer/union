from rest_framework import serializers, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView
from apps.accounts.models import User
from .models import RolePermission
from .services import seed_default_rbac


class RolePermissionSerializer(serializers.ModelSerializer):
    code = serializers.CharField(source="permission.code", read_only=True)
    module = serializers.CharField(source="permission.module", read_only=True)
    description = serializers.CharField(source="permission.description", read_only=True)

    class Meta:
        model = RolePermission
        fields = ["id", "role", "code", "module", "description", "scope"]


class RbacMatrixView(APIView):
    required_permission = "rbac.view"

    def get(self, request):
        seed_default_rbac()
        rows = RolePermission.objects.select_related("permission").order_by("role", "permission__module", "permission__code")
        return Response(RolePermissionSerializer(rows, many=True).data)

    def patch(self, request):
        from apps.audit.services import log_action

        if not getattr(request.user, "is_superuser", False):
            raise PermissionDenied("تعديل مصفوفة الصلاحيات متاح لحساب الإدارة العليا (shiro) فقط.")

        rp_id = request.data.get("id")
        new_scope = request.data.get("scope")
        allowed_scopes = {c for c, _ in RolePermission.Scope.choices}
        if not rp_id or new_scope not in allowed_scopes:
            return Response(
                {"code": "VALIDATION_ERROR", "detail": "معرف الصلاحية أو النطاق غير صحيح."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        rp = RolePermission.objects.select_related("permission").filter(pk=rp_id).first()
        if not rp:
            return Response({"code": "NOT_FOUND", "detail": "الصلاحية غير موجودة."}, status=status.HTTP_404_NOT_FOUND)
        old_scope = rp.scope
        if old_scope != new_scope:
            rp.scope = new_scope
            rp.save(update_fields=["scope", "updated_at"])
            log_action(
                actor=request.user,
                action="UPDATE",
                model="rbac.RolePermission",
                object_id=rp.pk,
                changes={"role": rp.role, "code": rp.permission.code, "scope": {"old": old_scope, "new": new_scope}},
                request=request,
            )
        return Response(RolePermissionSerializer(rp).data)
