import uuid
from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models


class ImmutableAuditQuerySet(models.QuerySet):
    def update(self, **kwargs):
        raise ValidationError("سجل العمليات ثابت ولا يمكن تعديله.")

    def delete(self):
        raise ValidationError("سجل العمليات ثابت ولا يمكن حذفه.")


class ImmutableAuditManager(models.Manager):
    def get_queryset(self):
        return ImmutableAuditQuerySet(self.model, using=self._db)


class AuditLog(models.Model):
    class Action(models.TextChoices):
        CREATE = "CREATE", "إنشاء"
        UPDATE = "UPDATE", "تعديل"
        DELETE = "DELETE", "حذف"
        READ_SENSITIVE = "READ_SENSITIVE", "قراءة حساسة"
        LOGIN = "LOGIN", "تسجيل دخول"
        LOGIN_FAILED = "LOGIN_FAILED", "فشل دخول"
        FREEZE = "FREEZE", "تجميد"
        UNFREEZE = "UNFREEZE", "فك تجميد"
        APPROVE = "APPROVE", "موافقة"
        REJECT = "REJECT", "رفض"
        EXPORT = "EXPORT", "تصدير"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="audit_logs",
    )
    action = models.CharField(max_length=30, choices=Action.choices, db_index=True)
    model = models.CharField(max_length=100, db_index=True)
    object_id = models.UUIDField(null=True, blank=True, db_index=True)
    changes = models.JSONField(default=dict)
    ip_address = models.CharField(max_length=64, null=True, blank=True)
    user_agent = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    objects = ImmutableAuditManager()

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["created_at", "actor", "model"]),
            models.Index(fields=["-created_at"]),
            models.Index(fields=["actor", "-created_at"]),
            models.Index(fields=["model", "-created_at"]),
            models.Index(fields=["action", "-created_at"]),
            models.Index(fields=["model", "object_id"]),
        ]

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise ValidationError("سجل العمليات ثابت ولا يمكن تعديله.")
        return super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ValidationError("سجل العمليات ثابت ولا يمكن حذفه.")

    def __str__(self):
        return f"{self.action} {self.model} ({self.created_at})"


class ChangeRequest(models.Model):
    class Action(models.TextChoices):
        CREATE = "CREATE", "إنشاء"
        UPDATE = "UPDATE", "تعديل"
        DELETE = "DELETE", "حذف"

    class Status(models.TextChoices):
        PENDING = "PENDING", "معلق"
        APPROVED = "APPROVED", "مقبول"
        REJECTED = "REJECTED", "مرفوض"
        CANCELLED = "CANCELLED", "ملغي"

    ALLOWED_MODELS = [
        ("tasks.Task", "المهام"),
        ("events.Event", "الفعاليات"),
        ("finance.Transaction", "المالية"),
        ("finance.MonthlyBudget", "الميزانيات الشهرية"),
        ("partnerships.Partner", "الشراكات"),
        ("teams.Team", "التيمات"),
        ("meetings.Meeting", "الاجتماعات"),
        ("announcements.Announcement", "الإعلانات"),
        ("accounts.User", "حسابات الأعضاء"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="change_requests",
    )
    action = models.CharField(max_length=10, choices=Action.choices)
    target_model = models.CharField(max_length=50, choices=ALLOWED_MODELS)
    target_object_id = models.UUIDField(null=True, blank=True)
    payload = models.JSONField(default=dict)
    base_updated_at = models.DateTimeField(null=True, blank=True)
    reason = models.TextField(blank=True, default="")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING, db_index=True)
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="reviewed_change_requests",
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    review_note = models.TextField(blank=True)
    applied_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["status", "-created_at"]),
            models.Index(fields=["requested_by", "status", "-created_at"]),
            models.Index(fields=["target_model", "target_object_id"]),
        ]

    def __str__(self):
        return f"{self.action} {self.target_model} [{self.status}]"
