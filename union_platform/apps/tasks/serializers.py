from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework import serializers
from apps.accounts.models import User
from apps.announcements.services import notify
from common.files import SUBMISSION_EXTENSIONS, save_protected_file
from .models import (
    SubmissionReview,
    Task,
    TaskAssignment,
    TaskAttachment,
    TaskComment,
    TaskStatusHistory,
    TaskSubmission,
)


class TaskAttachmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = TaskAttachment
        fields = ["id", "original_name", "created_at"]


class TaskAssignmentSerializer(serializers.ModelSerializer):
    assignee_name = serializers.CharField(source="assignee.full_name", read_only=True)
    assignee_role = serializers.CharField(source="assignee.role", read_only=True)
    task_title = serializers.CharField(source="task.title", read_only=True)
    task_deadline = serializers.DateTimeField(source="task.deadline", read_only=True)
    task_priority = serializers.CharField(source="task.priority", read_only=True)
    team_code = serializers.CharField(source="task.team.code", read_only=True)

    class Meta:
        model = TaskAssignment
        fields = [
            "id",
            "task",
            "task_title",
            "task_deadline",
            "task_priority",
            "team_code",
            "assignee",
            "assignee_name",
            "assignee_role",
            "status",
            "assigned_at",
            "accepted_at",
        ]


class TaskReadSerializer(serializers.ModelSerializer):
    team_code = serializers.CharField(source="team.code", read_only=True)
    team_name = serializers.CharField(source="team.name", read_only=True)
    event_title = serializers.CharField(source="event.title", read_only=True, default=None)
    created_by_name = serializers.CharField(source="created_by.full_name", read_only=True, default=None)
    overall_status = serializers.CharField(read_only=True)
    is_overdue = serializers.BooleanField(read_only=True)
    assignments = serializers.SerializerMethodField()
    attachments = TaskAttachmentSerializer(many=True, read_only=True)

    def get_assignments(self, obj):
        request = self.context.get("request")
        actor = getattr(request, "user", None) if request else None
        assigns = list(obj.assignments.all())
        if actor and actor.role == User.Role.MEMBER and not actor.is_superuser:
            assigns = [a for a in assigns if a.assignee_id == actor.pk]
        return TaskAssignmentSerializer(assigns, many=True).data

    class Meta:
        model = Task
        fields = [
            "id",
            "title",
            "description",
            "team",
            "team_code",
            "team_name",
            "priority",
            "deadline",
            "event",
            "event_title",
            "is_archived",
            "overall_status",
            "is_overdue",
            "assignments",
            "attachments",
            "created_by",
            "created_by_name",
            "created_at",
            "updated_at",
        ]


class TaskWriteSerializer(serializers.ModelSerializer):
    assignees = serializers.ListField(
        child=serializers.UUIDField(), write_only=True, required=False
    )
    assign_whole_team = serializers.BooleanField(write_only=True, required=False, default=False)

    class Meta:
        model = Task
        fields = [
            "id",
            "title",
            "description",
            "team",
            "priority",
            "deadline",
            "event",
            "assignees",
            "assign_whole_team",
        ]
        read_only_fields = ["id"]

    def validate_deadline(self, value):
        if not self.instance and value <= timezone.now():
            raise serializers.ValidationError("الموعد النهائي يجب أن يكون في المستقبل.")
        return value

    def validate(self, attrs):
        request = self.context.get("request")
        actor = request.user if request else None
        team = attrs.get("team", getattr(self.instance, "team", None))

        if actor and not actor.is_president_level:
            if team and actor.team_id != team.id:
                raise serializers.ValidationError({"team": "يمكنك إنشاء أو تعديل مهام تيمك فقط."})

        assignee_ids = attrs.get("assignees")
        if assignee_ids is not None:
            users = list(User.objects.platform_users().filter(pk__in=assignee_ids))
            if len(users) != len(set(assignee_ids)):
                raise serializers.ValidationError({"assignees": "أحد المستخدمين المحددين غير موجود."})
            for u in users:
                if not u.is_active or u.is_frozen:
                    raise serializers.ValidationError({"assignees": f"المستخدم {u.full_name} معطل أو مجمد."})
                if actor and not actor.is_president_level and team and u.team_id != team.id:
                    raise serializers.ValidationError({"assignees": f"المستخدم {u.full_name} ليس من نفس تيم المهمة."})
        return attrs

    def _resolve_assignee_ids(self, team, explicit_ids, assign_whole_team):
        ids = list(explicit_ids or [])
        if assign_whole_team and team:
            team_member_ids = list(
                User.objects.platform_users().filter(
                    team=team,
                    is_active=True,
                    is_frozen=False,
                    role=User.Role.MEMBER,
                ).values_list("id", flat=True)
            )
            ids.extend(team_member_ids)
        return list(dict.fromkeys(ids))

    @transaction.atomic
    def create(self, validated_data):
        explicit_ids = validated_data.pop("assignees", [])
        assign_whole_team = validated_data.pop("assign_whole_team", False)
        request = self.context.get("request")
        actor = request.user if request else None
        validated_data.setdefault("created_by", actor)
        task = Task.objects.create(**validated_data)

        assignee_ids = self._resolve_assignee_ids(task.team, explicit_ids, assign_whole_team)
        for uid in assignee_ids:
            u = User.objects.get(pk=uid)
            assignment = TaskAssignment.objects.create(task=task, assignee=u, created_by=actor)
            TaskStatusHistory.objects.create(
                assignment=assignment,
                from_status="",
                to_status=TaskAssignment.Status.NEW,
                changed_by=actor,
                created_by=actor,
            )
            notify(
                user=u,
                notif_type="TASK_ASSIGNED",
                title=f"مهمة جديدة: {task.title}",
                body=f"الموعد النهائي: {task.deadline.strftime('%Y-%m-%d %H:%M')}",
                related_model="tasks.Task",
                related_id=task.pk,
            )
        return task

    @transaction.atomic
    def update(self, instance, validated_data):
        validated_data.pop("assignees", None)
        assign_whole_team = validated_data.pop("assign_whole_team", False)
        old_deadline = instance.deadline
        task = super().update(instance, validated_data)
        if assign_whole_team:
            actor = self.context.get("request").user if self.context.get("request") else None
            for uid in self._resolve_assignee_ids(task.team, [], True):
                u = User.objects.get(pk=uid)
                assignment, created = TaskAssignment.objects.get_or_create(
                    task=task, assignee=u, defaults={"created_by": actor}
                )
                if created:
                    TaskStatusHistory.objects.create(
                        assignment=assignment,
                        from_status="",
                        to_status=TaskAssignment.Status.NEW,
                        changed_by=actor,
                        created_by=actor,
                    )
                    notify(
                        user=u,
                        notif_type="TASK_ASSIGNED",
                        title=f"مهمة جديدة: {task.title}",
                        body=f"الموعد النهائي: {task.deadline.strftime('%Y-%m-%d %H:%M')}",
                        related_model="tasks.Task",
                        related_id=task.pk,
                    )
        if "deadline" in validated_data and old_deadline != task.deadline:
            for assignment in task.assignments.select_related("assignee"):
                notify(
                    user=assignment.assignee,
                    notif_type="TASK_DEADLINE_SOON",
                    title=f"تعديل موعد المهمة: {task.title}",
                    body=f"الموعد الجديد: {task.deadline.strftime('%Y-%m-%d %H:%M')}",
                    related_model="tasks.Task",
                    related_id=task.pk,
                )
        return task


class TaskAssignActionSerializer(serializers.Serializer):
    add = serializers.ListField(child=serializers.UUIDField(), required=False, default=list)
    remove = serializers.ListField(child=serializers.UUIDField(), required=False, default=list)


class SubmissionReviewSerializer(serializers.ModelSerializer):
    reviewer_name = serializers.CharField(source="reviewer.full_name", read_only=True)

    class Meta:
        model = SubmissionReview
        fields = ["id", "reviewer", "reviewer_name", "decision", "notes", "reviewed_at"]


class TaskSubmissionSerializer(serializers.ModelSerializer):
    file = serializers.FileField(write_only=True, required=False)
    has_file = serializers.SerializerMethodField()
    reviews = SubmissionReviewSerializer(many=True, read_only=True)

    class Meta:
        model = TaskSubmission
        fields = [
            "id",
            "assignment",
            "version",
            "file",
            "has_file",
            "original_name",
            "link",
            "note",
            "is_late",
            "submitted_at",
            "reviews",
        ]
        read_only_fields = ["id", "assignment", "version", "original_name", "is_late", "submitted_at"]

    def get_has_file(self, obj):
        return bool(obj.file_path)

    def validate(self, attrs):
        if not attrs.get("file") and not attrs.get("link"):
            raise serializers.ValidationError("يجب إرفاق ملف أو رابط على الأقل للتسليم.")
        return attrs

    def create(self, validated_data):
        uploaded = validated_data.pop("file", None)
        file_path = ""
        orig_name = ""
        if uploaded is not None:
            file_path, orig_name = save_protected_file(
                uploaded,
                subdir="submissions",
                allowed_extensions=SUBMISSION_EXTENSIONS,
                max_bytes=settings.MAX_SUBMISSION_UPLOAD_BYTES,
                strip_exif=True,
            )
        assignment = self.context["assignment"]
        user = self.context["request"].user
        next_version = (assignment.submissions.first().version + 1) if assignment.submissions.exists() else 1
        is_late = timezone.now() > assignment.task.deadline
        return TaskSubmission.objects.create(
            assignment=assignment,
            version=next_version,
            file_path=file_path,
            original_name=orig_name,
            link=validated_data.get("link", ""),
            note=validated_data.get("note", ""),
            is_late=is_late,
            created_by=user,
        )


class SubmissionReturnSerializer(serializers.Serializer):
    notes = serializers.CharField(min_length=2, max_length=2000)


class TaskStatusHistorySerializer(serializers.ModelSerializer):
    changed_by_name = serializers.CharField(source="changed_by.full_name", read_only=True)

    class Meta:
        model = TaskStatusHistory
        fields = ["id", "from_status", "to_status", "changed_by", "changed_by_name", "changed_at"]


class TaskCommentSerializer(serializers.ModelSerializer):
    author_name = serializers.CharField(source="author.full_name", read_only=True)
    author_role = serializers.CharField(source="author.role", read_only=True)
    body = serializers.CharField(max_length=2000, allow_blank=False)

    class Meta:
        model = TaskComment
        fields = [
            "id",
            "task",
            "author",
            "author_name",
            "author_role",
            "body",
            "parent",
            "is_deleted",
            "edited_at",
            "created_at",
        ]
        read_only_fields = ["id", "task", "author", "is_deleted", "edited_at", "created_at"]

    def validate_body(self, value):
        if not value.strip():
            raise serializers.ValidationError("التعليق لا يمكن أن يكون فارغاً.")
        return value.strip()

    def validate_parent(self, value):
        if value is not None:
            if value.parent_id is not None:
                raise serializers.ValidationError("الرد مسموح لمستوى واحد فقط.")
            task = self.context.get("task")
            if task and value.task_id != task.id:
                raise serializers.ValidationError("التعليق الأب لا ينتمي لنفس المهمة.")
        return value

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if instance.is_deleted:
            data["body"] = "تم حذف هذا التعليق"
        return data
