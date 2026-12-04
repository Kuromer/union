from django.contrib import admin
from .models import Partner, PartnerContractFile


@admin.register(Partner)
class PartnerAdmin(admin.ModelAdmin):
    list_display = ("name", "start_date", "end_date", "is_archived")
    list_filter = ("is_archived",)
    search_fields = ("name",)


@admin.register(PartnerContractFile)
class PartnerContractFileAdmin(admin.ModelAdmin):
    list_display = ("title", "partner", "uploaded_by", "created_at")
