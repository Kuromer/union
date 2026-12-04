from django.contrib import admin
from .models import Announcement, AnnouncementRead, Notification


@admin.register(Announcement)
class AnnouncementAdmin(admin.ModelAdmin):
    list_display = ("title", "scope", "priority", "is_pinned", "is_deleted", "created_at")
    list_filter = ("scope", "priority", "is_pinned", "is_deleted")


@admin.register(AnnouncementRead)
class AnnouncementReadAdmin(admin.ModelAdmin):
    list_display = ("announcement", "user", "read_at")


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = ("recipient", "type", "title", "is_read", "created_at")
    list_filter = ("type", "is_read")
