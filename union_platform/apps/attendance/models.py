from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q
from common.models import BaseModel


class AttendanceRecord(BaseModel):
    class Status(models.TextChoices):
        PRESENT = "PRESENT", "حاضر"
        ABSENT_EXCUSED = "ABSENT_EXCUSED", "غياب بعذر"
        ABSENT_UNEXCUSED = "ABSENT_UNEXCUSED", "غياب بدون عذر"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="attendance_records"
    )
    meeting = models.ForeignKey(
        "meetings.Meeting", null=True, blank=True, on_delete=models.CASCADE, related_name="attendance_records"
    )
    event = models.ForeignKey(
        "events.Event", null=True, blank=True, on_delete=models.CASCADE, related_name="attendance_records"
    )
    status = models.CharField(max_length=20, choices=Status.choices, db_index=True)
    excuse_reason = models.TextField(blank=True)
    recorded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="recorded_attendances"
    )
    recorded_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-recorded_at"]
        indexes = [
            models.Index(fields=["user", "status", "recorded_at"]),
            models.Index(fields=["meeting", "status"]),
            models.Index(fields=["event", "status"]),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "meeting"],
                condition=Q(meeting__isnull=False),
                name="unique_attendance_user_meeting",
            ),
            models.UniqueConstraint(
                fields=["user", "event"],
                condition=Q(event__isnull=False),
                name="unique_attendance_user_event",
            ),
        ]

    def clean(self):
        super().clean()
        if bool(self.meeting_id) == bool(self.event_id):
            raise ValidationError("يجب ربط سجل الحضور باجتماع أو فعالية واحدة فقط.")
        if self.status == self.Status.ABSENT_EXCUSED and not self.excuse_reason.strip():
            raise ValidationError({"excuse_reason": "سبب العذر إجباري في حالة الغياب بعذر."})
