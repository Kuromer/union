from rest_framework import serializers
from .models import AttendanceRecord


class AttendanceRecordSerializer(serializers.ModelSerializer):
    user_name = serializers.CharField(source="user.full_name", read_only=True)
    user_team_code = serializers.CharField(source="user.team.code", read_only=True, default=None)
    meeting_title = serializers.CharField(source="meeting.title", read_only=True, default=None)
    event_title = serializers.CharField(source="event.title", read_only=True, default=None)
    recorded_by_name = serializers.CharField(source="recorded_by.full_name", read_only=True)

    class Meta:
        model = AttendanceRecord
        fields = [
            "id",
            "user",
            "user_name",
            "user_team_code",
            "meeting",
            "meeting_title",
            "event",
            "event_title",
            "status",
            "excuse_reason",
            "recorded_by",
            "recorded_by_name",
            "recorded_at",
            "updated_at",
        ]
        read_only_fields = ["id", "user", "meeting", "event", "recorded_by", "recorded_at", "updated_at"]

    def validate(self, attrs):
        status_val = attrs.get("status", getattr(self.instance, "status", None))
        excuse = attrs.get("excuse_reason", getattr(self.instance, "excuse_reason", ""))
        if status_val == AttendanceRecord.Status.ABSENT_EXCUSED and not excuse.strip():
            raise serializers.ValidationError({"excuse_reason": "سبب العذر إجباري في حالة الغياب بعذر."})
        return attrs


class BulkAttendanceItemSerializer(serializers.Serializer):
    user = serializers.UUIDField()
    status = serializers.ChoiceField(choices=AttendanceRecord.Status.choices)
    excuse_reason = serializers.CharField(required=False, allow_blank=True, default="")

    def validate(self, attrs):
        if attrs["status"] == AttendanceRecord.Status.ABSENT_EXCUSED and not attrs.get("excuse_reason", "").strip():
            raise serializers.ValidationError({"excuse_reason": "سبب العذر إجباري في حالة الغياب بعذر."})
        return attrs


class BulkAttendanceSerializer(serializers.Serializer):
    records = BulkAttendanceItemSerializer(many=True, min_length=1)
