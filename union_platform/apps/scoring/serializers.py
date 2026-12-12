from decimal import Decimal
from django.conf import settings
from django.db import transaction
from django.db.models import Sum
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from apps.accounts.models import HRAssignment, User
from common.exceptions import ConflictError
from common.files import SUBMISSION_EXTENSIONS, save_protected_file
from .models import Criterion, HRMonthlyReport, HRScore, HRScoreItem, HeadScore, HeadScoreItem, ScoringPeriod, TaskScore


def _validate_monthly_score_cap(period, member, kind: str, new_direct_total: Decimal, *, enforce_combined_cap: bool = True):
    if kind == Criterion.Kind.HR:
        behavior_max = Decimal(str(settings.HR_BEHAVIOR_MAX_TOTAL))
        max_total = Decimal(str(settings.HR_SCORE_MAX_TOTAL))
        if new_direct_total > behavior_max:
            raise serializers.ValidationError(
                {"items": f"تقييم السلوك والالتزام الشهري للـ HR لا يجب أن يتجاوز {behavior_max} درجة."}
            )
        if period and member:
            task_total = (
                TaskScore.objects.filter(period=period, member=member, kind=kind).aggregate(s=Sum("points"))["s"]
                or Decimal("0.00")
            )
            if new_direct_total + task_total > max_total:
                remaining = max(Decimal("0.00"), max_total - task_total)
                raise serializers.ValidationError(
                    {
                        "items": (
                            f"إجمالي تقييم الـ HR الشهري لا يتجاوز {max_total} "
                            f"(نقاط المهام الحالية: {task_total}، المتاح: {remaining})."
                        )
                    }
                )
        return

    max_total = Decimal(str(settings.HEAD_SCORE_MAX_TOTAL))
    if new_direct_total > max_total:
        raise serializers.ValidationError({"items": f"مجموع نقاط الهيد لا يجب أن يتجاوز {max_total}."})
    if enforce_combined_cap and period and member:
        task_total = (
            TaskScore.objects.filter(period=period, member=member, kind=kind).aggregate(s=Sum("points"))["s"]
            or Decimal("0.00")
        )
        if new_direct_total + task_total > max_total:
            remaining = max(Decimal("0.00"), max_total - task_total)
            raise serializers.ValidationError(
                {
                    "items": (
                        f"إجمالي تقييم الهيد الشهري (الأساسي + المهام) لا يتجاوز {max_total} "
                        f"(نقاط المهام الحالية: {task_total}، المتاح للتقييم الأساسي: {remaining})."
                    )
                }
            )


class ScoringPeriodSerializer(serializers.ModelSerializer):
    class Meta:
        model = ScoringPeriod
        fields = ["id", "name", "start_date", "end_date", "status", "closed_by", "closed_at", "created_at"]
        read_only_fields = ["id", "status", "closed_by", "closed_at", "created_at"]

    def validate(self, attrs):
        start = attrs.get("start_date", getattr(self.instance, "start_date", None))
        end = attrs.get("end_date", getattr(self.instance, "end_date", None))
        if start and end and end < start:
            raise serializers.ValidationError({"end_date": "تاريخ الانتهاء يجب أن يكون بعد تاريخ البداية."})
        return attrs


class CriterionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Criterion
        fields = ["id", "name", "kind", "max_points", "is_active", "created_at"]
        read_only_fields = ["id", "created_at"]

    def validate_max_points(self, value):
        if value <= Decimal("0"):
            raise serializers.ValidationError("الدرجة القصوى يجب أن تكون أكبر من صفر.")
        return value


class HRScoreItemInputSerializer(serializers.Serializer):
    criterion = serializers.PrimaryKeyRelatedField(queryset=Criterion.objects.filter(kind=Criterion.Kind.HR, is_active=True))
    points = serializers.DecimalField(max_digits=6, decimal_places=2, min_value=Decimal("0"))


class HRScoreItemReadSerializer(serializers.ModelSerializer):
    criterion_name = serializers.CharField(source="criterion.name", read_only=True)
    max_points = serializers.DecimalField(source="criterion.max_points", max_digits=6, decimal_places=2, read_only=True)

    class Meta:
        model = HRScoreItem
        fields = ["id", "criterion", "criterion_name", "max_points", "points"]


class HRScoreSerializer(serializers.ModelSerializer):
    items = HRScoreItemInputSerializer(many=True, write_only=True)
    score_items = HRScoreItemReadSerializer(source="items", many=True, read_only=True)
    member_name = serializers.CharField(source="member.full_name", read_only=True)
    member_team_code = serializers.CharField(source="member.team.code", read_only=True, default=None)
    monitor_name = serializers.CharField(source="monitor.full_name", read_only=True)
    period_name = serializers.CharField(source="period.name", read_only=True)

    class Meta:
        model = HRScore
        fields = [
            "id",
            "period",
            "period_name",
            "member",
            "member_name",
            "member_team_code",
            "monitor",
            "monitor_name",
            "total",
            "note",
            "items",
            "score_items",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "monitor", "total", "created_at", "updated_at"]

    def validate(self, attrs):
        request = self.context["request"]
        actor = request.user
        period = attrs.get("period", getattr(self.instance, "period", None))
        member = attrs.get("member", getattr(self.instance, "member", None))

        if period and period.status == ScoringPeriod.Status.CLOSED and actor.role != User.Role.PRESIDENT:
            raise ConflictError("الفترة مغلقة ولا يمكن تعديل السكور.")

        if member and member.pk == actor.pk:
            raise serializers.ValidationError({"member": "لا يمكنك تقييم نفسك."})

        if member and member.role in {User.Role.PRESIDENT, User.Role.VICE_PRESIDENT, User.Role.CONSULTANT}:
            raise serializers.ValidationError({"member": "لا يتم تقييم الرئيس أو النائب أو الاستشاريين."})

        if actor.role == User.Role.HR_MONITOR:
            monitored_ids = set(
                HRAssignment.objects.filter(hr_user=actor, is_active=True).values_list("monitored_team_id", flat=True)
            )
            if not monitored_ids:
                raise PermissionDenied("لم يتم تعيينك لمراقبة أي تيم حالياً ولا يمكنك تسجيل تقييمات.")
            if member and member.role != User.Role.MEMBER:
                raise serializers.ValidationError({"member": "مراقب HR يمكنه تقييم الأعضاء (Member) فقط ولا يمكنه تقييم القيادات."})
            if member and member.team_id not in monitored_ids:
                raise serializers.ValidationError({"member": "يمكنك تقييم أعضاء التيم الذي تراقبه فقط."})

        if not self.instance and period and member:
            if HRScore.objects.filter(period=period, member=member).exists():
                raise ConflictError("تم تسجيل سكور HR لهذا العضو في هذه الفترة بالفعل.")

        items = attrs.get("items")
        if items is not None:
            if not items:
                raise serializers.ValidationError({"items": "يجب إدخال بند تقييم واحد على الأقل."})
            seen = set()
            total = Decimal("0.00")
            for item in items:
                crit = item["criterion"]
                if crit.pk in seen:
                    raise serializers.ValidationError({"items": f"تكرار المعيار {crit.name} غير مسموح."})
                seen.add(crit.pk)
                if item["points"] > crit.max_points:
                    raise serializers.ValidationError({"items": f"نقاط {crit.name} تتجاوز الحد الأقصى ({crit.max_points})."})
                total += item["points"]
            _validate_monthly_score_cap(period, member, Criterion.Kind.HR, total)
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        items = validated_data.pop("items")
        actor = self.context["request"].user
        total = sum((i["points"] for i in items), Decimal("0.00"))
        score = HRScore.objects.create(**validated_data, monitor=actor, total=total, created_by=actor)
        HRScoreItem.objects.bulk_create(
            [HRScoreItem(hr_score=score, criterion=i["criterion"], points=i["points"], created_by=actor) for i in items]
        )
        return score

    @transaction.atomic
    def update(self, instance, validated_data):
        items = validated_data.pop("items", None)
        if "note" in validated_data:
            instance.note = validated_data["note"]
        if items is not None:
            instance.items.all().delete()
            total = sum((i["points"] for i in items), Decimal("0.00"))
            HRScoreItem.objects.bulk_create(
                [
                    HRScoreItem(
                        hr_score=instance,
                        criterion=i["criterion"],
                        points=i["points"],
                        created_by=self.context["request"].user,
                    )
                    for i in items
                ]
            )
            instance.total = total
        instance.save()
        return instance


class HRMonthlyReportSerializer(serializers.ModelSerializer):
    file = serializers.FileField(write_only=True, required=True)
    period_name = serializers.CharField(source="period.name", read_only=True)
    uploaded_by_name = serializers.CharField(source="uploaded_by.full_name", read_only=True)
    period = serializers.PrimaryKeyRelatedField(queryset=ScoringPeriod.objects.all(), required=False)

    class Meta:
        model = HRMonthlyReport
        fields = [
            "id",
            "period",
            "period_name",
            "title",
            "notes",
            "file",
            "original_name",
            "uploaded_by",
            "uploaded_by_name",
            "created_at",
        ]
        read_only_fields = ["id", "original_name", "uploaded_by", "created_at"]

    def create(self, validated_data):
        from .services import ensure_current_scoring_period

        uploaded = validated_data.pop("file")
        if not validated_data.get("period"):
            validated_data["period"] = ensure_current_scoring_period()
        rel_path, orig_name = save_protected_file(
            uploaded,
            subdir="hr_reports",
            allowed_extensions=SUBMISSION_EXTENSIONS,
            max_bytes=settings.MAX_SUBMISSION_UPLOAD_BYTES,
            strip_exif=True,
        )
        actor = self.context["request"].user
        return HRMonthlyReport.objects.create(
            **validated_data,
            file_path=rel_path,
            original_name=orig_name,
            uploaded_by=actor,
            created_by=actor,
        )


class HeadScoreItemInputSerializer(serializers.Serializer):
    criterion = serializers.PrimaryKeyRelatedField(queryset=Criterion.objects.filter(kind=Criterion.Kind.HEAD, is_active=True))
    points = serializers.DecimalField(max_digits=6, decimal_places=2, min_value=Decimal("0"))


class HeadScoreItemReadSerializer(serializers.ModelSerializer):
    criterion_name = serializers.CharField(source="criterion.name", read_only=True)
    max_points = serializers.DecimalField(source="criterion.max_points", max_digits=6, decimal_places=2, read_only=True)

    class Meta:
        model = HeadScoreItem
        fields = ["id", "criterion", "criterion_name", "max_points", "points"]


class HeadScoreSerializer(serializers.ModelSerializer):
    items = HeadScoreItemInputSerializer(many=True, write_only=True)
    score_items = HeadScoreItemReadSerializer(source="items", many=True, read_only=True)
    member_name = serializers.CharField(source="member.full_name", read_only=True)
    member_team_code = serializers.CharField(source="member.team.code", read_only=True, default=None)
    head_name = serializers.CharField(source="head.full_name", read_only=True)
    period_name = serializers.CharField(source="period.name", read_only=True)
    bonus = serializers.DecimalField(
        max_digits=5, decimal_places=2, min_value=Decimal("0"), required=False, default=Decimal("0.00")
    )

    class Meta:
        model = HeadScore
        fields = [
            "id",
            "period",
            "period_name",
            "member",
            "member_name",
            "member_team_code",
            "head",
            "head_name",
            "bonus",
            "total",
            "note",
            "status",
            "submitted_at",
            "items",
            "score_items",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "head", "total", "status", "submitted_at", "created_at", "updated_at"]

    def validate(self, attrs):
        request = self.context["request"]
        actor = request.user
        period = attrs.get("period", getattr(self.instance, "period", None))
        member = attrs.get("member", getattr(self.instance, "member", None))
        bonus = attrs.get("bonus", getattr(self.instance, "bonus", Decimal("0.00"))) or Decimal("0.00")

        is_hr_for_member = False
        if actor.role == User.Role.HR_MONITOR:
            monitored_ids = set(
                HRAssignment.objects.filter(hr_user=actor, is_active=True).values_list("monitored_team_id", flat=True)
            )
            if not monitored_ids:
                raise PermissionDenied("لم يتم تعيينك لمراقبة أي تيم حالياً ولا يمكنك تسجيل تقييمات.")
            if member and member.role != User.Role.MEMBER:
                raise serializers.ValidationError({"member": "مراقب HR يمكنه تقييم الأعضاء (Member) فقط ولا يمكنه تقييم القيادات."})
            if member:
                is_hr_for_member = member.team_id in monitored_ids

        can_override_and_bonus = actor.is_president_level or actor.role == User.Role.HEAD_HR or is_hr_for_member

        if period and period.status == ScoringPeriod.Status.CLOSED and not actor.is_president_level:
            raise ConflictError("الفترة مغلقة ولا يمكن تعديل السكور.")

        if self.instance and self.instance.status == HeadScore.Status.SUBMITTED and not can_override_and_bonus:
            raise ConflictError("تم إرسال سكور الهيد ولا يمكن تعديله بعد الإرسال.")

        if member and member.pk == actor.pk:
            raise serializers.ValidationError({"member": "لا يمكنك تقييم نفسك."})

        if member and member.role in {User.Role.PRESIDENT, User.Role.VICE_PRESIDENT, User.Role.CONSULTANT}:
            raise serializers.ValidationError({"member": "لا يتم تقييم الرئيس أو النائب أو الاستشاريين."})

        if member and not can_override_and_bonus and actor.team_id != member.team_id:
            raise serializers.ValidationError({"member": "يمكنك تقييم أعضاء تيمك فقط."})

        if bonus > Decimal("0") and not can_override_and_bonus:
            raise serializers.ValidationError({"bonus": "إضافة البونص متاحة للـ HR ورئيس الاتحاد فقط."})

        if not self.instance and period and member:
            if HeadScore.objects.filter(period=period, member=member).exists():
                raise ConflictError("تم تسجيل سكور الهيد لهذا العضو في هذه الفترة بالفعل.")

        items = attrs.get("items")
        if items is not None:
            if not items:
                raise serializers.ValidationError({"items": "يجب إدخال بند تقييم واحد على الأقل."})
            seen = set()
            total = Decimal("0.00")
            for item in items:
                crit = item["criterion"]
                if crit.pk in seen:
                    raise serializers.ValidationError({"items": f"تكرار المعيار {crit.name} غير مسموح."})
                seen.add(crit.pk)
                if item["points"] > crit.max_points:
                    raise serializers.ValidationError({"items": f"نقاط {crit.name} تتجاوز الحد الأقصى ({crit.max_points})."})
                total += item["points"]
            _validate_monthly_score_cap(
                period,
                member,
                Criterion.Kind.HEAD,
                total,
                enforce_combined_cap=(not can_override_and_bonus),
            )
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        items = validated_data.pop("items")
        bonus = validated_data.pop("bonus", Decimal("0.00")) or Decimal("0.00")
        actor = self.context["request"].user
        total = sum((i["points"] for i in items), Decimal("0.00")) + bonus
        score = HeadScore.objects.create(**validated_data, head=actor, bonus=bonus, total=total, created_by=actor)
        HeadScoreItem.objects.bulk_create(
            [HeadScoreItem(head_score=score, criterion=i["criterion"], points=i["points"], created_by=actor) for i in items]
        )
        return score

    @transaction.atomic
    def update(self, instance, validated_data):
        items = validated_data.pop("items", None)
        if "note" in validated_data:
            instance.note = validated_data["note"]
        if "bonus" in validated_data:
            instance.bonus = validated_data["bonus"] or Decimal("0.00")
        if items is not None:
            instance.items.all().delete()
            items_sum = sum((i["points"] for i in items), Decimal("0.00"))
            HeadScoreItem.objects.bulk_create(
                [
                    HeadScoreItem(
                        head_score=instance,
                        criterion=i["criterion"],
                        points=i["points"],
                        created_by=self.context["request"].user,
                    )
                    for i in items
                ]
            )
            instance.total = items_sum + (instance.bonus or Decimal("0.00"))
        elif "bonus" in validated_data:
            items_sum = instance.items.aggregate(s=Sum("points"))["s"] or Decimal("0.00")
            instance.total = items_sum + (instance.bonus or Decimal("0.00"))
        instance.save()
        return instance


class HRMonthlyReportSerializer(serializers.ModelSerializer):
    file = serializers.FileField(write_only=True, required=True)
    period_name = serializers.CharField(source="period.name", read_only=True)
    uploaded_by_name = serializers.CharField(source="uploaded_by.full_name", read_only=True)
    period = serializers.PrimaryKeyRelatedField(queryset=ScoringPeriod.objects.all(), required=False)

    class Meta:
        model = HRMonthlyReport
        fields = [
            "id",
            "period",
            "period_name",
            "title",
            "notes",
            "file",
            "original_name",
            "uploaded_by",
            "uploaded_by_name",
            "created_at",
        ]
        read_only_fields = ["id", "original_name", "uploaded_by", "created_at"]

    def create(self, validated_data):
        from .services import ensure_current_scoring_period

        uploaded = validated_data.pop("file")
        if not validated_data.get("period"):
            validated_data["period"] = ensure_current_scoring_period()
        rel_path, orig_name = save_protected_file(
            uploaded,
            subdir="hr_reports",
            allowed_extensions=SUBMISSION_EXTENSIONS,
            max_bytes=settings.MAX_SUBMISSION_UPLOAD_BYTES,
            strip_exif=True,
        )
        actor = self.context["request"].user
        return HRMonthlyReport.objects.create(
            **validated_data,
            file_path=rel_path,
            original_name=orig_name,
            uploaded_by=actor,
            created_by=actor,
        )
