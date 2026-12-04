from django.contrib import admin
from .models import (
    SubmissionReview,
    Task,
    TaskAssignment,
    TaskComment,
    TaskStatusHistory,
    TaskSubmission,
)


@admin.register(Task)
class TaskAdmin(admin.ModelAdmin):
    list_display = ("title", "team", "priority", "deadline", "is_archived")
    list_filter = ("team", "priority", "is_archived")
    search_fields = ("title",)


@admin.register(TaskAssignment)
class TaskAssignmentAdmin(admin.ModelAdmin):
    list_display = ("task", "assignee", "status", "assigned_at", "accepted_at")
    list_filter = ("status",)


@admin.register(TaskSubmission)
class TaskSubmissionAdmin(admin.ModelAdmin):
    list_display = ("assignment", "version", "is_late", "submitted_at")


@admin.register(SubmissionReview)
class SubmissionReviewAdmin(admin.ModelAdmin):
    list_display = ("submission", "reviewer", "decision", "reviewed_at")


@admin.register(TaskStatusHistory)
class TaskStatusHistoryAdmin(admin.ModelAdmin):
    list_display = ("assignment", "from_status", "to_status", "changed_by", "changed_at")


@admin.register(TaskComment)
class TaskCommentAdmin(admin.ModelAdmin):
    list_display = ("task", "author", "is_deleted", "created_at")
