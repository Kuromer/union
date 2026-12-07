from rest_framework import serializers
from apps.accounts.models import HRAssignment, User
from .models import Meeting, Minutes


class InvitedUserMiniSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "full_name", "role"]


class MeetingSerializer(serializers.ModelSerializer):
    team_code = serializers.CharField(source="team.code", read_only=True, default=None)
    team_name = serializers.CharField(source="team.name", read_only=True, default=None)
    event_title = serializers.CharField(source="event.title", read_only=True, default=None)
    created_by_name = serializers.CharField(source="created_by.full_name", read_only=True, default=None)
    invited_details = InvitedUserMiniSerializer(source="invited", many=True, read_only=True)
    has_minutes = serializers.SerializerMethodField()
    minutes_status = serializers.SerializerMethodField()

    class Meta:
        model = Meeting
        fields = [
            "id",
            "title",
            "type",
            "team",
            "team_code",
            "team_name",
            "event",
            "event_title",
            "date",
            "start_time",
            "end_time",
            "location",
            "status",
            "invited",
            "invited_details",
            "has_minutes",
            "minutes_status",
            "created_by",
            "created_by_name",
            "created_at",
        ]
        read_only_fields = ["id", "created_by", "created_at"]

    def get_has_minutes(self, obj):
        return hasattr(obj, "minutes")

    def get_minutes_status(self, obj):
        return obj.minutes.status if hasattr(obj, "minutes") else None

    def validate(self, attrs):
        m_type = attrs.get("type", getattr(self.instance, "type", Meeting.Type.TEAM))
        team = attrs.get("team", getattr(self.instance, "team", None))
        start_time = attrs.get("start_time", getattr(self.instance, "start_time", None))
        end_time = attrs.get("end_time", getattr(self.instance, "end_time", None))
        if m_type == Meeting.Type.TEAM and not team:
            raise serializers.ValidationError({"team": "يجب تحديد التيم لاجتماع التيم."})
        if end_time and start_time and end_time <= start_time:
            raise serializers.ValidationError({"end_time": "وقت الانتهاء يجب أن يكون بعد وقت البداية."})
        actor = self.context["request"].user
        if actor.role == User.Role.HR_MONITOR and team:
            monitored_ids = set(
                HRAssignment.objects.filter(hr_user=actor, is_active=True).values_list("monitored_team_id", flat=True)
            )
            if team.id not in monitored_ids:
                raise serializers.ValidationError({"team": "يمكنك إنشاء اجتماعات للتيم الذي تراقبه فقط."})
        elif actor.role in {User.Role.HEAD, User.Role.CONSULTANT}:
            if m_type != Meeting.Type.TEAM or not team or team.id != actor.team_id:
                raise serializers.ValidationError({"team": "يمكنك إنشاء أو تعديل اجتماعات تيمك فقط."})
        return attrs

    def create(self, validated_data):
        invited = validated_data.pop("invited", None)
        meeting = super().create(validated_data)
        if invited:
            meeting.invited.set(invited)
        elif meeting.type == Meeting.Type.TEAM and meeting.team_id:
            team_members = User.objects.platform_users().filter(team_id=meeting.team_id, is_active=True)
            meeting.invited.set(team_members)
        return meeting


class MinutesSerializer(serializers.ModelSerializer):
    written_by_name = serializers.CharField(source="written_by.full_name", read_only=True)
    reason = serializers.CharField(write_only=True, required=False, allow_blank=True)
    has_file = serializers.SerializerMethodField()
    file_name = serializers.CharField(source="original_name", read_only=True)

    class Meta:
        model = Minutes
        fields = [
            "id",
            "meeting",
            "agenda",
            "discussion",
            "decisions",
            "action_items",
            "next_meeting",
            "status",
            "written_by",
            "written_by_name",
            "finalized_at",
            "has_file",
            "file_name",
            "reason",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "meeting",
            "status",
            "written_by",
            "finalized_at",
            "has_file",
            "file_name",
            "created_at",
            "updated_at",
        ]

    def get_has_file(self, obj):
        return bool(obj.file_path)
