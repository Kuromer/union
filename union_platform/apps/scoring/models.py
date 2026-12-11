from decimal import Decimal
from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from common.models import BaseModel


class ScoringPeriod(BaseModel):
    class Status(models.TextChoices):
        OPEN = "OPEN", "مفتوحة"
        CLOSED = "CLOSED", "مغلقة"

    name = models.CharField(max_length=120, unique=True)
    start_date = models.DateField()
    end_date = models.DateField()
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.OPEN)
    closed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="closed_periods",
    )
    closed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-start_date"]
        indexes = [
            models.Index(fields=["status", "-start_date"]),
            models.Index(fields=["start_date", "end_date"]),
        ]

    def clean(self):
        super().clean()
        if self.end_date and self.start_date and self.end_date < self.start_date:
            raise ValidationError({"end_date": "تاريخ الانتهاء يجب أن يكون بعد تاريخ البداية."})

    def __str__(self):
        return f"{self.name} ({self.status})"


class Criterion(BaseModel):
    class Kind(models.TextChoices):
        HR = "HR", "معيار HR"
        HEAD = "HEAD", "معيار الهيد"

    name = models.CharField(max_length=150)
    kind = models.CharField(max_length=10, choices=Kind.choices, db_index=True)
    max_points = models.DecimalField(max_digits=6, decimal_places=2)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["kind", "name"]
        unique_together = ("name", "kind")
        indexes = [
            models.Index(fields=["kind", "is_active", "name"]),
        ]

    def clean(self):
        super().clean()
        if self.max_points is not None and self.max_points <= Decimal("0"):
            raise ValidationError({"max_points": "الدرجة القصوى يجب أن تكون أكبر من صفر."})

    def __str__(self):
        return f"[{self.kind}] {self.name} ({self.max_points})"


class HRScore(BaseModel):
    period = models.ForeignKey(ScoringPeriod, on_delete=models.PROTECT, related_name="hr_scores")
    member = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="hr_scores_received"
    )
    monitor = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="hr_scores_given"
    )
    total = models.DecimalField(max_digits=7, decimal_places=2, default=Decimal("0.00"))
    note = models.TextField(blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["period", "-created_at"]),
        ]
        constraints = [
            models.UniqueConstraint(fields=["period", "member"], name="unique_hr_score_per_period_member")
        ]

    def __str__(self):
        return f"HRScore({self.member_id}, {self.period_id})"


class HRScoreItem(BaseModel):
    hr_score = models.ForeignKey(HRScore, on_delete=models.CASCADE, related_name="items")
    criterion = models.ForeignKey(Criterion, on_delete=models.PROTECT)
    points = models.DecimalField(max_digits=6, decimal_places=2)

    class Meta:
        unique_together = ("hr_score", "criterion")


class HeadScore(BaseModel):
    class Status(models.TextChoices):
        DRAFT = "DRAFT", "مسودة"
        SUBMITTED = "SUBMITTED", "مرسل"

    period = models.ForeignKey(ScoringPeriod, on_delete=models.PROTECT, related_name="head_scores")
    member = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="head_scores_received"
    )
    head = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="head_scores_given"
    )
    bonus = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal("0.00"))
    total = models.DecimalField(max_digits=7, decimal_places=2, default=Decimal("0.00"))
    note = models.TextField(blank=True)
    status = models.CharField(max_length=15, choices=Status.choices, default=Status.DRAFT)
    submitted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["period", "status"]),
            models.Index(fields=["head", "period"]),
        ]
        constraints = [
            models.UniqueConstraint(fields=["period", "member"], name="unique_head_score_per_period_member")
        ]

    def __str__(self):
        return f"HeadScore({self.member_id}, {self.period_id})"


class HeadScoreItem(BaseModel):
    head_score = models.ForeignKey(HeadScore, on_delete=models.CASCADE, related_name="items")
    criterion = models.ForeignKey(Criterion, on_delete=models.PROTECT)
    points = models.DecimalField(max_digits=6, decimal_places=2)

    class Meta:
        unique_together = ("head_score", "criterion")


class TaskScore(BaseModel):
    """Per-task evaluation given by HEAD or HR, automatically summed into monthly Head/HR scoring columns."""

    task = models.ForeignKey("tasks.Task", on_delete=models.CASCADE, related_name="task_scores")
    period = models.ForeignKey(ScoringPeriod, on_delete=models.PROTECT, related_name="task_scores")
    member = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="task_scores_received"
    )
    evaluator = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="task_scores_given"
    )
    kind = models.CharField(max_length=10, choices=Criterion.Kind.choices, db_index=True)
    deadline_points = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal("0.00"))
    quality_points = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal("0.00"))
    points = models.DecimalField(max_digits=6, decimal_places=2)
    note = models.TextField(blank=True)

    class Meta:
        ordering = ["-updated_at"]
        indexes = [
            models.Index(fields=["period", "kind", "member"]),
            models.Index(fields=["task", "kind"]),
        ]
        constraints = [
            models.UniqueConstraint(fields=["task", "member", "kind"], name="unique_task_score_per_member_kind")
        ]

    def clean(self):
        super().clean()
        if self.points is not None and self.points < Decimal("0"):
            raise ValidationError({"points": "الدرجة لا يمكن أن تكون سالبة."})

    def __str__(self):
        return f"TaskScore({self.kind}, {self.task_id}, {self.member_id}: {self.points})"


class HRMonthlyReport(BaseModel):
    """Monthly report uploaded by Head HR covering HR team status and member performance."""

    period = models.ForeignKey(ScoringPeriod, on_delete=models.PROTECT, related_name="hr_reports")
    title = models.CharField(max_length=200)
    notes = models.TextField(blank=True)
    file_path = models.CharField(max_length=255)
    original_name = models.CharField(max_length=255, blank=True)
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="uploaded_hr_reports",
    )

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["period", "-created_at"]),
        ]

    def __str__(self):
        return f"HRMonthlyReport({self.period_id}: {self.title})"
