from rest_framework import serializers
from apps.teams.models import Team
from .models import Announcement, Notification


class TeamBriefSerializer(serializers.ModelSerializer):
    class Meta:
        model = Team
        fields = ["id", "code", "name"]


class AnnouncementSerializer(serializers.ModelSerializer):
    team_details = TeamBriefSerializer(source="teams", many=True, read_only=True)
    created_by_name = serializers.CharField(source="created_by.full_name", read_only=True, default=None)
    is_read = serializers.SerializerMethodField()

    class Meta:
        model = Announcement
        fields = [
            "id",
            "title",
            "body",
            "scope",
            "teams",
            "team_details",
            "priority",
            "is_pinned",
            "publish_at",
            "expires_at",
            "is_deleted",
            "created_by",
            "created_by_name",
            "is_read",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "is_deleted", "created_by", "created_at", "updated_at"]

    def get_is_read(self, obj):
        if "read_ann_ids" in self.context:
            return obj.pk in self.context["read_ann_ids"]
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return False
        return obj.reads.filter(user=request.user).exists()

    def validate(self, attrs):
        scope = attrs.get("scope", getattr(self.instance, "scope", Announcement.Scope.ALL))
        teams = attrs.get("teams")
        if scope == Announcement.Scope.TEAMS and teams is not None and len(teams) == 0:
            raise serializers.ValidationError({"teams": "يجب تحديد تيم واحد على الأقل عندما يكون النطاق تيمات محددة."})
        publish_at = attrs.get("publish_at", getattr(self.instance, "publish_at", None))
        expires_at = attrs.get("expires_at", getattr(self.instance, "expires_at", None))
        if publish_at and expires_at and expires_at <= publish_at:
            raise serializers.ValidationError({"expires_at": "وقت انتهاء الإعلان يجب أن يكون بعد وقت النشر."})
        return attrs


class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = [
            "id",
            "type",
            "title",
            "body",
            "related_model",
            "related_id",
            "is_read",
            "read_at",
            "created_at",
        ]
        read_only_fields = fields
