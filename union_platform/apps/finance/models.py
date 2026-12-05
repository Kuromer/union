from decimal import Decimal
from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from common.models import BaseModel


class Transaction(BaseModel):
    class Type(models.TextChoices):
        IN = "IN", "داخل"
        OUT = "OUT", "خارج"

    class Category(models.TextChoices):
        SPONSORSHIP = "SPONSORSHIP", "رعاية"
        TICKETS = "TICKETS", "تذاكر"
        SUPPLIES = "SUPPLIES", "مستلزمات"
        VENUE = "VENUE", "مكان"
        PRINTING = "PRINTING", "طباعة"
        OTHER = "OTHER", "أخرى"

    type = models.CharField(max_length=5, choices=Type.choices, db_index=True)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    currency = models.CharField(max_length=10, default="EGP")
    reason = models.TextField()
    category = models.CharField(max_length=20, choices=Category.choices, default=Category.OTHER, db_index=True)
    date = models.DateField(db_index=True)
    event = models.ForeignKey(
        "events.Event",
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="transactions",
    )
    attachment_path = models.CharField(max_length=255, blank=True)
    attachment_name = models.CharField(max_length=255, blank=True)
    recorded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="recorded_transactions",
    )
    is_void = models.BooleanField(default=False, db_index=True)
    void_reason = models.TextField(blank=True)
    voided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="voided_transactions",
    )
    voided_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-date", "-created_at"]
        indexes = [
            models.Index(fields=["is_void", "type", "date"]),
            models.Index(fields=["is_void", "-date", "-created_at"]),
            models.Index(fields=["event", "is_void", "type"]),
        ]

    def clean(self):
        super().clean()
        if self.amount is not None and self.amount <= Decimal("0.00"):
            raise ValidationError({"amount": "المبلغ يجب أن يكون أكبر من صفر."})
        if self.event_id and self.event.status == "CANCELLED":
            raise ValidationError({"event": "لا يمكن ربط عملية مالية بفعالية ملغاة."})

    def __str__(self):
        return f"{self.type} {self.amount} {self.currency} - {self.reason[:30]}"


class MonthlyBudget(BaseModel):
    month = models.DateField(unique=True, help_text="أول يوم في الشهر (YYYY-MM-01)")
    planned_budget = models.DecimalField(max_digits=12, decimal_places=2)
    notes = models.TextField(blank=True)

    class Meta:
        ordering = ["-month"]

    def clean(self):
        super().clean()
        if self.planned_budget is not None and self.planned_budget < Decimal("0.00"):
            raise ValidationError({"planned_budget": "الميزانية المخططة لا يمكن أن تكون سالبة."})

    def __str__(self):
        return f"{self.month.strftime('%Y-%m')}: {self.planned_budget}"
