from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView
from .models import RolePermission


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
        rows = RolePermission.objects.select_related("permission").all()
        return Response(RolePermissionSerializer(rows, many=True).data)
