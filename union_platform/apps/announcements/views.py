from django.db.models import Q
from django.utils import timezone
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView
from apps.accounts.models import User
from .models import Announcement, AnnouncementRead, Notification
from .serializers import AnnouncementSerializer, NotificationSerializer
from .services import notify


class AnnouncementViewSet(viewsets.ModelViewSet):
    queryset = Announcement.objects.filter(is_deleted=False).select_related("created_by").prefetch_related("teams")
    serializer_class = AnnouncementSerializer
    vp_write_allowed = True  # VP has announcement.create permission in RBAC matrix
    permission_map = {
        "list": "announcement.view",
        "retrieve": "announcement.view",
        "read": "announcement.view",
        "create": "announcement.create",
        "update": "announcement.create",
        "partial_update": "announcement.create",
        "destroy": "announcement.create",
        "readers": "announcement.create",
    }
    filterset_fields = ["scope", "priority", "is_pinned"]
    search_fields = ["title", "body"]

    def get_queryset(self):
        qs = super().get_queryset()
        user = self.request.user
        now = timezone.now()
        if user.is_president_level:
            return qs
        qs = qs.filter(Q(publish_at__isnull=True) | Q(publish_at__lte=now)).filter(
            Q(expires_at__isnull=True) | Q(expires_at__gt=now)
        )
        if user.role == User.Role.VICE_PRESIDENT:
            return qs
        if user.team_id:
            return qs.filter(Q(scope=Announcement.Scope.ALL) | Q(teams__id=user.team_id)).distinct()
        return qs.filter(scope=Announcement.Scope.ALL)

    def _mark_seen(self, announcements, user):
        if not announcements:
            return
        ann_ids = [a.pk for a in announcements]
        existing = set(
            AnnouncementRead.objects.filter(user=user, announcement_id__in=ann_ids).values_list("announcement_id", flat=True)
        )
        to_create = [
            AnnouncementRead(announcement_id=aid, user=user, created_by=user)
            for aid in ann_ids
            if aid not in existing
        ]
        if to_create:
            AnnouncementRead.objects.bulk_create(to_create, ignore_conflicts=True)

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        page = self.paginate_queryset(queryset)
        items = list(page) if page is not None else list(queryset)
        self._mark_seen(items, request.user)
        ctx = self.get_serializer_context()
        ctx["read_ann_ids"] = {a.pk for a in items}
        serializer = self.get_serializer(items, many=True, context=ctx)
        if page is not None:
            return self.get_paginated_response(serializer.data)
        return Response(serializer.data)

    def retrieve(self, request, *args, **kwargs):
        instance = self.get_object()
        AnnouncementRead.objects.get_or_create(announcement=instance, user=request.user)
        serializer = self.get_serializer(instance)
        return Response(serializer.data)

    def perform_create(self, serializer):
        ann = serializer.save(created_by=self.request.user)
        target_users = User.objects.platform_users().filter(is_active=True, is_frozen=False).exclude(pk=self.request.user.pk)
        if ann.scope == Announcement.Scope.TEAMS:
            team_ids = list(ann.teams.values_list("id", flat=True))
            target_users = target_users.filter(Q(team_id__in=team_ids) | Q(role=User.Role.VICE_PRESIDENT))
        for u in target_users:
            notify(
                user=u,
                notif_type="ANNOUNCEMENT",
                title=f"إعلان جديد: {ann.title}",
                body=ann.body[:200],
                related_model="announcements.Announcement",
                related_id=ann.pk,
            )

    def perform_destroy(self, instance):
        instance.is_deleted = True
        instance.save(update_fields=["is_deleted", "updated_at"])

    @action(detail=True, methods=["post"])
    def read(self, request, pk=None):
        ann = self.get_object()
        AnnouncementRead.objects.get_or_create(announcement=ann, user=request.user)
        return Response({"detail": "تم تسجيل القراءة."})

    @action(detail=True, methods=["get"])
    def readers(self, request, pk=None):
        ann = self.get_object()
        target_users = User.objects.platform_users().filter(is_active=True)
        if ann.scope == Announcement.Scope.TEAMS:
            team_ids = list(ann.teams.values_list("id", flat=True))
            target_users = target_users.filter(
                Q(team_id__in=team_ids) | Q(role__in=[User.Role.PRESIDENT, User.Role.VICE_PRESIDENT])
            )
        reads_by_user = {r.user_id: r.read_at for r in ann.reads.all()}
        read_list = []
        unread_list = []
        for u in target_users.select_related("team"):
            item = {
                "id": str(u.id),
                "full_name": u.full_name,
                "role": u.role,
                "team_code": u.team.code if u.team else None,
            }
            if u.id in reads_by_user:
                item["read_at"] = reads_by_user[u.id].isoformat()
                read_list.append(item)
            else:
                unread_list.append(item)
        return Response({"read_count": len(read_list), "unread_count": len(unread_list), "read": read_list, "unread": unread_list})


class NotificationViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    serializer_class = NotificationSerializer
    allow_authenticated_only = True
    vp_write_allowed = True
    filterset_fields = ["is_read", "type"]

    def get_queryset(self):
        return Notification.objects.filter(recipient=self.request.user)

    @action(detail=False, methods=["get"], url_path="unread-count")
    def unread_count(self, request):
        count = Notification.objects.filter(recipient=request.user, is_read=False).count()
        return Response({"unread_count": count})

    @action(detail=True, methods=["post"])
    def read(self, request, pk=None):
        notif = self.get_object()
        if not notif.is_read:
            notif.is_read = True
            notif.read_at = timezone.now()
            notif.save(update_fields=["is_read", "read_at", "updated_at"])
        return Response(NotificationSerializer(notif).data)

    @action(detail=False, methods=["post"], url_path="read-all")
    def read_all(self, request):
        now = timezone.now()
        updated = Notification.objects.filter(recipient=request.user, is_read=False).update(
            is_read=True, read_at=now
        )
        return Response({"marked_read": updated})
