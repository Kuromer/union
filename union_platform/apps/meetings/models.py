from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from common.models import BaseModel


class Meeting(BaseModel):
    class Type(models.TextChoices):
        TEAM = "TEAM", "اجتماع تيم"
        GENERAL = "GENERAL", "اجتماع عام"
        EXEC = "EXEC", "اجتماع قيادات"

    class Status(models.TextChoices):
        PLANNED = "PLANNED", "مجدول"
        HELD = "HELD", "منعقد"
        CANCELLED = "CANCELLED", "ملغي"

    title = models.CharField(max_length=200)
    type = models.CharField(max_length=15, choices=Type.choices, default=Type.TEAM, db_index=True)
    team = models.ForeignKey(
        "teams.Team", null=True, blank=True, on_delete=models.PROTECT, related_name="meetings"
    )
    event = models.ForeignKey(
        "events.Event", null=True, blank=True, on_delete=models.SET_NULL, related_name="meetings"
    )
    date = models.DateField(db_index=True)
    start_time = models.TimeField()
    end_time = models.TimeField(null=True, blank=True)
    location = models.CharField(max_length=255, blank=True)
    status = models.CharField(max_length=15, choices=Status.choices, default=Status.PLANNED, db_index=True)
    invited = models.ManyToManyField(settings.AUTH_USER_MODEL, related_name="invited_meetings", blank=True)

    class Meta:
        ordering = ["-date", "-start_time"]
        indexes = [
            models.Index(fields=["-date", "-start_time"]),
            models.Index(fields=["team", "-date"]),
            models.Index(fields=["type", "status", "-date"]),
            models.Index(fields=["status", "date"]),
        ]

    def clean(self):
        super().clean()
        if self.type == self.Type.TEAM and not self.team_id:
            raise ValidationError({"team": "يجب تحديد التيم لاجتماع التيم."})
        if self.end_time and self.start_time and self.end_time <= self.start_time:
            raise ValidationError({"end_time": "وقت الانتهاء يجب أن يكون بعد وقت البداية."})

    def __str__(self):
        return f"{self.title} ({self.date})"


class Minutes(BaseModel):
    class Status(models.TextChoices):
        DRAFT = "DRAFT", "مسودة"
        FINAL = "FINAL", "معتمد"

    meeting = models.OneToOneField(Meeting, on_delete=models.CASCADE, related_name="minutes")
    agenda = models.JSONField(default=list)
    discussion = models.TextField(blank=True)
    decisions = models.JSONField(default=list)
    action_items = models.JSONField(default=list)
    next_meeting = models.DateField(null=True, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.DRAFT, db_index=True)
    written_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="written_minutes"
    )
    finalized_at = models.DateTimeField(null=True, blank=True)
    file_path = models.CharField(max_length=255, blank=True)
    original_name = models.CharField(max_length=255, blank=True)

    def __str__(self):
        return f"Minutes: {self.meeting.title} ({self.status})"
