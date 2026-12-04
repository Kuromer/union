from decimal import Decimal
from django.utils import timezone
from rest_framework import serializers
from apps.accounts.models import User
from apps.teams.models import Team
from common.exceptions import ConflictError
from .models import Event, EventChecklistItem, EventLogisticsItem


class TeamMiniSerializer(serializers.ModelSerializer):
    class Meta:
        model = Team
        fields = ["id", "code", "name"]


class EventPublicSerializer(serializers.ModelSerializer):
    teams = TeamMiniSerializer(source="responsible_teams", many=True, read_only=True)
    lead_name = serializers.CharField(source="lead.full_name", read_only=True, default=None)

    class Meta:
        model = Event
        fields = [
            "id",
            "title",
            "description",
            "type",
            "start_datetime",
            "end_datetime",
            "location",
            "status",
            "responsible_teams",
            "teams",
            "lead",
            "lead_name",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]


class EventSerializer(serializers.ModelSerializer):
    teams = TeamMiniSerializer(source="responsible_teams", many=True, read_only=True)
    lead_name = serializers.CharField(source="lead.full_name", read_only=True, default=None)

    class Meta:
        model = Event
        fields = [
            "id",
            "title",
            "description",
            "type",
            "start_datetime",
            "end_datetime",
            "location",
            "status",
            "responsible_teams",
            "teams",
            "lead",
            "lead_name",
            "budget_planned",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]

    def validate(self, attrs):
        start = attrs.get("start_datetime", getattr(self.instance, "start_datetime", None))
        end = attrs.get("end_datetime", getattr(self.instance, "end_datetime", None))
        if start and end and end <= start:
            raise serializers.ValidationError({"end_datetime": "وقت انتهاء الفعالية يجب أن يكون بعد وقت البداية."})
        budget = attrs.get("budget_planned")
        if budget is not None and budget < Decimal("0.00"):
            raise serializers.ValidationError({"budget_planned": "الميزانية المخططة لا يمكن أن تكون سالبة."})
        return attrs


class EventStatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=Event.Status.choices)


class EventChecklistItemSerializer(serializers.ModelSerializer):
    team_code = serializers.CharField(source="team.code", read_only=True)
    assigned_to_name = serializers.CharField(source="assigned_to.full_name", read_only=True, default=None)
    done_by_name = serializers.CharField(source="done_by.full_name", read_only=True, default=None)

    class Meta:
        model = EventChecklistItem
        fields = [
            "id",
            "event",
            "title",
            "description",
            "team",
            "team_code",
            "assigned_to",
            "assigned_to_name",
            "due_date",
            "is_done",
            "done_at",
            "done_by",
            "done_by_name",
            "created_at",
        ]
        read_only_fields = ["id", "event", "done_at", "done_by", "created_at"]

    def validate(self, attrs):
        event = self.context.get("event") or getattr(self.instance, "event", None)
        if event and event.status == Event.Status.CANCELLED:
            raise ConflictError("الفعالية ملغاة وبنودها مقفولة.")
        user = self.context["request"].user
        team = attrs.get("team", getattr(self.instance, "team", None))
        if user.role in {User.Role.HEAD, User.Role.CONSULTANT}:
            if team and team.pk != user.team_id:
                raise serializers.ValidationError({"team": "يمكنك إدارة بنود تيمك فقط."})
            if event and not event.responsible_teams.filter(pk=user.team_id).exists():
                raise serializers.ValidationError({"team": "تيمك غير مسؤول عن هذه الفعالية."})
        return attrs

    def update(self, instance, validated_data):
        if "is_done" in validated_data and validated_data["is_done"] != instance.is_done:
            if validated_data["is_done"]:
                instance.done_at = timezone.now()
                instance.done_by = self.context["request"].user
            else:
                instance.done_at = None
                instance.done_by = None
        return super().update(instance, validated_data)


class EventLogisticsItemSerializer(serializers.ModelSerializer):
    team_code = serializers.CharField(source="team.code", read_only=True, default=None)
    responsible_name = serializers.CharField(source="responsible.full_name", read_only=True, default=None)

    class Meta:
        model = EventLogisticsItem
        fields = [
            "id",
            "event",
            "team",
            "team_code",
            "name",
            "quantity",
            "estimated_cost",
            "actual_cost",
            "supplier",
            "status",
            "responsible",
            "responsible_name",
            "notes",
            "created_at",
        ]
        read_only_fields = ["id", "event", "created_at"]

    def validate(self, attrs):
        event = self.context.get("event") or getattr(self.instance, "event", None)
        if event and event.status == Event.Status.CANCELLED:
            raise ConflictError("الفعالية ملغاة وتجهيزاتها مقفولة.")
        user = self.context["request"].user
        team = attrs.get("team", getattr(self.instance, "team", None))
        if user.role in {User.Role.HEAD, User.Role.CONSULTANT}:
            if team and team.pk != user.team_id:
                raise serializers.ValidationError({"team": "يمكنك إدارة تجهيزات تيمك فقط."})
            if event and not event.responsible_teams.filter(pk=user.team_id).exists():
                raise serializers.ValidationError({"team": "تيمك غير مسؤول عن هذه الفعالية."})
        return attrs
