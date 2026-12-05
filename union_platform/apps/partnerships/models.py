from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.utils import timezone
from common.models import BaseModel


class Partner(BaseModel):
    name = models.CharField(max_length=200)
    logo_path = models.CharField(max_length=255, blank=True)
    description = models.TextField(blank=True)
    website = models.URLField(blank=True)
    start_date = models.DateField()
    end_date = models.DateField()

    # President-only confidential fields
    contact_person = models.CharField(max_length=150, blank=True)
    phone = models.CharField(max_length=30, blank=True)
    email = models.EmailField(blank=True)
    agreement_notes = models.TextField(blank=True)

    is_archived = models.BooleanField(default=False, db_index=True)

    class Meta:
        ordering = ["-start_date", "name"]
        indexes = [
            models.Index(fields=["is_archived", "start_date", "end_date"]),
            models.Index(fields=["-start_date", "name"]),
        ]

    @property
    def computed_status(self) -> str:
        today = timezone.localdate()
        if today < self.start_date:
            return "UPCOMING"
        if today > self.end_date:
            return "EXPIRED"
        return "ACTIVE"

    def clean(self):
        super().clean()
        if self.end_date and self.start_date and self.end_date <= self.start_date:
            raise ValidationError({"end_date": "تاريخ انتهاء الشراكة يجب أن يكون بعد تاريخ البداية."})

    def __str__(self):
        return f"{self.name} ({self.computed_status})"


class PartnerContractFile(BaseModel):
    partner = models.ForeignKey(Partner, on_delete=models.CASCADE, related_name="contract_files")
    file_path = models.CharField(max_length=255)
    original_name = models.CharField(max_length=255, blank=True)
    title = models.CharField(max_length=200)
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="uploaded_contracts"
    )

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["partner", "-created_at"]),
        ]
