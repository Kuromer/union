from django.contrib import admin
from .models import MonthlyBudget, Transaction


@admin.register(Transaction)
class TransactionAdmin(admin.ModelAdmin):
    list_display = ("date", "type", "amount", "currency", "category", "event", "is_void")
    list_filter = ("type", "category", "is_void")
    search_fields = ("reason",)


@admin.register(MonthlyBudget)
class MonthlyBudgetAdmin(admin.ModelAdmin):
    list_display = ("month", "planned_budget", "notes")
    ordering = ("-month",)
