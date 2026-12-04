from django.contrib import admin
from .models import AttendanceRecord


@admin.register(AttendanceRecord)
class AttendanceRecordAdmin(admin.ModelAdmin):
    list_display = ("user", "meeting", "event", "status", "recorded_by", "recorded_at")
    list_filter = ("status",)
    search_fields = ("user__full_name",)
