from django.contrib import admin
from .models import Permission, RolePermission


@admin.register(Permission)
class PermissionAdmin(admin.ModelAdmin):
    list_display = ("code", "module", "description")
    list_filter = ("module",)
    search_fields = ("code", "description")


@admin.register(RolePermission)
class RolePermissionAdmin(admin.ModelAdmin):
    list_display = ("role", "permission", "scope")
    list_filter = ("role", "scope", "permission__module")
    search_fields = ("permission__code", "role")
    list_editable = ("scope",)
