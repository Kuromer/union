from django.contrib import admin
from .models import Criterion, HRScore, HRScoreItem, HeadScore, HeadScoreItem, ScoringPeriod


@admin.register(ScoringPeriod)
class ScoringPeriodAdmin(admin.ModelAdmin):
    list_display = ("name", "start_date", "end_date", "status")
    list_filter = ("status",)


@admin.register(Criterion)
class CriterionAdmin(admin.ModelAdmin):
    list_display = ("name", "kind", "max_points", "is_active")
    list_filter = ("kind", "is_active")


class HRScoreItemInline(admin.TabularInline):
    model = HRScoreItem
    extra = 0


@admin.register(HRScore)
class HRScoreAdmin(admin.ModelAdmin):
    list_display = ("period", "member", "monitor", "total")
    list_filter = ("period",)
    inlines = [HRScoreItemInline]


class HeadScoreItemInline(admin.TabularInline):
    model = HeadScoreItem
    extra = 0


@admin.register(HeadScore)
class HeadScoreAdmin(admin.ModelAdmin):
    list_display = ("period", "member", "head", "total", "status")
    list_filter = ("period", "status")
    inlines = [HeadScoreItemInline]
