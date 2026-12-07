from django.conf import settings
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.utils import timezone
from rest_framework import serializers
from common.files import IMAGE_EXTENSIONS, save_protected_file
from .models import HRAssignment, User


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField()
    password = serializers.CharField(write_only=True)


class LogoutSerializer(serializers.Serializer):
    refresh = serializers.CharField()


class ChangePasswordSerializer(serializers.Serializer):
    old_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True)

    def validate_new_password(self, value):
        user = self.context["request"].user
        try:
            validate_password(value, user=user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(list(exc.messages))
        return value

    def validate(self, attrs):
        if attrs.get("old_password") and attrs.get("new_password") == attrs.get("old_password"):
            raise serializers.ValidationError(
                {"new_password": ["كلمة المرور الجديدة يجب أن تختلف عن كلمة المرور المؤقتة."]}
            )
        return attrs


class ResetPasswordSerializer(serializers.Serializer):
    temporary_password = serializers.CharField(write_only=True)

    def validate_temporary_password(self, value):
        user = self.context.get("target_user")
        try:
            validate_password(value, user=user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(list(exc.messages))
        return value


class FreezeUserSerializer(serializers.Serializer):
    reason = serializers.CharField(required=False, allow_blank=True, default="", max_length=500)


class MeSerializer(serializers.ModelSerializer):
    role_display = serializers.SerializerMethodField()
    team_code = serializers.CharField(source="team.code", read_only=True, default=None)
    team_name = serializers.CharField(source="team.name", read_only=True, default=None)
    monitored_team_ids = serializers.SerializerMethodField()
    permissions = serializers.SerializerMethodField()
    has_avatar = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "email",
            "full_name",
            "phone",
            "enrolled_courses",
            "role",
            "role_display",
            "is_superuser",
            "team",
            "team_code",
            "team_name",
            "monitored_team_ids",
            "has_avatar",
            "enrolled_courses",
            "is_active",
            "is_frozen",
            "must_change_password",
            "permissions",
            "created_at",
        ]
        read_only_fields = fields

    def get_role_display(self, obj):
        if obj.is_superuser:
            return "المدير الأعلى (Superuser)"
        return obj.get_role_display()

    def get_has_avatar(self, obj):
        return bool(obj.avatar_path)

    def get_monitored_team_ids(self, obj):
        if obj.is_superuser or obj.role == User.Role.HEAD_HR:
            from apps.teams.models import Team
            return [str(t) for t in Team.objects.filter(is_active=True).values_list("id", flat=True)]
        if obj.role == User.Role.HR_MONITOR:
            return [
                str(t)
                for t in HRAssignment.objects.filter(hr_user=obj, is_active=True).values_list(
                    "monitored_team_id", flat=True
                )
            ]
        return []

    def get_permissions(self, obj):
        from apps.rbac.services import get_user_permissions_map
        return get_user_permissions_map(obj)


def normalize_enrolled_courses(value):
    if not isinstance(value, list):
        raise serializers.ValidationError("المواد المسجلة يجب أن تكون قائمة.")
    cleaned = []
    for item in value:
        if isinstance(item, str):
            name = item.strip()
            if name:
                cleaned.append({"code": "", "name": name[:120], "hours": ""})
        elif isinstance(item, dict):
            name = str(item.get("name", "")).strip()
            if not name:
                raise serializers.ValidationError("اسم المادة إجباري لكل مادة مسجلة.")
            cleaned.append(
                {
                    "code": str(item.get("code", "")).strip()[:30],
                    "name": name[:120],
                    "hours": str(item.get("hours", "")).strip()[:10],
                }
            )
        else:
            raise serializers.ValidationError("صيغة المادة غير صحيحة.")
    return cleaned


class MeUpdateSerializer(serializers.ModelSerializer):
    avatar = serializers.FileField(write_only=True, required=False)
    enrolled_courses = serializers.JSONField(required=False)

    class Meta:
        model = User
        fields = ["phone", "avatar", "enrolled_courses"]

    def validate(self, attrs):
        request = self.context.get("request")
        actor = getattr(request, "user", None) if request else None
        if "phone" in attrs and actor and not (actor.is_superuser or actor.role in {User.Role.PRESIDENT, User.Role.VICE_PRESIDENT}):
            if attrs["phone"] != (self.instance.phone or ""):
                raise serializers.ValidationError({"phone": "تعديل رقم الهاتف متاح لرئيس الاتحاد ونائب الرئيس فقط."})
        return attrs

    def validate_enrolled_courses(self, value):
        return normalize_enrolled_courses(value)

    def update(self, instance, validated_data):
        avatar_file = validated_data.pop("avatar", None)
        if avatar_file is not None:
            rel_path, _ = save_protected_file(
                avatar_file,
                subdir="avatars",
                allowed_extensions=IMAGE_EXTENSIONS,
                max_bytes=settings.MAX_IMAGE_UPLOAD_BYTES,
                strip_exif=True,
            )
            instance.avatar_path = rel_path
        if "phone" in validated_data:
            instance.phone = validated_data["phone"]
        if "enrolled_courses" in validated_data:
            instance.enrolled_courses = validated_data["enrolled_courses"]
        instance.save(update_fields=["phone", "avatar_path", "enrolled_courses", "updated_at"])
        return instance


class UserFullSerializer(serializers.ModelSerializer):
    role_display = serializers.CharField(source="get_role_display", read_only=True)
    team_code = serializers.CharField(source="team.code", read_only=True, default=None)
    team_name = serializers.CharField(source="team.name", read_only=True, default=None)
    frozen_by_name = serializers.CharField(source="frozen_by.full_name", read_only=True, default=None)

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "email",
            "full_name",
            "phone",
            "enrolled_courses",
            "role",
            "role_display",
            "team",
            "team_code",
            "team_name",
            "is_active",
            "is_frozen",
            "frozen_reason",
            "frozen_at",
            "frozen_by",
            "frozen_by_name",
            "absence_reset_at",
            "must_change_password",
            "created_at",
            "updated_at",
        ]


class UserTeamLeaderSerializer(serializers.ModelSerializer):
    role_display = serializers.CharField(source="get_role_display", read_only=True)
    team_code = serializers.CharField(source="team.code", read_only=True, default=None)
    team_name = serializers.CharField(source="team.name", read_only=True, default=None)

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "email",
            "full_name",
            "phone",
            "enrolled_courses",
            "role",
            "role_display",
            "team",
            "team_code",
            "team_name",
            "is_active",
            "created_at",
        ]


class UserHRSerializer(serializers.ModelSerializer):
    role_display = serializers.CharField(source="get_role_display", read_only=True)
    team_code = serializers.CharField(source="team.code", read_only=True, default=None)
    team_name = serializers.CharField(source="team.name", read_only=True, default=None)

    class Meta:
        model = User
        fields = [
            "id",
            "full_name",
            "role",
            "role_display",
            "team",
            "team_code",
            "team_name",
            "is_active",
            "is_frozen",
        ]


class UserHeadHRSerializer(serializers.ModelSerializer):
    role_display = serializers.CharField(source="get_role_display", read_only=True)
    team_code = serializers.CharField(source="team.code", read_only=True, default=None)
    team_name = serializers.CharField(source="team.name", read_only=True, default=None)

    class Meta:
        model = User
        fields = [
            "id",
            "full_name",
            "phone",
            "role",
            "role_display",
            "team",
            "team_code",
            "team_name",
            "is_active",
            "is_frozen",
        ]


class UserMemberSerializer(serializers.ModelSerializer):
    role_display = serializers.CharField(source="get_role_display", read_only=True)
    team_code = serializers.CharField(source="team.code", read_only=True, default=None)
    team_name = serializers.CharField(source="team.name", read_only=True, default=None)

    class Meta:
        model = User
        fields = ["id", "full_name", "role", "role_display", "team", "team_code", "team_name"]


class UserCreateSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True)

    class Meta:
        model = User
        fields = ["id", "username", "email", "password", "full_name", "phone", "role", "team"]
        read_only_fields = ["id"]

    def validate(self, attrs):
        candidate = User(
            username=attrs.get("username", ""),
            email=attrs.get("email", ""),
            full_name=attrs.get("full_name", ""),
            phone=attrs.get("phone", ""),
            role=attrs.get("role", User.Role.MEMBER),
            team=attrs.get("team"),
            is_active=True,
        )
        try:
            candidate.clean()
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.message_dict)
        try:
            validate_password(attrs["password"], user=candidate)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"password": list(exc.messages)})
        return attrs

    def create(self, validated_data):
        password = validated_data.pop("password")
        request = self.context.get("request")
        creator = request.user if request and request.user.is_authenticated else None
        user = User(**validated_data, created_by=creator, must_change_password=True)
        user.set_password(password)
        user.full_clean()
        user.save()
        return user


class UserAdminUpdateSerializer(serializers.ModelSerializer):
    enrolled_courses = serializers.JSONField(required=False)

    class Meta:
        model = User
        fields = ["full_name", "email", "phone", "role", "team", "is_active", "enrolled_courses"]

    def validate_enrolled_courses(self, value):
        return normalize_enrolled_courses(value)

    def validate(self, attrs):
        instance = self.instance
        for field, value in attrs.items():
            setattr(instance, field, value)
        try:
            instance.clean()
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.message_dict)
        return attrs


class HRAssignmentSerializer(serializers.ModelSerializer):
    hr_user_name = serializers.CharField(source="hr_user.full_name", read_only=True)
    hr_username = serializers.CharField(source="hr_user.username", read_only=True)
    monitored_team_code = serializers.CharField(source="monitored_team.code", read_only=True)
    monitored_team_name = serializers.CharField(source="monitored_team.name", read_only=True)
    replace_active = serializers.BooleanField(write_only=True, required=False, default=False)
    replace_hr_previous = serializers.BooleanField(write_only=True, required=False, default=False)

    class Meta:
        model = HRAssignment
        fields = [
            "id",
            "hr_user",
            "hr_user_name",
            "hr_username",
            "monitored_team",
            "monitored_team_code",
            "monitored_team_name",
            "start_date",
            "end_date",
            "is_active",
            "replace_active",
            "replace_hr_previous",
            "created_at",
        ]
        read_only_fields = ["id", "created_at"]

    def validate(self, attrs):
        hr_user = attrs.get("hr_user", getattr(self.instance, "hr_user", None))
        monitored_team = attrs.get("monitored_team", getattr(self.instance, "monitored_team", None))
        start_date = attrs.get("start_date", getattr(self.instance, "start_date", None))
        end_date = attrs.get("end_date", getattr(self.instance, "end_date", None))
        is_active = attrs.get("is_active", getattr(self.instance, "is_active", True))
        replace_active = bool(attrs.get("replace_active", False))

        if hr_user and hr_user.role != User.Role.HR_MONITOR:
            raise serializers.ValidationError({"hr_user": "المستخدم المحدد يجب أن يكون دوره HR مراقب تيم."})
        if end_date and start_date and end_date < start_date:
            raise serializers.ValidationError({"end_date": "تاريخ الانتهاء يجب أن يكون بعد تاريخ البداية."})
        if is_active and monitored_team and not replace_active:
            qs = HRAssignment.objects.filter(monitored_team=monitored_team, is_active=True)
            if self.instance:
                qs = qs.exclude(pk=self.instance.pk)
            if qs.exists():
                raise serializers.ValidationError({"monitored_team": "يوجد HR مراقب نشط لهذا التيم بالفعل."})
        return attrs

    def _apply_assignment_swaps(
        self,
        *,
        hr_user,
        monitored_team,
        start_date,
        is_active: bool,
        replace_active: bool,
        replace_hr_previous: bool,
        exclude_pk=None,
    ):
        end_dt = start_date or timezone.localdate()
        if replace_active and is_active and monitored_team:
            HRAssignment.objects.filter(monitored_team=monitored_team, is_active=True).exclude(
                pk=exclude_pk
            ).update(is_active=False, end_date=end_dt)
        if replace_hr_previous and is_active and hr_user:
            HRAssignment.objects.filter(hr_user=hr_user, is_active=True).exclude(
                pk=exclude_pk
            ).update(is_active=False, end_date=end_dt)

    @transaction.atomic
    def create(self, validated_data):
        replace_active = bool(validated_data.pop("replace_active", False))
        replace_hr_previous = bool(validated_data.pop("replace_hr_previous", False))
        self._apply_assignment_swaps(
            hr_user=validated_data.get("hr_user"),
            monitored_team=validated_data.get("monitored_team"),
            start_date=validated_data.get("start_date"),
            is_active=validated_data.get("is_active", True),
            replace_active=replace_active,
            replace_hr_previous=replace_hr_previous,
        )
        return super().create(validated_data)

    @transaction.atomic
    def update(self, instance, validated_data):
        replace_active = bool(validated_data.pop("replace_active", False))
        replace_hr_previous = bool(validated_data.pop("replace_hr_previous", False))
        self._apply_assignment_swaps(
            hr_user=validated_data.get("hr_user", instance.hr_user),
            monitored_team=validated_data.get("monitored_team", instance.monitored_team),
            start_date=validated_data.get("start_date", instance.start_date),
            is_active=validated_data.get("is_active", instance.is_active),
            replace_active=replace_active,
            replace_hr_previous=replace_hr_previous,
            exclude_pk=instance.pk,
        )
        return super().update(instance, validated_data)
