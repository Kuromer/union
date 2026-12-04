from django.contrib import admin
from .models import Event, EventChecklistItem, EventLogisticsItem


@admin.register(Event)
class EventAdmin(admin.ModelAdmin):
    list_display = ("title", "type", "status", "start_datetime", "end_datetime", "budget_planned")
    list_filter = ("type", "status")
    search_fields = ("title", "location")


@admin.register(EventChecklistItem)
class EventChecklistItemAdmin(admin.ModelAdmin):
    list_display = ("title", "event", "team", "is_done", "due_date")
    list_filter = ("is_done", "team")


@admin.register(EventLogisticsItem)
class EventLogisticsItemAdmin(admin.ModelAdmin):
    list_display = ("name", "event", "quantity", "status", "estimated_cost", "actual_cost")
    list_filter = ("status",)
