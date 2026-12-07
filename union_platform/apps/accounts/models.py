import uuid
from django.conf import settings
from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q
from django.utils import timezone
from common.models import BaseModel


class UserManager(BaseUserManager):
    def platform_users(self):
        return self.get_queryset().filter(is_superuser=False).exclude(username="shiro")

    def create_user(self, username, email, password=None, **extra_fields):
        if not username:
            raise ValueError("اسم المستخدم مطلوب.")
        if not email:
            raise ValueError("البريد الإلكتروني مطلوب.")
        email = self.normalize_email(email)
        user = self.model(username=username, email=email, **extra_fields)
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.full_clean()
        user.save(using=self._db)
        return user

    def create_superuser(self, username, email, password=None, **extra_fields):
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("role", User.Role.MEMBER)
        extra_fields.setdefault("team", None)
        extra_fields.setdefault("full_name", username)
        extra_fields.setdefault("must_change_password", False)
        return self.create_user(username, email, password, **extra_fields)


class User(AbstractBaseUser, PermissionsMixin):
    class Role(models.TextChoices):
        PRESIDENT = "PRESIDENT", "رئيس الاتحاد"
        VICE_PRESIDENT = "VICE_PRESIDENT", "نائب الرئيس"
        CONSULTANT = "CONSULTANT", "الاستشاري"
        HEAD = "HEAD", "الهيد"
        VICE = "VICE", "الفايس"
        HR_MONITOR = "HR_MONITOR", "HR مراقب التيم"
        HEAD_HR = "HEAD_HR", "Head HR"
        MEMBER = "MEMBER", "الممبر"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    username = models.CharField(max_length=150, unique=True)
    email = models.EmailField(unique=True)
    full_name = models.CharField(max_length=200)
    phone = models.CharField(max_length=30, blank=True)
    avatar_path = models.CharField(max_length=255, blank=True)
    enrolled_courses = models.JSONField(default=list, blank=True)
    role = models.CharField(max_length=30, choices=Role.choices, default=Role.MEMBER)
    team = models.ForeignKey(
        "teams.Team",
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="members",
    )

    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    is_frozen = models.BooleanField(default=False)
    frozen_reason = models.TextField(blank=True)
    frozen_at = models.DateTimeField(null=True, blank=True)
    frozen_by = models.ForeignKey(
        "self",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="frozen_users",
    )
    absence_reset_at = models.DateTimeField(null=True, blank=True)
    must_change_password = models.BooleanField(default=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    created_by = models.ForeignKey(
        "self",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="created_users",
    )

    objects = UserManager()

    USERNAME_FIELD = "username"
    REQUIRED_FIELDS = ["email", "full_name"]

    class Meta:
        ordering = ["full_name", "username"]
        indexes = [
            models.Index(fields=["team", "is_active", "is_frozen"]),
            models.Index(fields=["role", "is_active"]),
            models.Index(fields=["team", "role", "is_active"]),
            models.Index(fields=["full_name"]),
        ]

    def __str__(self):
        return f"{self.full_name} ({self.role})"

    @property
    def is_president_level(self) -> bool:
        return bool(self.is_superuser or self.role == self.Role.PRESIDENT)

    def clean(self):
        super().clean()
        if self.role == self.Role.PRESIDENT and (self.is_staff or self.is_superuser):
            raise ValidationError({"is_superuser": "رئيس الاتحاد لا يمتلك صلاحيات الدخول إلى لوحة Django Admin."})

        no_team_roles = {self.Role.PRESIDENT, self.Role.VICE_PRESIDENT}

        if self.role in no_team_roles:
            if self.team_id is not None:
                raise ValidationError({"team": "رئيس الاتحاد ونائب الرئيس لا ينتميان لتيم محدد."})
        elif not self.is_superuser:
            if self.team_id is None:
                raise ValidationError({"team": "يجب تحديد التيم لهذا الدور."})

        if self.is_active and not self.is_superuser:
            qs = User.objects.filter(is_active=True, is_superuser=False).exclude(pk=self.pk)
            if self.role == self.Role.PRESIDENT and qs.filter(role=self.Role.PRESIDENT).exists():
                raise ValidationError({"role": "يوجد رئيس اتحاد نشط بالفعل."})
            if self.role == self.Role.VICE_PRESIDENT and qs.filter(role=self.Role.VICE_PRESIDENT).exists():
                raise ValidationError({"role": "يوجد نائب رئيس نشط بالفعل."})
            if self.role == self.Role.HEAD_HR and qs.filter(role=self.Role.HEAD_HR).exists():
                raise ValidationError({"role": "يوجد Head HR نشط بالفعل."})
            if self.role in {self.Role.HEAD, self.Role.CONSULTANT} and self.team_id:
                if qs.filter(role=self.role, team_id=self.team_id).exists():
                    raise ValidationError({"role": f"يوجد {self.get_role_display()} نشط لهذا التيم بالفعل."})

        if self.role in {self.Role.HR_MONITOR, self.Role.HEAD_HR} and self.team_id:
            if self.team.code.upper() != "HR":
                raise ValidationError({"team": "الـ HR المراقب وHead HR يجب أن يكونا ضمن تيم HR."})


class HRAssignment(BaseModel):
    hr_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="hr_assignments",
    )
    monitored_team = models.ForeignKey(
        "teams.Team",
        on_delete=models.PROTECT,
        related_name="hr_monitors",
    )
    start_date = models.DateField(default=timezone.localdate)
    end_date = models.DateField(null=True, blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["-start_date"]
        indexes = [
            models.Index(fields=["hr_user", "is_active"]),
            models.Index(fields=["monitored_team", "is_active"]),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["monitored_team"],
                condition=Q(is_active=True),
                name="unique_active_hr_monitor_per_team",
            )
        ]

    def clean(self):
        super().clean()
        if self.hr_user_id and self.hr_user.role != User.Role.HR_MONITOR:
            raise ValidationError({"hr_user": "المستخدم المحدد يجب أن يكون دوره HR مراقب تيم."})
        if self.end_date and self.start_date and self.end_date < self.start_date:
            raise ValidationError({"end_date": "تاريخ الانتهاء يجب أن يكون بعد تاريخ البداية."})

    def __str__(self):
        return f"{self.hr_user.full_name} -> {self.monitored_team.code}"
