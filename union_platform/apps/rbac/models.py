from django.db import models
from apps.accounts.models import User
from common.models import BaseModel


class Permission(BaseModel):
    code = models.CharField(max_length=100, unique=True)
    module = models.CharField(max_length=50, db_index=True)
    description = models.CharField(max_length=255, blank=True)

    class Meta:
        ordering = ["module", "code"]

    def __str__(self):
        return self.code


class RolePermission(BaseModel):
    class Scope(models.TextChoices):
        ALL = "ALL", "كل التيمات"
        OWN_TEAM = "OWN_TEAM", "تيمه فقط"
        MONITORED_TEAM = "MONITORED_TEAM", "التيم المراقَب"
        OWN = "OWN", "الخاص به فقط"
        READ_ONLY_ALL = "READ_ONLY_ALL", "قراءة للكل"
        NONE = "NONE", "ممنوع"

    role = models.CharField(max_length=30, choices=User.Role.choices, db_index=True)
    permission = models.ForeignKey(
        Permission, on_delete=models.CASCADE, related_name="role_permissions"
    )
    scope = models.CharField(max_length=20, choices=Scope.choices, default=Scope.NONE)

    class Meta:
        unique_together = ("role", "permission")
        ordering = ["role", "permission__code"]
        indexes = [
            models.Index(fields=["role", "scope"]),
        ]

    def __str__(self):
        return f"{self.role} -> {self.permission.code} ({self.scope})"
