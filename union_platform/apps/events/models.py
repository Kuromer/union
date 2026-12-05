from decimal import Decimal
from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from common.models import BaseModel


class Event(BaseModel):
    class Type(models.TextChoices):
        WORKSHOP = "WORKSHOP", "ورشة عمل"
        SEMINAR = "SEMINAR", "ندوة"
        OTHER = "OTHER", "أخرى"

    class Status(models.TextChoices):
        DRAFT = "DRAFT", "مسودة"
        PLANNING = "PLANNING", "قيد التخطيط"
        DONE = "DONE", "منتهية"
        CANCELLED = "CANCELLED", "ملغاة"

    title = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    type = models.CharField(max_length=80, default="عام")
    start_datetime = models.DateTimeField()
    end_datetime = models.DateTimeField()
    location = models.CharField(max_length=255, blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.DRAFT, db_index=True)
    responsible_teams = models.ManyToManyField("teams.Team", related_name="events", blank=True)
    lead = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="led_events",
    )
    budget_planned = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))

    class Meta:
        ordering = ["-start_datetime"]
        indexes = [
            models.Index(fields=["status", "-start_datetime"]),
            models.Index(fields=["start_datetime", "end_datetime"]),
        ]

    def clean(self):
        super().clean()
        if self.end_datetime and self.start_datetime and self.end_datetime <= self.start_datetime:
            raise ValidationError({"end_datetime": "وقت انتهاء الفعالية يجب أن يكون بعد وقت البداية."})
        if self.budget_planned is not None and self.budget_planned < Decimal("0.00"):
            raise ValidationError({"budget_planned": "الميزانية المخططة لا يمكن أن تكون سالبة."})

    def __str__(self):
        return f"{self.title} ({self.status})"


class EventChecklistItem(BaseModel):
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name="checklist_items")
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    team = models.ForeignKey("teams.Team", on_delete=models.PROTECT, related_name="event_checklist_items")
    assigned_to = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="assigned_checklist_items",
    )
    due_date = models.DateTimeField(null=True, blank=True)
    is_done = models.BooleanField(default=False)
    done_at = models.DateTimeField(null=True, blank=True)
    done_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="completed_checklist_items",
    )

    class Meta:
        ordering = ["is_done", "due_date", "created_at"]
        indexes = [
            models.Index(fields=["event", "is_done", "due_date"]),
            models.Index(fields=["event", "team"]),
        ]


class EventLogisticsItem(BaseModel):
    class Status(models.TextChoices):
        NEEDED = "NEEDED", "مطلوب"
        ORDERED = "ORDERED", "تم الطلب"
        READY = "READY", "جاهز"
        RETURNED = "RETURNED", "تم الإرجاع"

    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name="logistics_items")
    team = models.ForeignKey(
        "teams.Team", null=True, blank=True, on_delete=models.PROTECT, related_name="event_logistics_items"
    )
    name = models.CharField(max_length=200)
    quantity = models.PositiveIntegerField(default=1)
    estimated_cost = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    actual_cost = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    supplier = models.CharField(max_length=150, blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.NEEDED)
    responsible = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="logistics_responsibilities",
    )
    notes = models.TextField(blank=True)

    class Meta:
        ordering = ["created_at"]
        indexes = [
            models.Index(fields=["event", "created_at"]),
            models.Index(fields=["event", "status"]),
        ]
