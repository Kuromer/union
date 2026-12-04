from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin
from .models import HRAssignment, User


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    list_display = ("username", "full_name", "role", "team", "is_active", "is_frozen", "must_change_password")
    list_filter = ("role", "team", "is_active", "is_frozen")
    search_fields = ("username", "full_name", "email")
    ordering = ("full_name",)
    fieldsets = (
        (None, {"fields": ("username", "password")}),
        ("Personal", {"fields": ("full_name", "email", "phone", "avatar_path")}),
        ("Union Role", {"fields": ("role", "team", "must_change_password")}),
        ("Freeze Status", {"fields": ("is_frozen", "frozen_reason", "frozen_at", "frozen_by", "absence_reset_at")}),
        ("Permissions", {"fields": ("is_active", "is_staff", "is_superuser", "groups", "user_permissions")}),
    )
    add_fieldsets = (
        (None, {"classes": ("wide",), "fields": ("username", "email", "full_name", "role", "team", "password1", "password2")}),
    )


@admin.register(HRAssignment)
class HRAssignmentAdmin(admin.ModelAdmin):
    list_display = ("hr_user", "monitored_team", "start_date", "end_date", "is_active")
    list_filter = ("is_active", "monitored_team")


def _strict_admin_has_permission(request):
    user = getattr(request, "user", None)
    return bool(
        user
        and user.is_active
        and user.is_staff
        and user.is_superuser
        and not getattr(user, "is_frozen", False)
        and user.role != User.Role.PRESIDENT
    )


admin.site.has_permission = _strict_admin_has_permission
