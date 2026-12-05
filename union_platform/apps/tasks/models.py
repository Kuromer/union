from django.conf import settings
from django.db import models
from django.utils import timezone
from common.models import BaseModel


class Task(BaseModel):
    class Priority(models.TextChoices):
        LOW = "LOW", "منخفضة"
        MEDIUM = "MEDIUM", "متوسطة"
        HIGH = "HIGH", "عالية"
        URGENT = "URGENT", "عاجلة"

    title = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    team = models.ForeignKey("teams.Team", on_delete=models.PROTECT, related_name="tasks")
    priority = models.CharField(max_length=15, choices=Priority.choices, default=Priority.MEDIUM, db_index=True)
    deadline = models.DateTimeField(db_index=True)
    event = models.ForeignKey(
        "events.Event", null=True, blank=True, on_delete=models.SET_NULL, related_name="tasks"
    )
    is_archived = models.BooleanField(default=False, db_index=True)

    class Meta:
        ordering = ["deadline", "-created_at"]
        indexes = [
            models.Index(fields=["team", "is_archived", "deadline"]),
            models.Index(fields=["is_archived", "deadline"]),
            models.Index(fields=["event", "is_archived"]),
        ]

    @property
    def overall_status(self) -> str:
        # Read via `.all()` so prefetched `assignments` cache is reused without extra SQL queries.
        statuses = [a.status for a in self.assignments.all()]
        if not statuses:
            return "NEW"
        if all(s == TaskAssignment.Status.ACCEPTED for s in statuses):
            return "ACCEPTED"
        if any(s == TaskAssignment.Status.RETURNED for s in statuses):
            return "RETURNED"
        if any(s == TaskAssignment.Status.SUBMITTED for s in statuses):
            return "SUBMITTED"
        if any(s == TaskAssignment.Status.IN_PROGRESS for s in statuses):
            return "IN_PROGRESS"
        return "NEW"

    @property
    def is_overdue(self) -> bool:
        if self.is_archived or self.deadline >= timezone.now():
            return False
        assigns = list(self.assignments.all())
        if not assigns:
            return True
        done_statuses = {TaskAssignment.Status.ACCEPTED, TaskAssignment.Status.SUBMITTED}
        return any(a.status not in done_statuses for a in assigns)

    def __str__(self):
        return f"{self.title} ({self.team.code})"


class TaskAttachment(BaseModel):
    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name="attachments")
    file_path = models.CharField(max_length=255)
    original_name = models.CharField(max_length=255, blank=True)
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)


class TaskAssignment(BaseModel):
    class Status(models.TextChoices):
        NEW = "NEW", "جديدة"
        IN_PROGRESS = "IN_PROGRESS", "قيد التنفيذ"
        SUBMITTED = "SUBMITTED", "تم التسليم"
        RETURNED = "RETURNED", "مرتجعة"
        ACCEPTED = "ACCEPTED", "مقبولة"

    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name="assignments")
    assignee = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="task_assignments"
    )
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.NEW, db_index=True)
    assigned_at = models.DateTimeField(auto_now_add=True)
    accepted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        unique_together = ("task", "assignee")
        ordering = ["assigned_at"]
        indexes = [
            models.Index(fields=["assignee", "status"]),
            models.Index(fields=["task", "status"]),
        ]

    def __str__(self):
        return f"{self.task.title} -> {self.assignee.full_name} ({self.status})"


class TaskSubmission(BaseModel):
    assignment = models.ForeignKey(TaskAssignment, on_delete=models.CASCADE, related_name="submissions")
    version = models.PositiveIntegerField(default=1)
    file_path = models.CharField(max_length=255, blank=True)
    original_name = models.CharField(max_length=255, blank=True)
    link = models.URLField(blank=True)
    note = models.TextField(blank=True)
    is_late = models.BooleanField(default=False)
    submitted_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-version"]
        unique_together = ("assignment", "version")
        indexes = [
            models.Index(fields=["assignment", "-submitted_at"]),
        ]


class SubmissionReview(BaseModel):
    class Decision(models.TextChoices):
        ACCEPTED = "ACCEPTED", "مقبول"
        RETURNED = "RETURNED", "مرتجع"

    submission = models.ForeignKey(TaskSubmission, on_delete=models.CASCADE, related_name="reviews")
    reviewer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    decision = models.CharField(max_length=15, choices=Decision.choices)
    notes = models.TextField(blank=True)
    reviewed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-reviewed_at"]


class TaskStatusHistory(BaseModel):
    assignment = models.ForeignKey(TaskAssignment, on_delete=models.CASCADE, related_name="status_history")
    from_status = models.CharField(max_length=20, blank=True)
    to_status = models.CharField(max_length=20)
    changed_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    changed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["changed_at"]
        indexes = [
            models.Index(fields=["assignment", "changed_at"]),
        ]


class TaskComment(BaseModel):
    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name="comments")
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="task_comments")
    body = models.TextField()
    parent = models.ForeignKey("self", null=True, blank=True, on_delete=models.CASCADE, related_name="replies")
    is_deleted = models.BooleanField(default=False)
    edited_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["created_at"]
        indexes = [
            models.Index(fields=["task", "is_deleted", "created_at"]),
        ]
