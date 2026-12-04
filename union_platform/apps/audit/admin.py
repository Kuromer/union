from django.contrib import admin
from .models import AuditLog, ChangeRequest


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ("created_at", "actor", "action", "model", "object_id", "ip_address")
    list_filter = ("action", "model")
    search_fields = ("model", "actor__username")
    readonly_fields = ("id", "actor", "action", "model", "object_id", "changes", "ip_address", "user_agent", "created_at")

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(ChangeRequest)
class ChangeRequestAdmin(admin.ModelAdmin):
    list_display = ("action", "target_model", "requested_by", "status", "created_at")
    list_filter = ("status", "action", "target_model")
    search_fields = ("reason", "requested_by__username")
