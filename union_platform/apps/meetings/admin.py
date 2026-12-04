from django.contrib import admin
from .models import Meeting, Minutes


@admin.register(Meeting)
class MeetingAdmin(admin.ModelAdmin):
    list_display = ("title", "type", "team", "date", "status")
    list_filter = ("type", "status", "team")


@admin.register(Minutes)
class MinutesAdmin(admin.ModelAdmin):
    list_display = ("meeting", "status", "written_by", "finalized_at")
    list_filter = ("status",)
