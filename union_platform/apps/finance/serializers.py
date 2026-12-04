from datetime import datetime
from decimal import Decimal
from django.conf import settings
from rest_framework import serializers
from common.files import CONTRACT_EXTENSIONS, save_protected_file
from .models import MonthlyBudget, Transaction


class TransactionSerializer(serializers.ModelSerializer):
    attachment = serializers.FileField(write_only=True, required=False)
    has_attachment = serializers.SerializerMethodField()
    event_title = serializers.CharField(source="event.title", read_only=True, default=None)
    recorded_by_name = serializers.CharField(source="recorded_by.full_name", read_only=True)
    voided_by_name = serializers.CharField(source="voided_by.full_name", read_only=True, default=None)
    reason = serializers.CharField(min_length=3, allow_blank=False)

    class Meta:
        model = Transaction
        fields = [
            "id",
            "type",
            "amount",
            "currency",
            "reason",
            "category",
            "date",
            "event",
            "event_title",
            "attachment",
            "has_attachment",
            "attachment_name",
            "recorded_by",
            "recorded_by_name",
            "is_void",
            "void_reason",
            "voided_by",
            "voided_by_name",
            "voided_at",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "attachment_name",
            "recorded_by",
            "is_void",
            "void_reason",
            "voided_by",
            "voided_at",
            "created_at",
            "updated_at",
        ]

    def get_has_attachment(self, obj):
        return bool(obj.attachment_path)

    def validate_amount(self, value):
        if value <= Decimal("0.00"):
            raise serializers.ValidationError("المبلغ يجب أن يكون أكبر من صفر.")
        return value

    def validate_event(self, value):
        if value and value.status == "CANCELLED":
            raise serializers.ValidationError("لا يمكن ربط عملية مالية بفعالية ملغاة.")
        return value

    def create(self, validated_data):
        attachment = validated_data.pop("attachment", None)
        if attachment is not None:
            rel_path, orig_name = save_protected_file(
                attachment,
                subdir="finance_receipts",
                allowed_extensions=CONTRACT_EXTENSIONS,
                max_bytes=settings.MAX_IMAGE_UPLOAD_BYTES,
                strip_exif=True,
            )
            validated_data["attachment_path"] = rel_path
            validated_data["attachment_name"] = orig_name
        user = self.context["request"].user
        validated_data.setdefault("recorded_by", user)
        validated_data.setdefault("created_by", user)
        return super().create(validated_data)

    def update(self, instance, validated_data):
        attachment = validated_data.pop("attachment", None)
        if attachment is not None:
            rel_path, orig_name = save_protected_file(
                attachment,
                subdir="finance_receipts",
                allowed_extensions=CONTRACT_EXTENSIONS,
                max_bytes=settings.MAX_IMAGE_UPLOAD_BYTES,
                strip_exif=True,
            )
            instance.attachment_path = rel_path
            instance.attachment_name = orig_name
        return super().update(instance, validated_data)


class VoidTransactionSerializer(serializers.Serializer):
    void_reason = serializers.CharField(min_length=3, max_length=500)


class MonthlyBudgetSerializer(serializers.ModelSerializer):
    month_key = serializers.SerializerMethodField()

    class Meta:
        model = MonthlyBudget
        fields = ["id", "month", "month_key", "planned_budget", "notes", "created_at", "updated_at"]
        read_only_fields = ["id", "month_key", "created_at", "updated_at"]

    def get_month_key(self, obj):
        return obj.month.strftime("%Y-%m")

    def to_internal_value(self, data):
        mutable = data.copy() if hasattr(data, "copy") else dict(data)
        raw_month = str(mutable.get("month", "")).strip()
        if len(raw_month) == 7 and "-" in raw_month:
            mutable["month"] = f"{raw_month}-01"
        return super().to_internal_value(mutable)

    def validate_month(self, value):
        return value.replace(day=1)

    def validate_planned_budget(self, value):
        if value < Decimal("0.00"):
            raise serializers.ValidationError("الميزانية المخططة لا يمكن أن تكون سالبة.")
        return value
