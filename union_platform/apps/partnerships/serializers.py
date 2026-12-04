from django.conf import settings
from rest_framework import serializers
from common.files import CONTRACT_EXTENSIONS, IMAGE_EXTENSIONS, save_protected_file
from .models import Partner, PartnerContractFile


class PartnerPublicSerializer(serializers.ModelSerializer):
    status = serializers.CharField(source="computed_status", read_only=True)
    has_logo = serializers.SerializerMethodField()

    class Meta:
        model = Partner
        fields = [
            "id",
            "name",
            "has_logo",
            "description",
            "website",
            "start_date",
            "end_date",
            "status",
            "is_archived",
        ]
        read_only_fields = fields

    def get_has_logo(self, obj):
        return bool(obj.logo_path)


class PartnerPresidentSerializer(serializers.ModelSerializer):
    logo = serializers.FileField(write_only=True, required=False)
    status = serializers.CharField(source="computed_status", read_only=True)
    has_logo = serializers.SerializerMethodField()

    class Meta:
        model = Partner
        fields = [
            "id",
            "name",
            "logo",
            "has_logo",
            "description",
            "website",
            "start_date",
            "end_date",
            "status",
            "contact_person",
            "phone",
            "email",
            "agreement_notes",
            "is_archived",
            "created_by",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_by", "created_at", "updated_at"]

    def get_has_logo(self, obj):
        return bool(obj.logo_path)

    def validate(self, attrs):
        start = attrs.get("start_date", getattr(self.instance, "start_date", None))
        end = attrs.get("end_date", getattr(self.instance, "end_date", None))
        if start and end and end <= start:
            raise serializers.ValidationError({"end_date": "تاريخ انتهاء الشراكة يجب أن يكون بعد تاريخ البداية."})
        return attrs

    def create(self, validated_data):
        logo = validated_data.pop("logo", None)
        if logo is not None:
            rel_path, _ = save_protected_file(
                logo,
                subdir="partner_logos",
                allowed_extensions=IMAGE_EXTENSIONS,
                max_bytes=settings.MAX_IMAGE_UPLOAD_BYTES,
                strip_exif=True,
            )
            validated_data["logo_path"] = rel_path
        return super().create(validated_data)

    def update(self, instance, validated_data):
        logo = validated_data.pop("logo", None)
        if logo is not None:
            rel_path, _ = save_protected_file(
                logo,
                subdir="partner_logos",
                allowed_extensions=IMAGE_EXTENSIONS,
                max_bytes=settings.MAX_IMAGE_UPLOAD_BYTES,
                strip_exif=True,
            )
            instance.logo_path = rel_path
        return super().update(instance, validated_data)


class PartnerContractFileSerializer(serializers.ModelSerializer):
    file = serializers.FileField(write_only=True)
    uploaded_by_name = serializers.CharField(source="uploaded_by.full_name", read_only=True)

    class Meta:
        model = PartnerContractFile
        fields = ["id", "partner", "title", "file", "original_name", "uploaded_by", "uploaded_by_name", "created_at"]
        read_only_fields = ["id", "partner", "original_name", "uploaded_by", "created_at"]

    def create(self, validated_data):
        uploaded = validated_data.pop("file")
        rel_path, orig_name = save_protected_file(
            uploaded,
            subdir="contracts",
            allowed_extensions=CONTRACT_EXTENSIONS,
            max_bytes=settings.MAX_IMAGE_UPLOAD_BYTES,
            strip_exif=True,
        )
        user = self.context["request"].user
        return PartnerContractFile.objects.create(
            **validated_data,
            file_path=rel_path,
            original_name=orig_name,
            uploaded_by=user,
            created_by=user,
        )
