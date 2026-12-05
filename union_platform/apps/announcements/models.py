from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from common.models import BaseModel


class Announcement(BaseModel):
    class Scope(models.TextChoices):
        ALL = "ALL", "الاتحاد كله"
        TEAMS = "TEAMS", "تيمات محددة"

    class Priority(models.TextChoices):
        NORMAL = "NORMAL", "عادي"
        IMPORTANT = "IMPORTANT", "مهم"

    title = models.CharField(max_length=200)
    body = models.TextField()
    scope = models.CharField(max_length=10, choices=Scope.choices, default=Scope.ALL)
    teams = models.ManyToManyField("teams.Team", related_name="announcements", blank=True)
    priority = models.CharField(max_length=15, choices=Priority.choices, default=Priority.NORMAL)
    is_pinned = models.BooleanField(default=False)
    publish_at = models.DateTimeField(null=True, blank=True)
    expires_at = models.DateTimeField(null=True, blank=True)
    is_deleted = models.BooleanField(default=False, db_index=True)

    class Meta:
        ordering = ["-is_pinned", "-created_at"]
        indexes = [
            models.Index(fields=["is_deleted", "-is_pinned", "-created_at"]),
            models.Index(fields=["publish_at", "expires_at"]),
        ]

    def clean(self):
        super().clean()
        if self.publish_at and self.expires_at and self.expires_at <= self.publish_at:
            raise ValidationError({"expires_at": "وقت انتهاء الإعلان يجب أن يكون بعد وقت النشر."})

    def __str__(self):
        return self.title


class AnnouncementRead(BaseModel):
    announcement = models.ForeignKey(Announcement, on_delete=models.CASCADE, related_name="reads")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="announcement_reads")
    read_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("announcement", "user")
        indexes = [
            models.Index(fields=["user", "announcement"]),
        ]


class Notification(BaseModel):
    class Type(models.TextChoices):
        TASK_ASSIGNED = "TASK_ASSIGNED", "إسناد مهمة"
        TASK_SUBMITTED = "TASK_SUBMITTED", "تسليم مهمة"
        TASK_ACCEPTED = "TASK_ACCEPTED", "قبول مهمة"
        TASK_RETURNED = "TASK_RETURNED", "إرجاع مهمة"
        TASK_DEADLINE_SOON = "TASK_DEADLINE_SOON", "اقتراب موعد التسليم"
        TASK_OVERDUE = "TASK_OVERDUE", "تأخر موعد التسليم"
        TASK_COMMENT = "TASK_COMMENT", "تعليق على مهمة"
        ANNOUNCEMENT = "ANNOUNCEMENT", "إعلان جديد"
        ABSENCE_WARNING = "ABSENCE_WARNING", "تحذير غياب"
        ACCOUNT_FROZEN = "ACCOUNT_FROZEN", "تجميد حساب"
        CHANGE_REQUEST_NEW = "CHANGE_REQUEST_NEW", "طلب تعديل جديد"
        CHANGE_REQUEST_DECIDED = "CHANGE_REQUEST_DECIDED", "قرار طلب التعديل"
        PARTNERSHIP_EXPIRING = "PARTNERSHIP_EXPIRING", "قرب انتهاء شراكة"

    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="notifications"
    )
    type = models.CharField(max_length=35, choices=Type.choices, db_index=True)
    title = models.CharField(max_length=255)
    body = models.TextField(blank=True)
    related_model = models.CharField(max_length=100, blank=True)
    related_id = models.UUIDField(null=True, blank=True)
    is_read = models.BooleanField(default=False, db_index=True)
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["is_read", "-created_at"]
        indexes = [
            models.Index(fields=["recipient", "is_read", "-created_at"]),
            models.Index(fields=["recipient", "-created_at"]),
        ]


class NotificationLog(BaseModel):
    recipient = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    notif_type = models.CharField(max_length=35)
    related_id = models.UUIDField()
    bucket_key = models.CharField(max_length=50)

    class Meta:
        unique_together = ("recipient", "notif_type", "related_id", "bucket_key")
